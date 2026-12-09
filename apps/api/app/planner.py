from __future__ import annotations

import hashlib
import json
from datetime import date, datetime, time, timedelta, timezone
from enum import Enum
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, model_validator

from app.flow_health import HORIZON_DAYS, assess
from app.planning_time import PlanningConflict, instant, local_day, wall, zone


class RiskLevel(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class PlanHealth(str, Enum):
    """How realistic the plan is, from the student's point of view."""

    ON_TRACK = "on_track"
    TIGHT = "tight"
    AT_RISK = "at_risk"
    OVERLOADED = "overloaded"

    @classmethod
    def _missing_(cls, value: object):
        if value == "not_recoverable":
            return cls.OVERLOADED
        return None


# Shortest session worth suggesting when a gap is smaller than the preferred focus block.
MIN_FLEX_SESSION_MINUTES = 25


class Task(BaseModel):
    id: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=160)
    course: str = Field(min_length=1, max_length=80)
    due_date: date
    # Optional local due time. Without one, work may be scheduled until the end of due_date.
    due_at: Optional[datetime] = None  # noqa: UP045
    due_time: Optional[time] = None  # noqa: UP045 -- Python 3.9 runtime
    estimated_minutes: int = Field(gt=0, le=10_080)
    priority: int = Field(default=3, ge=1, le=5)
    course_weight: float = Field(default=1.0, gt=0, le=100)
    # What kind of work this is, from the estimator. Only used to label the
    # sessions it produces; the scheduling itself does not read it.
    category: Optional[str] = Field(default=None, max_length=40)  # noqa: UP045

    @property
    def session_label(self) -> str:
        """What a block of focus time on this task actually is.

        An exam is sat at a fixed hour — it is not work anyone does in
        50-minute blocks on a Tuesday evening. The estimate has always been
        prep time, but the sessions carried the exam's own title, so a plan
        read "Final Exam · Today 7:00 PM" and looked like it was announcing
        the exam itself. Alarming, and untrue.
        """
        if self.category != "exam":
            return self.title
        # A title that already describes preparation does not need telling:
        # "Midterm 2 review · prep" reads worse than leaving it alone.
        lowered = self.title.lower()
        if any(word in lowered for word in ("prep", "review", "study", "revision")):
            return self.title
        return f"{self.title} · prep"


class AvailabilityBlock(BaseModel):
    date: date
    start_time: time
    end_time: time

    @model_validator(mode="after")
    def ends_after_start(self) -> AvailabilityBlock:
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be later than start_time")
        return self


class RecurringAvailability(BaseModel):
    """A weekly study window. Monday is 0 and Sunday is 6."""

    day_of_week: int = Field(ge=0, le=6)
    start_time: time
    end_time: time
    is_day_off: bool = False

    @model_validator(mode="after")
    def ends_after_start(self) -> RecurringAvailability:
        if not self.is_day_off and self.end_time <= self.start_time:
            raise ValueError("end_time must be later than start_time")
        return self


class ProtectedTimeBlock(BaseModel):
    """A recurring commitment that must never receive a study session in V1."""

    label: str = Field(min_length=1, max_length=60)
    days_of_week: list[int] = Field(min_length=1, max_length=7)
    start_time: time
    end_time: time

    @model_validator(mode="after")
    def is_valid(self) -> ProtectedTimeBlock:
        if len(set(self.days_of_week)) != len(self.days_of_week) or any(
            day < 0 or day > 6 for day in self.days_of_week
        ):
            raise ValueError("days_of_week must contain unique values from 0 through 6")
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be later than start_time")
        return self


class BusyTimeBlock(BaseModel):
    """A one-time imported calendar event that must never receive a study session."""

    date: date
    start_time: time
    end_time: time
    label: str = Field(default="Calendar event", min_length=1, max_length=160)
    # Where it came from, so re-syncing one source replaces only its own blocks.
    source: Literal["google", "canvas", "manual"] = "google"
    starts_at: Optional[datetime] = None  # noqa: UP045
    ends_at: Optional[datetime] = None  # noqa: UP045

    @model_validator(mode="after")
    def ends_after_start(self) -> BusyTimeBlock:
        if (self.starts_at is None) != (self.ends_at is None):
            raise ValueError("Both busy interval endpoints are required")
        if self.starts_at is not None:
            if (
                self.starts_at.tzinfo is None
                or self.ends_at.tzinfo is None
                or self.ends_at <= self.starts_at
            ):
                raise ValueError("Imported busy intervals need ordered offset timestamps")
        if self.starts_at is None and self.end_time <= self.start_time:
            raise ValueError("end_time must be later than start_time")
        return self


class LockedSession(BaseModel):
    """A session the student pinned; it stays put and everything else plans around it."""

    task_id: str
    starts_at: datetime
    ends_at: datetime

    @model_validator(mode="after")
    def ends_after_start(self) -> LockedSession:
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be later than starts_at")
        return self


class MealWindow(BaseModel):
    start_time: time
    end_time: time

    @model_validator(mode="after")
    def ends_after_start(self) -> MealWindow:
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be later than start_time")
        return self


class PlanningPreferences(BaseModel):
    sleep_start: time = time(23, 0)
    wake_time: time = time(7, 0)
    meals: list[MealWindow] = Field(default_factory=list, max_length=2)
    focus_session_minutes: int = Field(default=50, ge=25, le=120)
    short_break_minutes: int = Field(default=10, ge=5, le=30)
    max_study_minutes_per_day: int = Field(default=360, ge=60, le=720)


class PlanningRequest(BaseModel):
    tasks: list[Task] = Field(default_factory=list, max_length=500)
    timezone: Optional[str] = Field(default=None, max_length=100)  # noqa: UP045
    daily_cap_overrides: dict[date, int] = Field(default_factory=dict, max_length=120)
    pending_task_ids: list[str] = Field(default_factory=list, max_length=500)
    # Explicit availability remains supported for a simple/manual request.
    availability: list[AvailabilityBlock] = Field(default_factory=list, max_length=1000)
    recurring_availability: list[RecurringAvailability] = Field(default_factory=list, max_length=50)
    protected_time: list[ProtectedTimeBlock] = Field(default_factory=list, max_length=50)
    busy_time: list[BusyTimeBlock] = Field(default_factory=list, max_length=2000)
    preferences: Optional[PlanningPreferences] = None  # noqa: UP045 -- Python 3.9 runtime
    # The student's current local time. Nothing is scheduled before it, so a plan generated
    # at 7 PM never suggests a session that already started at 9 AM.
    planning_start: Optional[datetime] = None  # noqa: UP045 -- Python 3.9 runtime
    locked_sessions: list[LockedSession] = Field(default_factory=list, max_length=200)
    # One-off days with no studying at all, e.g. "I can't do anything today".
    blocked_dates: list[date] = Field(default_factory=list, max_length=60)
    max_session_minutes: int = Field(default=90, ge=15, le=180)
    minimum_break_minutes: int = Field(default=10, ge=0, le=60)

    @model_validator(mode="after")
    def has_availability_source(self) -> PlanningRequest:
        if any(value < 60 or value > 720 for value in self.daily_cap_overrides.values()):
            raise ValueError("Daily cap overrides must be between 60 and 720 minutes")
        if self.timezone:
            zone(self.timezone)
        if len({task.id for task in self.tasks}) != len(self.tasks):
            raise ValueError("Each assignment must have a unique id")

        def check_local(value: object) -> None:
            if (
                isinstance(value, time) or (isinstance(value, datetime) and not self.timezone)
            ) and value.tzinfo is not None:
                raise ValueError("Planner times must be timezone-free student-local times")
            if isinstance(value, dict):
                for item in value.values():
                    check_local(item)
            elif isinstance(value, list):
                for item in value:
                    check_local(item)

        for task in self.tasks:
            if task.due_at is not None and task.due_at.tzinfo is None:
                raise ValueError("Imported deadlines require explicit offsets")
        check_local(self.model_dump())
        return self


class PlannedSession(BaseModel):
    task_id: str
    task_title: str
    course: str
    starts_at: datetime
    ends_at: datetime
    minutes: int
    explanation: str
    locked: bool = False


class UnscheduledTask(BaseModel):
    task_id: str
    task_title: str
    course: str
    remaining_minutes: int
    risk: RiskLevel
    reason: str
    # False when the task cannot fit before its deadline even if nothing else were planned.
    recoverable: bool = True


class PlanningResponse(BaseModel):
    sessions: list[PlannedSession]
    unscheduled: list[UnscheduledTask]
    scheduled_minutes: int
    requested_minutes: int
    available_minutes: int
    risk: RiskLevel
    health: PlanHealth = PlanHealth.ON_TRACK
    health_reason: str = ""
    explanation: str
    warnings: list[str] = Field(default_factory=list)
    flow_health: Optional[dict[str, Any]] = None  # noqa: UP045


def _deadline(task: Task, request: PlanningRequest | None = None) -> datetime:
    name = request.timezone if request else None
    return (
        instant(task.due_at, name)
        if task.due_at
        else wall(task.due_date, task.due_time or time.max, name)
    )


def _due_label(task: Task) -> str:
    """Human-friendly deadline, e.g. "Wed Nov 18 at 5:59 PM"."""
    label = f"{task.due_date:%a %b} {task.due_date.day}"
    if task.due_time is None:
        return label
    clock = task.due_time.strftime("%I:%M %p").lstrip("0")
    return f"{label} at {clock}"


def _task_sort_key(
    task: Task, request: PlanningRequest | None = None
) -> tuple[datetime, float, int, str]:
    return (_deadline(task, request), -task.course_weight, -task.priority, task.title.lower())


def _risk(remaining_minutes: int, due_date: date, today: date) -> RiskLevel:
    if remaining_minutes == 0:
        return RiskLevel.LOW
    if due_date <= today + timedelta(days=1):
        return RiskLevel.HIGH
    return RiskLevel.MEDIUM


def _format_minutes(minutes: int) -> str:
    hours, rest = divmod(minutes, 60)
    if not hours:
        return f"{rest}m"
    return f"{hours}h {rest}m" if rest else f"{hours}h"


def _health(
    unscheduled: list[UnscheduledTask], scheduled_minutes: int, available_minutes: int
) -> tuple[PlanHealth, str]:
    blocked = [item for item in unscheduled if not item.recoverable]
    if blocked:
        names = ", ".join(item.task_title for item in blocked[:2])
        return (
            PlanHealth.OVERLOADED,
            f"{names} can't fit before {'its' if len(blocked) == 1 else 'their'} deadline even "
            "with nothing else planned. Review available study time or ask for an extension.",
        )
    if unscheduled:
        count = len(unscheduled)
        return (
            PlanHealth.AT_RISK,
            f"{count} {'item doesn’t' if count == 1 else 'items don’t'} fit as planned, but "
            f"{'it' if count == 1 else 'each'} could fit on its own. Review priorities "
            "or available study time.",
        )
    utilization = scheduled_minutes / available_minutes if available_minutes else 1.0
    if utilization >= 0.8:
        return (
            PlanHealth.TIGHT,
            f"Everything fits, but it uses {round(utilization * 100)}% of your free study time, "
            "so there’s little room for surprises.",
        )
    spare = _format_minutes(max(0, available_minutes - scheduled_minutes))
    return PlanHealth.ON_TRACK, f"Everything fits with {spare} of free study time to spare."


def _interval_minutes(start: datetime, end: datetime) -> int:
    return max(0, int((end - start).total_seconds() // 60))


def _date_range(start: date, end: date) -> list[date]:
    return [start + timedelta(days=offset) for offset in range((end - start).days + 1)]


def _base_availability(request: PlanningRequest, reference_date: date) -> list[AvailabilityBlock]:
    """Use recurring windows when supplied; otherwise preserve the manual MVP input."""

    if not request.recurring_availability:
        return request.availability

    horizon = min(
        max(
            (local_day(_deadline(t, request), request.timezone) for t in request.tasks),
            default=reference_date,
        ),
        reference_date + timedelta(days=HORIZON_DAYS - 1),
    )
    blocks: list[AvailabilityBlock] = []
    for day in _date_range(reference_date, horizon):
        for item in request.recurring_availability:
            if item.day_of_week == day.weekday() and not item.is_day_off:
                blocks.append(
                    AvailabilityBlock(date=day, start_time=item.start_time, end_time=item.end_time)
                )
    return blocks


def _blocked_intervals(day: date, request: PlanningRequest) -> list[tuple[datetime, datetime]]:
    """Build same-day intervals that must be subtracted from availability."""

    blocked: list[tuple[datetime, datetime]] = []
    day_start = wall(day, time.min, request.timezone)
    day_end = wall(day + timedelta(days=1), time.min, request.timezone)
    if day in request.blocked_dates:
        return [(day_start, day_end)]
    for locked in request.locked_sessions:
        gap = timedelta(
            minutes=(
                request.preferences.short_break_minutes
                if request.preferences
                else request.minimum_break_minutes
            )
        )
        if locked.starts_at - gap < day_end and locked.ends_at + gap > day_start:
            blocked.append((locked.starts_at - gap, locked.ends_at + gap))
    if (
        request.planning_start is not None
        and local_day(request.planning_start, request.timezone) == day
    ):
        blocked.append((day_start, request.planning_start))
    for item in request.busy_time:
        if item.starts_at is not None and item.ends_at is not None:
            start, end = (
                instant(item.starts_at, request.timezone),
                instant(item.ends_at, request.timezone),
            )
            if start < day_end and end > day_start:
                blocked.append((max(day_start, start), min(day_end, end)))
        elif item.date == day:
            blocked.append(
                (
                    wall(day, item.start_time, request.timezone),
                    wall(day, item.end_time, request.timezone),
                )
            )

    for item in request.protected_time:
        if day.weekday() in item.days_of_week:
            blocked.append(
                (
                    wall(day, item.start_time, request.timezone),
                    wall(day, item.end_time, request.timezone),
                )
            )

    preferences = request.preferences
    if preferences is None:
        return blocked

    sleep_start = wall(day, preferences.sleep_start, request.timezone)
    wake_time = wall(day, preferences.wake_time, request.timezone)

    # An overnight sleep schedule, e.g. 23:00 -> 07:00, blocks the beginning and end
    # of every calendar day. A same-day interval is also accepted for flexibility.
    if preferences.sleep_start > preferences.wake_time:
        blocked.extend([(day_start, wake_time), (sleep_start, day_end)])
    else:
        blocked.append((sleep_start, wake_time))

    for meal in preferences.meals:
        blocked.append(
            (
                wall(day, meal.start_time, request.timezone),
                wall(day, meal.end_time, request.timezone),
            )
        )
    return blocked


def _subtract_intervals(
    start: datetime, end: datetime, blocked: list[tuple[datetime, datetime]]
) -> list[tuple[datetime, datetime]]:
    """Return usable fragments of [start, end) after merging overlapping exclusions."""

    clipped = sorted(
        (
            (max(start, left), min(end, right))
            for left, right in blocked
            if right > start and left < end
        ),
        key=lambda item: item[0],
    )
    fragments: list[tuple[datetime, datetime]] = []
    cursor = start
    for left, right in clipped:
        if right <= cursor:
            continue
        if left > cursor:
            fragments.append((cursor, left))
        cursor = max(cursor, right)
    if cursor < end:
        fragments.append((cursor, end))
    return fragments


def _merged_availability(
    blocks: list[AvailabilityBlock], reference_date: date
) -> list[AvailabilityBlock]:
    """Count overlapping windows once, and never plan in a past calendar day."""
    merged: list[AvailabilityBlock] = []
    for block in sorted(blocks, key=lambda item: (item.date, item.start_time)):
        if block.date < reference_date:
            continue
        if merged and merged[-1].date == block.date and block.start_time <= merged[-1].end_time:
            merged[-1] = AvailabilityBlock(
                date=block.date,
                start_time=merged[-1].start_time,
                end_time=max(merged[-1].end_time, block.end_time),
            )
        else:
            merged.append(block)
    return merged


def _validate_fixed_sessions(
    request: PlanningRequest,
    blocks: list[AvailabilityBlock],
    daily_cap: int,
    reference_date: date,
) -> None:
    """Reject invalid locks rather than counting impossible work as completed capacity."""
    tasks = {task.id: task for task in request.tasks}
    unlocked = request.model_copy(update={"locked_sessions": []})
    by_task: dict[str, int] = {}
    by_day: dict[date, int] = {}
    gap = timedelta(
        minutes=(
            request.preferences.short_break_minutes
            if request.preferences
            else request.minimum_break_minutes
        )
    )
    previous: Optional[LockedSession] = None  # noqa: UP045
    for lock in sorted(request.locked_sessions, key=lambda item: item.starts_at):
        task = tasks.get(lock.task_id)
        day = local_day(lock.starts_at, request.timezone)
        minutes = _interval_minutes(lock.starts_at, lock.ends_at)
        fragments = [
            fragment
            for block in blocks
            if block.date == day
            for fragment in _subtract_intervals(
                wall(day, block.start_time, request.timezone),
                wall(day, block.end_time, request.timezone),
                _blocked_intervals(day, unlocked),
            )
        ]
        if (
            task is None
            or day < reference_date
            or minutes < 15
            or local_day(lock.ends_at - timedelta(microseconds=1), request.timezone) != day
            or lock.ends_at > _deadline(task, request)
            or (previous is not None and lock.starts_at < previous.ends_at + gap)
            or not any(
                left <= lock.starts_at and lock.ends_at <= right for left, right in fragments
            )
        ):
            raise PlanningConflict(
                "A locked session conflicts with your current availability, commitments, "
                "another lock, or its deadline. Unlock that session and replan, or Undo "
                "your last change. Your previous plan has been kept."
            )
        by_task[task.id] = by_task.get(task.id, 0) + minutes
        by_day[day] = by_day.get(day, 0) + minutes
        if by_task[task.id] > task.estimated_minutes or by_day[
            day
        ] > request.daily_cap_overrides.get(day, daily_cap):
            raise PlanningConflict(
                "Locked sessions exceed an assignment's remaining work or your daily cap. "
                "Unlock a session and replan, or Undo your last change."
            )
        previous = lock


def input_revision(request: PlanningRequest) -> str:
    canonical = request.model_dump(mode="json", exclude={"planning_start"})
    for busy in canonical["busy_time"]:
        busy.pop("label", None)
    return hashlib.sha256(json.dumps(canonical, sort_keys=True).encode()).hexdigest()


def generate_plan(request: PlanningRequest, today: date | None = None) -> PlanningResponse:
    """Build an explainable, deadline-first baseline study plan.

    This deterministic approach is intentionally easy to inspect. It never creates more
    work than fits in supplied availability and reports any shortfall instead of hiding it.
    """

    original = request
    as_of = instant(
        request.planning_start
        or (
            wall(today, time.min, request.timezone)
            if today
            else datetime.now(timezone.utc)
            if request.timezone
            else datetime.now()
        ),
        request.timezone,
    )
    reference_date = local_day(as_of, request.timezone)
    limit = wall(reference_date + timedelta(days=HORIZON_DAYS), time.min, request.timezone)
    excluded = [t for t in request.tasks if _deadline(t, request) > limit]
    included = [t for t in request.tasks if t not in excluded]
    horizon_end = min(limit, max([as_of] + [_deadline(t, request) for t in included]))
    request = request.model_copy(
        update={
            "tasks": included,
            "planning_start": as_of,
            "locked_sessions": [
                lock.model_copy(
                    update={
                        "starts_at": instant(lock.starts_at, request.timezone),
                        "ends_at": instant(lock.ends_at, request.timezone),
                    }
                )
                for lock in request.locked_sessions
            ],
        }
    )
    remaining = {task.id: task.estimated_minutes for task in request.tasks}
    sessions: list[PlannedSession] = []
    blocks = _merged_availability(_base_availability(request, reference_date), reference_date)
    blocks = [b for b in blocks if wall(b.date, b.start_time, request.timezone) < horizon_end]
    preferences = request.preferences
    session_limit = (
        preferences.focus_session_minutes if preferences else request.max_session_minutes
    )
    break_minutes = (
        preferences.short_break_minutes if preferences else request.minimum_break_minutes
    )
    daily_cap = preferences.max_study_minutes_per_day if preferences else 24 * 60
    _validate_fixed_sessions(request, blocks, daily_cap, reference_date)
    daily_scheduled: dict[date, int] = {}
    tasks_by_id = {task.id: task for task in request.tasks}
    next_start: Optional[datetime] = None  # noqa: UP045

    # Locked sessions are fixed commitments: count their work first, then plan around them.
    locked_minutes = 0
    for locked in request.locked_sessions:
        task = tasks_by_id.get(locked.task_id)
        if task is None:
            continue
        minutes = _interval_minutes(locked.starts_at, locked.ends_at)
        remaining[task.id] = max(0, remaining[task.id] - minutes)
        day = local_day(locked.starts_at, request.timezone)
        daily_scheduled[day] = daily_scheduled.get(day, 0) + minutes
        locked_minutes += minutes
        sessions.append(
            PlannedSession(
                task_id=task.id,
                task_title=task.session_label,
                course=task.course,
                starts_at=locked.starts_at,
                ends_at=locked.ends_at,
                minutes=minutes,
                explanation="Locked by you. StudyFlow keeps it in place and plans everything else "
                "around it.",
                locked=True,
            )
        )

    for block in blocks:
        block_start = wall(block.date, block.start_time, request.timezone)
        block_end = min(wall(block.date, block.end_time, request.timezone), horizon_end)
        usable_fragments = _subtract_intervals(
            block_start, block_end, _blocked_intervals(block.date, request)
        )

        for fragment_start, fragment_end in usable_fragments:
            cursor = max(fragment_start, next_start) if next_start else fragment_start
            while cursor < fragment_end and daily_scheduled.get(
                block.date, 0
            ) < request.daily_cap_overrides.get(block.date, daily_cap):
                # A task is eligible only if a minimum-length session still ends by its deadline.
                eligible = [
                    task
                    for task in request.tasks
                    if remaining[task.id] > 0
                    and cursor + timedelta(minutes=15) <= _deadline(task, request)
                ]
                if not eligible:
                    break

                task = min(eligible, key=lambda t: _task_sort_key(t, request))
                minutes_left = _interval_minutes(cursor, fragment_end)
                day_remaining = request.daily_cap_overrides.get(
                    block.date, daily_cap
                ) - daily_scheduled.get(block.date, 0)
                minutes_to_deadline = _interval_minutes(cursor, _deadline(task, request))
                target_minutes = min(
                    remaining[task.id], session_limit, day_remaining, minutes_to_deadline
                )
                # Do not squeeze a full focus session into a smaller gap. A shorter task
                # is allowed only when it genuinely fits inside the remaining interval.
                if preferences is None:
                    target_minutes = min(target_minutes, minutes_left)
                elif target_minutes > minutes_left >= MIN_FLEX_SESSION_MINUTES:
                    # Use a shorter session rather than wasting a usable gap.
                    target_minutes = minutes_left
                if target_minutes > minutes_left or target_minutes < 15:
                    break

                tail = remaining[task.id] - target_minutes
                # Finish it in one sitting rather than manufacture a stub.
                # A 60-minute survey against a 50-minute focus length used to
                # come out as 45 minutes, a 10-minute break, then 15 more —
                # the rule below shrinking the first session to drag the tail
                # up to 15. Nobody does a survey in two sittings. The overrun
                # is capped relative to the focus length, so someone working
                # in 25-minute blocks still gets 25-minute blocks.
                room = min(minutes_left, day_remaining, minutes_to_deadline)
                overrun = int(session_limit * 0.25)
                if 0 < tail <= overrun and target_minutes + tail <= min(room, session_limit + overrun):
                    target_minutes += tail
                    tail = 0
                if 0 < tail < 15 and target_minutes - (15 - tail) >= 15:
                    target_minutes -= 15 - tail
                end = cursor + timedelta(minutes=target_minutes)
                sessions.append(
                    PlannedSession(
                        task_id=task.id,
                        task_title=task.session_label,
                        course=task.course,
                        starts_at=cursor,
                        ends_at=end,
                        minutes=target_minutes,
                        explanation=(
                            f"Scheduled because {task.title} is due "
                            f"{_due_label(task)} and "
                            "has the highest deadline-and-importance priority among work that fits "
                            "this protected schedule."
                        ),
                    )
                )
                remaining[task.id] -= target_minutes
                daily_scheduled[block.date] = daily_scheduled.get(block.date, 0) + target_minutes
                cursor = end + timedelta(minutes=break_minutes)
                next_start = cursor

    locked_by_day: dict[date, int] = {}
    for session in sessions:
        if session.locked:
            day = local_day(session.starts_at, request.timezone)
            locked_by_day[day] = locked_by_day.get(day, 0) + session.minutes

    def capacity_until(deadline: datetime) -> int:
        """Free study minutes before `deadline`, honoring every constraint and the daily cap."""

        total = 0
        for day in sorted({block.date for block in blocks}):
            fragments: list[tuple[datetime, datetime]] = []
            for block in (item for item in blocks if item.date == day):
                fragments.extend(
                    _subtract_intervals(
                        wall(block.date, block.start_time, request.timezone),
                        min(
                            min(wall(block.date, block.end_time, request.timezone), horizon_end),
                            deadline,
                        ),
                        _blocked_intervals(day, request),
                    )
                )
            free = sum(_interval_minutes(start, end) for start, end in fragments)
            total += max(
                0,
                min(
                    request.daily_cap_overrides.get(day, daily_cap) - locked_by_day.get(day, 0),
                    free,
                ),
            )
        return total

    # Capacity represents time usable by the planner, not simply raw calendar windows.
    available_minutes = capacity_until(horizon_end) + locked_minutes

    locked_by_task: dict[str, int] = {}
    for session in sessions:
        if session.locked:
            locked_by_task[session.task_id] = (
                locked_by_task.get(session.task_id, 0) + session.minutes
            )

    unscheduled: list[UnscheduledTask] = []
    for task in sorted(request.tasks, key=lambda t: _task_sort_key(t, request)):
        if remaining[task.id] <= 0:
            continue
        need = task.estimated_minutes - locked_by_task.get(task.id, 0)
        capacity = capacity_until(_deadline(task, request))
        recoverable = need <= capacity
        unscheduled.append(
            UnscheduledTask(
                task_id=task.id,
                task_title=task.session_label,
                course=task.course,
                remaining_minutes=remaining[task.id],
                risk=_risk(remaining[task.id], task.due_date, reference_date),
                recoverable=recoverable,
                reason=(
                    "Other deadlines are using the time before this one. It would fit on its "
                    "own. Review priorities or available study time."
                    if recoverable
                    else f"Needs {need} more minutes but only {capacity} free minutes remain "
                    "before it is due. Review available study time or ask for an extension."
                ),
            )
        )
    overall_risk = (
        RiskLevel.HIGH
        if any(item.risk == RiskLevel.HIGH for item in unscheduled)
        else RiskLevel.MEDIUM
        if unscheduled
        else RiskLevel.LOW
    )
    sessions.sort(key=lambda session: session.starts_at)
    scheduled_minutes = sum(session.minutes for session in sessions)
    requested_minutes = sum(task.estimated_minutes for task in request.tasks)
    health, health_reason = _health(unscheduled, scheduled_minutes, available_minutes)

    warnings: list[str] = []
    if not blocks:
        warnings.append("No schedulable time exists before your listed deadlines.")
    for task in request.tasks:
        if remaining[task.id] > 0 and task.due_date <= reference_date + timedelta(days=1):
            warnings.append(
                f"{task.title} is due {_due_label(task)} but does not fully fit "
                "in your protected schedule."
            )

    flow_health = None
    if request.timezone:
        unlocked = request.model_copy(update={"locked_sessions": []})
        days = []
        for day in sorted({b.date for b in blocks}):
            windows = [
                (
                    wall(day, b.start_time, request.timezone),
                    min(wall(day, b.end_time, request.timezone), horizon_end),
                )
                for b in blocks
                if b.date == day
            ]
            free = [
                part
                for a, b in windows
                for part in _subtract_intervals(a, b, _blocked_intervals(day, unlocked))
            ]
            days.append(
                {
                    "date": day.isoformat(),
                    "free": free,
                    "cap": request.daily_cap_overrides.get(day, daily_cap),
                    "excluded_minutes": sum(_interval_minutes(a, b) for a, b in windows)
                    - sum(_interval_minutes(a, b) for a, b in free),
                }
            )
        _validate_output(request, sessions, days, daily_cap, break_minutes)
        revision = input_revision(original)
        flow_health = assess(
            days=days,
            tasks=[
                {"id": t.id, "minutes": t.estimated_minutes, "deadline": _deadline(t, request)}
                for t in request.tasks
            ],
            sessions=[
                {
                    "start": s.starts_at,
                    "end": s.ends_at,
                    "minutes": s.minutes,
                    "day": local_day(s.starts_at, request.timezone).isoformat(),
                    "locked": s.locked,
                }
                for s in sessions
            ],
            as_of=as_of,
            horizon_end=horizon_end,
            timezone=request.timezone,
            revision=revision,
            focus=session_limit,
            gap=break_minutes,
            pending_ids=request.pending_task_ids,
            excluded_ids=[t.id for t in excluded],
        )
        health = PlanHealth(flow_health["status"] or "at_risk")
        if flow_health["completeness"] != "complete" and health == PlanHealth.ON_TRACK:
            health = PlanHealth.AT_RISK
        health_reason = flow_health["summary"]
        available_minutes = flow_health["calendar_capacity_minutes"]
        if health in (PlanHealth.OVERLOADED, PlanHealth.AT_RISK):
            overall_risk = RiskLevel.HIGH
    for task in excluded:
        unscheduled.append(
            UnscheduledTask(
                task_id=task.id,
                task_title=task.session_label,
                course=task.course,
                remaining_minutes=task.estimated_minutes,
                risk=RiskLevel.MEDIUM,
                reason="Outside the 120-day assessment horizon. No study time was allocated.",
            )
        )
    requested_minutes += sum(t.estimated_minutes for t in excluded)
    return PlanningResponse(
        flow_health=flow_health,
        sessions=sessions,
        unscheduled=unscheduled,
        scheduled_minutes=scheduled_minutes,
        requested_minutes=requested_minutes,
        available_minutes=available_minutes,
        risk=overall_risk,
        health=health,
        health_reason=health_reason,
        explanation=(
            "StudyFlow schedules nearest deadlines first, then uses course weight and priority "
            "to break ties. It respects your availability, protected time, meals, sleep, "
            "and daily cap."
        ),
        warnings=warnings,
    )


def _validate_output(request, sessions, days, daily_cap, gap):
    """Check the schedule witness independently of placement decisions."""
    by_task, by_day = {}, {}
    tasks = {t.id: t for t in request.tasks}
    previous = None
    for session in sessions:
        day = local_day(session.starts_at, request.timezone).isoformat()
        free = next((d["free"] for d in days if d["date"] == day), [])
        by_task[session.task_id] = by_task.get(session.task_id, 0) + session.minutes
        by_day[day] = by_day.get(day, 0) + session.minutes
        if (
            session.minutes < 15
            or _interval_minutes(session.starts_at, session.ends_at) != session.minutes
            or session.ends_at > _deadline(tasks[session.task_id], request)
            or not any(a <= session.starts_at and session.ends_at <= b for a, b in free)
            or by_task[session.task_id] > tasks[session.task_id].estimated_minutes
            or by_day[day] > request.daily_cap_overrides.get(date.fromisoformat(day), daily_cap)
            or (previous and session.starts_at < previous.ends_at + timedelta(minutes=gap))
        ):
            raise PlanningConflict(
                "The schedule failed a constraint check. Your previous plan is kept."
            )
        previous = session
