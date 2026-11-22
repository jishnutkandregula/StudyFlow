"""The public preview must stay consistent with the actual recovery engine."""

import json
from datetime import datetime
from pathlib import Path

from app.recovery import PreviewRequest, preview


def test_public_demo_matches_computed_plans_and_keeps_recovery_tradeoff():
    path = Path(__file__).resolve().parents[2] / "web/lib/landingDemo.json"
    demo = json.loads(path.read_text())
    result = preview(
        PreviewRequest(
            inputs=demo["inputs"],
            disruption={"kind": "unavailable_day", "day": "2026-11-24"},
            adjustments={"daily_caps": {"2026-11-25": 240}},
        ),
        datetime.fromisoformat(demo["inputs"]["planning_start"]),
    )
    option = next(item for item in result["options"] if item["family"] == "capacity")
    assert demo["baseline"] == result["baseline"]
    assert demo["disrupted"] == result["disrupted"]
    assert demo["recovered"] == option["plan"]
    assert demo["constraints"] == option["constraints"]
    assert demo["disrupted"]["health"] == "overloaded"
    assert demo["disrupted"]["flow_health"]["unscheduled_minutes"] == 90
    assert demo["recovered"]["health"] == "tight"
    assert demo["recovered"]["flow_health"]["insertable_buffer_minutes"] == 0
