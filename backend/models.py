import uuid
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, EmailStr, field_validator


def utc_now_str() -> str:
    return datetime.now(timezone.utc).isoformat()


def trial_end_str(days: int = 30) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


# ─── Auth Models ─────────────────────────────────────────────────────────────

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    role: str  # crew, contractor
    name: str
    phone: Optional[str] = None
    referral_code_used: Optional[str] = None
    company_name: Optional[str] = None
    service_ids: List[str] = Field(default_factory=list, max_length=50)
    primary_service_id: Optional[str] = None
    agreed_to_terms: bool = False


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Dict


# ─── User Models ─────────────────────────────────────────────────────────────

class Certification(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    issuer: Optional[str] = Field(None, max_length=120)
    number: Optional[str] = Field(None, max_length=60)
    expires: Optional[str] = Field(None, max_length=20)


class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    display_name_mode: Optional[str] = Field(None, pattern="^(real_name|username)$")
    username: Optional[str] = Field(None, min_length=3, max_length=24, pattern="^[A-Za-z0-9_]+$")
    phone: Optional[str] = None
    bio: Optional[str] = None
    trade: Optional[str] = None  # Legacy compatibility projection; service_ids is authoritative.
    skills: Optional[List[str]] = None  # Legacy compatibility projection; derived from service_ids.
    service_ids: Optional[List[str]] = Field(None, max_length=50)
    primary_service_id: Optional[str] = None
    availability: Optional[bool] = None
    location: Optional[Dict] = None
    company_name: Optional[str] = None
    hide_location: Optional[bool] = None
    transportation: Optional[str] = None
    address: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    city: Optional[str] = None
    state: Optional[str] = None
    portfolio: Optional[List[str]] = None
    certifications: Optional[List[Certification]] = Field(None, max_length=20)
    website: Optional[str] = Field(None, max_length=250)
    years_in_business: Optional[int] = Field(None, ge=0, le=100)
    employee_count: Optional[int] = Field(None, ge=1, le=10000)
    pricing_info: Optional[str] = Field(None, max_length=1000)
    service_qa: Optional[str] = Field(None, max_length=3000)

    @field_validator("username", mode="before")
    @classmethod
    def blank_optional_username_is_none(cls, value):
        # Profile forms may submit an empty optional username while changing
        # unrelated fields. Treat it as omitted rather than rejecting the update.
        return None if isinstance(value, str) and not value.strip() else value


class LocationUpdate(BaseModel):
    lat: float
    lng: float
    city: Optional[str] = None


# ─── Job Models ──────────────────────────────────────────────────────────────

class JobCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=120)
    description: str = Field(..., min_length=10, max_length=4000)
    task_type: str = Field("short_shift", pattern="^(one_time_task|short_shift|temporary_crew_assistance)$")
    trade: Optional[str] = Field(None, max_length=60)  # Legacy compatibility for existing clients.
    service_id: Optional[str] = Field(None, min_length=1, max_length=80)
    crew_needed: int = Field(..., ge=1, le=50)
    start_time: str
    end_time: Optional[str] = None
    pay_rate: float = Field(..., gt=0, le=1000)
    address: str = Field(..., min_length=3, max_length=300)
    is_emergency: bool = False
    lat: Optional[float] = None
    lng: Optional[float] = None
    city: Optional[str] = None
    state: Optional[str] = None
    images: Optional[List[str]] = None


class JobUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=3, max_length=120)
    description: Optional[str] = Field(None, min_length=10, max_length=4000)
    task_type: Optional[str] = Field(None, pattern="^(one_time_task|short_shift|temporary_crew_assistance)$")
    trade: Optional[str] = Field(None, min_length=1, max_length=60)
    crew_needed: Optional[int] = Field(None, ge=1, le=50)
    start_time: Optional[str] = Field(None, min_length=1, max_length=80)
    end_time: Optional[str] = Field(None, min_length=1, max_length=80)
    pay_rate: Optional[float] = Field(None, gt=0, le=1000)
    is_emergency: Optional[bool] = None
    status: Optional[str] = None


# ─── Rating Models ───────────────────────────────────────────────────────────

class RatingCreate(BaseModel):
    rated_id: str
    job_id: str
    stars: int = Field(..., ge=1, le=5)
    review: Optional[str] = None


# ─── Payment Models ──────────────────────────────────────────────────────────

class CheckoutRequest(BaseModel):
    plan: str  # daily, weekly, monthly
    payment_method: str  # stripe, paypal
    origin_url: str
    coupon_code: Optional[str] = None


class CouponCreate(BaseModel):
    code: str
    discount_percent: float  # 0-100
    usage_limit: int = 100
    expires_at: Optional[str] = None
    plan_restriction: Optional[str] = None  # None = all plans


class PayPalCaptureRequest(BaseModel):
    order_id: str
    plan: str
    user_id: str


# ─── Admin Models ────────────────────────────────────────────────────────────

class AdminUserUpdate(BaseModel):
    is_active: Optional[bool] = None
    is_verified: Optional[bool] = None
    role: Optional[str] = None
    points: Optional[int] = None
    subscription_status: Optional[str] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    trade: Optional[str] = None


class TermsUpdate(BaseModel):
    content: str


class CMSUpdate(BaseModel):
    content: str
    title: Optional[str] = None
    published: Optional[bool] = True


class SettingsUpdate(BaseModel):
    profile_boost_price_cents: Optional[int] = Field(None, ge=100, le=50000)
    profile_boost_duration_days: Optional[int] = Field(None, ge=1, le=30)
    daily_price: Optional[float] = None
    weekly_price: Optional[float] = None
    monthly_price: Optional[float] = None
    trial_days: Optional[int] = None
    job_visibility_hours: Optional[int] = None
    site_name: Optional[str] = None
    site_tagline: Optional[str] = None
    emergency_job_price: Optional[float] = None
    login_message: Optional[str] = None
    footer_text: Optional[str] = None


# ─── Messaging Models ─────────────────────────────────────────────────────────

class MessageCreate(BaseModel):
    recipient_id: str
    subject: str
    body: str


class MessageReply(BaseModel):
    body: str


# ─── Canonical Service Catalog Models ─────────────────────────────────────────

class ServiceCatalogCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    description: str = Field("", max_length=1200)
    category: str = Field("General Services", min_length=2, max_length=80)
    icon: str = Field("🛠️", max_length=50)
    icon_image_url: Optional[str] = Field(None, max_length=500)
    slug: Optional[str] = Field(None, max_length=100)
    aliases: List[str] = Field(default_factory=list, max_length=50)
    application_fee_cents: int = Field(250, ge=1, le=100000)
    job_request_fee_cents: int = Field(750, ge=1, le=100000)
    is_active: bool = True
    sort_order: int = Field(100, ge=0, le=100000)


class ServiceCatalogUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    description: Optional[str] = Field(None, max_length=1200)
    category: Optional[str] = Field(None, min_length=2, max_length=80)
    icon: Optional[str] = Field(None, max_length=50)
    icon_image_url: Optional[str] = Field(None, max_length=500)
    slug: Optional[str] = Field(None, max_length=100)
    aliases: Optional[List[str]] = Field(None, max_length=50)
    application_fee_cents: Optional[int] = Field(None, ge=1, le=100000)
    job_request_fee_cents: Optional[int] = Field(None, ge=1, le=100000)
    is_active: Optional[bool] = None
    sort_order: Optional[int] = Field(None, ge=0, le=100000)


# ─── Bulk Email ──────────────────────────────────────────────────────────────

class BulkEmailRequest(BaseModel):
    subject: str
    body: str
    target: str  # "all", "crew", "contractor"


# ─── Referral / Points ───────────────────────────────────────────────────────

class RedeemPoints(BaseModel):
    points: int


# ─── Forgot Password ─────────────────────────────────────────────────────────

class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


# ─── Activity Log ─────────────────────────────────────────────────────────────

class ActivityLogEntry(BaseModel):
    admin_id: str
    admin_name: str
    action: str
    target_type: Optional[str] = None
    target_id: Optional[str] = None
    details: Optional[str] = None
    ip_address: Optional[str] = None
    timestamp: str = Field(default_factory=utc_now_str)
