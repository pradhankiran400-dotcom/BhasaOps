"""Email OTP authentication (resilient Gmail SMTP + HTTPS Resend fallback + dev_mode) & Dukan onboarding."""
import hashlib
import hmac
import logging
import os
import re
import secrets
import smtplib
import socket
import ssl
import traceback
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Iterable, Optional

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
SMTP_TIMEOUT_SECONDS = 12
RESEND_API_URL = "https://api.resend.com/emails"
DEFAULT_RESEND_FROM = "BhashaOps <onboarding@resend.dev>"
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class AuthServiceError(ValueError):
    """Raised on invalid email, expired/incorrect OTP, or email delivery failure."""


def _normalize_email(email: str) -> str:
    clean = (email or "").strip().lower()
    if not _EMAIL_RE.match(clean):
        raise AuthServiceError("Please enter a valid email address.")
    return clean


def _strip_all_whitespace(raw: Optional[str]) -> str:
    """Remove all leading, trailing, and internal whitespace (e.g. 16-char Gmail App Passwords)."""
    return "".join((raw or "").split())


def _format_from_header(raw_from: str, fallback_email: str) -> str:
    cleaned = " ".join((raw_from or "").split()).strip()
    if not cleaned:
        return f"BhashaOps <{fallback_email}>"
    if "<" in cleaned and ">" in cleaned:
        return cleaned
    return f"BhashaOps <{cleaned}>"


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


def _otp_email_html(otp_code: str) -> str:
    return (
        "<div style=\"font-family:Inter,Arial,sans-serif;max-width:460px;padding:20px;"
        "background:#111113;color:#FAFAFA;border:1px solid #27272A;border-radius:12px;\">"
        "<h2 style=\"margin:0 0 12px;font-size:18px;\">BhashaOps Verification Code</h2>"
        "<p style=\"margin:0 0 16px;color:#A1A1AA;font-size:14px;\">Use the 6-digit OTP below to sign in:</p>"
        f"<div style=\"font-family:monospace;font-size:26px;font-weight:700;letter-spacing:6px;"
        f"padding:12px 16px;background:#18181B;border:1px solid #27272A;border-radius:8px;"
        f"color:#10B981;text-align:center;\">{otp_code}</div>"
        f"<p style=\"margin:16px 0 0;color:#A1A1AA;font-size:12px;\">"
        f"Expires in {OTP_EXPIRY_MINUTES} minutes. Do not share this code with anyone.</p>"
        "</div>"
    )


class _IPv4PreferredSMTP(smtplib.SMTP):
    """SMTP client preferring IPv4 sockets to avoid container IPv6 blackholes/ENETUNREACH."""

    def _get_socket(self, host: str, port: int, timeout: float):
        last_err: Optional[OSError] = None
        try:
            infos = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
        except OSError:
            infos = []
        for family, socktype, proto, _, sockaddr in infos:
            sock = None
            try:
                sock = socket.socket(family, socktype, proto)
                if timeout is not None:
                    sock.settimeout(timeout)
                if self.source_address:
                    sock.bind(self.source_address)
                sock.connect(sockaddr)
                return sock
            except OSError as err:
                last_err = err
                if sock is not None:
                    sock.close()
        if last_err is not None and not infos:
            raise last_err
        return super()._get_socket(host, port, timeout)


class _IPv4PreferredSMTP_SSL(smtplib.SMTP_SSL):
    """SMTP_SSL client preferring IPv4 sockets while preserving SNI hostname verification."""

    def _get_socket(self, host: str, port: int, timeout: float):
        try:
            infos = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
        except OSError:
            infos = []
        for family, socktype, proto, _, sockaddr in infos:
            sock = None
            try:
                sock = socket.socket(family, socktype, proto)
                if timeout is not None:
                    sock.settimeout(timeout)
                if self.source_address:
                    sock.bind(self.source_address)
                sock.connect(sockaddr)
                return self.context.wrap_socket(sock, server_hostname=host)
            except OSError:
                if sock is not None:
                    sock.close()
        return super()._get_socket(host, port, timeout)


def _deliver_smtp_once(
    smtp_host: str,
    smtp_port: int,
    smtp_user: str,
    smtp_pass: str,
    from_header: str,
    recipient_email: str,
    otp_code: str,
) -> None:
    msg = EmailMessage()
    msg["Subject"] = f"{otp_code} is your BhashaOps verification code"
    msg["From"] = from_header
    msg["To"] = recipient_email
    msg.set_content(_otp_email_body(otp_code))
    msg.add_alternative(_otp_email_html(otp_code), subtype="html")

    ssl_ctx = ssl.create_default_context()

    if smtp_port == 465:
        with _IPv4PreferredSMTP_SSL(
            smtp_host,
            smtp_port,
            timeout=SMTP_TIMEOUT_SECONDS,
            context=ssl_ctx,
        ) as server:
            server.ehlo()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)
    else:
        with _IPv4PreferredSMTP(
            smtp_host,
            smtp_port,
            timeout=SMTP_TIMEOUT_SECONDS,
        ) as server:
            server.ehlo()
            server.starttls(context=ssl_ctx)
            server.ehlo()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)


def _send_via_smtp(
    smtp_host: str,
    smtp_port: int,
    smtp_user: str,
    smtp_pass: str,
    recipient_email: str,
    otp_code: str,
    smtp_from: str = "",
) -> None:
    clean_host = (smtp_host or "").strip()
    clean_user = _strip_all_whitespace(smtp_user)
    clean_pass = _strip_all_whitespace(smtp_pass)
    from_header = _format_from_header(smtp_from, clean_user)

    try:
        _deliver_smtp_once(
            clean_host,
            smtp_port,
            clean_user,
            clean_pass,
            from_header,
            recipient_email,
            otp_code,
        )
    except OSError as primary_os_err:
        # If STARTTLS on 587 fails at the socket layer on Gmail, attempt implicit SSL on 465 once
        if smtp_port == 587 and "gmail.com" in clean_host.lower():
            logger.warning(
                "SMTP port 587 raised %s (errno=%s); retrying via SSL port 465",
                type(primary_os_err).__name__,
                getattr(primary_os_err, "errno", None),
            )
            _deliver_smtp_once(
                clean_host,
                465,
                clean_user,
                clean_pass,
                from_header,
                recipient_email,
                otp_code,
            )
            return
        raise


def _send_via_resend(
    api_key: str,
    from_email: str,
    recipient_email: str,
    otp_code: str,
) -> None:
    clean_key = _strip_all_whitespace(api_key)
    sender = " ".join((from_email or "").split()).strip() or DEFAULT_RESEND_FROM
    resp = httpx.post(
        RESEND_API_URL,
        headers={
            "Authorization": f"Bearer {clean_key}",
            "Content-Type": "application/json",
        },
        json={
            "from": sender,
            "to": [recipient_email],
            "subject": f"{otp_code} is your BhashaOps verification code",
            "text": _otp_email_body(otp_code),
            "html": _otp_email_html(otp_code),
        },
        timeout=12.0,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"Resend HTTP {resp.status_code}: {resp.text[:300]}")


def _redact(text: str, secrets_to_hide: Iterable[str]) -> str:
    out = text
    for sec in secrets_to_hide:
        if sec and len(sec) >= 4:
            out = out.replace(sec, "[REDACTED]")
    return out


def _log_delivery_error(
    provider: str,
    recipient: str,
    exc: Exception,
    secrets_to_hide: Iterable[str] = (),
) -> str:
    exc_type = type(exc).__name__
    details = [f"type={exc_type}"]

    errno_val = getattr(exc, "errno", None)
    strerror_val = getattr(exc, "strerror", None)
    if errno_val is not None or strerror_val is not None:
        details.append(f"errno={errno_val}")
        details.append(f"strerror={strerror_val!r}")

    if isinstance(exc, smtplib.SMTPResponseException):
        err_bytes = exc.smtp_error
        err_text = (
            err_bytes.decode("utf-8", errors="replace")
            if isinstance(err_bytes, (bytes, bytearray))
            else str(err_bytes)
        )
        details.append(f"smtp_code={exc.smtp_code}")
        details.append(f"smtp_error={err_text!r}")

    raw_msg = _redact(str(exc).strip() or repr(exc), secrets_to_hide)
    details.append(f"message={raw_msg}")
    summary = ", ".join(details)

    tb_str = _redact(traceback.format_exc(), secrets_to_hide)
    log_block = (
        f"[bhashaops.auth] {provider} delivery failed for {recipient} | {summary}\n"
        f"[bhashaops.auth] {provider} traceback:\n{tb_str}"
    )
    print(log_block, flush=True)
    logger.error(log_block)
    return f"{exc_type} (errno={errno_val}, strerror={strerror_val})" if errno_val is not None else exc_type


def send_email_otp(email: str) -> dict:
    """Generate a 6-digit OTP via secrets.randbelow, store hash, and deliver via SMTP or Resend."""
    load_dotenv(override=True)
    clean_email = _normalize_email(email)

    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    expires_dt = datetime.now(timezone.utc) + timedelta(minutes=OTP_EXPIRY_MINUTES)
    expires_iso = expires_dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")

    store_otp_code(clean_email, _hash_otp(clean_email, otp_code), expires_iso)

    raw_smtp_user = os.getenv("SMTP_USER") or ""
    raw_smtp_pass = os.getenv("SMTP_PASS") or ""
    smtp_user = _strip_all_whitespace(raw_smtp_user)
    smtp_pass = _strip_all_whitespace(raw_smtp_pass)
    smtp_host = (os.getenv("SMTP_HOST") or ("smtp.gmail.com" if (smtp_user and smtp_pass) else "")).strip()
    smtp_port_raw = _strip_all_whitespace(os.getenv("SMTP_PORT") or ("587" if (smtp_user and smtp_pass) else ""))
    smtp_from = (os.getenv("SMTP_FROM") or "").strip()

    raw_resend_key = os.getenv("RESEND_API_KEY") or ""
    resend_key = _strip_all_whitespace(raw_resend_key)
    resend_from = (os.getenv("RESEND_FROM") or "").strip() or DEFAULT_RESEND_FROM
    prefer_resend = (os.getenv("EMAIL_PROVIDER") or "").strip().lower() == "resend"

    secrets_list = (raw_smtp_pass.strip(), smtp_pass, raw_resend_key.strip(), resend_key)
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

    # If RESEND_API_KEY is explicitly preferred or SMTP is not configured, try Resend HTTPS first
    if resend_key and (prefer_resend or not smtp_configured):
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
            resend_summary = _log_delivery_error("Resend", clean_email, e, secrets_list)
            if not smtp_configured:
                raise AuthServiceError(
                    f"Failed to deliver OTP email via Resend HTTPS API ({resend_summary})."
                ) from e

    # Try Gmail / configured SMTP, and fall back to Resend HTTPS (port 443) on OSError / SMTPException
    smtp_summary: Optional[str] = None
    if smtp_configured:
        try:
            smtp_port = int(smtp_port_raw)
        except ValueError as e:
            raise AuthServiceError(f"Invalid SMTP_PORT value: {smtp_port_raw}") from e

        try:
            _send_via_smtp(
                smtp_host=smtp_host,
                smtp_port=smtp_port,
                smtp_user=smtp_user,
                smtp_pass=smtp_pass,
                recipient_email=clean_email,
                otp_code=otp_code,
                smtp_from=smtp_from,
            )
            return {
                "sent": True,
                "dev_mode": False,
                "dev_otp": None,
                "email": clean_email,
                "expires_in_seconds": OTP_EXPIRY_MINUTES * 60,
                "message": f"6-digit verification code sent to {clean_email}.",
            }
        except Exception as e:
            smtp_summary = _log_delivery_error(
                f"SMTP({smtp_host}:{smtp_port})", clean_email, e, secrets_list
            )
            if resend_key and not prefer_resend:
                logger.info("Falling back to Resend HTTPS API for %s after SMTP error", clean_email)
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
                except Exception as resend_exc:
                    resend_summary = _log_delivery_error("Resend", clean_email, resend_exc, secrets_list)
                    raise AuthServiceError(
                        f"Failed to deliver OTP email via SMTP ({smtp_summary}) and Resend ({resend_summary})."
                    ) from resend_exc

            hint = (
                " Outbound SMTP ports (587/465) are often blocked on Render Free tier — set RESEND_API_KEY to deliver over HTTPS."
                if isinstance(e, OSError)
                else " Check SMTP_USER / 16-char Gmail App Password in SMTP_PASS."
            )
            raise AuthServiceError(
                f"Failed to deliver OTP email via SMTP ({smtp_summary}).{hint}"
            ) from e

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
