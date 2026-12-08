"""Versioned capacity bounds and concrete reserve around a validated schedule.

Pure standard library: the scheduler supplies its normalized intervals and output.
A greedy scheduling failure is not a proof of infeasibility.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Optional

VERSION = 1
HORIZON_DAYS = 120
HEALTHY_RATIO = 0.20
HEALTHY_MINUTES = 30
URGENT_RATIO = 0.05
MIN_SESSION = 15
MIN_FOCUS = 25
Interval = tuple[datetime, datetime]


def minutes(left: datetime, right: datetime) -> int:
    return max(0, int((right - left).total_seconds() // 60))


def subtract(intervals: list[Interval], blocked: list[Interval]) -> list[Interval]:
    result = []
    for start, end in intervals:
        cursor = start
        for left, right in sorted(blocked):
            if right <= cursor or left >= end:
                continue
            if left > cursor:
                result.append((cursor, min(left, end)))
            cursor = max(cursor, right)
        if cursor < end:
            result.append((cursor, end))
    return result


def gap_upper(length: int, focus: int, gap: int) -> int:
    """Relax task-specific tail rules; never understate what could feasibly fit."""
    return max(
        (
            min(n * focus, length - (n - 1) * gap)
            for n in range(1, (length + gap) // (MIN_SESSION + gap) + 1)
            if min(n * focus, length - (n - 1) * gap) >= n * MIN_SESSION
        ),
        default=0,
    )


def reserve(intervals: list[Interval], cap: int, focus: int, gap: int) -> int:
    """Construct insertable focus blocks, not hypothetical short task tails."""
    return _reserve_with_cursor(intervals, cap, focus, gap)[0]


def _reserve_with_cursor(
    intervals: list[Interval], cap: int, focus: int, gap: int,
    cursor: Optional[datetime] = None,  # noqa: UP045
) -> tuple[int, Optional[datetime]]:  # noqa: UP045
    total = 0
    minimum = min(MIN_FOCUS, focus)
    for left, right in intervals:
        left = max(left, cursor) if cursor else left
        while minutes(left, right) >= minimum and cap - total >= minimum:
            size = min(focus, minutes(left, right), cap - total)
            total += size
            cursor = left + timedelta(minutes=size + gap)
            left = cursor
    return total, cursor


def assess(
    *,
    days: list[dict[str, Any]],
    tasks: list[dict[str, Any]],
    sessions: list[dict[str, Any]],
    as_of: datetime,
    horizon_end: datetime,
    timezone: str,
    revision: str,
    focus: int,
    gap: int,
    pending_ids: list[str],
    excluded_ids: list[str],
) -> dict[str, Any]:
    """Days contain disjoint UTC free intervals before locks; sessions are validated."""
    delta = timedelta(minutes=gap)
    locks = [s for s in sessions if s["locked"]]
    all_blocked = [(s["start"] - delta, s["end"] + delta) for s in sessions]
    lock_blocked = [(s["start"] - delta, s["end"] + delta) for s in locks]

    def capacity(cutoff: datetime) -> tuple[int, int, int, list[dict[str, Any]]]:
        calendar = upper = buffer = 0
        daily = []
        reserve_cursor = None
        for day in sorted(days, key=lambda item: item["date"]):
            free = [(a, min(b, cutoff)) for a, b in day["free"] if a < cutoff]
            day_sessions = [s for s in sessions if s["day"] == day["date"]]
            day_locks = [s for s in locks if s["day"] == day["date"]]
            # Later locks still consume this local day's cap at an earlier checkpoint.
            locked_total = sum(s["minutes"] for s in day_locks)
            locked_before = sum(
                minutes(s["start"], min(s["end"], cutoff)) for s in day_locks if s["start"] < cutoff
            )
            flex = subtract(free, lock_blocked)
            cap = max(0, day["cap"] - locked_total)
            calendar_day = min(cap, sum(minutes(a, b) for a, b in flex)) + locked_before
            upper_day = (
                min(cap, sum(gap_upper(minutes(a, b), focus, gap) for a, b in flex)) + locked_before
            )
            scheduled = sum(s["minutes"] for s in day_sessions)
            spare, reserve_cursor = _reserve_with_cursor(
                subtract(free, all_blocked), max(0, day["cap"] - scheduled),
                focus, gap, reserve_cursor,
            )
            calendar += calendar_day
            upper += upper_day
            buffer += spare
            daily.append(
                {
                    "date": day["date"],
                    "calendar_capacity_minutes": calendar_day,
                    "focus_capacity_upper_bound_minutes": upper_day,
                    "scheduled_minutes": scheduled,
                    "insertable_buffer_minutes": spare,
                    "daily_cap_minutes": day["cap"],
                    "excluded_minutes": day["excluded_minutes"],
                }
            )
        return calendar, upper, buffer, daily

    checkpoints = []
    for deadline in sorted({t["deadline"] for t in tasks}):
        due = [t for t in tasks if t["deadline"] <= deadline]
        demand = sum(t["minutes"] for t in due)
        cal, bound, spare, _ = capacity(deadline)
        checkpoints.append(
            {
                "deadline": deadline.isoformat(),
                "task_ids": [t["id"] for t in due],
                "required_minutes": demand,
                "calendar_capacity_minutes": cal,
                "capacity_upper_bound_minutes": bound,
                "insertable_buffer_minutes": spare,
                "slack_minutes": bound - demand,
                "buffer_ratio": spare / (demand + spare) if demand + spare else None,
            }
        )
    calendar, upper, buffer, daily = capacity(horizon_end)
    required = sum(t["minutes"] for t in tasks)
    scheduled = sum(s["minutes"] for s in sessions)
    unplaced = required - scheduled
    if unplaced < 0:
        raise ValueError("Invalid schedule: more work scheduled than requested")
    reasons: list[dict[str, Any]] = []
    limitations = []
    if pending_ids:
        limitations.append("Some coursework needs a deadline and is excluded from capacity totals.")
        reasons.append({"code": "undated_work", "task_ids": pending_ids})
    if excluded_ids:
        limitations.append("Work beyond the 120-day horizon is excluded from capacity totals.")
        reasons.append({"code": "outside_horizon", "task_ids": excluded_ids})
    if not calendar and required:
        reasons.append({"code": "no_availability"})
    overdue = [t["id"] for t in tasks if t["deadline"] <= as_of]
    if overdue:
        reasons.append({"code": "past_due", "task_ids": overdue})
    deficit = [p for p in checkpoints if p["slack_minutes"] < 0]
    urgent = [
        p
        for p in checkpoints
        if datetime.fromisoformat(p["deadline"]) <= as_of + timedelta(hours=24)
        and (p["buffer_ratio"] or 0) < URGENT_RATIO
    ]
    weak = [
        p
        for p in checkpoints
        if (p["buffer_ratio"] or 0) < HEALTHY_RATIO
        or p["insertable_buffer_minutes"] < HEALTHY_MINUTES
    ]
    bottleneck = (
        min(checkpoints, key=lambda p: (p["slack_minutes"], p["deadline"])) if checkpoints else None
    )
    feasibility = "scheduled"
    status = None
    summary = "Add coursework to assess your week."
    if deficit:
        bottleneck = min(deficit, key=lambda p: (p["slack_minutes"], p["deadline"]))
        status, feasibility = "overloaded", "proven_infeasible"
        reasons.insert(
            0,
            {
                "code": "deadline_capacity_shortfall",
                **bottleneck,
                "shortfall_minutes": -bottleneck["slack_minutes"],
            },
        )
        summary = (
            f"At least {-bottleneck['slack_minutes']} minutes cannot fit before a deadline. "
            "More availability, a changed commitment, or an extension is needed."
        )
    elif unplaced:
        status, feasibility = "at_risk", "unresolved"
        reasons.insert(
            0, {"code": "work_unplaced", "minutes": unplaced, "task_ids": [t["id"] for t in tasks]}
        )
        summary = (
            f"This plan leaves {unplaced} minutes unplaced. "
            "The capacity bound does not prove another arrangement is impossible."
        )
    elif required:
        status = "on_track"
        summary = "All dated work fits, with usable reserve before every deadline."
        if urgent or weak:
            candidates = urgent or weak
            bottleneck = min(candidates, key=lambda p: (p["buffer_ratio"], p["deadline"]))
            status = "at_risk" if urgent else "tight"
            reasons.insert(0, {"code": "deadline_buffer_low", **bottleneck})
            # Name the scope. The card also shows reserve across the whole
            # window, and the two are routinely different — nothing spare
            # before Wednesday while the week as a whole still holds hours.
            # Stated without their scopes the two read as a contradiction,
            # and a student who thinks the numbers disagree stops trusting
            # any of them.
            spare = bottleneck["insertable_buffer_minutes"]
            lead = (
                "Nothing is spare before the tightest deadline"
                if spare == 0
                else f"Only {spare} minutes are spare before the tightest deadline"
            )
            summary = (
                f"All dated work is placed. {lead}; "
                "the totals below cover the whole window."
            )
    partial = bool(pending_ids or excluded_ids)
    if partial:
        summary = (
            "Dated work only. " + summary
            if required
            else "Add missing deadlines or review work outside the assessment period."
        )
    return {
        "assessment_version": VERSION,
        "input_revision": revision,
        "as_of": as_of.isoformat(),
        "timezone": timezone,
        "horizon_start": as_of.isoformat(),
        "horizon_end": horizon_end.isoformat(),
        "status": status,
        "completeness": "partial" if partial else "complete" if required else "empty",
        "feasibility": feasibility,
        "required_minutes": required,
        "scheduled_minutes": scheduled,
        "unscheduled_minutes": unplaced,
        "calendar_capacity_minutes": calendar,
        "focus_capacity_upper_bound_minutes": upper,
        "insertable_buffer_minutes": buffer,
        "buffer_ratio": buffer / (scheduled + buffer) if scheduled + buffer else None,
        "daily": daily,
        "deadlines": checkpoints,
        "bottleneck": bottleneck,
        "reasons": reasons,
        "summary": summary,
        "limitations": limitations,
    }
