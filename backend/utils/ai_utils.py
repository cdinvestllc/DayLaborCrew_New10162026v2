import json
import logging
from utils.geocoding import distance_between, valid_coords
from utils.profile_view import user_coords

logger = logging.getLogger(__name__)
NOTIFY_THRESHOLD = 0.6


def job_coords(job: dict):
    loc = job.get("location") or {}
    return valid_coords(loc.get("lat"), loc.get("lng"))


def _words(text: str) -> set:
    return {w for w in "".join(ch.lower() if ch.isalnum() else " " for ch in (text or "")).split() if len(w) > 2}


def score_match(job: dict, crew: dict) -> tuple[float, str, float | None]:
    """Deterministic 0-1 score using Service Catalog, skills, proximity, quality, and fit."""
    reasons = []
    score = 0.0
    job_trade = (job.get("trade") or "").strip().lower()
    crew_trade = (crew.get("trade") or "").strip().lower()
    job_service_id = job.get("service_id")
    crew_service_ids = set(crew.get("service_ids") or [])

    if job_service_id and job_service_id in crew_service_ids:
        score += 0.35
        reasons.append("Service Catalog match")
    elif job_trade and crew_trade == job_trade:
        score += 0.30
        reasons.append("trade match")

    skills = {str(s).lower() for s in crew.get("skills") or [] if isinstance(s, str)}
    job_terms = _words(f"{job.get('title', '')} {job.get('description', '')} {job_trade}")
    overlap = {skill for skill in skills if skill in job_terms or any(word in job_terms for word in _words(skill))}
    if overlap:
        score += min(0.15, 0.05 * len(overlap))
        reasons.append("relevant skills")

    dist = distance_between(job_coords(job), user_coords(crew))
    matching_radius = min(max(float(job.get("matching_radius_miles") or 50), 1), 250)
    if dist is None:
        score += 0.02
    else:
        score += 0.20 * max(0.0, 1 - dist / matching_radius)
        if dist <= 15:
            reasons.append(f"{dist:.0f} mi away")

    try:
        rating = min(max(float(crew.get("rating") or 0), 0), 5)
    except (TypeError, ValueError):
        rating = 0.0
    score += 0.15 * rating / 5
    try:
        completed = max(0, int(crew.get("jobs_completed") or 0))
    except (TypeError, ValueError):
        completed = 0
    score += 0.10 * min(completed, 20) / 20

    if crew.get("transportation"):
        score += 0.025
        reasons.append("transportation listed")
    certifications = crew.get("certifications") or []
    if certifications:
        score += 0.025
        reasons.append("certifications listed")
    if crew.get("is_verified_worker"):
        score += 0.025
        reasons.append("verified profile")

    return round(min(score, 1.0), 3), ", ".join(reasons) or "available nearby", dist


def eligible_crew(job: dict, crew_candidates: list, min_results: int = 3) -> list:
    """Active, available crew inside the job's configured matching radius."""
    origin = job_coords(job)
    pool = [c for c in crew_candidates if c.get("availability") and c.get("is_active", True)
            and c["id"] not in (job.get("crew_accepted") or [])]
    if not origin:
        return pool
    radius = min(max(float(job.get("matching_radius_miles") or 50), 1), 250)
    return [
        crew for crew in pool
        if (distance := distance_between(origin, user_coords(crew))) is None or distance <= radius
    ]


def _parse_json(raw: str):
    raw = raw.strip()
    if "```" in raw:
        raw = raw.split("```")[1]
        raw = raw[4:] if raw.startswith("json") else raw
    return json.loads(raw.strip())


async def ai_match_crew_for_job(job: dict, crew_candidates: list) -> list:
    """Rank eligible crew; AI may adjust scores but never adds IDs or bypasses eligibility."""
    pool = eligible_crew(job, crew_candidates)
    if not pool:
        return []
    base = {}
    for c in pool:
        s, reason, dist = score_match(job, c)
        base[c["id"]] = {"crew_id": c["id"], "score": s, "reason": reason,
                         "distance_miles": round(dist, 1) if dist is not None else None, "source": "rules"}
    top = sorted(base.values(), key=lambda m: (-m["score"], m["crew_id"]))[:20]
    try:
        from utils.ai_provider import complete_chat

        by_id = {c["id"]: c for c in pool}
        system_prompt = (
            "You score worker fit for a blue collar job. Consider Service Catalog IDs, trade, skills, "
            "certifications, transportation, distance, rating, verified status and work history. "
            "All supplied workers have already passed availability and distance eligibility filters. "
            "Return ONLY a JSON array: "
            '[{"crew_id":"id","score":0.0-1.0,"reason":"max 12 words"}]. Use only the given crew_id values.'
        )
        payload = {
            "job": {"title": job.get("title"), "trade": job.get("trade"), "service_id": job.get("service_id"),
                    "description": (job.get("description") or "")[:300], "crew_needed": job.get("crew_needed", 1)},
            "workers": [{"crew_id": m["crew_id"], "trade": by_id[m["crew_id"]].get("trade", ""),
                         "service_ids": (by_id[m["crew_id"]].get("service_ids") or [])[:50],
                         "skills": (by_id[m["crew_id"]].get("skills") or [])[:12],
                         "certifications": [
                             (item.get("name") if isinstance(item, dict) else str(item))[:120]
                             for item in (by_id[m["crew_id"]].get("certifications") or [])[:12]
                         ],
                         "rating": by_id[m["crew_id"]].get("rating", 0),
                         "jobs_completed": by_id[m["crew_id"]].get("jobs_completed", 0),
                         "transportation": by_id[m["crew_id"]].get("transportation"),
                         "is_verified_worker": bool(by_id[m["crew_id"]].get("is_verified_worker")),
                         "distance_miles": m["distance_miles"]}
                        for m in top],
        }
        ai = _parse_json(await complete_chat(system_prompt, json.dumps(payload)))
        for item in ai if isinstance(ai, list) else []:
            cid = item.get("crew_id") if isinstance(item, dict) else None
            if cid not in base:
                continue
            try:
                ai_score = min(max(float(item.get("score")), 0.0), 1.0)
            except (TypeError, ValueError):
                continue
            m = base[cid]
            m["score"] = round(0.5 * m["score"] + 0.5 * ai_score, 3)
            m["reason"] = str(item.get("reason") or m["reason"])[:120]
            m["source"] = "ai"
    except Exception as e:
        logger.warning(f"AI matching unavailable, using rule-based scores: {type(e).__name__}")
    ranked = sorted(base.values(), key=lambda m: (-m["score"], m["crew_id"]))
    limit = max(3, int(job.get("crew_needed") or 1) * 3)
    for i, m in enumerate(ranked):
        m["notify"] = m["score"] >= NOTIFY_THRESHOLD and i < limit
    return ranked


async def generate_smart_job_matches(jobs: list, crew_member: dict) -> list:
    """Sort jobs by deterministic fit; AI may reorder only known job IDs when available."""
    if not jobs:
        return jobs
    for job in jobs:
        score, reason, distance = score_match(job, crew_member)
        job["match_score"] = score
        job["match_reason"] = reason
        job["distance_miles"] = round(distance, 1) if distance is not None else None

    ranked = sorted(jobs, key=lambda job: (-job["match_score"], job["id"]))
    try:
        from utils.ai_provider import complete_chat

        system_prompt = "Order jobs best to worst for this worker. Return ONLY a JSON array of the given job ids."
        summary = [
            {
                "id": job["id"],
                "title": job["title"],
                "trade": job.get("trade"),
                "pay": job.get("pay_rate"),
                "distance_miles": job["distance_miles"],
            }
            for job in ranked[:15]
        ]
        worker = {
            "trade": crew_member.get("trade", ""),
            "skills": (crew_member.get("skills") or [])[:8],
            "transportation": crew_member.get("transportation"),
        }
        ordered = _parse_json(
            await complete_chat(system_prompt, json.dumps({"worker": worker, "jobs": summary}))
        )
        known = {job["id"] for job in ranked[:15]}
        order = [job_id for job_id in dict.fromkeys(ordered if isinstance(ordered, list) else []) if job_id in known]
        positions = {job_id: index for index, job_id in enumerate(order)}
        head = sorted(
            ranked[:15],
            key=lambda job: positions.get(job["id"], len(positions) + ranked.index(job)),
        )
        return head + ranked[15:]
    except Exception as exc:
        logger.warning(
            "Smart job ordering unavailable, using rule-based order: %s",
            type(exc).__name__,
        )
        return ranked
