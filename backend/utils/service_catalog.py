"""Canonical DayLaborCrew service catalog and legacy-data migration helpers.

The catalog is the single source of truth for worker skills, trades, client job
categories, and the marketplace fees attached to a service.
"""
import re
import uuid
from datetime import datetime, timezone

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from database import db


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def slugify_service(value: str) -> str:
    value = (value or "").strip().lower()
    value = re.sub(r"[^a-z0-9]+", "-", value)
    return value.strip("-")[:100]


def service_fee_snapshot(service: dict) -> dict:
    return {
        "service_id": service.get("id"),
        "service_number": service.get("service_number"),
        "service_code": service.get("service_code"),
        "service_name": service.get("name"),
        "service_slug": service.get("slug"),
        "service_category": service.get("category"),
        "application_fee_cents": int(service.get("application_fee_cents", 250)),
        "job_request_fee_cents": int(service.get("job_request_fee_cents", 750)),
        "currency": service.get("currency", "USD"),
    }


DEFAULT_SERVICES = [
    {"name": "General Labor", "category": "General Labor & Site Support", "description": "General site assistance, material handling, loading, unloading, and other short-term labor.", "icon": "🧰", "aliases": ["General Labour", "Laborer", "Laborers"]},
    {"name": "Jobsite Cleanup", "category": "General Labor & Site Support", "description": "Construction cleanup, debris collection, site organization, and post-task cleanup.", "icon": "🧹", "aliases": ["Site Cleanup", "Construction Cleanup"]},
    {"name": "Demolition", "category": "General Labor & Site Support", "description": "Non-structural demolition, tear-outs, and removal of approved materials.", "icon": "🔨", "aliases": ["Tear Out", "Tear-Out"]},
    {"name": "Moving & Hauling", "category": "General Labor & Site Support", "description": "Moving assistance, furniture handling, loading, unloading, and hauling.", "icon": "📦", "aliases": ["Moving/Hauling", "Moving", "Hauling"]},
    {"name": "Carpentry", "category": "Carpentry & Finish Work", "description": "General residential and light commercial carpentry and woodwork.", "icon": "🪚", "aliases": ["Carpenter", "Carpenters"]},
    {"name": "Framing", "category": "Carpentry & Finish Work", "description": "Wood and light-gauge framing, layout, and structural assembly assistance.", "icon": "🪵", "aliases": ["Wood Framing", "Metal Framing"]},
    {"name": "Finish Carpentry", "category": "Carpentry & Finish Work", "description": "Trim, doors, molding, finish details, and precision interior woodwork.", "icon": "🚪", "aliases": ["Trim Carpentry", "Finish Work"]},
    {"name": "Cabinetry & Installation", "category": "Carpentry & Finish Work", "description": "Cabinet assembly, fitting, installation, and related fixture work.", "icon": "🗄️", "aliases": ["Cabinetry", "Cabinet Installation"]},
    {"name": "Deck Building", "category": "Carpentry & Finish Work", "description": "Deck construction, repair, boards, railings, and outdoor wood structures.", "icon": "🏡", "aliases": ["Decks", "Deck Repair"]},
    {"name": "Electrical", "category": "Electrical, Plumbing & HVAC", "description": "Electrical installation, repair, wiring, fixtures, and related electrical work by qualified workers.", "icon": "⚡", "aliases": ["Electrical Work", "Electrician", "Electricians"]},
    {"name": "Plumbing", "category": "Electrical, Plumbing & HVAC", "description": "Plumbing installation, repair, piping, fixtures, and related plumbing work by qualified workers.", "icon": "🔧", "aliases": ["Plumber", "Plumbers"]},
    {"name": "HVAC", "category": "Electrical, Plumbing & HVAC", "description": "Heating, ventilation, air conditioning, installation, maintenance, and repair.", "icon": "❄️", "aliases": ["Heating and Cooling", "Heating & Cooling"]},
    {"name": "Painting", "category": "Interior & Exterior Finishes", "description": "Interior and exterior painting, surface preparation, staining, and finishing.", "icon": "🎨", "aliases": ["Painter", "Painters"]},
    {"name": "Drywall Installation & Repair", "category": "Interior & Exterior Finishes", "description": "Drywall hanging, patching, taping, mudding, sanding, and repair.", "icon": "🧱", "aliases": ["Drywall", "Dry Wall", "Sheetrock", "Drywall Repair"]},
    {"name": "Flooring Installation", "category": "Interior & Exterior Finishes", "description": "Installation and repair of common residential and commercial flooring.", "icon": "🪵", "aliases": ["Flooring", "Flooring Work"]},
    {"name": "Tile Setting", "category": "Interior & Exterior Finishes", "description": "Tile layout, cutting, setting, grouting, and tile repair.", "icon": "🔲", "aliases": ["Tile Work", "Tiling", "Tile Installation"]},
    {"name": "Insulation", "category": "Interior & Exterior Finishes", "description": "Insulation installation and removal for appropriate building applications.", "icon": "🧤", "aliases": ["Insulation Work"]},
    {"name": "Roofing", "category": "Exterior & Property Services", "description": "Roof installation, repair, shingles, flashing, and related roofing work.", "icon": "🏠", "aliases": ["Roofer", "Roofers"]},
    {"name": "Landscaping", "category": "Exterior & Property Services", "description": "Landscape installation, planting, edging, and outdoor property improvements.", "icon": "🌳", "aliases": ["Landscape", "Landscape Work"]},
    {"name": "Lawn Care", "category": "Exterior & Property Services", "description": "Mowing, trimming, edging, seasonal yard maintenance, and lawn care.", "icon": "🌱", "aliases": ["Lawn Maintenance", "Grass Cutting", "Mowing"]},
    {"name": "Fencing", "category": "Exterior & Property Services", "description": "Fence installation, repair, gates, and related property boundary work.", "icon": "🚧", "aliases": ["Fence Installation", "Fence Repair"]},
    {"name": "Pressure Washing", "category": "Exterior & Property Services", "description": "Pressure washing of suitable exterior surfaces, walkways, and outdoor areas.", "icon": "💦", "aliases": ["Power Washing"]},
    {"name": "Gutter Cleaning", "category": "Exterior & Property Services", "description": "Gutter cleaning, downspout clearing, and related exterior maintenance.", "icon": "🏡", "aliases": ["Gutter Service"]},
    {"name": "Concrete & Masonry", "category": "Concrete, Masonry & Specialty Work", "description": "Concrete placement and repair, block, brick, stone, mortar, and masonry work.", "icon": "🧱", "aliases": ["Concrete", "Concrete/Masonry", "Masonry", "Brickwork", "Stonework"]},
    {"name": "Welding", "category": "Concrete, Masonry & Specialty Work", "description": "Metal fabrication, welding, joining, and repair by qualified workers.", "icon": "🧑‍🏭", "aliases": ["Welder", "Welders", "Metal Fabrication"]},
    {"name": "Windows & Glass Installation", "category": "Concrete, Masonry & Specialty Work", "description": "Window, glass, screen, and related installation or repair work.", "icon": "🪟", "aliases": ["Glass/Windows", "Windows", "Glass Installation"]},
    {"name": "Cleaning", "category": "Cleaning & Property Care", "description": "Residential, commercial, turnover, and post-project cleaning services.", "icon": "🧽", "aliases": ["House Cleaning", "Commercial Cleaning", "Janitorial"]},
    {"name": "Appliance Installation", "category": "Cleaning & Property Care", "description": "Appliance placement, connection, and installation where permitted and qualified.", "icon": "🔌", "aliases": ["Appliance Setup"]},
    {"name": "Handyman & Property Maintenance", "category": "Cleaning & Property Care", "description": "Small repairs, routine upkeep, and general property maintenance tasks.", "icon": "🛠️", "aliases": ["Handyman", "Property Maintenance", "Maintenance"]},
]


def _service_doc(definition: dict, number: int) -> dict:
    now = now_iso()
    name = definition["name"].strip()
    return {
        "id": str(uuid.uuid4()),
        "service_number": number,
        "service_code": f"DLC-SVC-{number:06d}",
        "name": name,
        "description": definition.get("description", ""),
        "icon": definition.get("icon", "🛠️"),
        "icon_image_url": definition.get("icon_image_url"),
        "slug": slugify_service(name),
        "category": definition.get("category", "General Services"),
        "aliases": sorted({str(a).strip() for a in definition.get("aliases", []) if str(a).strip()}),
        "application_fee_cents": int(definition.get("application_fee_cents", 250)),
        "job_request_fee_cents": int(definition.get("job_request_fee_cents", 750)),
        "currency": "USD",
        "is_active": True,
        "sort_order": int(definition.get("sort_order", 100)),
        "created_at": now,
        "updated_at": now,
        "created_by": "system",
        "updated_by": "system",
        "schema_version": 1,
    }


async def next_service_number() -> int:
    counter = await db.counters.find_one_and_update(
        {"_id": "service_catalog"},
        {"$inc": {"value": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return int(counter["value"])


def build_service_lookup(services: list[dict]) -> tuple[dict, dict]:
    by_id = {s["id"]: s for s in services if s.get("id")}
    by_name = {}
    for service in services:
        for value in [service.get("name"), service.get("slug"), *(service.get("aliases") or [])]:
            key = slugify_service(str(value or ""))
            if key:
                by_name[key] = service
    return by_id, by_name


async def find_active_service(service_id: str = None, name: str = None) -> dict | None:
    if service_id:
        service = await db.service_catalog.find_one({"id": service_id, "is_active": True}, {"_id": 0})
        return service
    key = slugify_service(name or "")
    if not key:
        return None
    services = await db.service_catalog.find({"is_active": True}, {"_id": 0}).to_list(1000)
    _, by_name = build_service_lookup(services)
    return by_name.get(key)


async def ensure_service_catalog() -> None:
    """Seed one canonical catalog and migrate references from the old trade lists."""
    await db.service_catalog.create_index("slug", unique=True)
    await db.service_catalog.create_index("service_number", unique=True)
    await db.service_catalog.create_index("service_code", unique=True)
    await db.service_catalog.create_index([("is_active", 1), ("category", 1), ("sort_order", 1), ("name", 1)])

    existing_numbers = await db.service_catalog.find({}, {"service_number": 1, "_id": 0}).to_list(10000)
    current_max = max([int(x.get("service_number", 0)) for x in existing_numbers] or [0])
    await db.counters.update_one(
        {"_id": "service_catalog"}, {"$max": {"value": current_max}}, upsert=True
    )

    # Idempotently add any missing canonical defaults. Existing admin edits are retained.
    for definition in DEFAULT_SERVICES:
        slug = slugify_service(definition["name"])
        if await db.service_catalog.find_one({"slug": slug}, {"_id": 1}):
            continue
        number = await next_service_number()
        doc = _service_doc(definition, number)
        try:
            await db.service_catalog.insert_one(doc)
        except DuplicateKeyError:
            # Another startup/request may have seeded the same slug concurrently.
            await db.service_catalog.delete_one({"id": doc["id"]})

    marker = await db.system_migrations.find_one({"_id": "service_catalog_v1"})
    if marker:
        # Idempotent one-time follow-up for environments that already ran the
        # original catalog migration before required service selection existed.
        selection_marker = await db.system_migrations.find_one({"_id": "service_catalog_v2_selection"})
        if not selection_marker:
            await db.users.update_many(
                {
                    "role": {"$in": ["crew", "contractor"]},
                    "$or": [{"service_ids": {"$exists": False}}, {"service_ids": {"$size": 0}}],
                },
                {"$set": {"service_selection_required": True}},
            )
            await db.system_migrations.update_one(
                {"_id": "service_catalog_v2_selection"},
                {"$set": {"completed_at": now_iso(), "version": 2}},
                upsert=True,
            )
        return

    services = await db.service_catalog.find({}, {"_id": 0}).to_list(10000)
    by_id, by_name = build_service_lookup(services)

    # Migrate legacy trade documents to aliases in the canonical catalog mapping.
    legacy_trades = await db.trades.find({}, {"_id": 0, "name": 1}).to_list(1000)
    for legacy in legacy_trades:
        old_name = str(legacy.get("name") or "").strip()
        canonical = by_name.get(slugify_service(old_name))
        if canonical and old_name and old_name.casefold() != canonical["name"].casefold():
            aliases = set(canonical.get("aliases") or [])
            aliases.add(old_name)
            await db.service_catalog.update_one(
                {"id": canonical["id"]}, {"$set": {"aliases": sorted(aliases), "updated_at": now_iso()}}
            )
            canonical["aliases"] = sorted(aliases)
            by_name[slugify_service(old_name)] = canonical

    # Migrate current user selections. Old text is retained only in legacy_* fields
    # when it cannot be mapped; the live skill/trade fields become catalog names.
    async for user in db.users.find({}, {"_id": 0, "id": 1, "role": 1, "trade": 1, "skills": 1,
                                         "service_ids": 1, "primary_service_id": 1}):
        selected = []
        for service_id in user.get("service_ids") or []:
            if service_id in by_id and service_id not in selected:
                selected.append(service_id)
        raw_values = [user.get("trade")] + list(user.get("skills") or [])
        legacy_unmapped = []
        for raw in raw_values:
            item = by_name.get(slugify_service(str(raw or "")))
            if item and item["id"] not in selected:
                selected.append(item["id"])
            elif raw and not item and str(raw).strip() not in legacy_unmapped:
                legacy_unmapped.append(str(raw).strip())
        primary = user.get("primary_service_id")
        if primary not in selected:
            trade_match = by_name.get(slugify_service(user.get("trade") or ""))
            primary = trade_match["id"] if trade_match and trade_match["id"] in selected else (selected[0] if selected else None)
        canonical_names = [by_id[sid]["name"] for sid in selected if sid in by_id]
        update = {"service_ids": selected, "primary_service_id": primary,
                  "skills": canonical_names,
                  "trade": by_id[primary]["name"] if primary in by_id else "",
                  "service_selection_required": user.get("role") in ("crew", "contractor") and not bool(selected)}
        if legacy_unmapped:
            update["legacy_service_labels"] = legacy_unmapped
        await db.users.update_one({"id": user["id"]}, {"$set": update})

    # Backfill job references and immutable fee snapshots for existing listings.
    async for job in db.jobs.find({}, {"_id": 0, "id": 1, "trade": 1, "service_id": 1,
                                       "application_fee_cents": 1, "job_request_fee_cents": 1}):
        service = by_id.get(job.get("service_id")) if job.get("service_id") else None
        service = service or by_name.get(slugify_service(job.get("trade") or ""))
        if not service:
            continue
        snapshot = service_fee_snapshot(service)
        update = {k: v for k, v in snapshot.items() if k not in ("job_request_fee_cents",)}
        update["job_request_fee_cents"] = int(job.get("job_request_fee_cents", 750))
        update["application_fee_cents"] = int(job.get("application_fee_cents", 250))
        await db.jobs.update_one({"id": job["id"]}, {"$set": update})

    await db.system_migrations.update_one(
        {"_id": "service_catalog_v1"},
        {"$set": {"completed_at": now_iso(), "version": 1}},
        upsert=True,
    )
    await db.system_migrations.update_one(
        {"_id": "service_catalog_v2_selection"},
        {"$set": {"completed_at": now_iso(), "version": 2}},
        upsert=True,
    )
