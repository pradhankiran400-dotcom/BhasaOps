"""Email OTP authentication (Gmail SMTP + dev_mode fallback) & Dukan onboarding service."""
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
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class AuthServiceError(ValueError):
    """Raised on invalid email, expired/incorrect OTP, or SMTP delivery failure."""


def _normalize_email(email: str) -> str:
    clean = (email or "").strip().lower()
    if not _EMAIL_RE.match(clean):
        raise AuthServiceError("Please enter a valid email address.")
    return clean


def _hash_otp(email: str, code: str) -> str:
    payload = f"{email}:{code.strip()}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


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
    msg.set_content(
        f"Namaste,\n\n"
        f"Your BhashaOps 6-digit login verification code is: {otp_code}\n\n"
        f"This code expires in {OTP_EXPIRY_MINUTES} minutes. Do not share this code with anyone.\n\n"
        f"— BhashaOps Store Operations"
    )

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


def send_email_otp(email: str) -> dict:
    """Generate a 6-digit OTP via secrets.randbelow, store hash, and send via Gmail SMTP."""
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

    if not (smtp_host and smtp_port_raw and smtp_user and smtp_pass):
        logger.info("SMTP env vars missing; returning dev_mode OTP fallback for %s", clean_email)
        return {
            "sent": False,
            "dev_mode": True,
            "dev_otp": otp_code,
            "email": clean_email,
            "expires_in_seconds": OTP_EXPIRY_MINUTES * 60,
            "message": "SMTP env vars (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS) not configured — using dev_mode OTP.",
        }

    try:
        smtp_port = int(smtp_port_raw)
    except ValueError as e:
        raise AuthServiceError(f"Invalid SMTP_PORT value: {smtp_port_raw}") from e

    try:
        _send_via_smtp(smtp_host, smtp_port, smtp_user, smtp_pass, clean_email, otp_code)
    except Exception:
        logger.error("SMTP delivery failed for recipient %s", clean_email)
        raise AuthServiceError("Failed to deliver OTP email via SMTP. Check SMTP settings.")

    return {
        "sent": True,
        "dev_mode": False,
        "dev_otp": None,
        "email": clean_email,
        "expires_in_seconds": OTP_EXPIRY_MINUTES * 60,
        "message": f"6-digit verification code sent to {clean_email}.",
    }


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
