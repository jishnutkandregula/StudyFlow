# Flow Health — MVP design proposal

Status: **approved by the owner in this conversation; implemented locally; browser and live integration validation pending**.
Date: 2026-11-19. Baseline: `53b9f3ec739afbbc91d0d291f88ccf73c64b436b`.
The visual direction is approved, using a split **SF** monogram. Flow Health calculations were subsequently approved. Recovery simulation and the assistant still require separate approval.

## Purpose and scope

Answer: “Can my remaining academic work fit around my actual commitments and capacity,
and where does the plan become fragile?” Reuse `generate_plan`, task estimates, calendar
busy time, preferences, locked sessions, and the existing change summary/Undo flow.
Do not replace the scheduler with an LLM or treat an estimate as a certainty.

The foundation patch renames the existing `not_recoverable` status to `overloaded` and
normalizes legacy saved values. The subsequent approved implementation adds the calculations
below for requests with a confirmed workspace timezone. Older clients retain the compatible
response fields. See `VALIDATION.md` for test evidence and remaining release limitations.

MVP includes an assessment, capacity breakdown, deadline bottlenecks, explanations, a
prominent dashboard card, and saved/loaded compatibility. It excludes recovery simulation,
assignment decomposition, new calibration behavior, recommendations, Calendar write-back,
and all AI assistant behavior. Recovery design follows approval of this document.

## Inputs and assessment boundaries

- Remaining task minutes are the existing `estimated_minutes` value. The app already
  subtracts completed sessions from it; do not subtract `logged_minutes` a second time.
- Use current availability, sleep, meals, protected commitments, imported busy intervals,
  one-off days off, daily study cap, focus duration, breaks, and valid locked sessions.
- Snapshot one `as_of` instant per calculation. All scenarios later compared by the recovery
  simulator must share it and the same input revision.
- Use a confirmed IANA workspace timezone, initially suggested from the browser. Persist it
  explicitly. Existing naive timestamps are interpreted in the confirmed workspace timezone;
  never reinterpret an old plan using server-local time.
- Assess all active dated work through the last deadline, bounded to 120 days for the MVP.
  Surface work beyond that boundary separately. The UI must name the period assessed.
- The “next seven days” overview is a view into the assessment, not permission to hide an
  earlier bottleneck or claim the entire term is healthy.
- Undated work remains in a visible “Needs a deadline” list. It is excluded from deadline
  arithmetic but makes the assessment incomplete. No global green success message while
  workload is omitted. Current import review already requires dates before scheduling;
  add the pending-work representation without inventing deadlines.
- No active work is an empty state (“Add coursework to assess your week”), not a perfect
  health score. If only completed work remains, say “No remaining planned work.”

## Proposed data model

Keep the existing response fields for compatibility. Add optional `flow_health` to `Plan`
and the persisted plan. Old workspaces without it display their legacy status and a
“Replan to assess capacity” note; they must not fabricate buffer data.

| Field | Meaning |
| --- | --- |
| `assessment_version` | Integer, initially 1; versions calculation semantics |
| `input_revision` | Server-computed deterministic fingerprint of canonical inputs |
| `as_of`, `timezone` | UTC reference instant and confirmed IANA timezone |
| `horizon_start`, `horizon_end` | Exact assessment bounds |
| `status` | `on_track`, `tight`, `at_risk`, `overloaded`, or null for no assessment |
| `completeness` | `complete`, `partial`, or `empty` |
| `feasibility` | `scheduled`, `proven_infeasible`, or `unresolved` |
| `required_minutes` | Sum of remaining dated work within scope |
| `scheduled_minutes`, `unscheduled_minutes` | Minutes in a valid schedule and work not placed |
| `calendar_capacity_minutes` | Union of available minutes after exclusions and daily cap |
| `focus_capacity_upper_bound_minutes` | Maximum productive time bound under session/break rules |
| `insertable_buffer_minutes` | Additional usable study time around the actual returned plan |
| `buffer_ratio` | Buffer / (scheduled minutes + buffer), null when denominator is zero |
| `daily` | Per-day capacity, scheduled work, reserve, cap and exclusions |
| `deadlines` | Cumulative demand, capacity bound, reserve, slack and task IDs per deadline |
| `bottleneck` | Most limiting deadline and its evidence |
| `reasons` | Structured reason codes, values and task references |
| `summary` | Short deterministic plain-English explanation |
| `limitations` | Undated/excluded work, stale inputs or uncertain timing |

Add optional `timezone` and pending undated coursework to the workspace model, DTO, load/save
mapping and round-trip tests. Retain workspace version 1 with additive optional fields only
if every old-client path round-trips safely; otherwise propose a separate version migration.
Do not silently change old naive dates when adding timezone support.

## Capacity and buffer calculation

### 1. Normalize the time axis

Resolve local inputs into instants using the workspace timezone. Clip intervals to `as_of`
and the assessment horizon. Union overlapping/adjacent availability. Union all busy,
protected, meal and sleep exclusions before subtracting them; overlapping events subtract
time once. Keep source identity in stored busy data so re-sync cannot erase another source.
Never use event titles in the calculation or any request body.

Availability crossing midnight must split into explicit day intervals. Day boundaries are
calendar boundaries in the workspace timezone, not fixed 24-hour UTC increments.

### 2. Validate fixed sessions

A lock cannot bypass availability, a deadline, a day off, busy time, required breaks, a daily
cap, or another lock. Reject a conflict with a concrete explanation and keep the previous plan
marked stale. Do not silently move the lock, count it as feasible work, or mark it completed.
Offer the existing Unlock and Undo actions; simulated remedies belong to the next phase.

Valid future locks count toward remaining task work and the day's cap exactly once. Their
occupied minutes and required surrounding breaks are removed from flexible capacity.

### 3. Calculate capacity at each deadline

For every unique deadline D, calculate cumulative remaining demand:

`W(D) = sum(remaining task minutes with deadline <= D)`.

Calculate `C_calendar(D)` from the normalized available intervals before D, honoring daily
caps and counting valid locks once. This is an upper bound, not a claim that every free
calendar minute is usable for focused work.

Calculate `C_focus_upper(D)` under the same focus, minimum-session and break rules as the
scheduler. For a free gap of L minutes with session limit F, minimum permitted session M,
and break B, consider feasible session counts n, with productive time at most
`min(n * F, L - (n - 1) * B)` and at least `n * M`. Account for the break already reserved
at either boundary. Combine gap capacities under the remaining daily cap; count no interval
twice. Preserve the existing distinction between minimum task tails and shortened focus blocks.

The capacity helper and scheduler must share interval preparation and session-admissibility
rules. This is a conservative capacity bound; it does not prove that assignments can be
packed into those intervals with their distinct deadlines.

If `W(D) > C_focus_upper(D)` at any D, the workload is proven infeasible under the stated
constraints. A later free weekend cannot cancel an earlier deficit.

### 4. Establish feasibility using the actual schedule

Run the existing deterministic scheduler and validate its output: sessions do not overlap,
respect every hard constraint and end before their deadlines; scheduled plus unscheduled
work equals required work; no task receives more than its remaining estimate.

A complete valid schedule is a feasibility witness. A greedy scheduling failure by itself
is **not** proof that every possible schedule fails. If work remains unplaced and no capacity
bound proves impossibility, return `unresolved` / At risk and say explicitly that this plan
does not place all work. Never call this healthy just because aggregate minutes look adequate.

### 5. Measure actual usable reserve

Subtract the returned sessions and their required breaks from the normalized free intervals.
Using the same session rules, compute additional work that can be inserted without moving
existing sessions, exceeding caps or crossing each deadline. This gives `R(D)` and total
`insertable_buffer_minutes`. Do not label unusable ten-minute gaps as a usable study buffer.

Show signed capacity slack separately as `C_focus_upper(D) - W(D)`. A negative value is a
shortfall. Buffer is nonnegative; it is never a negative number disguised as “time to spare.”
Positive total reserve is not useful to a task if it falls after that task's deadline.

## Proposed classification thresholds

Evaluate in this order. Thresholds are product heuristics, not a predicted probability of
academic success. Keep constants centralized and versioned; no hidden per-user tuning.

| Level | Proposed rule | Example explanation |
| --- | --- | --- |
| Overloaded | A deadline capacity bound proves infeasibility | “You need 3 hours before Friday at 5 PM, but at most 2 hours fit. At least 1 hour needs a changed constraint.” |
| At risk | Work remains unscheduled without proof of impossibility; or complete plan has a deadline within 24 hours with under 5% usable reserve | “45 minutes remain unplaced before tomorrow. This plan does not cover all your work.” |
| Tight | Complete valid plan, but total or any deadline-local buffer is under 20% or under 30 minutes, unless At risk applies | “Everything is placed. Only 20 usable minutes remain before the lab deadline.” |
| On track | Complete valid plan; total and every relevant deadline-local buffer are at least 20% and 30 minutes | “All listed work fits, with usable reserve before each deadline.” |

For a deadline checkpoint, reserve ratio is `R(D) / (W(D) + R(D))`; ignore checkpoints with
zero demand. Report the worst applicable checkpoint, not an average that hides it.
The 24-hour At risk rule is intentionally stricter than Tight and is an approval decision.

Incomplete data is a separate visible condition. A subset can have a computed status, but
its headline must be qualified (“Dated work: Tight — 2 assignments need deadlines”). Missing
inputs or invalid constraints must never silently become On track or a zero-work success.

## Explanation contract

Use structured deterministic reasons, for example:

```json
{
  "code": "deadline_capacity_shortfall",
  "deadline": "2026-11-20T17:00:00-08:00",
  "task_ids": ["example-lab", "example-essay"],
  "required_minutes": 180,
  "capacity_upper_bound_minutes": 120,
  "shortfall_minutes": 60
}
```

The UI formats that evidence in the student's timezone and links to the affected assignments.
Show: status, what limits it, actual minutes, and the assumptions. Retain estimate reasons and
session “Why?” explanations. Do not recommend lowering an estimate merely to improve health;
only a student-confirmed scope correction may reduce workload.

Further reason codes: `work_unplaced`, `deadline_buffer_low`, `daily_cap_binding`,
`no_availability`, `past_due`, `undated_work`, `outside_horizon`, `locked_conflict`,
`stale_calendar`, `stale_plan`, `timezone_confirmation_required`.

## UI placement and approved visual direction

The main `/app` screen starts with Flow Health, its assessment period and one-line reason.
Below: remaining workload, usable reserve and the most pressured deadline. “See why” opens
the breakdown; the next existing study session sits immediately beneath it. Preserve all
existing session controls and change summary/Undo. At 375px, use stacked cards and day agenda.

Use text and icons alongside semantic colors, keyboard-operable disclosures, visible focus,
and concise live announcements only after user actions. Do not announce every clock tick.
No app intro or scroll-jacking. Both themes use tokens and no italic typography.

The landing page tells the academic-recovery story with a clearly labelled scripted example.
The demo must use a fixture validated against the deterministic planner, without calling the
API from `/`. Until this feature ships, do not display invented capacity or buffer results.
Never claim automatic recovery-option comparison, Calendar writing or an AI assistant.

## Edge cases and safeguards

| Case | Required behavior |
| --- | --- |
| No availability / all days off | No sessions; zero capacity, full shortfall for dated work |
| Overlapping deadlines | Cumulative checkpoint demand, not independent “each task fits” checks |
| Overlapping availability / calendars | Union intervals; preserve source provenance on re-sync |
| Undated work | Visible pending list, partial assessment, no invented date |
| Huge estimates | Keep bounded existing 10,080-minute estimate limit; expose shortfall |
| Past-due work | Remains visible as overdue/unplaced; never schedule in the past to satisfy it |
| Long horizon | Cap at 120 days; flag excluded work and do not claim full-term coverage |
| Tiny gaps / task tails | Use scheduler-compatible minimums; never discard remaining minutes |
| Cross-midnight commitments | Split by local date; preserve every occupied interval |
| DST spring gap | Require confirmation of nonexistent wall times; do not silently shift a deadline |
| DST repeated hour | Preserve explicit offset for imported instants; ask for ambiguous manual time |
| Changed device timezone | Confirm workspace timezone before recalculation; preserve old instants |
| Missing/unknown source timezone | Mark uncertain and request review; no guessed conversion |
| Calendar refresh fails | Keep last busy intervals, display last successful sync and stale warning |
| Locked conflict | Block replacement plan; explain conflict; retain Unlock and Undo |
| Completed work | Do not deduct logged minutes twice or resurrect tasks during sync |
| Network/replan error | Keep previous plan stale; retain Undo and user-entered work |
| Empty workspace | Neutral onboarding/empty state, not a fabricated health score |

## Tests and acceptance criteria

1. Capacity union/subtraction: duplicate and nested availability, simultaneous calendar
   sources, meals/sleep overlaps, daily caps, days off and imported overnight commitments.
2. Deadlines: several individually feasible tasks jointly overload an early cutoff despite
   ample later capacity; exact cutoff boundaries; date-only deadlines; overdue tasks.
3. Breaks/fragmentation: small unusable gaps, flexible sessions, remaining tails, breaks across
   adjacent windows, breaks around locks and a cap smaller than remaining work.
4. Accounting invariants: no overlaps, sessions end before deadlines, no past sessions,
   no protected-time intersections, no cap violations, and all requested minutes accounted for.
5. Health boundaries: equality at 20%, 5%, 30 minutes and 24 hours; zero denominators;
   no green state with unscheduled, stale or excluded work; deterministic tie-breaking.
6. Explainability: every number in the summary matches structured evidence; task references
   exist; labels never contain calendar titles or credentials.
7. Persistence: old `not_recoverable` loads as `overloaded`; missing assessment loads cleanly;
   new assessment/timezone round-trips; input changes mark the prior assessment stale.
8. Timezones: UTC and America/Los_Angeles, both DST transitions, offsets, date-only work,
   cross-midnight events and a device timezone change.
9. API: bounded inputs, session/CSRF conventions for persisted data, invalid locks and
   malformed timezone inputs; SQLite and Postgres test suites.
10. Browser: desktop and 375px, light/dark, keyboard/screen-reader labels, reduced motion,
    sample isolation, failed request + Undo, existing Canvas/Calendar review flows.
11. Landing: no API calls or session creation; example claims match a tested planner fixture.

## Risks, rollout and approval

The largest risks are timezone migration, overstating capacity, heuristic scheduling failures
mistaken for impossibility, and stale calendar data. Retain legacy display while the new
assessment is absent, and invalidate assessments when inputs or calculation version change.
Do not bulk-rewrite saved sessions. Never auto-apply a different schedule on load.

The owner approved: the additive data model, deadline-local capacity/reserve approach,
four classification rules (especially the near-deadline 5% rule), 120-day horizon, timezone
confirmation/migration, and UI placement. The implementation is on `luxury-redesign`.
The next separate approval is `RECOVERY_SIMULATOR.md`. Do not implement the simulator or
Ask StudyFlow yet. Known feed completeness and autosave issues remain release blockers;
passing calculation tests does not establish that imported inputs are complete.
