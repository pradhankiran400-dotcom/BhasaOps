import base64
import json
import logging
import time
from typing import Optional, Tuple

from fastapi import Depends, FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.agent import bhashaops_graph
from backend.auth_service import (
    AuthServiceError,
    register_shop,
    send_email_otp,
    verify_email_otp,
)
from backend.database import (
    create_customer,
    create_product,
    delete_customer,
    delete_product,
    get_all_customers,
    get_all_orders,
    get_all_products,
    get_dashboard_summary,
    init_db,
    update_product,
    update_user_theme,
    upsert_auth_user,
)
from backend.schemas import (
    ChatRequest,
    ChatResponse,
    CustomerCreateRequest,
    CustomerResponse,
    GoogleAuthRequest,
    ProductCreateRequest,
    ProductResponse,
    ProductUpdateRequest,
    RegisterShopRequest,
    RegisterShopResponse,
    SendOtpRequest,
    SendOtpResponse,
    StageLatencies,
    UpdateThemeRequest,
    UserProfileResponse,
    VerifyOtpRequest,
    VerifyOtpResponse,
)
from backend.security import (
    chat_rate_limiter,
    client_ip,
    get_safe_cors_origins,
    issue_session_token,
    otp_send_limiter,
    otp_verify_limiter,
    read_bounded_audio_upload,
    require_owner_id,
    sanitize_client_error,
)
from backend.voice import VoiceServiceError, synthesize_speech, transcribe_audio

logger = logging.getLogger("bhashaops.api")

app = FastAPI(title="BhashaOps API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_safe_cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-User-Id"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled error on %s %s: %s", request.method, request.url.path, type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please try again."},
    )


# LangGraph node name -> pipeline stage latency field
_NODE_STAGE = {"extract": "parse_ms", "execute_tool": "tool_ms", "generate_reply": "reply_ms"}


@app.on_event("startup")
def startup():
    init_db()


def _ms(start: float) -> float:
    return round((time.perf_counter() - start) * 1000, 1)


def _with_session_token(user_dict: dict) -> UserProfileResponse:
    uid = user_dict.get("owner_user_id") or user_dict.get("user_id") or "guest_demo"
    token = issue_session_token(uid, user_dict.get("email", ""))
    return UserProfileResponse(**{**user_dict, "auth_token": token})


def _run_agent(message: str, owner_user_id: str) -> Tuple[dict, dict]:
    """Run the existing LangGraph pipeline scoped to owner_user_id."""
    state: dict = {"user_message": message, "owner_user_id": owner_user_id}
    timings: dict = {}
    t = time.perf_counter()
    try:
        for chunk in bhashaops_graph.stream(
            {"user_message": message, "owner_user_id": owner_user_id},
            stream_mode="updates",
        ):
            for node, update in chunk.items():
                if node in _NODE_STAGE:
                    timings[_NODE_STAGE[node]] = _ms(t)
                if update:
                    state.update(update)
            t = time.perf_counter()
    except Exception as e:
        safe_msg = sanitize_client_error(str(e), "Agent pipeline could not process this request.")
        raise HTTPException(status_code=500, detail=f"Agent pipeline failed: {safe_msg}")
    return state, timings


def _build_response(
    transcript: str,
    detected_language: Optional[str],
    state: dict,
    stages: dict,
    speak: bool,
    total_start: float,
) -> ChatResponse:
    reply = state.get("reply", "")
    audio_b64 = None
    tts_error = None
    if speak:
        t = time.perf_counter()
        audio_b64 = synthesize_speech(reply)
        stages["tts_ms"] = _ms(t)
        if audio_b64 is None:
            tts_error = "Gnani TTS unavailable (rate-limited or failed); text reply only."

    parsed = state.get("extracted_json", {}) or {}
    tool_result = state.get("tool_result", "")
    return ChatResponse(
        transcript=transcript,
        detected_language=detected_language or parsed.get("language"),
        parsed_json=parsed,
        db_action_status=tool_result,
        reply=reply,
        audio_base64=audio_b64,
        tts_error=tts_error,
        stages=StageLatencies(**stages),
        latency_ms=_ms(total_start),
        extracted_json=parsed,
        tool_result=tool_result,
    )


def _decode_jwt_payload(token: str) -> dict:
    """Decode a Google ID token JWT payload using stdlib base64 + json."""
    parts = token.strip().split(".")
    if len(parts) != 3:
        raise HTTPException(status_code=400, detail="Invalid Google credential format")
    payload_b64 = parts[1]
    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    try:
        raw = base64.urlsafe_b64decode(padded.encode("ascii"))
        claims = json.loads(raw.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Could not decode Google credential payload.")

    iss = claims.get("iss")
    if iss and iss not in ("https://accounts.google.com", "accounts.google.com"):
        raise HTTPException(status_code=401, detail="Invalid token issuer")
    exp = claims.get("exp")
    if isinstance(exp, (int, float)) and exp < time.time() - 60:
        raise HTTPException(status_code=401, detail="Google credential has expired")
    return claims


# ---------------- Auth & Dukan Onboarding ----------------

@app.post("/auth/google", response_model=UserProfileResponse)
def auth_google(req: GoogleAuthRequest, request: Request = None):
    """Google / Guest profile login synced with SQLite users table."""
    otp_verify_limiter.check(f"google:{client_ip(request)}")
    if req.credential:
        claims = _decode_jwt_payload(req.credential)
        email = (claims.get("email") or "").strip().lower()
        if not email:
            raise HTTPException(status_code=400, detail="Google token missing email claim")
        name = (claims.get("name") or email.split("@")[0]).strip()
        picture = claims.get("picture")
        user = upsert_auth_user(email, owner_name=name, auth_provider="google", picture=picture, is_verified=True)
        return _with_session_token(user)

    if req.email:
        email = req.email.strip().lower()
        name = (req.name or email.split("@")[0]).strip()
        user = upsert_auth_user(email, owner_name=name, auth_provider="guest", picture=req.picture, is_verified=True)
        return _with_session_token(user)

    raise HTTPException(status_code=400, detail="Provide either 'credential' or 'email' and 'name'")


@app.post("/auth/send-otp", response_model=SendOtpResponse)
def auth_send_otp(req: SendOtpRequest, request: Request = None):
    otp_send_limiter.check(f"send_otp:{client_ip(request)}:{req.email.strip().lower()}")
    try:
        return SendOtpResponse(**send_email_otp(req.email))
    except AuthServiceError as e:
        raise HTTPException(status_code=400, detail=sanitize_client_error(str(e)))


@app.post("/auth/verify-otp", response_model=VerifyOtpResponse)
def auth_verify_otp(req: VerifyOtpRequest, request: Request = None):
    otp_verify_limiter.check(f"verify_otp:{client_ip(request)}:{req.email.strip().lower()}")
    try:
        res = verify_email_otp(req.email, req.otp)
        return VerifyOtpResponse(
            verified=res["verified"],
            shop_registered=res["shop_registered"],
            user=_with_session_token(res["user"]),
        )
    except AuthServiceError as e:
        raise HTTPException(status_code=400, detail=sanitize_client_error(str(e)))


@app.post("/auth/register-shop", response_model=RegisterShopResponse)
def auth_register_shop(
    req: RegisterShopRequest,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
):
    expected_owner: Optional[str] = None
    has_auth_hdr = isinstance(authorization, str) and bool(authorization.strip())
    has_uid_hdr = isinstance(x_user_id, str) and bool(x_user_id.strip())
    if has_auth_hdr or has_uid_hdr:
        expected_owner = require_owner_id(
            x_user_id=x_user_id if has_uid_hdr else None,
            authorization=authorization if has_auth_hdr else None,
        )
    try:
        res = register_shop(
            owner_name=req.owner_name,
            shop_name=req.shop_name,
            shop_type=req.shop_type,
            location=req.location,
            phone=req.phone,
            email=req.email,
            theme_accent=req.theme_accent,
            expected_owner_id=expected_owner,
        )
        return RegisterShopResponse(
            shop_registered=res["shop_registered"],
            user=_with_session_token(res["user"]),
        )
    except AuthServiceError as e:
        status_code = 403 if "another user" in str(e).lower() else 400
        raise HTTPException(status_code=status_code, detail=sanitize_client_error(str(e)))


@app.put("/settings/profile", response_model=RegisterShopResponse)
def update_settings_profile(
    req: RegisterShopRequest,
    owner_id: str = Depends(require_owner_id),
):
    try:
        res = register_shop(
            owner_name=req.owner_name,
            shop_name=req.shop_name,
            shop_type=req.shop_type,
            location=req.location,
            phone=req.phone,
            email=req.email,
            theme_accent=req.theme_accent,
            expected_owner_id=owner_id,
        )
        return RegisterShopResponse(
            shop_registered=res["shop_registered"],
            user=_with_session_token(res["user"]),
        )
    except AuthServiceError as e:
        status_code = 403 if "another user" in str(e).lower() else 400
        raise HTTPException(status_code=status_code, detail=sanitize_client_error(str(e)))


@app.put("/auth/theme")
def auth_update_theme(
    req: UpdateThemeRequest,
    owner_id: str = Depends(require_owner_id),
):
    updated = update_user_theme(owner_id, req.theme_accent)
    return {"ok": True, "user": updated}


# ---------------- Dashboard, Regular Customers & Available Saman ----------------

@app.get("/dashboard/summary")
def dashboard_summary(owner_id: str = Depends(require_owner_id)):
    return get_dashboard_summary(owner_id)


@app.get("/customers")
def list_customers(owner_id: str = Depends(require_owner_id)):
    return {"customers": get_all_customers(owner_id)}


@app.post("/customers", response_model=CustomerResponse)
def add_customer(req: CustomerCreateRequest, owner_id: str = Depends(require_owner_id)):
    if not req.name.strip():
        raise HTTPException(status_code=400, detail="Customer name is required")
    created = create_customer(
        name=req.name,
        phone=req.phone,
        default_address=req.default_address,
        pending_udhaar=req.pending_udhaar,
        notes=req.notes,
        owner_user_id=owner_id,
    )
    return CustomerResponse(**created)


@app.delete("/customers/{customer_id}")
def remove_customer(customer_id: int, owner_id: str = Depends(require_owner_id)):
    ok = delete_customer(customer_id, owner_user_id=owner_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Customer not found in your workspace")
    return {"deleted": True, "id": customer_id}


@app.get("/products")
def list_products(owner_id: str = Depends(require_owner_id)):
    return {"products": get_all_products(owner_id)}


@app.post("/products", response_model=ProductResponse)
def add_product(req: ProductCreateRequest, owner_id: str = Depends(require_owner_id)):
    if not req.name.strip():
        raise HTTPException(status_code=400, detail="Product name is required")
    created = create_product(
        owner_user_id=owner_id,
        name=req.name,
        aliases=req.aliases,
        unit=req.unit,
        price_inr=req.price_inr,
        stock_qty=req.stock_qty,
        is_available=req.is_available,
    )
    return ProductResponse(**created)


@app.patch("/products/{product_id}", response_model=ProductResponse)
def patch_product(
    product_id: int,
    req: ProductUpdateRequest,
    owner_id: str = Depends(require_owner_id),
):
    updated = update_product(
        product_id=product_id,
        owner_user_id=owner_id,
        name=req.name,
        aliases=req.aliases,
        unit=req.unit,
        price_inr=req.price_inr,
        stock_qty=req.stock_qty,
        is_available=req.is_available,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Product not found in your catalog")
    return ProductResponse(**updated)


@app.delete("/products/{product_id}")
def remove_product(product_id: int, owner_id: str = Depends(require_owner_id)):
    ok = delete_product(product_id, owner_user_id=owner_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Product not found in your catalog")
    return {"deleted": True, "id": product_id}


# ---------------- Health, Orders & Chat ----------------

@app.get("/")
def root():
    return {"service": "BhashaOps API", "status": "ok"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/orders")
def list_orders(owner_id: str = Depends(require_owner_id)):
    """All orders belonging to the authenticated shop user, newest/updated first."""
    return {"orders": get_all_orders(owner_id)}


@app.post("/chat", response_model=ChatResponse)
def chat(
    req: ChatRequest,
    request: Request = None,
    owner_id: str = Depends(require_owner_id),
):
    chat_rate_limiter.check(f"chat:{client_ip(request)}:{owner_id}")
    start = time.perf_counter()
    message = req.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Message is empty")
    state, stages = _run_agent(message, owner_id)
    return _build_response(message, None, state, stages, req.speak, start)


@app.post("/voice-chat", response_model=ChatResponse)
def voice_chat(
    audio: UploadFile = File(...),
    speak: bool = True,
    request: Request = None,
    owner_id: str = Depends(require_owner_id),
):
    chat_rate_limiter.check(f"voice:{client_ip(request)}:{owner_id}")
    start = time.perf_counter()
    audio_bytes = read_bounded_audio_upload(audio)

    t = time.perf_counter()
    try:
        stt = transcribe_audio(
            audio_bytes,
            filename=audio.filename or "speech.wav",
            content_type=audio.content_type or "audio/wav",
        )
    except VoiceServiceError as e:
        raise HTTPException(status_code=502, detail=sanitize_client_error(str(e), "Speech transcription failed."))
    stt_ms = _ms(t)

    state, stages = _run_agent(stt["transcript"], owner_id)
    stages["stt_ms"] = stt_ms
    return _build_response(stt["transcript"], stt["detected_language"], state, stages, speak, start)
