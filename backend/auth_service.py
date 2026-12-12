"""Email OTP authentication (Gmail SMTP + HTTPS Resend fallback + dev_mode) & Dukan onboarding."""
import hashlib
import hmac
import logging
import os
import re
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Optional

import httpx
from dotenv import load_dotenv

from backend.database import (
    get_latest_otp,
    mark_otp_verified,
    save_shop_profile,
    store_otp_code,
    upsert_auth_user,
)

load_dotenv()

logger = logging.getLogger("bhashaops.auth")

OTP_EXPIRY_MINUTES = 5
RESEND_API_URL = "https://api.resend.com/emails"
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class AuthServiceError(ValueError):
    """Raised on invalid email, expired/incorrect OTP, or email delivery failure."""


def _normalize_email(email: str) -> str:
    clean = (email or "").strip().lower()
    if not _EMAIL_RE.match(clean):
        raise AuthServiceError("Please enter a valid email address.")
    return clean


def _hash_otp(email: str, code: str) -> str:
    payload = f"{email}:{code.strip()}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def _otp_email_body(otp_code: str) -> str:
    return (
        f"Namaste,\n\n"
        f"Your BhashaOps 6-digit login verification code is: {otp_code}\n\n"
        f"This code expires in {OTP_EXPIRY_MINUTES} minutes. Do not share this code with anyone.\n\n"
        f"— BhashaOps Store Operations"
    )


def _send_via_smtp(
    smtp_host: str,
    smtp_port: int,
    smtp_user: str,
    smtp_pass: str,
    recipient_email: str,
    otp_code: str,
) -> None:
    msg = EmailMessage()
    msg["Subject"] = f"{otp_code} is your BhashaOps verification code"
    msg["From"] = f"BhashaOps <{smtp_user}>"
    msg["To"] = recipient_email
    msg.set_content(_otp_email_body(otp_code))

    if smtp_port == 465:
        with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=15) as server:
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)
    else:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)


def _send_via_resend(
    api_key: str,
    from_email: str,
    recipient_email: str,
    otp_code: str,
) -> None:
    resp = httpx.post(
        RESEND_API_URL,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json={
            "from": from_email,
            "to": [recipient_email],
            "subject": f"{otp_code} is your BhashaOps verification code",
            "text": _otp_email_body(otp_code),
        },
        timeout=15.0,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"Resend HTTP {resp.status_code}: {resp.text[:250]}")


def _log_delivery_error(provider: str, recipient: str, exc: Exception) -> str:
    exc_type = type(exc).__name__
    exc_msg = str(exc).strip() or repr(exc)
    line = f"[bhashaops.auth] {provider} delivery failed for {recipient} | {exc_type}: {exc_msg}"
    print(line, flush=True)
    logger.error(line)
    return f"{exc_type}: {exc_msg}"


def send_email_otp(email: str) -> dict:
    """Generate a 6-digit OTP via secrets.randbelow, store hash, and deliver via SMTP or Resend."""
    load_dotenv(override=True)
    clean_email = _normalize_email(email)

    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    expires_dt = datetime.now(timezone.utc) + timedelta(minutes=OTP_EXPIRY_MINUTES)
    expires_iso = expires_dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")

    store_otp_code(clean_email, _hash_otp(clean_email, otp_code), expires_iso)

    smtp_host = (os.getenv("SMTP_HOST") or "").strip()
    smtp_port_raw = (os.getenv("SMTP_PORT") or "").strip()
    smtp_user = (os.getenv("SMTP_USER") or "").strip()
    smtp_pass = (os.getenv("SMTP_PASS") or "").strip()
    resend_key = (os.getenv("RESEND_API_KEY") or "").strip()
    resend_from = (os.getenv("RESEND_FROM") or "").strip() or (
        f"BhashaOps <{smtp_user}>" if smtp_user else "BhashaOps <onboarding@resend.dev>"
    )

    smtp_configured = bool(smtp_host and smtp_port_raw and smtp_user and smtp_pass)

    if not smtp_configured and not resend_key:
        logger.info("SMTP/Resend env vars missing; returning dev_mode OTP fallback for %s", clean_email)
        return {
            "sent": False,
            "dev_mode": True,
            "dev_otp": otp_code,
            "email": clean_email,
            "expires_in_seconds": OTP_EXPIRY_MINUTES * 60,
            "message": "SMTP / RESEND_API_KEY not configured — using dev_mode OTP.",
        }

    smtp_err_summary: Optional[str] = None
    if smtp_configured:
        try:
            smtp_port = int(smtp_port_raw)
        except ValueError as e:
            raise AuthServiceError(f"Invalid SMTP_PORT value: {smtp_port_raw}") from e

        try:
            _send_via_smtp(smtp_host, smtp_port, smtp_user, smtp_pass, clean_email, otp_code)
            return {
                "sent": True,
                "dev_mode": False,
                "dev_otp": None,
                "email": clean_email,
                "expires_in_seconds": OTP_EXPIRY_MINUTES * 60,
                "message": f"6-digit verification code sent to {clean_email}.",
            }
        except Exception as e:
            smtp_err_summary = _log_delivery_error("SMTP", clean_email, e)
            if not resend_key:
                raise AuthServiceError(
                    f"Failed to deliver OTP email via SMTP ({type(e).__name__}). Check SMTP settings."
                ) from e

    if resend_key:
        try:
            _send_via_resend(resend_key, resend_from, clean_email, otp_code)
            return {
                "sent": True,
                "dev_mode": False,
                "dev_otp": None,
                "email": clean_email,
                "expires_in_seconds": OTP_EXPIRY_MINUTES * 60,
                "message": f"6-digit verification code sent to {clean_email}.",
            }
        except Exception as e:
            _log_delivery_error("Resend", clean_email, e)
            reason = f"{smtp_err_summary}; Resend {type(e).__name__}" if smtp_err_summary else type(e).__name__
            raise AuthServiceError(f"Failed to deliver OTP email ({reason}).") from e

    raise AuthServiceError("Failed to deliver OTP email.")


def verify_email_otp(email: str, otp_code: str) -> dict:
    """Validate a 6-digit OTP against otp_codes and return user + shop_registered status."""
    clean_email = _normalize_email(email)
    clean_code = (otp_code or "").strip()
    if not (len(clean_code) == 6 and clean_code.isdigit()):
        raise AuthServiceError("Enter a valid 6-digit OTP code.")

    record = get_latest_otp(clean_email)
    if not record:
        raise AuthServiceError("No active OTP found for this email. Please request a new code.")

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    if record["expires_at"] < now_iso:
        raise AuthServiceError("OTP has expired. Please request a new 6-digit code.")

    expected_hash = _hash_otp(clean_email, clean_code)
    if not hmac.compare_digest(record["code_hash"], expected_hash):
        raise AuthServiceError("Incorrect OTP code. Please try again.")

    mark_otp_verified(int(record["id"]))
    user = upsert_auth_user(clean_email, auth_provider="otp", is_verified=True)
    return {
        "verified": True,
        "shop_registered": bool(user.get("shop_registered")),
        "user": user,
    }


def register_shop(
    owner_name: str,
    shop_name: str,
    shop_type: str,
    location: str,
    phone: str,
    email: str,
    theme_accent: Optional[str] = None,
    expected_owner_id: Optional[str] = None,
) -> dict:
    clean_email = _normalize_email(email)
    if not (owner_name or "").strip():
        raise AuthServiceError("Owner name is required.")
    if not (shop_name or "").strip():
        raise AuthServiceError("Shop / Dukan name is required.")

    try:
        user = save_shop_profile(
            email=clean_email,
            owner_name=owner_name,
            shop_name=shop_name,
            shop_type=shop_type or "Kirana & General Store",
            location=location,
            phone=phone,
            theme_accent=theme_accent,
            expected_owner_id=expected_owner_id,
        )
    except PermissionError as e:
        raise AuthServiceError(str(e)) from e
    return {
        "shop_registered": True,
        "user": user,
    }
