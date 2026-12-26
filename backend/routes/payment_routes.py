import os
import uuid
import httpx
import base64
import logging
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, HTTPException, Request, Depends
from database import db
from auth import get_current_user
from models import CheckoutRequest
from utils.email_utils import send_subscription_email

router = APIRouter()
logger = logging.getLogger(__name__)

STRIPE_API_KEY = os.environ.get("STRIPE_API_KEY", "")
PAYPAL_CLIENT_ID = os.environ.get("PAYPAL_CLIENT_ID", "")
PAYPAL_SECRET = os.environ.get("PAYPAL_SECRET", "")
PAYPAL_MODE = os.environ.get("PAYPAL_MODE", "sandbox").strip().lower()
if PAYPAL_MODE not in ("sandbox", "live"):
    raise RuntimeError("PAYPAL_MODE must be explicitly set to 'sandbox' or 'live'")
PAYPAL_BASE_URL = "https://api-m.sandbox.paypal.com" if PAYPAL_MODE == "sandbox" else "https://api-m.paypal.com"

# Subscription plans (prices defined server-side for security)
PLANS = {
    "crew_monthly": {"amount": 19.99, "days": 30, "label": "Crew Monthly", "role": "crew"},
    "crew_quarterly": {"amount": 39.99, "days": 90, "label": "Crew Quarterly", "role": "crew"},
    "crew_annual": {"amount": 99.00, "days": 365, "label": "Crew Annual", "role": "crew"},
    "contractor_basic": {"amount": 19.99, "days": 30, "label": "Contractor Basic", "role": "contractor", "job_posts": 4},
    "contractor_pro": {"amount": 39.99, "days": 30, "label": "Contractor Pro", "role": "contractor", "job_posts": 10},
    "contractor_business": {"amount": 59.00, "days": 30, "label": "Contractor Business", "role": "contractor", "job_posts": 20},
}
LEGACY_PLAN_MAP = {"crew": "crew_monthly", "contractor": "contractor_basic"}
TRIAL_JOB_POSTS = 4
CONTACT_UNLOCK_PRICE = 2.99
GUEST_JOB_PRICE = 9.99
STAFF_ROLES = ("admin", "super_admin")


def _parse_dt(value):
    try:
        dt = datetime.fromisoformat(value) if isinstance(value, str) else value
        return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def subscription_state(user: dict) -> dict:
    """Server-side source of truth for access: active paid plan or unexpired trial."""
    now = datetime.now(timezone.utc)
    if user.get("role") in STAFF_ROLES or user.get("subscription_plan") == "lifetime":
        return {"active": True, "plan": user.get("subscription_plan") or "staff", "period_start": None, "trial": False}
    end = _parse_dt(user.get("subscription_end"))
    plan = user.get("subscription_plan")
    if user.get("subscription_status") == "active" and end and end > now:
        if plan not in PLANS:
            plan = LEGACY_PLAN_MAP.get(user.get("role"), "crew_monthly")
        days = PLANS[plan]["days"]
        return {"active": True, "plan": plan, "period_start": (end - timedelta(days=days)).isoformat()[:10], "trial": False}
    trial_end = _parse_dt(user.get("trial_end_date"))
    if trial_end and trial_end > now and user.get("subscription_status") in (None, "trial"):
        return {"active": True, "plan": "trial", "period_start": "trial", "trial": True}
    return {"active": False, "plan": plan, "period_start": None, "trial": False}


def require_active_subscription(user: dict):
    if not subscription_state(user)["active"]:
        raise HTTPException(status_code=402, detail="An active subscription is required. Please choose a plan.")


def job_post_quota(user: dict) -> tuple[int, str]:
    state = subscription_state(user)
    if not state["active"]:
        raise HTTPException(status_code=402, detail="An active contractor plan is required to post jobs.")
    if state["plan"] == "trial":
        return TRIAL_JOB_POSTS, "trial"
    if state["plan"] == "lifetime" or state["plan"] == "staff":
        return 10**6, "unlimited"
    return PLANS.get(state["plan"], PLANS["contractor_basic"]).get("job_posts", 4), state["period_start"]


async def consume_job_post_credit(user: dict):
    """Atomically uses one job post from the current billing period."""
    quota, period = job_post_quota(user)
    uid = user["id"]
    res = await db.users.update_one({"id": uid, "job_post_period": period, "job_posts_used": {"$lt": quota}},
                                    {"$inc": {"job_posts_used": 1}})
    if res.modified_count:
        return
    res = await db.users.update_one({"id": uid, "job_post_period": {"$ne": period}},
                                    {"$set": {"job_post_period": period, "job_posts_used": 1}})
    if res.modified_count:
        return
    raise HTTPException(status_code=402, detail=f"You've used all {quota} job posts for this billing period. Upgrade your plan to post more.")


async def refund_job_post_credit(user: dict):
    await db.users.update_one({"id": user["id"], "job_posts_used": {"$gt": 0}}, {"$inc": {"job_posts_used": -1}})


async def migrate_legacy_plans():
    """Moves legacy daily/weekly/monthly subscribers onto the new plan names (end dates preserved)."""
    for role, plan in LEGACY_PLAN_MAP.items():
        await db.users.update_many({"role": role, "subscription_plan": {"$in": ["daily", "weekly", "monthly"]}},
                                   {"$set": {"subscription_plan": plan, "legacy_plan_migrated": True}})

# Default verified contractor fee (admin can override in settings)
DEFAULT_VERIFIED_FEE = 39.99


async def get_paypal_token() -> str:
    if not PAYPAL_CLIENT_ID or not PAYPAL_SECRET:
        raise HTTPException(status_code=503, detail="PayPal is not configured")
    creds = base64.b64encode(f"{PAYPAL_CLIENT_ID}:{PAYPAL_SECRET}".encode()).decode()
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                f"{PAYPAL_BASE_URL}/v1/oauth2/token",
                headers={"Authorization": f"Basic {creds}", "Content-Type": "application/x-www-form-urlencoded"},
                data={"grant_type": "client_credentials"},
            )
            resp.raise_for_status()
    except httpx.HTTPError:
        logger.error("PayPal token request failed")
        raise HTTPException(status_code=502, detail="PayPal is temporarily unavailable")
    return resp.json()["access_token"]


async def get_owned_tx(session_id: str, user: dict) -> dict | None:
    """Payment transactions may only be read/finalised by the user who created them."""
    tx = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    if tx and tx.get("user_id") != user["id"] and user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=404, detail="Payment not found")
    return tx


def now_str():
    return datetime.now(timezone.utc).isoformat()


def _verification_application_update(session_id: str, applied_at: str) -> dict:
    """Paid badge fees create a review application; payment never grants the badge."""
    return {
        "verification_application_status": "pending_review",
        "verification_payment_status": "paid",
        "verification_applied_at": applied_at,
        "verification_payment_session_id": session_id,
    }

def require_stripe_configured():
    if not STRIPE_API_KEY:
        raise HTTPException(status_code=503, detail="Stripe is not configured")


def _load_stripe_checkout_sdk():
    """Load the private Stripe adapter only when a configured Stripe route is used."""
    try:
        from emergentintegrations.payments.stripe.checkout import (
            StripeCheckout as StripeCheckoutClient,
            CheckoutSessionRequest as StripeSessionRequest,
        )
    except ImportError as exc:
        logger.warning("Stripe checkout integration unavailable: %s", type(exc).__name__)
        raise HTTPException(
            status_code=503,
            detail="Stripe checkout is unavailable in this environment",
        ) from exc
    return StripeCheckoutClient, StripeSessionRequest


def _new_stripe_client(**kwargs):
    stripe_checkout, _ = _load_stripe_checkout_sdk()
    return stripe_checkout(**kwargs)


def _new_stripe_session_request(**kwargs):
    _, session_request = _load_stripe_checkout_sdk()
    return session_request(**kwargs)


async def resolve_plan_price(plan: str) -> dict:
    """Get plan with DB-overridden prices."""
    if plan not in PLANS:
        raise HTTPException(status_code=400, detail="Invalid plan")
    info = {**PLANS[plan]}
    settings = await db.settings.find_one({}, {"_id": 0})
    if settings:
        info["amount"] = settings.get(f"{plan}_price", info["amount"])
    return info


async def apply_coupon(code: str, plan: str, amount: float) -> tuple[float, dict | None]:
    """Validate coupon and return (discounted_amount, coupon_doc). Raises on invalid."""
    coupon = await db.coupons.find_one({"code": code.upper()})
    if not coupon:
        raise HTTPException(status_code=400, detail="Invalid coupon code")
    if coupon.get("usage_count", 0) >= coupon.get("usage_limit", 1):
        raise HTTPException(status_code=400, detail="Coupon usage limit reached")
    if coupon.get("expires_at"):
        try:
            exp = datetime.fromisoformat(coupon["expires_at"])
            if exp < datetime.now(timezone.utc):
                raise HTTPException(status_code=400, detail="Coupon has expired")
        except ValueError:
            pass
    if coupon.get("plan_restriction") and coupon["plan_restriction"] != plan:
        raise HTTPException(status_code=400, detail=f"Coupon only valid for {coupon['plan_restriction']} plan")
    discount = float(coupon.get("discount_percent", 0))
    discounted = round(amount * (1 - discount / 100), 2)
    return max(discounted, 0.50), coupon  # min $0.50


@router.get("/coupon/{code}")
async def validate_coupon(code: str, plan: str = "crew_monthly", current_user: dict = Depends(get_current_user)):
    """Validate coupon and return discount info."""
    coupon = await db.coupons.find_one({"code": code.upper()}, {"_id": 0, "password_hash": 0})
    if not coupon:
        raise HTTPException(status_code=404, detail="Invalid coupon")
    if coupon.get("usage_count", 0) >= coupon.get("usage_limit", 1):
        raise HTTPException(status_code=400, detail="Coupon usage limit reached")
    if coupon.get("expires_at"):
        try:
            if datetime.fromisoformat(coupon["expires_at"]) < datetime.now(timezone.utc):
                raise HTTPException(status_code=400, detail="Coupon expired")
        except ValueError:
            pass
    plan_info = await resolve_plan_price(plan)
    discounted = round(plan_info["amount"] * (1 - float(coupon["discount_percent"]) / 100), 2)
    return {
        "valid": True,
        "code": coupon["code"],
        "discount_percent": coupon["discount_percent"],
        "original_price": plan_info["amount"],
        "final_price": max(discounted, 0.50),
        "uses_remaining": coupon["usage_limit"] - coupon.get("usage_count", 0)
    }


async def update_subscription(user_id: str, plan: str, days: int, payment_method: str, amount: float, coupon_code: str = None, payment_session_id: str = None):
    """Apply a verified subscription payment once; payment_session_id makes retries idempotent."""
    now = datetime.now(timezone.utc)
    user = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail="Subscription account not found")
    if payment_session_id and payment_session_id in user.get("processed_payment_sessions", []):
        return user.get("subscription_end")
    current_end = _parse_dt(user.get("subscription_end"))
    base = current_end if (user.get("subscription_plan") == plan and current_end and current_end > now) else now
    sub_end = (base + timedelta(days=days)).isoformat()
    update = {"subscription_status": "active", "subscription_plan": plan, "subscription_end": sub_end}
    if user.get("subscription_plan") != plan:
        update.update({"job_post_period": None, "job_posts_used": 0})
    query = {"id": user_id}
    if payment_session_id:
        query["processed_payment_sessions"] = {"$ne": payment_session_id}
        update_doc = {"$set": update, "$addToSet": {"processed_payment_sessions": payment_session_id}}
    else:
        update_doc = {"$set": update}
    result = await db.users.update_one(query, update_doc)
    if not result.modified_count:
        latest = await db.users.find_one({"id": user_id}, {"_id": 0})
        return latest.get("subscription_end") if latest else None
    if coupon_code:
        await db.coupons.update_one({"code": coupon_code}, {"$inc": {"usage_count": 1}})
    user = await db.users.find_one({"id": user_id}, {"_id": 0})
    if user:
        await send_subscription_email(user["email"], user["name"], plan, sub_end)
    return sub_end


@router.get("/plans")
async def get_plans(role: str = None):
    plans = {k: await resolve_plan_price(k) for k in PLANS}
    if role in ("crew", "contractor"):
        plans = {k: v for k, v in plans.items() if v["role"] == role}
    return plans


async def _validate_plan_for_user(plan: str, user: dict):
    if plan not in PLANS:
        raise HTTPException(status_code=400, detail="Invalid plan")
    if PLANS[plan]["role"] != user.get("role"):
        raise HTTPException(status_code=400, detail="This plan is not available for your account type")


# ─── Stripe ──────────────────────────────────────────────────────────────────

@router.post("/stripe/create-session")
async def stripe_create_session(data: CheckoutRequest, current_user: dict = Depends(get_current_user)):
    require_stripe_configured()
    await _validate_plan_for_user(data.plan, current_user)

    plan_info = await resolve_plan_price(data.plan)
    final_amount = plan_info["amount"]
    coupon_code = None

    if data.coupon_code:
        final_amount, coupon_doc = await apply_coupon(data.coupon_code, data.plan, final_amount)
        coupon_code = data.coupon_code.upper()

    origin = _origin(None, {"origin_url": data.origin_url})
    success_url = f"{origin}/subscription?session_id={{CHECKOUT_SESSION_ID}}&method=stripe"
    cancel_url = f"{origin}/subscription"

    stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url=f"{origin}/api/payments/stripe/webhook")
    req = _new_stripe_session_request(
        amount=float(final_amount),
        currency="usd",
        success_url=success_url,
        cancel_url=cancel_url,
        metadata={"user_id": current_user["id"], "plan": data.plan, "payment_method": "stripe", "coupon": coupon_code or ""}
    )
    session = await stripe.create_checkout_session(req)

    tx = {
        "id": str(uuid.uuid4()),
        "user_id": current_user["id"],
        "session_id": session.session_id,
        "amount": float(final_amount),
        "original_amount": float(plan_info["amount"]),
        "coupon_code": coupon_code,
        "currency": "usd",
        "plan": data.plan,
        "payment_method": "stripe",
        "payment_status": "pending",
        "created_at": now_str()
    }
    await db.payment_transactions.insert_one(tx)
    return {"url": session.url, "session_id": session.session_id, "final_amount": final_amount}


@router.get("/stripe/status/{session_id}")
async def stripe_payment_status(session_id: str, request: Request, current_user: dict = Depends(get_current_user)):
    require_stripe_configured()
    stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url=f"{str(request.base_url)}api/payments/stripe/webhook")

    # Check if already processed
    tx = await get_owned_tx(session_id, current_user)
    if tx and tx.get("payment_status") == "paid":
        target = await db.users.find_one({"id": current_user["id"]}, {"_id": 0, "verification_application_status": 1})
        return {"status": "complete", "payment_status": "paid", "verification_status": (target or {}).get("verification_application_status", "pending_review"), "already_processed": True}

    status = await stripe.get_checkout_status(session_id)
    if status.metadata.get("user_id") not in (None, current_user["id"]) and current_user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=404, detail="Payment not found")

    if status.payment_status == "paid":
        await fulfill_stripe_transaction(session_id)

    return {"status": status.status, "payment_status": status.payment_status}


async def verify_stripe_session(session_id: str, tx: dict) -> dict:
    """Retrieve the Checkout Session directly from Stripe and reconcile it to our pending transaction."""
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                f"https://api.stripe.com/v1/checkout/sessions/{session_id}",
                headers={"Authorization": f"Bearer {STRIPE_API_KEY}"},
            )
            response.raise_for_status()
            session = response.json()
    except httpx.HTTPError:
        logger.exception("Unable to verify Stripe Checkout Session")
        raise HTTPException(status_code=502, detail="Unable to verify payment with Stripe")

    expected_amount = int(round(float(tx.get("amount", 0)) * 100))
    if session.get("payment_status") != "paid":
        raise HTTPException(status_code=409, detail="Stripe payment is not paid")
    if session.get("currency", "").lower() != str(tx.get("currency", "usd")).lower():
        raise HTTPException(status_code=409, detail="Stripe payment currency does not match transaction")
    if session.get("amount_total") != expected_amount:
        raise HTTPException(status_code=409, detail="Stripe payment amount does not match transaction")
    metadata = session.get("metadata") or {}
    plan = tx.get("plan")
    if plan == "guest_job":
        if metadata.get("type") != "guest_job" or metadata.get("guest_job_id") != tx.get("guest_job_id"):
            raise HTTPException(status_code=409, detail="Stripe guest-job metadata does not match transaction")
    else:
        if metadata.get("user_id") != tx.get("user_id"):
            raise HTTPException(status_code=409, detail="Stripe payment owner does not match transaction")
        if plan == "boost":
            if metadata.get("type") != "boost" or metadata.get("job_id") != tx.get("job_id"):
                raise HTTPException(status_code=409, detail="Stripe boost metadata does not match transaction")
        elif plan in ("verified_contractor", "verified_worker"):
            if metadata.get("type") != plan:
                raise HTTPException(status_code=409, detail="Stripe verification metadata does not match transaction")
        elif plan == "contact_unlock":
            if metadata.get("type") != "contact_unlock" or metadata.get("target_id") != tx.get("target_id"):
                raise HTTPException(status_code=409, detail="Stripe contact-unlock metadata does not match transaction")
        elif plan in PLANS:
            if metadata.get("plan") != plan:
                raise HTTPException(status_code=409, detail="Stripe plan metadata does not match transaction")
        else:
            raise HTTPException(status_code=409, detail="Unsupported Stripe transaction type")
    return session


async def fulfill_paypal_subscription_tx(session_id: str):
    """Idempotently fulfill a PayPal subscription after the capture response is reconciled."""
    now = datetime.now(timezone.utc)
    claim = await db.payment_transactions.find_one_and_update(
        {"session_id": session_id, "payment_method": "paypal", "plan": {"$in": list(PLANS)},
         "$or": [
             {"payment_status": "pending"},
             {"payment_status": "processing", "processing_started_at": {"$lt": (now - timedelta(minutes=10)).isoformat()}},
         ]},
        {"$set": {"payment_status": "processing", "processing_started_at": now.isoformat()}},
    )
    if not claim:
        latest = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
        if latest and latest.get("payment_status") == "paid":
            return
        raise HTTPException(status_code=409, detail="Payment fulfillment is already in progress")
    try:
        await update_subscription(
            claim["user_id"], claim["plan"], PLANS[claim["plan"]]["days"], "paypal",
            claim.get("amount", 0), claim.get("coupon_code"), payment_session_id=session_id
        )
        await db.payment_transactions.update_one(
            {"session_id": session_id, "payment_status": "processing"},
            {"$set": {"payment_status": "paid", "updated_at": now_str()}, "$unset": {"processing_started_at": ""}},
        )
    except Exception:
        await db.payment_transactions.update_one(
            {"session_id": session_id, "payment_status": "processing"},
            {"$set": {"payment_status": "pending"}, "$unset": {"processing_started_at": ""}},
        )
        logger.exception("PayPal transaction fulfillment failed; transaction returned to pending")
        raise


async def fulfill_stripe_transaction(session_id: str):
    """Idempotently grant a subscription or job boost after provider reconciliation."""
    tx = await db.payment_transactions.find_one({"session_id": session_id, "payment_method": "stripe"}, {"_id": 0})
    if not tx:
        raise HTTPException(status_code=404, detail="Payment transaction not found")
    if tx.get("payment_status") == "paid":
        return
    await verify_stripe_session(session_id, tx)

    now = datetime.now(timezone.utc)
    claim = await db.payment_transactions.find_one_and_update(
        {"session_id": session_id, "payment_method": "stripe",
         "$or": [
             {"payment_status": "pending"},
             {"payment_status": "processing", "processing_started_at": {"$lt": (now - timedelta(minutes=10)).isoformat()}},
         ]},
        {"$set": {"payment_status": "processing", "processing_started_at": now.isoformat()}},
    )
    if not claim:
        latest = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
        if latest and latest.get("payment_status") == "paid":
            return
        raise HTTPException(status_code=409, detail="Payment fulfillment is already in progress")

    try:
        if claim.get("plan") == "boost":
            job_id = claim.get("job_id")
            job = await db.jobs.find_one({"id": job_id}, {"_id": 0})
            if not job or (job.get("contractor_id") != claim.get("user_id")):
                raise ValueError("Boost job ownership does not match payment transaction")
            boost_until = (datetime.now(timezone.utc) + timedelta(days=BOOST_DURATION_DAYS)).isoformat()
            await db.jobs.update_one({"id": job_id}, {"$set": {"is_featured": True, "boost_expires_at": boost_until}})
        else:
            plan = claim.get("plan")
            if plan not in PLANS:
                raise ValueError("Unknown subscription plan on payment transaction")
            await update_subscription(
                claim["user_id"], plan, PLANS[plan]["days"], "stripe",
                claim.get("amount", 0), claim.get("coupon_code"), payment_session_id=session_id
            )
        await db.payment_transactions.update_one(
            {"session_id": session_id, "payment_status": "processing"},
            {"$set": {"payment_status": "paid", "updated_at": now_str()}, "$unset": {"processing_started_at": ""}},
        )
    except Exception:
        await db.payment_transactions.update_one(
            {"session_id": session_id, "payment_status": "processing"},
            {"$set": {"payment_status": "pending"}, "$unset": {"processing_started_at": ""}},
        )
        logger.exception("Stripe transaction fulfillment failed; transaction returned to pending")
        raise


@router.post("/stripe/webhook")
async def stripe_webhook(request: Request):
    require_stripe_configured()
    if not os.environ.get("STRIPE_WEBHOOK_SECRET"):
        logger.error("Stripe webhook rejected because STRIPE_WEBHOOK_SECRET is not configured")
        raise HTTPException(status_code=503, detail="Stripe webhook verification is not configured")
    try:
        body = await request.body()
        stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url="")
        event = await stripe.handle_webhook(body, request.headers.get("Stripe-Signature", ""))
        if event.payment_status == "paid":
            tx = await db.payment_transactions.find_one({"session_id": event.session_id}, {"_id": 0})
            # Guest-job and contact-unlock transactions have their own atomic status handlers.
            if tx and (tx.get("plan") in PLANS or tx.get("plan") == "boost"):
                await fulfill_stripe_transaction(event.session_id)
    except Exception as e:
        logger.exception("Stripe webhook processing failed")
        raise HTTPException(status_code=500, detail="Webhook processing failed; Stripe should retry")
    return {"status": "ok"}


# ─── PayPal ──────────────────────────────────────────────────────────────────

@router.post("/paypal/create-order")
async def paypal_create_order(data: CheckoutRequest, current_user: dict = Depends(get_current_user)):
    await _validate_plan_for_user(data.plan, current_user)

    plan_info = await resolve_plan_price(data.plan)
    final_amount = plan_info["amount"]
    coupon_code = None

    if data.coupon_code:
        final_amount, coupon_doc = await apply_coupon(data.coupon_code, data.plan, final_amount)
        coupon_code = data.coupon_code.upper()

    # Only redirect PayPal approval back to a configured application origin.
    origin = _origin(None, {"origin_url": data.origin_url})
    access_token = await get_paypal_token()

    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{PAYPAL_BASE_URL}/v2/checkout/orders",
            headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
            json={
                "intent": "CAPTURE",
                "purchase_units": [{
                    "reference_id": f"{current_user['id']}_{data.plan}",
                    "description": f"TheDayLaborers {data.plan.title()} Subscription{' (Coupon: ' + coupon_code + ')' if coupon_code else ''}",
                    "amount": {"currency_code": "USD", "value": f"{final_amount:.2f}"}
                }],
                "application_context": {
                    "return_url": f"{origin}/subscription?method=paypal&plan={data.plan}",
                    "cancel_url": f"{origin}/subscription"
                }
            }
        )
        resp.raise_for_status()
        order = resp.json()

    order_id = order["id"]
    tx = {
        "id": str(uuid.uuid4()),
        "user_id": current_user["id"],
        "session_id": order_id,
        "amount": float(final_amount),
        "original_amount": float(plan_info["amount"]),
        "coupon_code": coupon_code,
        "currency": "usd",
        "plan": data.plan,
        "payment_method": "paypal",
        "payment_status": "pending",
        "created_at": now_str()
    }
    await db.payment_transactions.insert_one(tx)

    approve_url = next((l["href"] for l in order["links"] if l["rel"] == "approve"), None)
    return {"order_id": order_id, "approve_url": approve_url, "final_amount": final_amount}


@router.post("/paypal/capture/{order_id}")
async def paypal_capture(order_id: str, plan: str, current_user: dict = Depends(get_current_user)):
    tx = await get_owned_tx(order_id, current_user)
    if not tx or tx.get("user_id") != current_user["id"]:
        raise HTTPException(status_code=404, detail="Payment not found")
    plan = tx.get("plan", plan)
    if tx.get("payment_status") == "paid":
        return {"status": "COMPLETED", "already_processed": True}

    access_token = await get_paypal_token()

    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{PAYPAL_BASE_URL}/v2/checkout/orders/{order_id}/capture",
            headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"}
        )
        resp.raise_for_status()
        result = resp.json()

    status = result.get("status")
    captured = (result.get("purchase_units") or [{}])[0].get("payments", {}).get("captures", [{}])[0].get("amount", {})
    if status == "COMPLETED":
        captured_value = float(captured.get("value", 0))
        captured_currency = str(captured.get("currency_code", "")).lower()
        if captured_currency != str(tx.get("currency", "usd")).lower():
            logger.error("PayPal capture currency mismatch for order %s", order_id)
            raise HTTPException(status_code=409, detail="PayPal capture currency does not match transaction")
        if abs(captured_value - float(tx.get("amount", 0))) >= 0.01:
            logger.error("PayPal capture amount mismatch for order %s", order_id)
            raise HTTPException(status_code=409, detail="PayPal capture amount does not match transaction")
        if (result.get("purchase_units") or [{}])[0].get("reference_id") != f"{tx.get('user_id')}_{tx.get('plan')}":
            raise HTTPException(status_code=409, detail="PayPal order owner or plan does not match transaction")
        await fulfill_paypal_subscription_tx(order_id)

    return {"status": status, "order_id": order_id}


# ─── Subscription Status ─────────────────────────────────────────────────────

@router.get("/subscription/status")
async def subscription_status(current_user: dict = Depends(get_current_user)):
    state = subscription_state(current_user)
    now = datetime.now(timezone.utc)
    end = _parse_dt(current_user.get("subscription_end")) if not state["trial"] else _parse_dt(current_user.get("trial_end_date"))
    status = "trial" if state["trial"] else ("active" if state["active"] else "expired")
    if not state["active"] and current_user.get("subscription_status") in ("active", "trial"):
        await db.users.update_one({"id": current_user["id"]}, {"$set": {"subscription_status": "expired"}})
    result = {
        "status": status,
        "plan": state["plan"],
        "days_remaining": max(0, (end - now).days) if end and state["active"] else 0,
        "subscription_end": end.isoformat() if end else None,
    }
    if current_user.get("role") == "contractor" and state["active"]:
        quota, period = job_post_quota(current_user)
        used = current_user.get("job_posts_used", 0) if current_user.get("job_post_period") == period else 0
        result.update({"job_posts_quota": quota, "job_posts_used": used, "job_posts_remaining": max(0, quota - used)})
    return result


# ─── Featured / Boost Job ─────────────────────────────────────────────────────

BOOST_PRICE = float(os.environ.get("BOOST_JOB_PRICE", "9.99"))
BOOST_DURATION_DAYS = 7


@router.post("/boost/stripe/{job_id}")
async def boost_job_stripe(job_id: str, request: Request, current_user: dict = Depends(get_current_user)):
    require_stripe_configured()
    job = await db.jobs.find_one({"id": job_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job["contractor_id"] != current_user["id"] and current_user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Not your job")

    body = await request.json()
    origin = _origin(request, body)
    success_url = f"{origin}/contractor/dashboard?boost_success=1&job_id={job_id}"
    cancel_url = f"{origin}/contractor/dashboard"

    stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url=f"{origin}/api/payments/stripe/webhook")
    req = _new_stripe_session_request(
        amount=BOOST_PRICE,
        currency="usd",
        success_url=success_url,
        cancel_url=cancel_url,
        metadata={"user_id": current_user["id"], "job_id": job_id, "type": "boost", "payment_method": "stripe"}
    )
    session = await stripe.create_checkout_session(req)

    tx = {
        "id": str(uuid.uuid4()),
        "user_id": current_user["id"],
        "session_id": session.session_id,
        "job_id": job_id,
        "amount": BOOST_PRICE,
        "currency": "usd",
        "plan": "boost",
        "payment_method": "stripe",
        "payment_status": "pending",
        "created_at": now_str()
    }
    await db.payment_transactions.insert_one(tx)
    return {"url": session.url, "session_id": session.session_id}


@router.get("/boost/stripe/status/{session_id}")
async def boost_stripe_status(session_id: str, request: Request, current_user: dict = Depends(get_current_user)):
    require_stripe_configured()
    stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url=f"{str(request.base_url)}api/payments/stripe/webhook")
    tx = await get_owned_tx(session_id, current_user)
    if tx and tx.get("payment_status") == "paid":
        return {"status": "complete", "already_processed": True}

    status = await stripe.get_checkout_status(session_id)
    if status.metadata.get("user_id") not in (None, current_user["id"]) and current_user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=404, detail="Payment not found")
    if status.payment_status == "paid":
        await fulfill_stripe_transaction(session_id)
    return {"status": status.status, "payment_status": status.payment_status}


@router.post("/boost/paypal/{job_id}")
async def boost_job_paypal(job_id: str, request: Request, current_user: dict = Depends(get_current_user)):
    job = await db.jobs.find_one({"id": job_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job["contractor_id"] != current_user["id"] and current_user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Not your job")

    body = await request.json()
    origin = _origin(request, body)

    access_token = await get_paypal_token()
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{PAYPAL_BASE_URL}/v2/checkout/orders",
            headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
            json={
                "intent": "CAPTURE",
                "purchase_units": [{
                    "reference_id": f"{current_user['id']}_boost_{job_id}",
                    "description": f"Boost Job: {job.get('title', job_id)[:50]}",
                    "amount": {"currency_code": "USD", "value": f"{BOOST_PRICE:.2f}"}
                }],
                "application_context": {
                    "return_url": f"{origin}/contractor/dashboard?boost_success=1&job_id={job_id}&method=paypal",
                    "cancel_url": f"{origin}/contractor/dashboard"
                }
            }
        )
        resp.raise_for_status()
        order = resp.json()

    order_id = order["id"]
    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": current_user["id"],
        "session_id": order_id,
        "job_id": job_id,
        "amount": BOOST_PRICE,
        "currency": "usd",
        "plan": "boost",
        "payment_method": "paypal",
        "payment_status": "pending",
        "created_at": now_str()
    })
    approve_url = next((l["href"] for l in order["links"] if l["rel"] == "approve"), None)
    return {"order_id": order_id, "approve_url": approve_url}


@router.post("/boost/paypal/capture/{order_id}")
async def boost_paypal_capture(order_id: str, job_id: str, current_user: dict = Depends(get_current_user)):
    tx = await get_owned_tx(order_id, current_user)
    if not tx or tx.get("user_id") != current_user["id"]:
        raise HTTPException(status_code=404, detail="Payment not found")
    job_id = tx.get("job_id") or job_id
    if tx.get("payment_status") == "paid":
        return {"status": "COMPLETED", "already_processed": True}

    access_token = await get_paypal_token()
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{PAYPAL_BASE_URL}/v2/checkout/orders/{order_id}/capture",
            headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"}
        )
        resp.raise_for_status()
        result = resp.json()

    if result.get("status") == "COMPLETED":
        purchase_unit = (result.get("purchase_units") or [{}])[0]
        capture = (purchase_unit.get("payments") or {}).get("captures", [{}])[0]
        captured_amount = capture.get("amount") or {}
        if str(captured_amount.get("currency_code", "")).lower() != str(tx.get("currency", "usd")).lower():
            raise HTTPException(status_code=409, detail="PayPal boost currency does not match transaction")
        if abs(float(captured_amount.get("value", 0)) - float(tx.get("amount", 0))) >= 0.01:
            raise HTTPException(status_code=409, detail="PayPal boost amount does not match transaction")
        if purchase_unit.get("reference_id") != f"{tx.get('user_id')}_boost_{job_id}":
            raise HTTPException(status_code=409, detail="PayPal boost order does not match job owner")
        now = datetime.now(timezone.utc)
        claim = await db.payment_transactions.find_one_and_update(
            {"session_id": order_id, "payment_method": "paypal", "plan": "boost",
             "$or": [
                 {"payment_status": "pending"},
                 {"payment_status": "processing", "processing_started_at": {"$lt": (now - timedelta(minutes=10)).isoformat()}},
             ]},
            {"$set": {"payment_status": "processing", "processing_started_at": now.isoformat()}},
        )
        if claim:
            try:
                owned_job = await db.jobs.find_one({"id": job_id, "contractor_id": tx["user_id"]})
                if not owned_job:
                    raise ValueError("Boost job owner does not match payment")
                boost_until = (datetime.now(timezone.utc) + timedelta(days=BOOST_DURATION_DAYS)).isoformat()
                await db.jobs.update_one({"id": job_id}, {"$set": {"is_featured": True, "boost_expires_at": boost_until}})
                await db.payment_transactions.update_one(
                    {"session_id": order_id, "payment_status": "processing"},
                    {"$set": {"payment_status": "paid", "updated_at": now_str()}, "$unset": {"processing_started_at": ""}}
                )
            except Exception:
                await db.payment_transactions.update_one(
                    {"session_id": order_id, "payment_status": "processing"},
                    {"$set": {"payment_status": "pending"}, "$unset": {"processing_started_at": ""}}
                )
                logger.exception("PayPal boost fulfillment failed; transaction returned to pending")
                raise
        else:
            latest = await db.payment_transactions.find_one({"session_id": order_id}, {"_id": 0})
            if not latest or latest.get("payment_status") != "paid":
                raise HTTPException(status_code=409, detail="Boost payment fulfillment is already in progress")
    return {"status": result.get("status"), "order_id": order_id}


# ─── Verified Contractor Fee (Stripe) ─────────────────────────────────────────

@router.post("/verified-contractor/create-session")
async def create_verified_contractor_session(request: Request, current_user: dict = Depends(get_current_user)):
    """Create a paid verification application for contractors or subcontractor/crew accounts."""
    require_stripe_configured()
    if (os.environ.get("VERIFIED_BADGE_SALES_ENABLED", "false").lower() != "true"
            or os.environ.get("VERIFIED_BADGE_IDENTITY_REVIEW_ENABLED", "false").lower() != "true"):
        raise HTTPException(status_code=503, detail="Verified Badge applications are not open yet. Identity-review and refund controls are still being completed.")
    role = current_user.get("role")
    if role not in ("contractor", "crew"):
        raise HTTPException(status_code=403, detail="Only contractor and worker accounts can apply for a verified badge")
    is_worker = role == "crew"
    plan = "verified_worker" if is_worker else "verified_contractor"
    if current_user.get("verification_application_status") == "pending_review":
        raise HTTPException(status_code=409, detail="Your paid verification application is already under review")
    if current_user.get("verification_refund_required"):
        raise HTTPException(status_code=409, detail="A prior application refund must be completed before reapplying")
    expiry_field = "verified_worker_expires_at" if is_worker else "verified_expires_at"
    active_field = "is_verified_worker" if is_worker else "is_verified_contractor"
    expires = _parse_dt(current_user.get(expiry_field))
    if current_user.get(active_field) and expires and expires - datetime.now(timezone.utc) > timedelta(days=30):
        raise HTTPException(status_code=400, detail="Your verification is active. Renewal opens 30 days before it expires.")
    existing = await db.payment_transactions.find_one({
        "user_id": current_user["id"], "plan": plan, "payment_status": "pending"
    })
    if existing:
        raise HTTPException(status_code=409, detail="A verification payment is already pending")
    settings = await db.settings.find_one({}, {"_id": 0}) or {}
    fee = float(settings.get("verified_worker_fee", 19.99) if is_worker else settings.get("verified_contractor_fee", DEFAULT_VERIFIED_FEE))
    body = await request.json()
    origin = _origin(request, body)
    dashboard = "/crew/dashboard" if is_worker else "/contractor/dashboard"
    success_url = f"{origin}{dashboard}?verified_session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin}{dashboard}"
    stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url=f"{origin}/api/payments/stripe/webhook")
    req = _new_stripe_session_request(
        amount=float(fee), currency="usd", success_url=success_url, cancel_url=cancel_url,
        metadata={"user_id": current_user["id"], "type": plan, "payment_method": "stripe"}
    )
    session = await stripe.create_checkout_session(req)
    tx = {
        "id": str(uuid.uuid4()), "user_id": current_user["id"], "session_id": session.session_id,
        "amount": float(fee), "currency": "usd", "plan": plan, "payment_method": "stripe",
        "payment_status": "pending", "created_at": now_str()
    }
    await db.payment_transactions.insert_one(tx)
    return {"url": session.url, "session_id": session.session_id, "fee": fee, "application_type": plan}


@router.get("/verified-contractor/status/{session_id}")
async def verified_contractor_status(session_id: str, request: Request, current_user: dict = Depends(get_current_user)):
    require_stripe_configured()
    stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url=f"{str(request.base_url)}api/payments/stripe/webhook")

    # Idempotency check
    tx = await get_owned_tx(session_id, current_user)
    if tx and tx.get("payment_status") == "paid":
        target = await db.users.find_one({"id": current_user["id"]}, {"_id": 0, "verification_application_status": 1})
        return {"status": "complete", "payment_status": "paid", "verification_status": (target or {}).get("verification_application_status", "pending_review"), "already_processed": True}

    status = await stripe.get_checkout_status(session_id)
    if status.metadata.get("user_id") not in (None, current_user["id"]) and current_user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=404, detail="Payment not found")
    if status.payment_status == "paid":
        if not tx:
            raise HTTPException(status_code=404, detail="Payment not found")
        await verify_stripe_session(session_id, tx)

    if status.payment_status == "paid":
        now = datetime.now(timezone.utc)
        paid_tx = await db.payment_transactions.find_one_and_update(
            {"session_id": session_id, "plan": {"$in": ["verified_contractor", "verified_worker"]},
             "$or": [
                 {"payment_status": "pending"},
                 {"payment_status": "processing", "processing_started_at": {"$lt": (now - timedelta(minutes=10)).isoformat()}},
             ]},
            {"$set": {"payment_status": "processing", "processing_started_at": now.isoformat()}})
        if paid_tx:
            try:
                user_id = paid_tx["user_id"]
                application_now = now_str()
                # Payment only submits the application. It never grants a trust badge.
                await db.users.update_one(
                    {"id": user_id},
                    {"$set": _verification_application_update(session_id, application_now)}
                )
                await db.payment_transactions.update_one(
                    {"session_id": session_id, "payment_status": "processing"},
                    {"$set": {"payment_status": "paid", "updated_at": application_now,
                              "fulfillment_status": "application_submitted"},
                     "$unset": {"processing_started_at": ""}})
                try:
                    from utils.email_utils import send_verification_application_received_email
                    paid_user = await db.users.find_one({"id": user_id}, {"_id": 0, "email": 1, "name": 1, "company_name": 1})
                    if paid_user:
                        settings = await db.settings.find_one({}, {"_id": 0}) or {}
                        fee = float(settings.get("verified_worker_fee", 19.99) if paid_tx.get("plan") == "verified_worker" else settings.get("verified_contractor_fee", DEFAULT_VERIFIED_FEE))
                        await send_verification_application_received_email(
                            email=paid_user["email"], name=paid_user["name"], fee=fee,
                            application_type=paid_tx.get("plan", "verified_contractor"))
                except Exception:
                    logger.exception("Verification application confirmation email failed")
            except Exception:
                await db.payment_transactions.update_one(
                    {"session_id": session_id, "payment_status": "processing"},
                    {"$set": {"payment_status": "pending"}, "$unset": {"processing_started_at": ""}})
                raise
        else:
            latest = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
            if not latest or latest.get("payment_status") != "paid":
                raise HTTPException(status_code=409, detail="Verification payment fulfillment is already in progress")

    application = await db.users.find_one({"id": current_user["id"]}, {"_id": 0, "verification_application_status": 1})
    return {"status": status.status, "payment_status": status.payment_status,
            "verification_status": (application or {}).get("verification_application_status")}


@router.get("/verified-contractor/fee")
async def get_verified_fee():
    """Public endpoint to get the current verification fee."""
    settings = await db.settings.find_one({}, {"_id": 0})
    settings = settings or {}
    return {"fee": float(settings.get("verified_contractor_fee", DEFAULT_VERIFIED_FEE)),
            "worker_fee": float(settings.get("verified_worker_fee", 19.99)),
            "sales_enabled": (bool(STRIPE_API_KEY) and os.environ.get("VERIFIED_BADGE_SALES_ENABLED", "false").lower() == "true" and os.environ.get("VERIFIED_BADGE_IDENTITY_REVIEW_ENABLED", "false").lower() == "true")}


# ─── Contact Unlock ($2.99, Stripe) ──────────────────────────────────────────

async def _stripe_checkout(request: Request, origin: str, amount: float, success_url: str, cancel_url: str, metadata: dict):
    require_stripe_configured()
    stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url=f"{origin}/api/payments/stripe/webhook")
    return await stripe.create_checkout_session(_new_stripe_session_request(
        amount=float(amount), currency="usd", success_url=success_url, cancel_url=cancel_url, metadata=metadata))


def _origin(request: Request, body: dict) -> str:
    from urllib.parse import urlparse
    origin = (body or {}).get("origin_url") or ""
    allowed = [o.strip().strip('"').rstrip("/") for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
    if not allowed:
        raise HTTPException(status_code=503, detail="No trusted application origin is configured")
    parsed = urlparse(origin)
    origin = f"{parsed.scheme}://{parsed.netloc}" if parsed.scheme in ("http", "https") and parsed.netloc else ""
    if origin not in allowed:
        origin = allowed[0]
    return origin


@router.post("/contact-unlock/{target_id}")
async def create_contact_unlock(target_id: str, request: Request, current_user: dict = Depends(get_current_user)):
    from utils.profile_view import has_contact_access
    target = await db.users.find_one({"id": target_id, "is_active": True, "role": {"$in": ["crew", "contractor"]}}, {"_id": 0})
    if not target or target_id == current_user["id"]:
        raise HTTPException(status_code=404, detail="Profile not found")
    if await has_contact_access(current_user, target):
        raise HTTPException(status_code=400, detail="You already have access to this contact")
    body = await request.json() if request.headers.get("content-type", "").startswith("application/json") else {}
    origin = _origin(request, body)
    session = await _stripe_checkout(
        request, origin, CONTACT_UNLOCK_PRICE,
        f"{origin}/profile/{target_id}?unlock_session_id={{CHECKOUT_SESSION_ID}}", f"{origin}/profile/{target_id}",
        {"user_id": current_user["id"], "type": "contact_unlock", "target_id": target_id})
    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": current_user["id"], "session_id": session.session_id,
        "amount": CONTACT_UNLOCK_PRICE, "currency": "usd", "plan": "contact_unlock", "target_id": target_id,
        "payment_method": "stripe", "payment_status": "pending", "created_at": now_str()})
    return {"url": session.url, "session_id": session.session_id, "amount": CONTACT_UNLOCK_PRICE}


@router.get("/contact-unlock/status/{session_id}")
async def contact_unlock_status(session_id: str, request: Request, current_user: dict = Depends(get_current_user)):
    tx = await get_owned_tx(session_id, current_user)
    if not tx or tx.get("plan") != "contact_unlock":
        raise HTTPException(status_code=404, detail="Payment not found")
    if tx.get("payment_status") != "paid":
        require_stripe_configured()
        stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url="")
        status = await stripe.get_checkout_status(session_id)
        if status.payment_status != "paid":
            return {"payment_status": status.payment_status}
        await verify_stripe_session(session_id, tx)
        now = datetime.now(timezone.utc)
        claim = await db.payment_transactions.find_one_and_update(
            {"session_id": session_id, "plan": "contact_unlock",
             "$or": [
                 {"payment_status": "pending"},
                 {"payment_status": "processing", "processing_started_at": {"$lt": (now - timedelta(minutes=10)).isoformat()}},
             ]},
            {"$set": {"payment_status": "processing", "processing_started_at": now.isoformat()}})
        if claim:
            try:
                await db.contact_unlocks.update_one(
                    {"buyer_id": claim["user_id"], "target_id": claim["target_id"]},
                    {"$setOnInsert": {"buyer_id": claim["user_id"], "target_id": claim["target_id"],
                                      "session_id": session_id, "paid_at": now_str()}},
                    upsert=True)
                await db.payment_transactions.update_one(
                    {"session_id": session_id, "payment_status": "processing"},
                    {"$set": {"payment_status": "paid", "updated_at": now_str()},
                     "$unset": {"processing_started_at": ""}})
            except Exception:
                await db.payment_transactions.update_one(
                    {"session_id": session_id, "payment_status": "processing"},
                    {"$set": {"payment_status": "pending"}, "$unset": {"processing_started_at": ""}})
                raise
        else:
            latest = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
            if not latest or latest.get("payment_status") != "paid":
                raise HTTPException(status_code=409, detail="Contact unlock fulfillment is already in progress")
    return {"payment_status": "paid", "target_id": tx["target_id"]}


# ─── Guest Job Post ($9.99, no account) ──────────────────────────────────────

from pydantic import BaseModel, Field, EmailStr  # noqa: E402
from auth import limiter  # noqa: E402


class GuestJobRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=120)
    description: str = Field(..., min_length=20, max_length=4000)
    task_type: str = Field("short_shift", pattern="^(one_time_task|short_shift|temporary_crew_assistance)$")
    trade: str | None = Field(None, max_length=60)  # Legacy compatibility.
    service_id: str | None = Field(None, min_length=1, max_length=80)
    crew_needed: int = Field(..., ge=1, le=20)
    start_time: str = Field(..., min_length=8, max_length=40)
    end_time: str | None = Field(None, max_length=40)
    pay_rate: float = Field(..., gt=0, le=1000)
    address: str = Field(..., min_length=5, max_length=300)
    lat: float | None = None
    lng: float | None = None
    city: str | None = Field(None, max_length=100)
    state: str | None = Field(None, max_length=60)
    poster_name: str = Field(..., min_length=2, max_length=100)
    poster_email: EmailStr
    poster_phone: str = Field(..., min_length=7, max_length=30)
    origin_url: str | None = None


@router.post("/guest-job/checkout")
@limiter.limit("5/minute")
async def guest_job_checkout(data: GuestJobRequest, request: Request):
    from utils.geocoding import valid_coords, geocode_address
    from utils.service_catalog import ensure_service_catalog, find_active_service, service_fee_snapshot
    await ensure_service_catalog()
    service = await find_active_service(service_id=data.service_id, name=data.trade)
    if not service:
        raise HTTPException(status_code=400, detail="Choose an active category from the Service Catalog")
    service_snapshot = service_fee_snapshot(service)
    coords = valid_coords(data.lat, data.lng)
    location = ({"address": data.address, "lat": coords[0], "lng": coords[1], "city": data.city or "", "state": data.state or ""}
                if coords else await geocode_address(data.address))
    if not location:
        raise HTTPException(status_code=400, detail="We couldn't locate that address. Please pick a suggested address.")
    guest_id = str(uuid.uuid4())
    origin = _origin(request, {"origin_url": data.origin_url})
    session = await _stripe_checkout(
        request, origin, GUEST_JOB_PRICE, f"{origin}/post-job?guest_session_id={{CHECKOUT_SESSION_ID}}", f"{origin}/post-job",
        {"type": "guest_job", "guest_job_id": guest_id})
    guest_job_payload = data.model_dump(exclude={"origin_url", "poster_name", "poster_email", "poster_phone", "lat", "lng", "city", "state"})
    guest_job_payload.update({
        "trade": service["name"],
        "service_id": service["id"],
        "service_number": service["service_number"],
        "service_code": service["service_code"],
        "service_name": service["name"],
        "service_slug": service["slug"],
        "service_category": service["category"],
        "application_fee_cents": service_snapshot["application_fee_cents"],
        "job_request_fee_cents": service_snapshot["job_request_fee_cents"],
    })
    await db.guest_jobs.insert_one({
        "id": guest_id, "status": "pending_payment", "session_id": session.session_id,
        "job": guest_job_payload,
        "location": location,
        "contact": {"name": data.poster_name, "email": data.poster_email, "phone": data.poster_phone},
        "created_at": now_str()})
    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": None, "guest_job_id": guest_id, "session_id": session.session_id,
        "amount": GUEST_JOB_PRICE, "currency": "usd", "plan": "guest_job", "payment_method": "stripe",
        "payment_status": "pending", "created_at": now_str()})
    return {"url": session.url, "session_id": session.session_id, "amount": GUEST_JOB_PRICE}


@router.get("/guest-job/status/{session_id}")
@limiter.limit("30/minute")
async def guest_job_status(session_id: str, request: Request):
    guest = await db.guest_jobs.find_one({"session_id": session_id}, {"_id": 0})
    if not guest:
        raise HTTPException(status_code=404, detail="Payment not found")
    if guest["status"] == "published":
        return {"payment_status": "paid", "published": True, "job_id": guest["job_id"]}
    require_stripe_configured()
    tx = await db.payment_transactions.find_one({"session_id": session_id, "plan": "guest_job"}, {"_id": 0})
    if not tx or tx.get("guest_job_id") != guest["id"]:
        raise HTTPException(status_code=404, detail="Payment not found")
    stripe = _new_stripe_client(api_key=STRIPE_API_KEY, webhook_url="")
    status = await stripe.get_checkout_status(session_id)
    if status.payment_status != "paid":
        return {"payment_status": status.payment_status, "published": False}
    await verify_stripe_session(session_id, tx)
    now = datetime.now(timezone.utc)
    existing_job_id = guest.get("job_id")
    job_id = existing_job_id or str(uuid.uuid4())
    claimed = await db.guest_jobs.find_one_and_update(
        {"id": guest["id"], "$or": [
            {"status": "pending_payment"},
            {"status": "publishing", "processing_started_at": {"$lt": (now - timedelta(minutes=10)).isoformat()}},
        ]},
        {"$set": {"status": "publishing", "job_id": job_id, "processing_started_at": now.isoformat()}})
    if not claimed:
        latest = await db.guest_jobs.find_one({"id": guest["id"]}, {"_id": 0})
        if latest and latest.get("status") == "published":
            return {"payment_status": "paid", "published": True, "job_id": latest["job_id"]}
        return {"payment_status": "paid", "published": False, "processing": True}

    job = claimed["job"]
    job_doc = {
        "id": job_id, "contractor_id": f"guest:{guest['id']}", "contractor_name": claimed["contact"]["name"],
        "contractor_photo": None, "is_guest_post": True, "guest_job_id": guest["id"],
        "title": job["title"], "description": job["description"], "task_type": job.get("task_type", "short_shift"), "trade": job["trade"],
        "service_id": job.get("service_id"), "service_number": job.get("service_number"),
        "service_code": job.get("service_code"), "service_name": job.get("service_name", job["trade"]),
        "service_slug": job.get("service_slug"), "service_category": job.get("service_category"),
        "application_fee_cents": int(job.get("application_fee_cents", 250)),
        "job_request_fee_cents": int(job.get("job_request_fee_cents", 750)),
        "crew_needed": job["crew_needed"], "crew_accepted": [], "start_time": job["start_time"],
        "end_time": job.get("end_time"), "pay_rate": job["pay_rate"], "location": claimed["location"],
        "status": "open", "is_emergency": False, "created_at": claimed.get("created_at", now_str()),
        "completed_at": None, "rated_crew": [], "rated_by_crew": [], "invited_crew": [], "images": [],
        "wallet_post_paid": True, "post_fee_cents": int(round(GUEST_JOB_PRICE * 100)),
        "post_payment_source": "stripe_guest",
    }
    try:
        inserted = await db.jobs.update_one({"id": job_id}, {"$setOnInsert": job_doc}, upsert=True)
        await db.guest_jobs.update_one(
            {"id": guest["id"], "status": "publishing"},
            {"$set": {"status": "published", "paid_at": now_str()},
             "$unset": {"processing_started_at": ""}})
        await db.payment_transactions.update_one(
            {"session_id": session_id}, {"$set": {"payment_status": "paid", "updated_at": now_str()}})
        if getattr(inserted, "upserted_id", None):
            try:
                from routes.ws_routes import manager
                await manager.broadcast_new_job(job_doc)
            except Exception:
                logger.exception("Guest job created but WebSocket broadcast failed")
    except Exception:
        await db.guest_jobs.update_one(
            {"id": guest["id"], "status": "publishing"},
            {"$set": {"status": "pending_payment"}, "$unset": {"processing_started_at": ""}})
        logger.exception("Guest job publication failed; safe retry remains available")
        raise
    return {"payment_status": "paid", "published": True, "job_id": job_id}
