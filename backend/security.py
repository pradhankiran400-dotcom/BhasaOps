"""Application security primitives: signed session tokens, ownership guards, rate limiting, and error sanitization."""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from collections import deque
from typing import Deque, Dict, List, Optional

from dotenv import load_dotenv
from fastapi import Header, HTTPException, Request, UploadFile

from backend.database import normalize_owner_id

load_dotenv()

_AUTH_SECRET_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".auth_secret")
_CACHED_SECRET: Optional[bytes] = None
_SECRET_LOCK = threading.Lock()
_OWNER_ID_RE = re.compile(r"^[a-z0-9._@+-]{3,120}$")
_ALLOWED_AUDIO_EXTS = {".wav", ".webm", ".ogg", ".mp3", ".m4a", ".mp4", ".flac"}
MAX_AUDIO_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

_SENSITIVE_PATTERNS = [
    re.compile(r"(sk-[A-Za-z0-9_-]{12,})"),
    re.compile(r"([A-Za-z]:\\[^\s\"']+)"),
    re.compile(r"(/home/[^\s\"']+|/Users/[^\s\"']+)"),
    re.compile(r"(?i)(api[_-]?key|password|passwd|secret|token)\s*[:=]\s*\S+"),
]


def _auth_secret() -> bytes:
    """Return a stable secret from AUTH_SECRET_KEY / APP_AUTH_SECRET or a gitignored .auth_secret file."""
    global _CACHED_SECRET
    for env_name in ("AUTH_SECRET_KEY", "APP_AUTH_SECRET"):
        configured = (os.getenv(env_name) or "").strip()
        if len(configured) >= 16:
            return configured.encode("utf-8")

    with _SECRET_LOCK:
        if _CACHED_SECRET is not None:
            return _CACHED_SECRET
        try:
            if os.path.exists(_AUTH_SECRET_FILE):
                with open(_AUTH_SECRET_FILE, "r", encoding="utf-8") as f:
                    existing = f.read().strip()
                if len(existing) >= 32:
                    _CACHED_SECRET = existing.encode("utf-8")
                    return _CACHED_SECRET
        except OSError:
            pass

        generated = secrets.token_hex(32)
        try:
            with open(_AUTH_SECRET_FILE, "w", encoding="utf-8") as f:
                f.write(generated)
        except OSError:
            pass
        _CACHED_SECRET = generated.encode("utf-8")
        return _CACHED_SECRET


def get_safe_cors_origins() -> List[str]:
    """Read ALLOWED_ORIGINS (or CORS_ORIGINS) from env, defaulting to local Vite origins."""
    raw = (os.getenv("ALLOWED_ORIGINS") or os.getenv("CORS_ORIGINS") or "").strip()
    if raw:
        origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip() and o.strip() != "*"]
        if origins:
            return origins
    return ["http://localhost:5173", "http://127.0.0.1:5173"]


def issue_session_token(owner_user_id: str, email: str, ttl_seconds: int = 86400 * 7) -> str:
    """Issue a compact HMAC-SHA256 signed session token."""
    uid = normalize_owner_id(owner_user_id)
    payload = {
        "uid": uid,
        "email": (email or "").strip().lower(),
        "exp": int(time.time()) + ttl_seconds,
    }
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(_auth_secret(), body.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{body}.{sig}"


def verify_session_token(token: str) -> dict:
    parts = (token or "").strip().split(".")
    if len(parts) != 2:
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    body, given_sig = parts
    expected_sig = hmac.new(_auth_secret(), body.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(given_sig, expected_sig):
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    padded = body + "=" * (-len(body) % 4)
    try:
        claims = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    if int(claims.get("exp", 0)) < int(time.time()):
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    return claims


def validate_owner_id_format(raw_id: str) -> str:
    clean = (raw_id or "").strip().lower()
    if clean in ("guest@bhashaops.in", "guest_demo", "guest"):
        return "guest_demo"
    if not _OWNER_ID_RE.match(clean):
        raise HTTPException(status_code=400, detail="Invalid X-User-Id header format.")
    return clean


def require_owner_id(
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> str:
    """Enforce X-User-Id and optional Bearer session token on all user-scoped routes."""
    token_uid: Optional[str] = None
    if isinstance(authorization, str) and authorization.strip():
        scheme, _, cred = authorization.strip().partition(" ")
        if scheme.lower() != "bearer" or not cred.strip():
            raise HTTPException(status_code=401, detail="Invalid Authorization header.")
        claims = verify_session_token(cred.strip())
        token_uid = validate_owner_id_format(str(claims.get("uid") or ""))

    header_uid: Optional[str] = None
    if isinstance(x_user_id, str) and x_user_id.strip():
        header_uid = validate_owner_id_format(x_user_id)

    if token_uid and header_uid and token_uid != header_uid:
        raise HTTPException(status_code=403, detail="User workspace mismatch between token and X-User-Id.")

    resolved = token_uid or header_uid
    if not resolved:
        raise HTTPException(status_code=401, detail="Authentication required: missing X-User-Id header.")
    return resolved


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by IP + subject."""

    def __init__(self, max_requests: int, window_seconds: int):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: Dict[str, Deque[float]] = {}
        self._lock = threading.Lock()
        self._op_count = 0

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            self._op_count += 1
            if self._op_count % 250 == 0:
                stale_keys = [k for k, q in self._buckets.items() if not q or q[-1] <= cutoff]
                for k in stale_keys:
                    self._buckets.pop(k, None)

            dq = self._buckets.get(key)
            if dq is None:
                dq = deque()
                self._buckets[key] = dq
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= self.max_requests:
                retry_after = max(1, int(round(self.window_seconds - (now - dq[0]))))
                raise HTTPException(
                    status_code=429,
                    detail="Too many requests. Please wait a moment and try again.",
                    headers={"Retry-After": str(retry_after)},
                )
            dq.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


otp_send_limiter = SlidingWindowRateLimiter(max_requests=5, window_seconds=60)
otp_verify_limiter = SlidingWindowRateLimiter(max_requests=8, window_seconds=60)
chat_rate_limiter = SlidingWindowRateLimiter(max_requests=25, window_seconds=60)


def client_ip(request: Optional[Request]) -> str:
    if request is None or request.client is None:
        return "local"
    return request.client.host or "local"


def read_bounded_audio_upload(audio: UploadFile) -> bytes:
    """Validate audio upload MIME/extension and enforce a strict 10 MB size ceiling."""
    filename = (audio.filename or "speech.wav").strip().lower()
    ctype = (audio.content_type or "").strip().lower()
    ext = os.path.splitext(filename)[1]

    if ctype and not (ctype.startswith("audio/") or ctype == "application/octet-stream" or ctype.startswith("video/webm")):
        raise HTTPException(status_code=400, detail="Unsupported upload content type. Upload an audio file.")
    if ext and ext not in _ALLOWED_AUDIO_EXTS:
        raise HTTPException(status_code=400, detail="Unsupported audio file extension.")

    data = audio.file.read(MAX_AUDIO_UPLOAD_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
    if len(data) > MAX_AUDIO_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Audio upload exceeds the 10 MB limit.")
    return data


def sanitize_client_error(message: str, fallback: str = "Request could not be processed.") -> str:
    """Strip paths, keys, and stack details before returning an error string to the client."""
    clean = (message or "").strip()
    if not clean:
        return fallback
    for pat in _SENSITIVE_PATTERNS:
        clean = pat.sub("[redacted]", clean)
    if len(clean) > 280:
        clean = clean[:277] + "..."
    return clean
