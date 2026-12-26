import uuid
import random
import string
import secrets
import time
import httpx
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, HTTPException, Request, Response, Depends
from database import db
from models import UserCreate, UserLogin, ForgotPasswordRequest, ResetPasswordRequest
from auth import (
    hash_password, verify_password, user_to_response, issue_session, clear_session,
    validate_password_strength, hash_secret, decode_token, revoke_token, bump_token_version,
    extract_token, bearer_scheme, get_current_user, limiter, log_security_event,
)
from utils.email_utils import send_welcome_email, send_password_reset_email
from utils.service_catalog import ensure_service_catalog
import os
import logging
from pymongo.errors import DuplicateKeyError

router = APIRouter()
logger = logging.getLogger(__name__)

PUBLIC_ROLES = ("crew", "contractor")
PRIVILEGED_ROLES = ("admin", "super_admin")
MAX_FAILED_LOGINS = 10
FAILED_WINDOW_SECONDS = 15 * 60
LOCKOUT_SECONDS = 15 * 60
RESET_TOKEN_TTL = timedelta(hours=1)
OAUTH_SESSION_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"

FACEBOOK_APP_ID = os.environ.get("FACEBOOK_APP_ID", "").strip()
FACEBOOK_APP_SECRET = os.environ.get("FACEBOOK_APP_SECRET", "").strip()
FACEBOOK_GRAPH_API_VERSION = os.environ.get("FACEBOOK_GRAPH_API_VERSION", "v27.0").strip()


async def fetch_facebook_profile(access_token: str, request: Request) -> dict:
    """Validate a browser access token against this app before trusting Facebook identity data."""
    if not FACEBOOK_APP_ID or not FACEBOOK_APP_SECRET:
        raise HTTPException(status_code=503, detail="Facebook sign-in is not configured")
    if not isinstance(access_token, str) or not 20 <= len(access_token) <= 4096:
        raise HTTPException(status_code=400, detail="A valid Facebook access token is required")
    if not FACEBOOK_GRAPH_API_VERSION.startswith("v") or not FACEBOOK_GRAPH_API_VERSION[1:].replace(".", "").isdigit():
        raise HTTPException(status_code=503, detail="Facebook sign-in configuration is invalid")

    base_url = f"https://graph.facebook.com/{FACEBOOK_GRAPH_API_VERSION}"
    app_access_token = f"{FACEBOOK_APP_ID}|{FACEBOOK_APP_SECRET}"
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            debug_response = await client.get(
                f"{base_url}/debug_token",
                params={"input_token": access_token, "access_token": app_access_token},
            )
            if debug_response.status_code != 200:
                log_security_event("facebook_token_rejected", request, upstream_status=debug_response.status_code)
                raise HTTPException(status_code=401, detail="Facebook sign-in failed. Please try again.")
            debug_payload = debug_response.json()
            token_data = debug_payload.get("data") if isinstance(debug_payload, dict) else None
            if not isinstance(token_data, dict):
                raise HTTPException(status_code=401, detail="Facebook sign-in failed. Please try again.")
            try:
                now_epoch = int(time.time())
                expires_at = int(token_data.get("expires_at") or 0)
                data_access_expires_at = int(token_data.get("data_access_expires_at") or 0)
            except (TypeError, ValueError):
                expires_at = -1
                data_access_expires_at = -1
                now_epoch = int(time.time())
            if (
                token_data.get("is_valid") is not True
                or str(token_data.get("app_id") or "") != FACEBOOK_APP_ID
                or token_data.get("type") != "USER"
                or not token_data.get("user_id")
                or expires_at < 0
                or data_access_expires_at < 0
                or (expires_at and expires_at <= now_epoch)
                or (data_access_expires_at and data_access_expires_at <= now_epoch)
            ):
                log_security_event("facebook_token_rejected", request, reason="invalid_or_wrong_app")
                raise HTTPException(status_code=401, detail="Facebook sign-in token is invalid or expired.")

            profile_response = await client.get(
                f"{base_url}/me",
                params={
                    "fields": "id,name,email,picture.type(large)",
                    "access_token": access_token,
                },
            )
            if profile_response.status_code != 200:
                log_security_event("facebook_profile_rejected", request, upstream_status=profile_response.status_code)
                raise HTTPException(status_code=401, detail="Facebook could not verify this profile.")
            profile = profile_response.json()
    except HTTPException:
        raise
    except httpx.RequestError as exc:
        logger.warning("Facebook token verification unavailable: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Facebook sign-in is temporarily unavailable. Try again.")
    except (ValueError, TypeError):
        raise HTTPException(status_code=401, detail="Facebook sign-in failed. Please try again.")

    if not isinstance(profile, dict):
        raise HTTPException(status_code=401, detail="Facebook sign-in failed. Please try again.")
    facebook_user_id = str(profile.get("id") or "")
    if not facebook_user_id or facebook_user_id != str(token_data.get("user_id")):
        log_security_event("facebook_profile_rejected", request, reason="subject_mismatch")
        raise HTTPException(status_code=401, detail="Facebook sign-in could not verify the account.")
    email = profile.get("email")
    if not isinstance(email, str) or "@" not in email:
        raise HTTPException(
            status_code=400,
            detail="Facebook did not share an email address. Allow the email permission or sign up with email.",
        )
    picture = ((profile.get("picture") or {}).get("data") or {}).get("url")
    return {
        "facebook_user_id": facebook_user_id,
        "email": email.strip().lower(),
        "name": str(profile.get("name") or email.split("@")[0])[:120],
        "picture": picture if isinstance(picture, str) and picture.startswith("https://") else None,
    }


def _facebook_public_user(user: dict, request: Request) -> dict:
    if user.get("role") not in PUBLIC_ROLES:
        log_security_event("facebook_privileged_blocked", request, user=user.get("id"))
        raise HTTPException(status_code=403, detail="Admin accounts must sign in with their administrator credentials")
    if not user.get("is_active", True):
        log_security_event("login_suspended", request, user=user.get("id"), provider="facebook")
        raise HTTPException(status_code=403, detail="Account suspended. Contact support.")
    return user


@router.post("/facebook/callback")
@limiter.limit("10/minute")
async def facebook_oauth_callback(request: Request, response: Response):
    try:
        body = await request.json()
    except ValueError:
        body = None
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Facebook sign-in details are required")

    profile = await fetch_facebook_profile(body.get("access_token"), request)
    facebook_user_id = profile["facebook_user_id"]
    user = await db.users.find_one({"facebook_user_id": facebook_user_id}, {"_id": 0})
    if user:
        user = _facebook_public_user(user, request)
        if profile.get("picture") and not (user.get("profile_photo") or user.get("logo")):
            await db.users.update_one(
                {"id": user["id"]}, {"$set": {"profile_photo": profile["picture"]}}
            )
            user["profile_photo"] = profile["picture"]
        if user.get("role") in PUBLIC_ROLES and not user.get("service_ids"):
            await db.users.update_one(
                {"id": user["id"]}, {"$set": {"service_selection_required": True}}
            )
            user["service_selection_required"] = True
        log_security_event("login_success", request, user=user["id"], role=user["role"], provider="facebook")
        token = issue_session(response, user)
        return session_body(token, user)

    # Never silently merge identities just because two providers report the same email.
    existing_email = await db.users.find_one({"email": profile["email"]}, {"_id": 0, "id": 1})
    if existing_email:
        raise HTTPException(
            status_code=409,
            detail="An account already uses this email. Sign in with that account first, then connect Facebook from App Settings.",
        )

    if body.get("mode") != "register":
        raise HTTPException(
            status_code=404,
            detail="No DayLaborCrew account is connected to this Facebook profile. Choose Sign Up to create one.",
        )
    role = body.get("role")
    if role not in PUBLIC_ROLES:
        raise HTTPException(status_code=400, detail="Choose a worker or client account type.")
    if body.get("agreed_to_terms") is not True:
        raise HTTPException(status_code=400, detail="You must agree to the Terms and Conditions to register.")
    requested_service_ids = body.get("service_ids")
    if not isinstance(requested_service_ids, list) or not requested_service_ids or len(requested_service_ids) > 50:
        raise HTTPException(status_code=400, detail="Choose at least one service from the Service Catalog.")
    if any(not isinstance(service_id, str) for service_id in requested_service_ids):
        raise HTTPException(status_code=400, detail="Invalid Service Catalog selection.")

    await ensure_service_catalog()
    requested_service_ids = list(dict.fromkeys(requested_service_ids))
    service_docs = await db.service_catalog.find(
        {"id": {"$in": requested_service_ids}, "is_active": True}, {"_id": 0}
    ).to_list(100)
    services_by_id = {item["id"]: item for item in service_docs}
    if len(services_by_id) != len(requested_service_ids):
        raise HTTPException(status_code=400, detail="One or more selected services are unavailable. Refresh the Service Catalog and try again.")
    selected_services = [services_by_id[service_id] for service_id in requested_service_ids]
    primary_service_id = body.get("primary_service_id")
    if primary_service_id not in requested_service_ids:
        primary_service_id = requested_service_ids[0]
    primary_service_name = services_by_id[primary_service_id]["name"]

    trial_days = int(os.environ.get("TRIAL_DAYS", 30))
    if role == "contractor":
        trial_days = int(os.environ.get("CONTRACTOR_TRIAL_DAYS", 14))
    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    user = {
        "id": str(uuid.uuid4()),
        "email": profile["email"],
        "password_hash": None,
        "role": role,
        "name": profile["name"],
        "phone": str(body.get("phone") or "")[:40] or None,
        "is_active": True,
        "is_verified": False,
        "agreed_to_terms": True,
        "created_at": now,
        "trial_start_date": now,
        "trial_end_date": trial_end(trial_days),
        "trial_type": role,
        "subscription_status": "trial",
        "subscription_plan": None,
        "subscription_end": None,
        "points": 50,
        "referral_code": await unique_referral_code(),
        "referred_by": None,
        "bio": "",
        "trade": primary_service_name,
        "skills": [item["name"] for item in selected_services],
        "service_ids": requested_service_ids,
        "primary_service_id": primary_service_id,
        "service_selection_required": False,
        "profile_photo": profile.get("picture"),
        "availability": True,
        "transportation": None,
        "location": None,
        "rating": 0.0,
        "rating_count": 0,
        "jobs_completed": 0,
        "company_name": str(body.get("company_name") or "")[:120] if role == "contractor" else "",
        "logo": None,
        "hide_location": False,
        "favorite_crew": [],
        "auth_provider": "facebook",
        "facebook_user_id": facebook_user_id,
        "token_version": 0,
    }

    referral_code = str(body.get("referral_code_used") or "").strip().upper()
    referrer = None
    if referral_code:
        referrer = await db.users.find_one({"referral_code": referral_code, "is_active": True})
        if referrer and referrer.get("email") != user["email"]:
            user["referred_by"] = referrer["id"]
        else:
            referrer = None

    try:
        await db.users.insert_one(user)
    except DuplicateKeyError:
        existing_identity = await db.users.find_one({"facebook_user_id": facebook_user_id}, {"_id": 0})
        if not existing_identity:
            raise HTTPException(
                status_code=409,
                detail="An account already uses this email. Sign in with that account first, then connect Facebook from App Settings.",
            )
        user = _facebook_public_user(existing_identity, request)
    else:
        if referrer:
            await db.users.update_one({"id": referrer["id"]}, {"$inc": {"points": 100}})
            await db.referrals.insert_one({
                "id": str(uuid.uuid4()), "referrer_id": referrer["id"],
                "referred_id": user["id"], "points_awarded": 100, "created_at": now,
            })
        log_security_event("register", request, user=user["id"], role=user["role"], provider="facebook")
        try:
            await send_welcome_email(user["name"], user["email"], role)
        except Exception:
            logger.exception("Facebook signup welcome email failed")

    log_security_event("login_success", request, user=user["id"], role=user["role"], provider="facebook")
    token = issue_session(response, user)
    return session_body(token, user)


@router.post("/facebook/link")
@limiter.limit("10/minute")
async def facebook_link(request: Request, current_user: dict = Depends(get_current_user)):
    if current_user.get("role") not in PUBLIC_ROLES:
        raise HTTPException(status_code=403, detail="Only worker and client accounts can connect Facebook.")
    try:
        body = await request.json()
    except ValueError:
        body = None
    profile = await fetch_facebook_profile((body or {}).get("access_token") if isinstance(body, dict) else None, request)
    if profile["email"].lower() != str(current_user.get("email") or "").lower():
        raise HTTPException(status_code=409, detail="The Facebook email must match the email on your DayLaborCrew account.")
    owner = await db.users.find_one(
        {"facebook_user_id": profile["facebook_user_id"]}, {"_id": 0, "id": 1}
    )
    if owner and owner["id"] != current_user["id"]:
        raise HTTPException(status_code=409, detail="This Facebook account is already connected to another DayLaborCrew account.")
    try:
        await db.users.update_one(
            {"id": current_user["id"]},
            {"$set": {"facebook_user_id": profile["facebook_user_id"]}},
        )
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="This Facebook account is already connected to another DayLaborCrew account.")
    log_security_event("oauth_link", request, user=current_user["id"], provider="facebook")
    return {"connected": True}


@router.get("/identities")
async def get_auth_identity_status(current_user: dict = Depends(get_current_user)):
    return {"facebook_connected": bool(current_user.get("facebook_user_id"))}


def generate_referral_code(length: int = 8) -> str:
    return ''.join(random.choices(string.ascii_uppercase + string.digits, k=length))


def trial_end(days: int = 30) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def session_body(token: str, user: dict) -> dict:
    return {"access_token": token, "token_type": "bearer", "user": user_to_response(user)}


async def unique_referral_code() -> str:
    code = generate_referral_code()
    while await db.users.find_one({"referral_code": code}):
        code = generate_referral_code()
    return code


# ─── Login lockout (per account, independent of IP) ─────────────────────────

async def ensure_not_locked(email: str, request: Request):
    doc = await db.login_attempts.find_one({"email": email})
    if doc and doc.get("locked_until", 0) > time.time():
        log_security_event("login_locked", request, email=email)
        raise HTTPException(status_code=429, detail="Too many failed attempts. Try again later.")


async def record_failed_login(email: str):
    now = time.time()
    doc = await db.login_attempts.find_one({"email": email})
    if not doc or doc.get("first_at", 0) < now - FAILED_WINDOW_SECONDS:
        await db.login_attempts.update_one(
            {"email": email}, {"$set": {"count": 1, "first_at": now, "locked_until": 0}}, upsert=True
        )
        return
    count = doc.get("count", 0) + 1
    update = {"count": count}
    if count >= MAX_FAILED_LOGINS:
        update["locked_until"] = now + LOCKOUT_SECONDS
    await db.login_attempts.update_one({"email": email}, {"$set": update})


@router.post("/register", status_code=201)
@limiter.limit("5/minute")
async def register(data: UserCreate, request: Request, response: Response):
    if data.role not in PUBLIC_ROLES:
        log_security_event("register_role_rejected", request, role=data.role)
        raise HTTPException(status_code=400, detail="Role must be crew or contractor")
    pw_error = validate_password_strength(data.password)
    if pw_error:
        raise HTTPException(status_code=400, detail=pw_error)
    email = data.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Email already registered")

    await ensure_service_catalog()
    requested_service_ids = list(dict.fromkeys(data.service_ids or []))
    if not requested_service_ids:
        raise HTTPException(status_code=400, detail="Choose at least one service from the Service Catalog")
    selected_services = []
    if requested_service_ids:
        service_docs = await db.service_catalog.find(
            {"id": {"$in": requested_service_ids}, "is_active": True}, {"_id": 0}
        ).to_list(100)
        services_by_id = {item["id"]: item for item in service_docs}
        if len(services_by_id) != len(requested_service_ids):
            raise HTTPException(status_code=400, detail="One or more selected services are unavailable. Refresh the Service Catalog and try again.")
        selected_services = [services_by_id[sid] for sid in requested_service_ids]
    selected_ids = [item["id"] for item in selected_services]
    primary_service_id = data.primary_service_id if data.primary_service_id in selected_ids else (selected_ids[0] if selected_ids else None)
    selected_names = [item["name"] for item in selected_services]
    primary_service_name = next((item["name"] for item in selected_services if item["id"] == primary_service_id), "")

    trial_days = int(os.environ.get("TRIAL_DAYS", 30))
    if data.role == "contractor":
        trial_days = int(os.environ.get("CONTRACTOR_TRIAL_DAYS", 14))
    now = datetime.now(timezone.utc).isoformat()

    user_doc = {
        "id": str(uuid.uuid4()),
        "email": email,
        "password_hash": hash_password(data.password),
        "role": data.role,
        "name": data.name,
        "phone": data.phone,
        "is_active": True,
        "is_verified": False,
        "agreed_to_terms": data.agreed_to_terms,
        "created_at": now,
        "trial_start_date": now,
        "trial_end_date": trial_end(trial_days),
        "trial_type": data.role,
        "subscription_status": "trial",
        "subscription_plan": None,
        "subscription_end": None,
        "points": 50,
        "referral_code": await unique_referral_code(),
        "referred_by": None,
        "bio": "",
        "trade": primary_service_name,
        "skills": selected_names,
        "service_ids": selected_ids,
        "primary_service_id": primary_service_id,
        "profile_photo": None,
        "availability": True,
        "transportation": None,
        "location": None,
        "rating": 0.0,
        "rating_count": 0,
        "jobs_completed": 0,
        "company_name": data.company_name or "",
        "logo": None,
        "hide_location": False,
        "favorite_crew": [],
        "auth_provider": "email",
        "token_version": 0,
    }

    referral_code = (data.referral_code_used or "").strip().upper()
    if referral_code:
        referrer = await db.users.find_one({"referral_code": referral_code, "is_active": True})
        if referrer and referrer.get("email") != user_doc["email"]:
            user_doc["referred_by"] = referrer["id"]
            await db.users.update_one({"id": referrer["id"]}, {"$inc": {"points": 100}})
            await db.referrals.insert_one({
                "id": str(uuid.uuid4()),
                "referrer_id": referrer["id"],
                "referred_id": user_doc["id"],
                "points_awarded": 100,
                "created_at": now
            })

    await db.users.insert_one(user_doc)
    log_security_event("register", request, user=user_doc["id"], role=user_doc["role"])
    token = issue_session(response, user_doc)
    await send_welcome_email(data.name, email, data.role)
    return session_body(token, user_doc)


@router.post("/login")
@limiter.limit("20/minute")
async def login(data: UserLogin, request: Request, response: Response):
    email = data.email.lower()
    await ensure_not_locked(email, request)
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user or not verify_password(data.password, user.get("password_hash")):
        await record_failed_login(email)
        log_security_event("login_failed", request, email=email)
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not user.get("is_active", True):
        log_security_event("login_suspended", request, user=user["id"])
        raise HTTPException(status_code=403, detail="Account suspended. Contact support.")

    await db.login_attempts.delete_one({"email": email})
    log_security_event("login_success", request, user=user["id"], role=user["role"])
    token = issue_session(response, user)
    return session_body(token, user)


@router.post("/logout")
async def logout(request: Request, response: Response, credentials=Depends(bearer_scheme)):
    token, _ = extract_token(request, credentials)
    payload = decode_token(token) if token else None
    if payload:
        await revoke_token(payload)
        log_security_event("logout", request, user=payload["sub"])
    clear_session(response)
    return {"message": "Logged out"}


@router.post("/logout-all")
async def logout_all(request: Request, response: Response, current_user: dict = Depends(get_current_user)):
    await bump_token_version(current_user["id"])
    log_security_event("logout_all", request, user=current_user["id"])
    clear_session(response)
    return {"message": "Signed out of all devices"}


# ─── Forgot / Reset Password ─────────────────────────────────────────────────

GENERIC_RESET_MSG = {"message": "If that email is registered, a reset link has been sent."}


@router.post("/forgot-password")
@limiter.limit("5/15minutes")
async def forgot_password(data: ForgotPasswordRequest, request: Request):
    email = data.email.lower()
    user = await db.users.find_one({"email": email}, {"_id": 0})
    log_security_event("password_reset_requested", request, found=bool(user))
    if not user or not user.get("is_active", True):
        return GENERIC_RESET_MSG

    raw_token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    await db.password_resets.delete_many({"user_id": user["id"]})
    await db.password_resets.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "token_hash": hash_secret(raw_token),
        "expires_at": now + RESET_TOKEN_TTL,
        "used": False,
        "created_at": now,
    })
    await send_password_reset_email(user["email"], user.get("name", "User"), raw_token)
    return GENERIC_RESET_MSG


@router.post("/reset-password")
@limiter.limit("10/15minutes")
async def reset_password(data: ResetPasswordRequest, request: Request):
    pw_error = validate_password_strength(data.new_password)
    if pw_error:
        raise HTTPException(status_code=400, detail=pw_error)

    now = datetime.now(timezone.utc)
    reset_doc = await db.password_resets.find_one_and_update(
        {"token_hash": hash_secret(data.token), "used": False, "expires_at": {"$gt": now}},
        {"$set": {"used": True, "used_at": now}},
    )
    if not reset_doc:
        log_security_event("password_reset_invalid", request)
        raise HTTPException(status_code=400, detail="Invalid or expired reset link")

    user = await db.users.find_one({"id": reset_doc["user_id"]}, {"_id": 0, "id": 1, "email": 1})
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired reset link")
    await db.users.update_one({"id": user["id"]}, {"$set": {"password_hash": hash_password(data.new_password)}})
    await bump_token_version(user["id"])
    await db.login_attempts.delete_one({"email": user["email"]})
    await db.password_resets.delete_many({"user_id": user["id"], "used": False})
    log_security_event("password_reset_success", request, user=user["id"])
    return {"message": "Password reset successfully. You can now log in."}


# ─── Google OAuth ─────────────────────────────────────────────────────────────

async def fetch_oauth_profile(session_id: str, request: Request) -> dict:
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            res = await client.get(OAUTH_SESSION_URL, headers={"X-Session-ID": session_id})
    except httpx.RequestError as e:
        logger.error(f"OAuth session exchange failed: {type(e).__name__}")
        raise HTTPException(status_code=503, detail="Sign-in service unavailable. Try again.")
    if res.status_code != 200:
        log_security_event("oauth_failed", request, upstream_status=res.status_code)
        raise HTTPException(status_code=401, detail="Google sign-in failed. Please try again.")
    try:
        data = res.json()
    except ValueError:
        data = None
    if not isinstance(data, dict) or not isinstance(data.get("email"), str) or "@" not in data["email"]:
        log_security_event("oauth_failed", request, reason="bad_payload")
        raise HTTPException(status_code=401, detail="Google sign-in failed. Please try again.")
    return data


@router.post("/google/callback")
@limiter.limit("10/minute")
async def google_oauth_callback(request: Request, response: Response):
    try:
        body = await request.json()
    except ValueError:
        body = None
    session_id = body.get("session_id") if isinstance(body, dict) else None
    if not isinstance(session_id, str) or not 8 <= len(session_id) <= 512:
        raise HTTPException(status_code=400, detail="session_id required")

    oauth_data = await fetch_oauth_profile(session_id, request)
    await ensure_service_catalog()
    email = oauth_data["email"].strip().lower()
    name = str(oauth_data.get("name") or email.split("@")[0])[:120]
    picture = oauth_data.get("picture") if isinstance(oauth_data.get("picture"), str) else ""

    user = await db.users.find_one({"email": email}, {"_id": 0})
    now = datetime.now(timezone.utc).isoformat()

    if not user:
        user = {
            "id": str(uuid.uuid4()),
            "email": email,
            "password_hash": None,
            "role": "crew",
            "name": name,
            "phone": None,
            "is_active": True,
            "is_verified": True,
            "agreed_to_terms": True,
            "created_at": now,
            "trial_start_date": now,
            "trial_end_date": trial_end(int(os.environ.get("TRIAL_DAYS", 30))),
            "subscription_status": "trial",
            "subscription_plan": None,
            "subscription_end": None,
            "points": 50,
            "referral_code": await unique_referral_code(),
            "referred_by": None,
            "bio": "",
            "trade": "",
            "skills": [],
            "service_ids": [],
            "primary_service_id": None,
            "service_selection_required": True,
            "profile_photo": picture,
            "availability": True,
            "transportation": None,
            "location": None,
            "rating": 0.0,
            "rating_count": 0,
            "jobs_completed": 0,
            "company_name": "",
            "logo": None,
            "hide_location": False,
            "favorite_crew": [],
            "auth_provider": "google",
            "token_version": 0,
        }
        await db.users.insert_one(user)
        log_security_event("register", request, user=user["id"], role="crew", provider="google")
        await send_welcome_email(name, email, "crew")
    else:
        if user.get("role") in PRIVILEGED_ROLES:
            log_security_event("oauth_privileged_blocked", request, user=user["id"])
            raise HTTPException(status_code=403, detail="Admin accounts must sign in with email and password")
        if not user.get("is_active", True):
            log_security_event("login_suspended", request, user=user["id"], provider="google")
            raise HTTPException(status_code=403, detail="Account suspended")
        if picture and not user.get("profile_photo"):
            await db.users.update_one({"id": user["id"]}, {"$set": {"profile_photo": picture}})
            user["profile_photo"] = picture
        if user.get("role") in PUBLIC_ROLES and not user.get("service_ids"):
            await db.users.update_one(
                {"id": user["id"]},
                {"$set": {"service_selection_required": True}},
            )
            user["service_selection_required"] = True

    log_security_event("login_success", request, user=user["id"], role=user["role"], provider="google")
    token = issue_session(response, user)
    return session_body(token, user)


@router.post("/convert-to-contractor")
async def convert_to_contractor(request: Request, response: Response, current_user: dict = Depends(get_current_user)):
    """Crew member upgrades to a contractor account; history and ratings are kept."""
    if current_user["role"] != "crew":
        raise HTTPException(status_code=400, detail="Only crew accounts can convert to contractor")
    body = await request.json()
    company = str((body or {}).get("company_name", "")).strip()
    if not 2 <= len(company) <= 120:
        raise HTTPException(status_code=400, detail="Company name is required")
    active_jobs = await db.jobs.count_documents({"crew_accepted": current_user["id"], "status": {"$in": ["open", "fulfilled", "in_progress", "completed_pending_review"]}})
    if active_jobs:
        raise HTTPException(status_code=400, detail="Finish or leave your active jobs before converting")
    await db.users.update_one({"id": current_user["id"], "role": "crew"}, {
        "$set": {"role": "contractor", "company_name": company, "converted_from_crew_at": datetime.now(timezone.utc).isoformat()},
        "$inc": {"token_version": 1}})
    user = await db.users.find_one({"id": current_user["id"]}, {"_id": 0})
    log_security_event("role_converted", request, user=user["id"], role="contractor")
    token = issue_session(response, user)
    return session_body(token, user)
