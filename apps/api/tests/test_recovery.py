from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import recovery
from app.main import app
from app.planner import PlanningRequest, generate_plan
from tests.test_flow_health import payload

NOW = datetime.fromisoformat("2026-11-19T08:00:10-08:00")


@pytest.fixture(autouse=True)
def fixed_clock(monkeypatch):
    monkeypatch.setattr(recovery, "clock", lambda: NOW)


def request(disruption=None, **overrides):
    return dict(inputs=payload(**overrides), disruption=disruption or {"kind": "replan"})


def post(client, body):
    response = client.post("/api/v1/recovery/preview", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def validation(body, preview, option=None):
    return dict(
        request=body,
        source_revision=preview["source_revision"],
        as_of=preview["as_of"],
        proposal_id=(option or preview["options"][0])["id"],
    )


def test_preview_requires_session_header_and_rate_limit(session_client):
    body = request()
    client = TestClient(app)
    assert client.post("/api/v1/recovery/preview", json=body).status_code == 403
    assert (
        client.post(
            "/api/v1/recovery/preview", json=body, headers={"X-StudyFlow-Request": "1"}
        ).status_code
        == 401
    )
    for _ in range(20):
        post(session_client, body)
    assert session_client.post("/api/v1/recovery/preview", json=body).status_code == 429
    assert session_client.post("/api/v1/recovery/revalidate", json={}).status_code == 429


def test_preview_and_revalidate_do_not_write_and_are_deterministic(session_client):
    stored = {"tasks": payload()["tasks"], "timezone": "America/Los_Angeles"}
    session_client.put("/api/v1/workspace", json=stored)
    before = session_client.get("/api/v1/workspace").json()["workspace"]
    body = request({"kind": "more_time", "task_id": "a", "minutes": 30})
    first = post(session_client, body)
    assert first == post(session_client, body)
    result = session_client.post("/api/v1/recovery/revalidate", json=validation(body, first))
    assert result.status_code == 200 and result.json()["ready"]
    assert result.json()["option"]["plan"]["requested_minutes"] == 90
    assert session_client.get("/api/v1/workspace").json()["workspace"] == before


def test_day_off_can_honestly_remain_overloaded(session_client):
    p = post(session_client, request({"kind": "unavailable_day", "day": "2026-11-19"}))
    option = p["options"][0]
    assert option["plan"]["flow_health"]["status"] == "overloaded"
    assert option["plan"]["requested_minutes"] == 60
    assert option["plan"]["sessions"] == []
    assert option["patch"]["blocked_dates"] == ["2026-11-19"]


def test_cap_increase_is_explicit_bounded_and_cannot_invent_free_time(session_client):
    body = request(minutes=180)
    body["inputs"]["preferences"]["max_study_minutes_per_day"] = 60
    base = post(session_client, body)
    assert all(o["family"] != "capacity" for o in base["options"])
    body["adjustments"] = {"daily_caps": {"2026-11-19": 240}, "focus_minutes": 25}
    result = post(session_client, body)
    capacity = next(o for o in result["options"] if o["family"] == "capacity")
    assert capacity["patch"]["daily_cap_overrides"] == {"2026-11-19": 240}
    assert capacity["plan"]["scheduled_minutes"] > base["options"][0]["plan"]["scheduled_minutes"]
    assert capacity["plan"]["flow_health"]["daily"][0]["daily_cap_minutes"] == 240
    body["adjustments"]["daily_caps"] = {"2026-11-19": 300}
    result = post(session_client, body)
    assert all(o["family"] != "capacity" for o in result["options"])
    assert any("exceeds free time" in message for message in result["conflicts"])
    body["adjustments"]["daily_caps"] = {"2026-11-19": 721}
    assert session_client.post("/api/v1/recovery/preview", json=body).status_code == 422


def test_manual_interval_protection_and_privacy(session_client):
    interval = dict(
        date="2026-11-19",
        start_time="18:00",
        end_time="20:00",
        source="google",
        label="PRIVATE TITLE",
    )
    p = post(session_client, request({"kind": "unavailable_interval", "interval": interval}))
    assert "PRIVATE TITLE" not in str(p)
    assert p["options"][0]["patch"]["busy_time"][-1]["source"] == "manual"
    assert all(
        datetime.fromisoformat(s["starts_at"].replace("Z", "+00:00")).hour >= 4
        for s in p["options"][0]["plan"]["sessions"]
    )


def test_missed_lock_needs_specific_unlock_and_never_reduces_work(session_client):
    lock = dict(
        task_id="a", starts_at="2026-11-18T18:00:00-08:00", ends_at="2026-11-18T18:50:00-08:00"
    )
    body = request({"kind": "missed", "session": lock}, locked_sessions=[lock])
    assert session_client.post("/api/v1/recovery/preview", json=body).status_code == 422
    body["adjustments"] = {"unlock": [lock]}
    p = post(session_client, body)
    assert p["baseline"] is None
    assert p["options"][0]["patch"]["locked_sessions"] == []
    assert p["options"][0]["plan"]["requested_minutes"] == 60
    assert "not marked done" in str(p["options"][0]["constraints"])


def test_conflicting_future_lock_is_not_silently_removed(session_client):
    lock = dict(
        task_id="a", starts_at="2026-11-19T18:00:00-08:00", ends_at="2026-11-19T18:50:00-08:00"
    )
    body = request({"kind": "unavailable_day", "day": "2026-11-19"}, locked_sessions=[lock])
    p = post(session_client, body)
    assert not p["options"] and p["conflicts"]
    body["adjustments"] = {"unlock": [lock]}
    p = post(session_client, body)
    assert p["options"][0]["patch"]["locked_sessions"] == []


def test_revalidation_rejects_expired_changed_revision_and_forged_option(
    session_client, monkeypatch
):
    body = request()
    p = post(session_client, body)
    v = validation(body, p)
    v["source_revision"] = "0" * 64
    assert session_client.post("/api/v1/recovery/revalidate", json=v).status_code == 409
    v = validation(body, p)
    v["proposal_id"] = "0" * 64
    assert session_client.post("/api/v1/recovery/revalidate", json=v).status_code == 409
    monkeypatch.setattr(recovery, "clock", lambda: NOW + timedelta(minutes=6))
    assert (
        session_client.post("/api/v1/recovery/revalidate", json=validation(body, p)).status_code
        == 409
    )


def test_new_session_boundary_requires_review_again(session_client, monkeypatch):
    body = request(availability=[dict(date="2026-11-19", start_time="08:00", end_time="12:00")])
    p = post(session_client, body)
    monkeypatch.setattr(recovery, "clock", lambda: NOW + timedelta(minutes=2))
    response = session_client.post("/api/v1/recovery/revalidate", json=validation(body, p))
    assert response.status_code == 200 and not response.json()["ready"]
    assert response.json()["option"] is None
    assert response.json()["preview"]["options"]


def test_candidate_budget_partial_work_and_version(session_client, monkeypatch):
    original = recovery.generate_plan
    calls = []

    def count(data):
        calls.append(data.planning_start)
        return original(data)

    monkeypatch.setattr(recovery, "generate_plan", count)
    body = request(minutes=180, pending_task_ids=["undated"])
    body["inputs"]["preferences"]["max_study_minutes_per_day"] = 60
    body["adjustments"] = dict(focus_minutes=25, daily_caps={"2026-11-19": 240})
    p = post(session_client, body)
    assert len(calls) <= 4 and len(set(calls)) == 1
    assert all(o["plan"]["flow_health"]["completeness"] == "partial" for o in p["options"])
    calls.clear()
    assert (
        session_client.post("/api/v1/recovery/revalidate", json=validation(body, p)).status_code
        == 200
    )
    assert len(calls) <= 8
    body["assessment_version"] = 99
    assert session_client.post("/api/v1/recovery/preview", json=body).status_code == 409


def test_daily_caps_roundtrip_and_old_clients_preserve_them(session_client):
    body = dict(tasks=payload()["tasks"], daily_cap_overrides={"2026-11-19": 120})
    assert session_client.put("/api/v1/workspace", json=body).status_code == 200
    assert session_client.put("/api/v1/workspace", json={"tasks": body["tasks"]}).status_code == 200
    loaded = session_client.get("/api/v1/workspace").json()["workspace"]
    assert loaded["daily_cap_overrides"] == body["daily_cap_overrides"]
    plan = generate_plan(PlanningRequest(**payload(180, daily_cap_overrides={"2026-11-19": 120})))
    assert plan.scheduled_minutes <= 120
    assert plan.flow_health["daily"][0]["daily_cap_minutes"] == 120
