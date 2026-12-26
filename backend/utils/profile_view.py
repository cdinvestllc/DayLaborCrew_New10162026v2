"""Field-whitelisted user views; contact details only for authorized viewers."""
from database import db
from datetime import datetime, timezone
from utils.geocoding import valid_coords

PUBLIC_FIELDS = (
    "id", "name", "display_name", "username", "display_name_mode", "role", "bio", "trade", "skills", "rating", "rating_count", "jobs_completed",
    "availability", "portfolio", "company_name", "created_at", "profile_photo", "logo",
    "transportation", "certifications", "is_verified_contractor", "verified_contractor_at",
    "is_verified_worker", "verified_worker_at", "website", "years_in_business", "times_hired",
    "employee_count", "pricing_info", "service_qa",
)
STAFF_ROLES = ("admin", "super_admin")


def user_coords(user: dict):
    """Returns (lat, lng) from location or legacy top-level fields, or None."""
    loc = user.get("location") if isinstance(user.get("location"), dict) else {}
    return valid_coords(loc.get("lat"), loc.get("lng")) or valid_coords(user.get("lat"), user.get("lng"))


def mask_phone(phone):
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    return f"•••-•••-{digits[-4:]}" if len(digits) >= 4 else None


def mask_email(email):
    if not email or "@" not in email:
        return None
    name, domain = email.split("@", 1)
    return f"{name[:1]}•••@{domain}"


async def has_paid_job_connection(viewer: dict | None, target: dict, job_id: str | None) -> bool:
    """A marketplace unlock is valid only for the exact paid job and both participants."""
    if not viewer or not job_id:
        return False
    if viewer.get("role") not in ("crew", "contractor") or target.get("role") not in ("crew", "contractor"):
        return False
    if viewer.get("role") == target.get("role"):
        return False
    contractor_id = viewer["id"] if viewer.get("role") == "contractor" else target["id"]
    crew_id = viewer["id"] if viewer.get("role") == "crew" else target["id"]
    job = await db.jobs.find_one({
        "id": job_id, "contractor_id": contractor_id, "wallet_post_paid": True,
        "post_payment_ledger_id": {"$exists": True},
    }, {"_id": 1})
    if not job:
        return False
    application = await db.job_applications.find_one({
        "job_id": job_id, "contractor_id": contractor_id, "crew_id": crew_id,
        "status": "submitted", "payment_ledger_id": {"$exists": True},
    }, {"_id": 1})
    return bool(application)


async def has_contact_access(viewer: dict | None, target: dict) -> bool:
    """Self/staff, a paired paid job connection, or a legacy separately-paid unlock."""
    if not viewer:
        return False
    if viewer["id"] == target["id"] or viewer.get("role") in STAFF_ROLES:
        return True
    contractor_id = viewer["id"] if viewer.get("role") == "contractor" else target["id"]
    crew_id = viewer["id"] if viewer.get("role") == "crew" else target["id"]
    if viewer.get("role") in ("crew", "contractor") and target.get("role") in ("crew", "contractor") and viewer.get("role") != target.get("role"):
        application = await db.job_applications.find_one({
            "contractor_id": contractor_id, "crew_id": crew_id, "status": "submitted",
            "payment_ledger_id": {"$exists": True},
        }, {"_id": 0, "job_id": 1})
        if application and await has_paid_job_connection(viewer, target, application.get("job_id")):
            return True
    return bool(await db.contact_unlocks.find_one({
        "$or": [
            {"buyer_id": viewer["id"], "target_id": target["id"]},
            {"buyer_id": target["id"], "target_id": viewer["id"]},
        ]
    }, {"_id": 1}))


async def build_user_view(target: dict, viewer: dict | None, include_coords: bool = False) -> dict:
    view = {k: target.get(k) for k in PUBLIC_FIELDS if k in target}
    view["display_name"] = target.get("username") if target.get("display_name_mode") == "username" else target.get("name")
    view.setdefault("portfolio", [])
    # Expose only a boolean promotion marker; never publish the boost expiry timestamp.
    view["is_profile_boosted"] = False
    boost_expiry = target.get("profile_boost_expires_at") if target.get("role") == "crew" else None
    if boost_expiry:
        try:
            parsed_boost_expiry = datetime.fromisoformat(str(boost_expiry).replace("Z", "+00:00"))
            parsed_boost_expiry = parsed_boost_expiry if parsed_boost_expiry.tzinfo else parsed_boost_expiry.replace(tzinfo=timezone.utc)
            view["is_profile_boosted"] = parsed_boost_expiry > datetime.now(timezone.utc)
        except (TypeError, ValueError):
            view["is_profile_boosted"] = False
    now = datetime.now(timezone.utc)
    for badge_field, expiry_field in (("is_verified_worker", "verified_worker_expires_at"), ("is_verified_contractor", "verified_expires_at")):
        expiry = target.get(expiry_field)
        if view.get(badge_field) and expiry:
            try:
                expiry_dt = datetime.fromisoformat(str(expiry).replace("Z", "+00:00"))
                expiry_dt = expiry_dt if expiry_dt.tzinfo else expiry_dt.replace(tzinfo=timezone.utc)
                if expiry_dt <= now:
                    view[badge_field] = False
            except ValueError:
                view[badge_field] = False
    privacy = target.get("privacy") or {}
    is_self = bool(viewer) and viewer["id"] == target["id"]
    hide_location = (privacy.get("hide_location") or target.get("hide_location")) and not is_self
    access = await has_contact_access(viewer, target)

    loc = target.get("location") if isinstance(target.get("location"), dict) else {}
    coords = user_coords(target)
    view["location"] = {"city": "" if hide_location else (loc.get("city") or ""), "state": "" if hide_location else (loc.get("state") or "")}
    if coords and include_coords and not hide_location:
        # Reveal exact coordinates only to the profile owner, staff, or a viewer
        # with an accepted shared job / paid contact unlock. Other authorized
        # viewers receive a coarse map point (roughly 1 km precision).
        exact_location_access = is_self or bool(viewer and viewer.get("role") in STAFF_ROLES) or access
        decimals = 6 if exact_location_access else 2
        view["location"].update({
            "lat": round(coords[0], decimals),
            "lng": round(coords[1], decimals),
        })
    view["contact_access"] = access
    if access:
        view["phone"] = None if privacy.get("hide_phone") and not is_self else target.get("phone")
        view["email"] = None if privacy.get("hide_email") and not is_self else target.get("email")
        if not hide_location:
            view["address"] = target.get("address") or loc.get("address")
    else:
        view["phone_masked"] = mask_phone(target.get("phone"))
        view["email_masked"] = mask_email(target.get("email"))
    return view


async def reputation(user: dict) -> dict:
    """Trust metrics from real job/rating history; components without data are left out, never invented."""
    uid = user["id"]
    as_crew = user.get("role") == "crew"
    match = {"crew_accepted": uid} if as_crew else {"contractor_id": uid}
    jobs = await db.jobs.find(match, {"_id": 0, "status": 1, "contractor_id": 1}).to_list(2000)
    completed = [j for j in jobs if j["status"] == "completed"]
    cancelled = [j for j in jobs if j["status"] == "cancelled"]
    finished = len(completed) + len(cancelled) + sum(1 for j in jobs if j["status"] == "closed")
    rating, count = float(user.get("rating") or 0), int(user.get("rating_count") or 0)
    repeat = 0
    if as_crew:
        per = {}
        for j in completed:
            per[j["contractor_id"]] = per.get(j["contractor_id"], 0) + 1
        repeat = sum(1 for n in per.values() if n >= 2)
    completion_rate = len(completed) / finished if finished else None
    parts = []
    if count:
        parts.append((40, rating / 5))
    if completion_rate is not None:
        parts.append((30, completion_rate))
    if completed:
        parts.append((20, min(len(completed), 20) / 20))
    if as_crew and completed:
        parts.append((10, min(repeat, 3) / 3))
    score = round(100 * sum(w * v for w, v in parts) / sum(w for w, _ in parts)) if parts else None
    badges = []
    if count >= 5 and rating >= 4.5:
        badges.append("top_rated")
    if finished >= 5 and (completion_rate or 0) >= 0.9:
        badges.append("reliable")
    if repeat >= 1:
        badges.append("repeat_hire")
    if len(completed) >= 25:
        badges.append("experienced")
    return {
        "trust_score": score,
        "completed_jobs": len(completed),
        "completion_rate": round(completion_rate * 100) if completion_rate is not None else None,
        "cancellation_rate": round(100 * len(cancelled) / len(jobs)) if (jobs and not as_crew) else None,
        "repeat_hires": repeat if as_crew else None,
        "response_time": None,
        "badges": badges,
    }


async def rating_breakdown(user_id: str) -> dict:
    """Return a public 1–5 star distribution using visible ratings only."""
    docs = await db.ratings.find(
        {"rated_id": user_id, "hidden": {"$ne": True}},
        {"_id": 0, "stars": 1},
    ).to_list(5000)
    counts = {str(star): 0 for star in range(1, 6)}
    for doc in docs:
        try:
            stars = int(doc.get("stars"))
            if 1 <= stars <= 5:
                counts[str(stars)] += 1
        except (TypeError, ValueError):
            continue
    total = sum(counts.values())
    percentages = {star: round(count * 100 / total) if total else 0 for star, count in counts.items()}
    return {"total": total, "counts": counts, "percentages": percentages}
