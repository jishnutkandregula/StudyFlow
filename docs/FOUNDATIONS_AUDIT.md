# Foundations audit — 2026-11-19

Baseline: `53b9f3ec739afbbc91d0d291f88ccf73c64b436b` (handoff commit).
Branch: `luxury-redesign`. Status: **local fixes pass automated checks; release blockers remain**.
Updated 2026-11-20; see `VALIDATION.md` for current evidence.

## Scope and evidence

Reviewed planner interval preparation, scheduling/health, fixed sessions, Canvas token/feed
fetching, pagination, routes, assignment review, busy-source replacement, workspace load/save,
and frontend planning requests. This is a code audit, not evidence of live integration success.
The original local `StudyFlow` folder was older and had no Git metadata. A separate checkout
was retrieved through the GitHub connector when normal clone failed. Every fetched blob/tree
and the imported existing commit were verified against their Git object hashes. The original
commit is a shallow boundary; earlier phase messages were reviewed through GitHub. No new
commit was created during that import, and no branch was pushed.

## Findings addressed in the working tree

| Finding | Evidence and consequence | Fix / regression coverage |
| --- | --- | --- |
| Calendar titles sent while generating plans | `buildPlanRequest` sent `busyTime` unchanged despite save-time stripping | Shared outbound allowlist used by both request paths; Node tests inspect actual fetch bodies and preserve in-browser labels |
| Re-sync could erase another calendar's protection | `dedupeBusy` collapsed identical Google/Canvas intervals into one source, then source replacement removed that retained copy | Deduplicate within source; preserve both provenance records; planner unions overlapping exclusions; Node test refreshes either source |
| Duplicate availability double-booked study | Independent windows reused overlapping clock time and inflated capacity | Merge adjacent/overlapping windows per day before scheduling and capacity; API regression added |
| Explicit past availability remained usable | Only the current planning-start day was clipped | Remove older dates before scheduling/capacity; API regression added |
| Break reset at each availability fragment | A session ending at 10:00 could be followed at 10:05 despite a ten-minute break | Carry next permitted start across fragments/windows; API regression added |
| Invalid locks counted impossible work as scheduled | Locks were credited before validating deadline, busy time, cap, availability or overlap | Reject incompatible locks with actionable 422, reserve breaks around locks, preserve prior plan; regressions added |
| Replan failure hid Undo for already-applied changes | `applyAndReplan` changes state before the request; failure toast discarded the saved undo | Error toast retains Undo; actual browser interaction still needs verification |
| Mixed timezone inputs could crash comparisons | Naive calendar windows could be compared with aware planning-start/lock datetimes | Require confirmed IANA timezone for offset inputs; preserve imported instants; reject ambiguous/nonexistent manual wall times |
| Duplicate task IDs corrupted accounting | `remaining` keyed by ID while requested minutes summed duplicate tasks | Reject duplicate IDs; regression added |
| Protected commitments ignored without preferences | `_blocked_intervals` returned before processing protected blocks | Apply protected blocks independently of optional sleep/meal preferences |
| Canvas partial sync reported success | `fetch_assignments` swallowed every course-level `CanvasError`, including revoked tokens | Fail the entire sync rather than certify an incomplete workload; keep prior imported tasks; test second-course 401/403/500 |
| Pagination could send a bearer token to another host | `_paginate` trusted the next URL from a Link header | Require same HTTPS origin and endpoint, reject embedded credentials and cycles; tests assert no second request |
| Pagination cap silently truncated coursework | Loop stopped at 20 pages and returned a success list | Return an explicit failure when another page remains; regression added |
| Non-list/malformed Canvas responses could appear empty | Unexpected JSON shapes were ignored | Reject malformed JSON and unexpected collection shapes |
| Raw Canvas failures could expose secret-bearing URLs in logs | Generic route handlers logged full exception tracebacks | Use fixed error messages without raw exception text; streaming request errors use sanitized Canvas errors |
| Legacy health migration | Stored `not_recoverable` values must survive the rename | API enum alias, workspace normalization and frontend load/response normalization; browser-domain and API round-trip regressions |

The rename remains backward compatible. The subsequently approved Flow Health calculation
now assesses cumulative deadline capacity and usable reserve; see `FLOW_HEALTH.md`.

## Open findings and release blockers

1. **SSRF defense is incomplete.** The hostname validator rejects IP literals but does not
   validate/pin DNS results. A hostname resolving to a private address still passes; calling
   this an allowlist or full SSRF guard is inaccurate. A production fix needs a tested egress
   policy or transport that validates every resolved address and connects to that exact vetted
   address while preserving TLS hostname verification. A separate preflight DNS lookup alone
   does not close DNS-rebinding. This remains a release blocker; do not call the audit complete.
2. **Feed recurrence/completeness:** the custom parser does not handle RRULE/EXDATE,
   RECURRENCE-ID, STATUS:CANCELLED, or TRANSP consistently. It also accepts unknown TZIDs as
   floating time and skips busy events outside a 5-minute–12-hour duration range. Test actual
   Canvas feed shapes before choosing supported expansion/rejection rules. Do not advertise
   complete recurring-busy protection on evidence from the current fixtures alone.
3. **Feed integrity:** missing end markers or truncated event data can produce a partial parse.
   Add strict structural validation and explicit import warnings/errors before trusting a
   partial workload as complete.
4. **Capacity calculation addressed after approval:** confirmed-timezone requests now use
   deadline-local bounds, conservative insertable reserve, validated output and explicit
   unresolved-vs-proven-infeasible classification. Imported input completeness remains separate.
5. **Request bounds implemented:** task/interval lists are bounded and assessment is limited
   to 120 days with excluded work visible. Production load testing remains outstanding.
6. **Concurrent UI operations/autosave:** plan/recovery responses reject obsolete inputs;
   writes now serialize within one tab, and deletion drains/cancels the queue. Domain tests
   cover slow writes, failures and deletion. Multi-tab conflicts and actual browser interaction
   still need verification; no cross-tab concurrency guarantee is claimed.
7. **Real integrations and responsive UI:** the handoff's real UCSC Canvas feed, live Google
   test-account flow, and physical-phone gaps remain. This turn performed no browser testing.

## Verification

Dependencies are now installed and the required Ruff, pytest, TypeScript and Next production
build checks have run successfully on the Mac checkout. See `VALIDATION.md` for exact counts,
commands, versions and warnings. Python regressions are now executed, not merely syntax-checked.
No Postgres, live integration or browser validation is claimed. Plan responses now ignore
obsolete success/failure results. Workspace save ordering now has regression coverage, but
real browser and multi-tab verification remain outstanding. No push or deployment is authorized.

## Visual work status

Approved direction: dark cinematic palette, upright typography, landing-only curtain intro,
usable daily planner, and an original split **SF**, not an S-only mark. The monogram should
use a shared rectangular silhouette with a vertical separation so both letters stay readable
when closed; each half moves as a curtain and reunites before docking into navigation.

Walkthrough video/audio review remains blocked by missing watch dependencies. No verified
timing or cursor observations are claimed. The available browser backend cannot navigate to
the external references. No generated assets or redesign implementation were produced.

Higgsfield MCP is not exposed. The installed CLI reports no selected workspace, and listing
workspaces failed with no response. No generation request was submitted and no credits were
spent. Do not substitute another provider without resolving the owner's requested workflow.

Flow Health was approved and implemented. Recovery was also approved and implemented locally.
Ask StudyFlow remains behind its separate later gate. Main and the deployed app are unchanged.
