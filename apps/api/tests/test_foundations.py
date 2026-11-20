from datetime import date, datetime, time
from unittest.mock import AsyncMock

import httpx
import pytest
from pydantic import ValidationError

from app import canvas_client
from app.canvas_client import _paginate, fetch_assignments
from app.canvas_models import CanvasError, CanvasErrorCode
from app.planner import (
    AvailabilityBlock,
    BusyTimeBlock,
    LockedSession,
    PlanHealth,
    PlanningConflict,
    PlanningRequest,
    Task,
    generate_plan,
)

DAY = date(2026, 11, 20)
URL = "https://canvas.example.edu/api/v1/courses/1/assignments"


def request(**changes):
    values = {
        "tasks": [Task(id="a", title="A", course="C", due_date=DAY, estimated_minutes=180)],
        "availability": [AvailabilityBlock(date=DAY, start_time=time(9), end_time=time(11))],
        "planning_start": datetime(2026, 11, 20, 8),
        "minimum_break_minutes": 0,
    }
    values.update(changes)
    return PlanningRequest(**values)


def test_overlapping_windows_do_not_double_book_or_inflate_capacity():
    plan = generate_plan(request(availability=[
        AvailabilityBlock(date=DAY, start_time=time(9), end_time=time(11)),
        AvailabilityBlock(date=DAY, start_time=time(10), end_time=time(12)),
    ]))
    assert plan.available_minutes == plan.scheduled_minutes == 180
    assert all(left.ends_at <= right.starts_at
               for left, right in zip(plan.sessions, plan.sessions[1:]))


def test_past_windows_cannot_make_overdue_work_fit():
    plan = generate_plan(request(availability=[
        AvailabilityBlock(date=date(2026, 11, 19), start_time=time(9), end_time=time(17)),
    ]))
    assert plan.sessions == []
    assert plan.available_minutes == 0
    assert plan.health is PlanHealth.OVERLOADED


def test_break_is_respected_across_separate_windows():
    plan = generate_plan(request(minimum_break_minutes=10, availability=[
        AvailabilityBlock(date=DAY, start_time=time(9), end_time=time(10)),
        AvailabilityBlock(date=DAY, start_time=time(10, 5), end_time=time(11)),
    ]))
    assert plan.sessions[1].starts_at == datetime(2026, 11, 20, 10, 10)


@pytest.mark.parametrize("change", [
    {"blocked_dates": [DAY]},
    {"busy_time": [BusyTimeBlock(date=DAY, start_time=time(9), end_time=time(10))]},
    {"planning_start": datetime(2026, 11, 20, 10)},
    {"tasks": [Task(id="a", title="A", course="C", due_date=DAY,
                    due_time=time(9, 30), estimated_minutes=180)]},
    {"tasks": [Task(id="a", title="A", course="C", due_date=DAY, estimated_minutes=30)]},
])
def test_conflicting_locks_do_not_count_as_scheduled_work(change):
    locked = LockedSession(task_id="a", starts_at=datetime(2026, 11, 20, 9),
                           ends_at=datetime(2026, 11, 20, 10))
    with pytest.raises(PlanningConflict, match="[Uu]nlock"):
        generate_plan(request(locked_sessions=[locked], **change))


def test_duplicate_tasks_and_mixed_timezone_inputs_are_rejected():
    task = Task(id="a", title="A", course="C", due_date=DAY, estimated_minutes=90)
    with pytest.raises(ValidationError, match="unique"):
        request(tasks=[task, task])
    with pytest.raises(ValidationError, match="student-local"):
        request(planning_start="2026-11-20T08:00:00Z")


def test_legacy_health_enum_is_loaded_and_serialized_as_overloaded():
    assert PlanHealth("not_recoverable") is PlanHealth.OVERLOADED
    assert PlanHealth("not_recoverable").value == "overloaded"


def test_legacy_persisted_plan_survives_load_and_save(session_client):
    from app import storage
    from app.session import COOKIE_NAME

    old = {"health": "not_recoverable", "health_reason": "No time", "sessions": []}
    session_hash = storage.hash_session_id(session_client.cookies.get(COOKIE_NAME))
    storage.save_workspace(session_hash, {"plan": old})
    loaded = session_client.get("/api/v1/workspace")
    assert loaded.status_code == 200
    workspace = loaded.json()["workspace"]
    assert workspace["plan"] == {**old, "health": "overloaded"}
    assert session_client.put("/api/v1/workspace", json=workspace).status_code == 200
    assert session_client.get("/api/v1/workspace").json()["workspace"]["plan"] == workspace["plan"]


@pytest.mark.asyncio
@pytest.mark.parametrize("target", [
    "https://other.example.edu/api/v1/courses/1/assignments?page=2",
    "http://canvas.example.edu/api/v1/courses/1/assignments?page=2",
    "https://canvas.example.edu/api/v1/users/self",
    URL,
])
async def test_pagination_never_forwards_credentials_to_untrusted_or_repeated_links(target):
    client = AsyncMock()
    client.get.return_value = httpx.Response(
        200, json=[{"id": 1}], headers={"link": f'<{target}>; rel="next"'},
    )
    with pytest.raises(CanvasError):
        await _paginate(client, URL, {"Authorization": "Bearer example-token"})
    assert client.get.await_count == 1


@pytest.mark.asyncio
async def test_page_limit_is_an_error_not_a_successful_partial_workload(monkeypatch):
    monkeypatch.setattr(canvas_client, "_MAX_PAGES", 1)
    client = AsyncMock()
    client.get.return_value = httpx.Response(
        200, json=[{"id": 1}], headers={"link": f'<{URL}?page=2>; rel="next"'},
    )
    with pytest.raises(CanvasError, match="too many pages"):
        await _paginate(client, URL, {})


@pytest.mark.asyncio
@pytest.mark.parametrize("status,code", [(401, CanvasErrorCode.UNAUTHORIZED),
                                       (403, CanvasErrorCode.FORBIDDEN),
                                       (500, CanvasErrorCode.CANVAS_ERROR)])
async def test_second_course_failure_cannot_look_like_successful_sync(monkeypatch, status, code):
    original = httpx.AsyncClient

    def handler(req):
        if "/courses/1/" in req.url.path:
            return httpx.Response(200, json=[{"id": 1, "name": "Lab"}])
        return httpx.Response(status)

    monkeypatch.setattr(canvas_client.httpx, "AsyncClient",
                        lambda **kwargs: original(transport=httpx.MockTransport(handler), **kwargs))
    with pytest.raises(CanvasError) as error:
        await fetch_assignments("https://canvas.example.edu", "example-token", ["1", "2"])
    assert error.value.code is code
