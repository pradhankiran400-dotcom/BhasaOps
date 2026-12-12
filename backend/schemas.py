from typing import Any, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

ALLOWED_ACCENTS = {"emerald", "blue", "violet", "amber", "rose"}


class OrderItem(BaseModel):
    name: str = Field(..., max_length=120)
    qty: str = Field(default="1", max_length=40)

    @field_validator("name", mode="before")
    @classmethod
    def coerce_name(cls, v: Any) -> str:
        return str(v).strip()[:120] if v is not None else ""

    @field_validator("qty", mode="before")
    @classmethod
    def coerce_qty(cls, v: Any) -> str:
        if v is None:
            return "1"
        if isinstance(v, bool):
            return str(v)
        if isinstance(v, int):
            return str(v)
        if isinstance(v, float):
            return str(int(v)) if v.is_integer() else str(v)
        s = str(v).strip()[:40]
        return s if s else "1"


class ExtractedAction(BaseModel):
    intent: Literal["check_order", "cancel_order", "create_order", "initiate_refund", "unknown"]
    order_id: Optional[str] = None
    customer_name: Optional[str] = None
    recent_only: Optional[bool] = False
    items: List[OrderItem] = []
    language: Literal["odia_mixed", "hinglish", "hindi", "english"] = "hinglish"

    @field_validator("order_id", mode="before")
    @classmethod
    def coerce_order_id(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        if isinstance(v, float) and v.is_integer():
            v = int(v)
        s = str(v).strip().lstrip("#").strip()[:32]
        return s or None

    @field_validator("customer_name", mode="before")
    @classmethod
    def coerce_customer_name(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        s = str(v).strip()[:120]
        return s or None

    @field_validator("recent_only", mode="before")
    @classmethod
    def coerce_recent_only(cls, v: Any) -> bool:
        if isinstance(v, bool):
            return v
        if isinstance(v, str):
            return v.strip().lower() in ("true", "1", "yes")
        return bool(v)

    @field_validator("items", mode="before")
    @classmethod
    def coerce_items(cls, v: Any) -> Any:
        return [] if v is None else v


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    speak: bool = False


class StageLatencies(BaseModel):
    stt_ms: Optional[float] = None
    parse_ms: Optional[float] = None
    tool_ms: Optional[float] = None
    reply_ms: Optional[float] = None
    tts_ms: Optional[float] = None


class ChatResponse(BaseModel):
    transcript: str
    detected_language: Optional[str] = None
    parsed_json: dict
    db_action_status: str
    reply: str
    audio_base64: Optional[str] = None
    tts_error: Optional[str] = None
    stages: StageLatencies = StageLatencies()
    latency_ms: float
    # Legacy aliases kept for the Streamlit frontend backup
    extracted_json: dict
    tool_result: str


class GoogleAuthRequest(BaseModel):
    credential: Optional[str] = Field(default=None, max_length=4096)
    email: Optional[str] = Field(default=None, max_length=160)
    name: Optional[str] = Field(default=None, max_length=120)
    picture: Optional[str] = Field(default=None, max_length=1024)


class UserProfileResponse(BaseModel):
    id: Optional[int] = None
    user_id: str = "guest_demo"
    owner_user_id: str = "guest_demo"
    name: str
    owner_name: str = ""
    email: str
    phone: str = ""
    shop_name: str = ""
    shop_type: str = ""
    location: str = ""
    picture: Optional[str] = None
    auth_mode: Literal["google", "guest", "otp"] = "google"
    auth_provider: str = "google"
    is_verified: bool = False
    shop_registered: bool = False
    theme_accent: str = "emerald"
    auth_token: Optional[str] = None


class SendOtpRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=160)


class SendOtpResponse(BaseModel):
    sent: bool
    dev_mode: bool = False
    dev_otp: Optional[str] = None
    email: str
    expires_in_seconds: int = 300
    message: str


class VerifyOtpRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=160)
    otp: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")


class VerifyOtpResponse(BaseModel):
    verified: bool
    shop_registered: bool
    user: UserProfileResponse


class RegisterShopRequest(BaseModel):
    owner_name: str = Field(..., min_length=1, max_length=120)
    shop_name: str = Field(..., min_length=1, max_length=140)
    shop_type: str = Field(default="Kirana & General Store", max_length=80)
    location: str = Field(default="", max_length=160)
    phone: str = Field(default="", max_length=30)
    email: str = Field(..., min_length=5, max_length=160)
    theme_accent: Optional[str] = Field(default=None, max_length=20)

    @field_validator("theme_accent")
    @classmethod
    def check_accent(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = v.strip().lower()
        return clean if clean in ALLOWED_ACCENTS else "emerald"


class RegisterShopResponse(BaseModel):
    shop_registered: bool
    user: UserProfileResponse


class UpdateThemeRequest(BaseModel):
    email: Optional[str] = Field(default=None, max_length=160)
    theme_accent: str = Field(..., min_length=2, max_length=20)

    @field_validator("theme_accent")
    @classmethod
    def validate_accent(cls, v: str) -> str:
        clean = v.strip().lower()
        if clean not in ALLOWED_ACCENTS:
            raise ValueError(f"theme_accent must be one of {sorted(ALLOWED_ACCENTS)}")
        return clean


class CustomerCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: str = Field(default="", max_length=30)
    default_address: str = Field(default="", max_length=240)
    pending_udhaar: float = Field(default=0.0, ge=0.0, le=10_000_000.0)
    notes: str = Field(default="", max_length=300)


class CustomerResponse(BaseModel):
    id: int
    owner_user_id: str = "guest_demo"
    name: str
    phone: str
    default_address: str
    pending_udhaar: float
    notes: str
    updated_at: str


class ProductCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    aliases: str = Field(default="", max_length=260)
    unit: str = Field(default="kg", min_length=1, max_length=30)
    price_inr: float = Field(default=0.0, ge=0.0, le=1_000_000.0)
    stock_qty: float = Field(default=0.0, ge=0.0, le=1_000_000.0)
    is_available: bool = True


class ProductUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    aliases: Optional[str] = Field(default=None, max_length=260)
    unit: Optional[str] = Field(default=None, min_length=1, max_length=30)
    price_inr: Optional[float] = Field(default=None, ge=0.0, le=1_000_000.0)
    stock_qty: Optional[float] = Field(default=None, ge=0.0, le=1_000_000.0)
    is_available: Optional[bool] = None


class ProductResponse(BaseModel):
    id: int
    owner_user_id: str
    name: str
    aliases: str
    unit: str
    price_inr: float
    stock_qty: float
    is_available: bool
    updated_at: str
