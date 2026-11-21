"""Read-only recovery proposals; every candidate runs the deterministic planner."""

from __future__ import annotations

import hashlib
import json
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator

from app.flow_health import VERSION
from app.planner import (
    BusyTimeBlock,
    LockedSession,
    PlanningConflict,
    PlanningRequest,
    generate_plan,
    input_revision,
)
from app.planning_time import instant, local_day, zone
from app.ratelimit import rate_limit
from app.session import require_session

router = APIRouter(
    prefix="/api/v1/recovery",
    tags=["recovery"],
    dependencies=[
        Depends(require_session),
        Depends(rate_limit("recovery", 20, 600)),
    ],
)


class Disruption(BaseModel):
    kind: Literal[
        "replan", "missed", "unavailable_day", "unavailable_interval", "more_time", "new_event"
    ]
    task_id: Optional[str] = Field(default=None, max_length=200)  # noqa: UP045
    minutes: Optional[int] = Field(default=None, ge=1, le=10_080)  # noqa: UP045
    day: Optional[date] = None  # noqa: UP045
    session: Optional[LockedSession] = None  # noqa: UP045
    interval: Optional[BusyTimeBlock] = None  # noqa: UP045

    @model_validator(mode="after")
    def complete(self):
        required = {
            "missed": self.session,
            "unavailable_day": self.day,
            "unavailable_interval": self.interval,
            "new_event": self.interval,
            "more_time": self.task_id and self.minutes,
            "replan": True,
        }
        if not required[self.kind]:
            raise ValueError("The selected disruption is missing its details")
        return self


class Adjustments(BaseModel):
    focus_minutes: Optional[int] = Field(default=None, ge=25, le=120)  # noqa: UP045
    daily_caps: dict[date, int] = Field(default_factory=dict, max_length=120)
    unlock: list[LockedSession] = Field(default_factory=list, max_length=200)


class PreviewRequest(BaseModel):
    inputs: PlanningRequest
    baseline_revision: Optional[str] = Field(default=None, max_length=64)  # noqa: UP045
    assessment_version: int = VERSION
    disruption: Disruption
    adjustments: Adjustments = Field(default_factory=Adjustments)


class RevalidateRequest(BaseModel):
    request: PreviewRequest
    source_revision: str = Field(min_length=64, max_length=64)
    as_of: datetime
    proposal_id: str = Field(min_length=64, max_length=64)


def clock() -> datetime:
    return datetime.now(timezone.utc)


def snapshot_time(now: datetime) -> datetime:
    # Future whole-minute starts are stable while being reviewed within this minute.
    return now.replace(second=0, microsecond=0) + timedelta(
        minutes=bool(now.second or now.microsecond)
    )


def digest(value: Any) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode()).hexdigest()


def slot(lock: LockedSession, name: str) -> tuple:
    return (lock.task_id, instant(lock.starts_at, name), instant(lock.ends_at, name))


def _patch(data: PreviewRequest, as_of: datetime) -> tuple[PlanningRequest, dict, list[str]]:
    original = data.inputs
    name = original.timezone
    payload = original.model_dump(mode="json")
    # Never echo calendar event titles, including malicious/unexpected client labels.
    for block in payload["busy_time"]:
        block["label"] = "Calendar event"
    patch: dict[str, Any] = {}
    changes = []
    locks = {slot(lock, name) for lock in original.locked_sessions}
    unlock = {slot(lock, name) for lock in data.adjustments.unlock}
    if not unlock.issubset(locks):
        raise PlanningConflict("A selected lock changed. Review the current plan and try again.")
    if unlock:
        patch["locked_sessions"] = [
            lock.model_dump(mode="json")
            for lock in original.locked_sessions
            if slot(lock, name) not in unlock
        ]
        changes.append(f"Unlock {len(unlock)} selected session(s).")
    d = data.disruption
    if d.kind == "more_time":
        if d.task_id not in {t.id for t in original.tasks}:
            raise PlanningConflict("That assignment is no longer in your remaining work.")
        patch["tasks"] = [
            {**t, "estimated_minutes": t["estimated_minutes"] + d.minutes}
            if t["id"] == d.task_id
            else t
            for t in payload["tasks"]
        ]
        if any(t["estimated_minutes"] > 10_080 for t in patch["tasks"]):
            raise PlanningConflict("This estimate exceeds the supported 10,080-minute limit.")
        changes.append(f"Add {d.minutes} remaining minutes to the selected assignment.")
    elif d.kind == "unavailable_day":
        patch["blocked_dates"] = sorted(set(payload["blocked_dates"] + [d.day.isoformat()]))
        changes.append(f"No study on {d.day.isoformat()}.")
    elif d.kind in ("unavailable_interval", "new_event"):
        block = d.interval.model_dump(mode="json")
        block["label"] = "Calendar event"
        if d.kind == "unavailable_interval":
            block["source"] = "manual"
        patch["busy_time"] = payload["busy_time"] + [block]
        changes.append("Protect the selected unavailable interval.")
    elif d.kind == "missed":
        session = d.session
        if session.task_id not in {t.id for t in original.tasks}:
            raise PlanningConflict("That session's assignment is no longer active.")
        if slot(session, name) in locks and slot(session, name) not in unlock:
            raise PlanningConflict(
                "Select permission to unlock the missed session before previewing."
            )
        start, end = instant(session.starts_at, name), instant(session.ends_at, name)
        if start > as_of:
            raise PlanningConflict(
                "This session has not started. Use an unavailable interval instead."
            )
        if end > as_of:
            local = start.astimezone(zone(name))
            patch["busy_time"] = payload["busy_time"] + [
                dict(
                    date=local.date().isoformat(),
                    start_time=local.time().isoformat(),
                    end_time=end.astimezone(zone(name)).time().isoformat(),
                    starts_at=start.isoformat(),
                    ends_at=end.isoformat(),
                    source="manual",
                    label="Calendar event",
                )
            ]
        changes.append("Keep all remaining work; the missed session is not marked done.")
    payload.update(patch)
    payload["planning_start"] = as_of
    return PlanningRequest.model_validate(payload), patch, changes


def _calculate(request: PlanningRequest, as_of: datetime):
    return generate_plan(request.model_copy(update={"planning_start": as_of})).model_dump(
        mode="json"
    )


def preview(data: PreviewRequest, as_of: datetime) -> dict:
    if not data.inputs.timezone:
        raise PlanningConflict("Confirm your workspace timezone before reviewing recovery options.")
    revision = input_revision(data.inputs)
    if data.assessment_version != VERSION:
        raise HTTPException(409, "The assessment version changed. Reassess your plan.")
    if data.baseline_revision and data.baseline_revision != revision:
        raise HTTPException(409, "Planning inputs changed. Reassess or preview the current inputs.")
    baseline = None
    conflicts = []
    try:
        baseline = _calculate(data.inputs, as_of)
    except PlanningConflict as error:
        conflicts.append(str(error))
    base, patch, changes = _patch(data, as_of)
    variants = [("repack", "Repack within your constraints", base, patch, changes)]
    if data.adjustments.focus_minutes is not None:
        focus = data.adjustments.focus_minutes
        if not base.preferences or focus >= base.preferences.focus_session_minutes:
            raise PlanningConflict("Choose a shorter focus duration than your current preference.")
        preferences = base.preferences.model_dump(mode="json")
        preferences["focus_session_minutes"] = focus
        updated = {**base.model_dump(mode="json"), "preferences": preferences}
        variants.append(
            (
                "shorter",
                "Use shorter focus sessions",
                PlanningRequest(**updated),
                {**patch, "preferences": preferences},
                changes + [f"Change preferred focus duration to {focus} minutes."],
            )
        )
    if data.adjustments.daily_caps:
        if not base.preferences:
            raise PlanningConflict("Set a daily study cap before selecting extra capacity.")
        for day, cap in data.adjustments.daily_caps.items():
            old = base.daily_cap_overrides.get(day, base.preferences.max_study_minutes_per_day)
            if not 60 <= cap <= 720 or cap <= old:
                raise PlanningConflict(
                    "Selected daily caps must increase the current cap, up to 720 minutes."
                )
            if (
                not local_day(as_of, base.timezone)
                <= day
                < local_day(as_of, base.timezone) + timedelta(days=120)
            ):
                raise PlanningConflict("Select a day within the current 120-day assessment period.")
        caps = {**base.daily_cap_overrides, **data.adjustments.daily_caps}
        updated = {**base.model_dump(mode="json"), "daily_cap_overrides": caps}
        variants.append(
            (
                "capacity",
                "Increase capacity on selected days",
                PlanningRequest(**updated),
                {**patch, "daily_cap_overrides": {str(k): v for k, v in caps.items()}},
                changes
                + [
                    f"Set {day} study cap to {cap} minutes."
                    for day, cap in sorted(data.adjustments.daily_caps.items())
                ],
            )
        )
    options = []
    seen = set()
    disrupted = None
    for family, title, inputs, option_patch, constraints in variants:
        try:
            plan = _calculate(inputs, as_of)
            if family == "repack":
                disrupted = plan
            if family == "capacity":
                capacity = {
                    d["date"]: d["calendar_capacity_minutes"] for d in plan["flow_health"]["daily"]
                }
                if any(
                    cap > capacity.get(str(day), 0)
                    for day, cap in data.adjustments.daily_caps.items()
                ):
                    conflicts.append(
                        "A selected cap exceeds free time before your deadlines. "
                        "Choose a lower cap or another date."
                    )
                    continue
        except PlanningConflict as error:
            conflicts.append(str(error))
            continue
        signature = digest(plan["sessions"])
        if signature in seen:
            continue
        seen.add(signature)
        previous = {
            (s["task_id"], s["starts_at"], s["ends_at"])
            for s in (baseline or {}).get("sessions", [])
        }
        moved = sum(
            (s["task_id"], s["starts_at"], s["ends_at"]) not in previous
            for s in plan["sessions"]
            if not s["locked"]
        )
        options.append(
            dict(
                id=digest(
                    [
                        revision,
                        VERSION,
                        as_of.isoformat(),
                        data.disruption.model_dump(mode="json"),
                        option_patch,
                    ]
                ),
                family=family,
                title=title,
                patch=option_patch,
                plan=plan,
                constraints=constraints,
                moved_sessions=moved,
                explanation=plan["flow_health"]["summary"],
            )
        )
    ranks = {"on_track": 0, "tight": 1, "at_risk": 2, "overloaded": 3, None: 4}
    options.sort(
        key=lambda o: (
            o["plan"]["flow_health"]["completeness"] != "complete",
            ranks[o["plan"]["flow_health"]["status"]],
            o["plan"]["flow_health"]["unscheduled_minutes"],
            len(o["constraints"]),
            o["moved_sessions"],
            -(o["plan"]["flow_health"]["bottleneck"] or {}).get("insertable_buffer_minutes", 0),
            o["id"],
        )
    )
    return dict(
        source_revision=revision,
        assessment_version=VERSION,
        as_of=as_of.isoformat(),
        expires_at=(as_of + timedelta(minutes=5)).isoformat(),
        baseline=baseline,
        disrupted=disrupted,
        options=options,
        conflicts=list(dict.fromkeys(conflicts)),
    )


def outcome(option: dict) -> str:
    health = option["plan"]["flow_health"]
    evidence = {k: v for k, v in health.items() if k not in {"as_of", "horizon_start"}}
    return digest([option["patch"], option["plan"]["sessions"], evidence])


@router.post("/preview")
def create_preview(data: PreviewRequest):
    try:
        return preview(data, snapshot_time(clock()))
    except (PlanningConflict, ValueError) as error:
        raise HTTPException(
            422, str(error) if isinstance(error, PlanningConflict) else "Invalid recovery settings."
        ) from None


@router.post("/revalidate")
def revalidate(data: RevalidateRequest):
    now = clock()
    if (
        data.as_of.tzinfo is None
        or data.as_of > snapshot_time(now)
        or now >= data.as_of + timedelta(minutes=5)
    ):
        raise HTTPException(409, "This preview expired. Review fresh recovery options.")
    if data.source_revision != input_revision(data.request.inputs):
        raise HTTPException(409, "Your inputs changed. Review fresh recovery options.")
    try:
        old = preview(data.request, data.as_of)
        selected = next((o for o in old["options"] if o["id"] == data.proposal_id), None)
        if selected is None:
            raise HTTPException(409, "This option no longer matches the preview.")
        fresh = preview(data.request, snapshot_time(now))
        replacement = next((o for o in fresh["options"] if o["family"] == selected["family"]), None)
        crossed = any(
            data.as_of <= datetime.fromisoformat(s[key].replace("Z", "+00:00")) <= now
            for s in selected["plan"]["sessions"]
            for key in ("starts_at", "ends_at")
        )
        unchanged = (
            replacement is not None and not crossed and outcome(selected) == outcome(replacement)
        )
        return dict(ready=unchanged, preview=fresh, option=replacement if unchanged else None)
    except (PlanningConflict, ValueError) as error:
        raise HTTPException(
            422, str(error) if isinstance(error, PlanningConflict) else "Invalid recovery settings."
        ) from None
