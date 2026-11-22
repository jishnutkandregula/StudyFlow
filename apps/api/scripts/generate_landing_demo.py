"""Generate the public, fictional landing demo using the real recovery planner.

Run from apps/api: .venv/bin/python scripts/generate_landing_demo.py
No API requests, credentials, student data or database writes are involved.
"""

import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.recovery import PreviewRequest, preview  # noqa: E402

inputs = {
    "timezone": "America/Los_Angeles",
    "planning_start": "2026-11-23T08:00:00-08:00",
    "tasks": [
        {
            "id": "lab",
            "title": "Lab · Graph traversal",
            "course": "CSE 101",
            "due_date": "2026-11-25",
            "due_time": "23:00",
            "estimated_minutes": 180,
        },
        {
            "id": "essay",
            "title": "Reading response",
            "course": "WRIT 2",
            "due_date": "2026-11-25",
            "due_time": "23:00",
            "estimated_minutes": 120,
        },
        {
            "id": "problems",
            "title": "Problem set",
            "course": "STAT 131",
            "due_date": "2026-11-25",
            "due_time": "23:00",
            "estimated_minutes": 90,
        },
    ],
    "availability": [
        {"date": f"2026-11-{day}", "start_time": "17:00", "end_time": "23:00"}
        for day in (23, 24, 25)
    ],
    "busy_time": [
        {
            "date": "2026-11-23",
            "start_time": "18:00",
            "end_time": "19:00",
            "label": "Protected commitment",
            "source": "google",
        }
    ],
    "preferences": {
        "focus_session_minutes": 50,
        "short_break_minutes": 10,
        "max_study_minutes_per_day": 150,
    },
}
result = preview(
    PreviewRequest(
        inputs=inputs,
        disruption={"kind": "unavailable_day", "day": "2026-11-24"},
        adjustments={"daily_caps": {"2026-11-25": 240}},
    ),
    datetime.fromisoformat(inputs["planning_start"]),
)
option = next(item for item in result["options"] if item["family"] == "capacity")
demo = {
    "label": "Fictional sample · Nov 23–25, 2026 · Pacific time",
    "inputs": inputs,
    "baseline": result["baseline"],
    "disrupted": result["disrupted"],
    "recovered": option["plan"],
    "constraints": option["constraints"],
    "moved_sessions": option["moved_sessions"],
}
for key in ("baseline", "disrupted", "recovered"):
    plan = demo[key]
    assert sum(s["minutes"] for s in plan["sessions"]) == plan["scheduled_minutes"]
    assert (
        plan["scheduled_minutes"] + sum(u["remaining_minutes"] for u in plan["unscheduled"]) == 390
    )
    print(key, plan["health"], plan["scheduled_minutes"], "minutes placed")
target = Path(__file__).resolve().parents[2] / "web/lib/landingDemo.json"
target.write_text(json.dumps(demo, indent=2) + "\n", encoding="utf-8")
