# Recovery simulator — design for approval

Status: **approved by the owner; implemented locally, browser verification pending**. Date: 2026-11-20.
Depends on the approved Flow Health assessment in `FLOW_HEALTH.md` and its release checks.
The owner approved this design in the conversation. It does not authorize an AI
assistant, Calendar write-back, assignment decomposition, or new calibration behavior.

## Student outcome

When something changes, show the actual impact and a small set of computed recovery choices
before replacing the plan. Keep the deterministic planner, estimate explanations, session
Why, change summary, and Undo. Do not promise a workable option when none fits.

Implemented interaction:

1. The student selects “I can't study tonight.”
2. StudyFlow computes the disrupted plan using the same confirmed workload and commitments.
3. It shows up to three distinct options with Flow Health, minutes left unplaced, usable
   reserve at the limiting deadline, and the exact sessions or constraints that change.
4. The student selects Apply or Cancel. Applying replaces one workspace snapshot, shows the
   existing change summary, and offers Undo. Cancel changes nothing.

## MVP triggers and semantics

| Trigger | Explicit input change | Work accounting |
| --- | --- | --- |
| Missed session | Remove the missed session from fixed placement; plan from now | Keep its remaining assignment minutes; never mark Done |
| Can't study today / tonight | Add a local-date exclusion or exact unavailable interval | Move only work that can validly move |
| Assignment takes longer | Add student-confirmed minutes to remaining estimate | Preserve original estimate and logged time |
| New commitment | Use newly imported or manually confirmed busy times | Keep titles in the browser; no invented events |

Keep existing direct actions available until the simulator is approved and verified. Introduce
preview from these triggers in a focused phase; do not silently change Done, finish early,
locking, or onboarding. Existing manual Replan remains available.

A missed locked session needs an explicit unlock in the proposed patch. A conflicting future
lock is not silently dropped: show the conflict and a separately selectable unlock proposal.
Removing a session alone never reduces workload. Completed work is not resurrected.

## API and data contract

Propose `POST /api/v1/recovery/preview`, using the existing anonymous session, request header,
validation and error conventions. It is read-only with respect to the saved workspace.
No LLM, new credentials, new server transcripts, or external writes.

Request:

- Current validated planning inputs and confirmed timezone.
- The baseline assessment's `input_revision` and assessment version.
- One typed disruption with explicit task/session IDs, interval, or minute delta.
- Optional student-entered permitted adjustments: selected dates and new daily caps, or a
  shorter preferred focus duration. Omission means no permission to change these settings.

Response:

- A server snapshot `as_of`, source input revision, assessment version, and expiry time.
- Baseline recomputed at that instant, plus the disruption-only assessment.
- At most three distinct proposals. Each contains deterministic ID, exact input patch,
  complete computed plan and Flow Health, change summary, affected IDs, structured explanation,
  and a list of changed constraints requiring consent.
- Explicit conflicts or “No feasible option found within these constraints.” Distinguish a
  proven capacity shortfall from the existing scheduler failing to find an arrangement.

The input revision hashes canonical planning data with calendar labels removed. Include
revision, disruption, option patch, assessment version and as_of in the proposal ID. A hash is
an identity/check mechanism, not an authorization token; validate all inputs on every call.

## Candidate generation and bounded work

Run the existing scheduler and assessor for every candidate, with identical as_of, timezone,
remaining estimates and imported commitments. Maximum eight planner evaluations per request,
including baseline and disruption. Retain the existing 120-day horizon and input bounds.
Rate-limit previews to 20 per session per ten minutes; no paid model calls are involved.

| Candidate | What may change | Consent boundary |
| --- | --- | --- |
| Repack within current constraints | Earlier valid slots or lower-risk sessions may move | No extra availability or workload cap |
| Shorter focus sessions | Use a lower student-permitted focus duration, minimum 25 minutes | Show exact preference change before Apply |
| More capacity on selected days | Increase the cap only on the dates and to the values the student selected | Never assume unused hours are acceptable study hours |

Per-date cap overrides are an additive planner input requiring validation against actual
availability and global limits. They do not create free time or shorten sleep or breaks.
Persist overrides explicitly with round-trip tests; show them in preferences and change summary.

Do not offer differently named copies of the same schedule. If only one valid distinct option
exists, show one. Starting an assignment earlier, moving lower-risk work and splitting work
are descriptions of actual plan differences, not independent promises the scheduler cannot
fulfil. Priority-only changes with no computed benefit should not be presented as recovery.
Never lower estimates, move deadlines, remove commitments, or unlock sessions implicitly.

## Comparing options honestly

Evaluate in this order:

1. Reject any invalid plan or violated constraint.
2. Compare complete vs partial data and feasibility; never imply missing work is recovered.
3. Show the worst deadline's status and unplaced work.
4. Prefer fewer constraint changes and fewer moved sessions for otherwise comparable results.
5. Use limiting-deadline reserve as a tie-breaker, followed by a deterministic candidate ID.

Show baseline → disrupted → proposed status. A better status achieved by adding daily capacity
must say so beside the improvement. Show both dated-work coverage and any pending/overdue or
out-of-horizon work. Calendar refresh failures and unconfirmed timezone block an unqualified
success message. A preview based on stale busy time explicitly says what is missing.

## Apply, Cancel and Undo

Preview does not mutate React workspace state or autosave. Applying must:

1. Check the current input revision, assessment version and proposal age (MVP: five minutes).
   A passed session boundary also invalidates the preview, even within five minutes.
2. Revalidate the selected patch through the planner at the current time. If the resulting
   sessions, health, or constraints differ from the preview, show the updated proposal and
   require Apply again. Never quietly substitute a changed result.
3. Save one complete pre-apply snapshot; atomically replace inputs and plan in the app; use
   the existing change summary and Undo. Serialize workspace saves so an older response
   cannot overwrite the applied or restored snapshot.

Cancel discards local preview state. Request failure preserves current workspace and plan.
Undo restores tasks, pending tasks, estimates, availability, caps, blocked dates, busy times,
locks, plan, plan key, and timezone from the snapshot. It does not disconnect integrations or
pretend to reverse external calendar changes. A later real calendar refresh can make that
restored plan stale. Deletion cancels pending saves so data cannot be recreated afterwards.

## UI

Keep Flow Health at the top of `/app`. Place “Review recovery options” next to the affected
status or action. Desktop uses a side panel; phones use a bottom sheet with a scrollable body.
The screen behind it remains readable, but focus stays inside the modal until it closes.

Each option card shows:

- A specific action, such as “Move lab work to Tuesday.”
- Health before/after, affected deadline, reserve and unplaced minutes.
- Sessions moved and explicit preference/cap changes.
- “Why this helps,” “What still doesn't fit,” Apply and Cancel.

Use theme tokens, upright readable type, labelled controls, visible focus, Escape, focus
restoration, reduced motion and a 375px layout without horizontal scrolling. Announce completed
previews and apply results once, not every intermediate calculation. No intro in the planner.
The future Ask StudyFlow button/panel remains a visual concept only, not part of this phase.

## Tests and acceptance criteria

- Deterministic scenarios share as_of, inputs and estimates; every candidate runs validation.
- Preview makes no workspace writes and exposes no calendar titles or credentials.
- Missed sessions and longer estimates preserve all remaining minutes; Done is distinct.
- No invented availability, implicit unlock, shortened sleep, reduced breaks or estimates.
- Selected-day caps require explicit input and cannot exceed actual available time.
- Deadline bottlenecks remain visible despite spare time after the deadline.
- Conflicting locks, empty availability, pending work, overdue tasks, huge estimates,
  horizon exclusions, DST transitions, changed timezone and failed Calendar refresh.
- Stale revision, assessment version, expiry and passed-session boundaries reject Apply.
- Failure, concurrent edits, out-of-order responses, Cancel and exact Undo round-trip.
- Session/CSRF, request bounds, rate limit and no external writes.
- SQLite and Postgres persistence tests; desktop and 375px browser checks in both themes,
  keyboard/focus/reduced-motion checks, and existing sample/import/onboarding regressions.
- No landing-page claim of recovery comparison until this feature passes and ships.

## Implementation and verification notes

The approved design is implemented in `app/recovery.py`, `RecoveryPanel.tsx`, and the existing
planner/workspace paths. Both preview and revalidation require session + CSRF and share a
20-request/ten-minute rate limit. Preview uses at most four planner calls; revalidation uses
at most eight to recreate the old option and compare it with the current result. No preview
state is persisted on the server.

A server-chosen planning start is rounded up to the next whole minute (less than one minute
of conservative delay). This avoids shifting every immediate session by seconds while the
student reads a proposal. Expiry is five minutes from that assessment instant. A passed
session boundary or changed computed evidence requires another review.

The panel recomputes baseline from the submitted current inputs. An optional caller-supplied
baseline revision is checked when present; the web panel instead guards its full current input
key before and after every asynchronous call. Thus a student can assess newly edited inputs
without first overwriting the saved plan. The selected result is revalidated server-side
before Apply; a changed result is shown for review, never silently substituted.

Manual unavailable intervals use the `manual` busy source so a Google/Canvas refresh does not
erase them. Only explicitly selected locks may be removed. Per-day caps persist additively and
are visible/removable in preferences. Existing direct +30/day-off actions remain available;
the new “Review recovery options” entry offers their preview equivalents. Past sessions have
separate Done and missed-session recovery controls.

The save queue orders writes within one mounted app tab, including Undo, and drains active
writes/cancels queued writes before deletion. Failed initial loading cannot autosave an empty
workspace. Simultaneous tabs still need server revision/concurrency control before claiming
cross-tab conflict protection.

See `VALIDATION.md` for actual checks. Browser, accessibility and live integration verification
remain outstanding; the simulator is not deployed. Ask StudyFlow remains roadmap item 7 and
requires its own later provider/cost/design approval.
