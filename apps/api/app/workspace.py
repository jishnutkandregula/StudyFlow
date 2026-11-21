"""Saved workspace: the student's coursework, preferences, and current plan.

The workspace is validated on the way in so stored data has a known shape and
bounded size. Calendar event titles are stripped before saving: StudyFlow only
needs *when* someone is busy, not *what* the event is.
"""

from __future__ import annotations

import json
from datetime import date, datetime
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator

from app import crypto, storage
from app.estimator import EstimateSample
from app.planner import BusyTimeBlock, LockedSession
from app.planning_time import zone
from app.ratelimit import client_ip, limiter, rate_limit
from app.session import COOKIE_NAME, clear_cookie, get_or_create_session, require_session

MAX_WORKSPACE_BYTES = 512 * 1024


class WorkspaceTask(BaseModel):
    id: str = Field(max_length=200)
    title: str = Field(min_length=1, max_length=160)
    course: str = Field(min_length=1, max_length=80)
    due_date: date
    due_at: Optional[datetime] = None  # noqa: UP045
    due_time: Optional[str] = Field(default=None, max_length=8)  # noqa: UP045
    estimated_minutes: int = Field(gt=0, le=10_080)
    priority: int = Field(default=3, ge=1, le=5)
    course_weight: float = Field(default=10, gt=0, le=100)
    source: Literal["manual", "canvas", "sample"] = "manual"
    points: Optional[float] = None  # noqa: UP045
    url: Optional[str] = Field(default=None, max_length=1000)  # noqa: UP045
    # Estimation and learning: what kind of work this is, what StudyFlow first estimated
    # (before the student or "more time" changed it), why, and how much time was logged.
    category: Optional[str] = Field(default=None, max_length=32)  # noqa: UP045
    estimate_reason: Optional[str] = Field(default=None, max_length=300)  # noqa: UP045
    original_estimate: Optional[int] = Field(default=None, gt=0, le=10_080)  # noqa: UP045
    logged_minutes: int = Field(default=0, ge=0, le=100_000)


class PendingTask(WorkspaceTask):
    due_date: None = None
    due_time: None = None
    due_at: None = None


class CompletedTask(BaseModel):
    id: str = Field(max_length=200)
    title: str = Field(max_length=160)
    course: str = Field(max_length=80)


class CalendarMeta(BaseModel):
    busy_events: int = Field(ge=0)
    calendars_scanned: int = Field(ge=0)
    last_synced: str = Field(max_length=40)


class Workspace(BaseModel):
    version: Literal[1] = 1
    timezone: Optional[str] = Field(default=None, max_length=100)  # noqa: UP045
    daily_cap_overrides: dict[date, int] = Field(default_factory=dict, max_length=120)
    pending_tasks: list[PendingTask] = Field(default_factory=list, max_length=500)

    @field_validator("daily_cap_overrides")
    @classmethod
    def valid_daily_caps(cls, value):
        if any(minutes < 60 or minutes > 720 for minutes in value.values()):
            raise ValueError("Daily caps must be between 60 and 720 minutes")
        return value

    @field_validator("timezone")
    @classmethod
    def valid_timezone(cls, value):
        if value is not None:
            zone(value)
        return value

    tasks: list[WorkspaceTask] = Field(default_factory=list, max_length=500)
    completed: list[CompletedTask] = Field(default_factory=list, max_length=500)
    availability: list[dict[str, Any]] = Field(default_factory=list, max_length=7)
    preferences: dict[str, str] = Field(default_factory=dict)
    protected_blocks: list[dict[str, Any]] = Field(default_factory=list, max_length=50)
    busy_time: list[BusyTimeBlock] = Field(default_factory=list, max_length=2000)
    locked_sessions: list[LockedSession] = Field(default_factory=list, max_length=200)
    blocked_dates: list[date] = Field(default_factory=list, max_length=60)
    calendar: Optional[CalendarMeta] = None  # noqa: UP045
    # Finished tasks (first estimate vs. logged time) that calibrate future estimates.
    estimate_history: list[EstimateSample] = Field(default_factory=list, max_length=300)
    # The last generated plan, kept so a reload shows the same plan instead of a new one.
    plan: Optional[dict[str, Any]] = None  # noqa: UP045
    plan_key: str = Field(default="", max_length=200_000)
    # When the student finished (or skipped) first-run setup, so it never shows twice.
    onboarded_at: Optional[str] = Field(default=None, max_length=40)  # noqa: UP045

    @field_validator("plan", mode="before")
    @classmethod
    def normalize_legacy_health(cls, value: Any) -> Any:
        if isinstance(value, dict) and value.get("health") == "not_recoverable":
            return {**value, "health": "overloaded"}
        return value


class CanvasStatus(BaseModel):
    canvas_url: str
    display_name: str
    method: Literal["token", "feed"] = "token"
    connected_at: Optional[str] = None  # noqa: UP045
    last_synced: Optional[str] = None  # noqa: UP045


class WorkspaceResponse(BaseModel):
    workspace: Optional[Workspace] = None  # noqa: UP045
    canvas: Optional[CanvasStatus] = None  # noqa: UP045
    saved_at: Optional[str] = None  # noqa: UP045


class SaveResponse(BaseModel):
    saved_at: str


def canvas_status(record: storage.SessionRecord) -> Optional[CanvasStatus]:  # noqa: UP045
    if not record.canvas_connected:
        return None
    try:
        feed = crypto.decrypt(record.canvas_token_enc or "").startswith("feed:")
    except crypto.CredentialError:
        feed = False
    return CanvasStatus(
        canvas_url=record.canvas_url or "",
        display_name=record.canvas_display_name or "",
        method="feed" if feed else "token",
        connected_at=record.canvas_connected_at,
        last_synced=record.canvas_last_synced,
    )


router = APIRouter(prefix="/api/v1/workspace", tags=["workspace"])


@router.get(
    "", response_model=WorkspaceResponse, summary="Load (or start) this browser's workspace"
)
def load_workspace(request: Request, response: Response) -> WorkspaceResponse:
    if not request.cookies.get(COOKIE_NAME):
        # Cap brand-new sessions per IP so the database can't be flooded with empty rows.
        retry_after = limiter.check(f"new-session:{client_ip(request)}", 60, 3600)
        if retry_after is not None:
            raise HTTPException(
                status_code=429,
                detail="Too many new sessions from this network. Try again later.",
                headers={"Retry-After": str(max(1, round(retry_after)))},
            )
    record = get_or_create_session(request, response)
    workspace = Workspace.model_validate(record.workspace) if record.workspace else None
    return WorkspaceResponse(
        workspace=workspace,
        canvas=canvas_status(record),
        saved_at=record.updated_at if record.workspace else None,
    )


@router.put("", response_model=SaveResponse, summary="Save the workspace")
def save_workspace(
    workspace: Workspace,
    record: storage.SessionRecord = Depends(require_session),
    _: None = Depends(rate_limit("workspace-save", limit=120, window_seconds=60)),
) -> SaveResponse:
    for block in workspace.busy_time:
        block.label = "Calendar event"
    payload = workspace.model_dump(mode="json")
    # Already-open older clients must not erase fields they cannot represent.
    previous = record.workspace or {}
    for field in ("timezone", "pending_tasks", "daily_cap_overrides"):
        if field not in workspace.model_fields_set and field in previous:
            payload[field] = previous[field]
    old_tasks = {t["id"]: t for t in previous.get("tasks", [])}
    for incoming, saved in zip(workspace.tasks, payload["tasks"]):
        old = old_tasks.get(incoming.id, {})
        if (
            "due_at" not in incoming.model_fields_set
            and old.get("due_date") == saved["due_date"]
            and old.get("due_time") == saved["due_time"]
        ):
            saved["due_at"] = old.get("due_at")
    if len(json.dumps(payload)) > MAX_WORKSPACE_BYTES:
        raise HTTPException(status_code=413, detail="Workspace is too large to save.")
    return SaveResponse(saved_at=storage.save_workspace(record.id_hash, payload))


@router.delete("", status_code=204, summary="Delete everything StudyFlow stores for this browser")
def delete_workspace(
    response: Response, record: storage.SessionRecord = Depends(require_session)
) -> Response:
    storage.delete_session(record.id_hash)
    clear_cookie(response)
    response.status_code = 204
    return response
