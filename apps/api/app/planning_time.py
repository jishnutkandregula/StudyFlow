"""Resolve workspace wall times explicitly; use UTC for elapsed-time arithmetic."""

from __future__ import annotations

from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


class PlanningConflict(ValueError):
    """A constraint needs review before replacing the saved plan."""


def zone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError("Choose a valid IANA workspace timezone.") from exc


def instant(value: datetime, name: str | None) -> datetime:
    if name is None:
        if value.tzinfo is not None:
            raise PlanningConflict(
                "Confirm your workspace timezone before using offset timestamps."
            )
        return value
    if value.tzinfo is not None:
        return value.astimezone(timezone.utc)
    tz = zone(name)
    candidates = set()
    for fold in (0, 1):
        candidate = value.replace(tzinfo=tz, fold=fold).astimezone(timezone.utc)
        if candidate.astimezone(tz).replace(tzinfo=None) == value:
            candidates.add(candidate)
    if len(candidates) != 1:
        kind = "ambiguous" if candidates else "nonexistent"
        raise PlanningConflict(
            f"{value.isoformat()} is a {kind} local time in {name}. "
            "Review that time; imported timestamps must include their explicit offset."
        )
    return candidates.pop()


def wall(day: date, clock: time, name: str | None) -> datetime:
    return instant(datetime.combine(day, clock), name)


def local_day(value: datetime, name: str | None) -> date:
    return value.astimezone(zone(name)).date() if name else value.date()
