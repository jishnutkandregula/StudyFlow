from datetime import datetime, timedelta

import pytest
from pydantic import ValidationError

from app.flow_health import gap_upper, reserve
from app.planner import PlanningConflict, PlanningRequest, generate_plan
from app.planning_time import instant


def payload(minutes=60, **overrides):
    result = {
        "timezone": "America/Los_Angeles",
        "planning_start": "2026-11-19T08:00:00-08:00",
        "tasks": [
            {
                "id": "a",
                "title": "Lab",
                "course": "CS",
                "due_date": "2026-11-20",
                "due_time": "20:00",
                "estimated_minutes": minutes,
            }
        ],
        "availability": [{"date": "2026-11-19", "start_time": "18:00", "end_time": "22:00"}],
        "preferences": {
            "focus_session_minutes": 50,
            "short_break_minutes": 10,
            "max_study_minutes_per_day": 240,
        },
    }
    result.update(overrides)
    return result


def plan(**kw):
    return generate_plan(PlanningRequest(**payload(**kw)))


def test_shared_deadline_overloads_even_when_each_task_fits_alone():
    data = payload(120)
    data["tasks"] += [{**data["tasks"][0], "id": "b"}]
    h = generate_plan(PlanningRequest(**data)).flow_health
    assert h["status"] == "overloaded"
    assert h["feasibility"] == "proven_infeasible"
    assert h["bottleneck"]["required_minutes"] == 240
    assert h["bottleneck"]["capacity_upper_bound_minutes"] == 200
    assert h["reasons"][0]["shortfall_minutes"] == 40


def test_later_free_time_cannot_cancel_earlier_deficit():
    data = payload(180)
    data["tasks"][0].update(due_date="2026-11-19", due_time="19:00")
    data["tasks"].append(
        {**data["tasks"][0], "id": "later", "due_date": "2026-11-22", "estimated_minutes": 15}
    )
    data["availability"].append({"date": "2026-11-21", "start_time": "08:00", "end_time": "22:00"})
    h = generate_plan(PlanningRequest(**data)).flow_health
    assert h["status"] == "overloaded"
    assert h["bottleneck"]["deadline"].startswith("2026-11-20T03:00")


def test_unplaced_short_task_is_unresolved_not_proven_impossible():
    p = plan(minutes=10)
    assert p.flow_health["unscheduled_minutes"] == 10
    assert p.flow_health["feasibility"] == "unresolved"
    assert p.flow_health["status"] == "at_risk"


def test_reserve_excludes_tiny_gaps():
    start = datetime(2026, 11, 19)
    assert reserve([(start, start + timedelta(minutes=10))], 240, 50, 10) == 0
    assert gap_upper(120, 50, 10) == 100


def test_good_complete_plan_and_accounting():
    p = plan(minutes=100)
    h = p.flow_health
    assert h["status"] == "on_track"
    assert h["required_minutes"] == h["scheduled_minutes"] + h["unscheduled_minutes"]
    assert h["insertable_buffer_minutes"] == 100
    assert h["calendar_capacity_minutes"] == 240
    assert h["focus_capacity_upper_bound_minutes"] == 200
    assert all(s.starts_at.tzinfo is not None for s in p.sessions)


@pytest.mark.parametrize(
    "minutes,end,due_date,expected",
    [
        (50, "19:00", "2026-11-19", "at_risk"),
        (50, "19:00", "2026-11-20", "tight"),
        (100, "20:30", "2026-11-20", "on_track"),
        (100, "20:29", "2026-11-20", "tight"),
    ],
)
def test_thresholds(minutes, end, due_date, expected):
    data = payload(minutes)
    data["tasks"][0]["due_date"] = due_date
    data["availability"][0]["end_time"] = end
    assert generate_plan(PlanningRequest(**data)).flow_health["status"] == expected


def test_no_availability_empty_and_partial_states():
    assert plan(availability=[]).flow_health["status"] == "overloaded"
    assert plan(tasks=[]).flow_health["status"] is None
    h = plan(tasks=[], pending_task_ids=["undated"]).flow_health
    assert h["completeness"] == "partial" and h["status"] is None
    p = plan(minutes=100, pending_task_ids=["undated"])
    assert p.health.value != "on_track"
    assert "Dated work only" in p.flow_health["summary"]


def test_past_due_and_horizon_work_are_not_silently_omitted():
    data = payload()
    data["tasks"][0]["due_date"] = "2026-11-18"
    p = generate_plan(PlanningRequest(**data))
    assert not p.sessions and p.flow_health["status"] == "overloaded"
    data["tasks"][0]["due_date"] = "2027-11-19"
    p = generate_plan(PlanningRequest(**data))
    assert not p.sessions and len(p.unscheduled) == 1
    assert p.flow_health["completeness"] == "partial"


@pytest.mark.parametrize("value", ["2027-03-14T02:30:00", "2027-11-07T01:30:00"])
def test_dst_wall_times_require_review(value):
    with pytest.raises(PlanningConflict, match="local time"):
        instant(datetime.fromisoformat(value), "America/Los_Angeles")


def test_dst_offsets_and_elapsed_minutes():
    a = instant(datetime.fromisoformat("2027-11-07T01:30:00-07:00"), "America/Los_Angeles")
    b = instant(datetime.fromisoformat("2027-11-07T01:30:00-08:00"), "America/Los_Angeles")
    assert b - a == timedelta(hours=1)
    data = payload(
        100,
        planning_start="2027-03-14T00:00:00-08:00",
        preferences=None,
        availability=[dict(date="2027-03-14", start_time="01:00", end_time="04:00")],
    )
    data["tasks"][0].update(due_date="2027-03-14", due_time="04:00")
    assert generate_plan(PlanningRequest(**data)).flow_health["calendar_capacity_minutes"] == 120


def test_busy_instants_override_display_dates_and_titles_never_affect_revision():
    data = payload(
        100,
        busy_time=[
            dict(
                date="2026-11-18",
                start_time="10:00",
                end_time="11:00",
                starts_at="2026-11-20T02:00:00Z",
                ends_at="2026-11-20T03:00:00Z",
                label="private",
            )
        ],
    )
    p = generate_plan(PlanningRequest(**data))
    data["busy_time"][0]["label"] = "another private title"
    q = generate_plan(PlanningRequest(**data))
    assert p.flow_health["calendar_capacity_minutes"] == 180
    assert p.flow_health["input_revision"] == q.flow_health["input_revision"]
    assert "private" not in str(p.flow_health)


def test_lock_counts_once_and_conflicts_return_422(session_client):
    data = payload(
        100,
        locked_sessions=[
            dict(
                task_id="a",
                starts_at="2026-11-19T18:00:00-08:00",
                ends_at="2026-11-19T18:50:00-08:00",
            )
        ],
    )
    p = generate_plan(PlanningRequest(**data))
    assert p.flow_health["scheduled_minutes"] == 100
    assert sum(s.minutes for s in p.sessions if s.locked) == 50
    data["blocked_dates"] = ["2026-11-19"]
    response = session_client.post("/api/v1/plans/generate", json=data)
    assert response.status_code == 422 and "Unlock" in response.json()["detail"]


def test_timezone_validation_and_duplicate_ids():
    with pytest.raises(ValidationError):
        PlanningRequest(**payload(timezone="not-a-zone"))
    data = payload()
    data["tasks"] *= 2
    with pytest.raises(ValidationError):
        PlanningRequest(**data)


def test_workspace_roundtrip_and_old_client_preserves_new_fields(session_client):
    data = payload(100)
    p = generate_plan(PlanningRequest(**data)).model_dump(mode="json")
    task = data["tasks"][0]
    pending = {**task, "id": "undated", "due_date": None, "due_time": None}
    body = dict(tasks=[task], timezone=data["timezone"], pending_tasks=[pending], plan=p)
    assert session_client.put("/api/v1/workspace", json=body).status_code == 200
    loaded = session_client.get("/api/v1/workspace").json()["workspace"]
    assert loaded["plan"]["flow_health"] == p["flow_health"]
    assert len(loaded["pending_tasks"]) == 1
    assert session_client.put("/api/v1/workspace", json={"tasks": [task]}).status_code == 200
    loaded = session_client.get("/api/v1/workspace").json()["workspace"]
    assert loaded["timezone"] == data["timezone"] and len(loaded["pending_tasks"]) == 1


def test_work_that_fits_one_sitting_is_not_broken_into_a_stub():
    """60 minutes against a 50-minute focus length is one session, not two.

    This used to come out as 45 minutes, a ten-minute break, then 15 more —
    the first session shrunk on purpose so the leftover reached the 15-minute
    floor. It cleared the floor and still read as nonsense on a real plan: a
    one-hour survey split across two sittings ten minutes apart.
    """
    p = plan(minutes=60)
    assert not p.unscheduled
    assert [s.minutes for s in p.sessions] == [60]


def test_a_short_focus_preference_is_still_honoured():
    """The overrun that absorbs a leftover is relative, not a fixed licence.

    Someone working in 25-minute blocks asked for 25-minute blocks; a tail
    worth its own sitting under that preference must get one.
    """
    p = plan(minutes=60, preferences={
        "focus_session_minutes": 25, "short_break_minutes": 10,
        "max_study_minutes_per_day": 240,
    })
    assert not p.unscheduled
    # A quarter over the asked-for length is the whole licence, so 25 stays
    # near 25 rather than drifting to 35.
    assert max(s.minutes for s in p.sessions) <= 31, [s.minutes for s in p.sessions]
    assert len(p.sessions) >= 2


def test_reserve_keeps_break_across_midnight():
    from app.flow_health import assess

    midnight = datetime.fromisoformat("2026-11-20T00:00:00+00:00")
    result = assess(
        days=[
            dict(date="2026-11-19", free=[(midnight - timedelta(minutes=25), midnight)],
                 cap=240, excluded_minutes=0),
            dict(date="2026-11-20", free=[(midnight, midnight + timedelta(minutes=25))],
                 cap=240, excluded_minutes=0),
        ],
        tasks=[], sessions=[], as_of=midnight - timedelta(hours=1),
        horizon_end=midnight + timedelta(hours=1), timezone="UTC", revision="test",
        focus=50, gap=10, pending_ids=[], excluded_ids=[],
    )
    assert result["insertable_buffer_minutes"] == 25


@pytest.mark.parametrize(
    "required,spare,hours,status",
    [(475, 25, 24, "tight"), (476, 25, 24, "at_risk"),
     (476, 25, 24.01, "tight"), (120, 30, 48, "on_track"), (121, 30, 48, "tight")],
)
def test_exact_ratio_and_urgent_boundary(required, spare, hours, status):
    from app.flow_health import assess

    start = datetime.fromisoformat("2026-11-19T00:00:00+00:00")
    end = start + timedelta(hours=hours)
    session_end = start + timedelta(minutes=required)
    result = assess(
        days=[dict(date="2026-11-19", cap=required + spare, excluded_minutes=0,
                   free=[(start, session_end + timedelta(minutes=10 + spare))])],
        tasks=[dict(id="a", minutes=required, deadline=end)],
        sessions=[dict(start=start, end=session_end, minutes=required,
                       day="2026-11-19", locked=False)],
        as_of=start, horizon_end=end, timezone="UTC", revision="test",
        focus=required, gap=10, pending_ids=[], excluded_ids=[],
    )
    assert result["status"] == status


@pytest.mark.parametrize("spare", [0, 25])
def test_tight_summary_scopes_every_figure_it_states(spare):
    """A reader must be able to tell which span each number covers.

    The card shows reserve across the whole window beside this sentence, and
    the two are routinely different — nothing spare before Wednesday while the
    week as a whole still holds hours. Stated without their scopes they read
    as a contradiction, and a student who believes the numbers disagree stops
    trusting any of them.
    """
    from app.flow_health import assess

    required, hours = 121, 48
    start = datetime.fromisoformat("2026-11-19T00:00:00+00:00")
    end = start + timedelta(hours=hours)
    session_end = start + timedelta(minutes=required)
    result = assess(
        days=[dict(date="2026-11-19", cap=required + spare, excluded_minutes=0,
                   free=[(start, session_end + timedelta(minutes=10 + spare))])],
        tasks=[dict(id="a", minutes=required, deadline=end)],
        sessions=[dict(start=start, end=session_end, minutes=required,
                       day="2026-11-19", locked=False)],
        as_of=start, horizon_end=end, timezone="UTC", revision="test",
        focus=required, gap=10, pending_ids=[], excluded_ids=[],
    )
    assert result["status"] == "tight"
    summary = result["summary"]
    assert "tightest deadline" in summary, summary
    assert "whole window" in summary, summary
    # The bottleneck's own figure is the one the sentence is about, and it is
    # not the window total the card prints beside it.
    assert result["bottleneck"]["insertable_buffer_minutes"] == spare
