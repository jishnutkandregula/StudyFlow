# Branch validation — 2026-11-20

Checkout: `StudyFlow-redesign`, branch `luxury-redesign`.
Baseline: `53b9f3ec739afbbc91d0d291f88ccf73c64b436b`.
This is local implementation evidence, not production release approval. Nothing was pushed,
merged into main, or deployed. The main branch remains the automatic deployment source.

## Passed on the Mac checkout

| Check | Result |
| --- | --- |
| `cd apps/api && .venv/bin/ruff check app tests` | Passed |
| `cd apps/api && .venv/bin/python -m pytest -q` | Passed: 170 tests, SQLite |
| `cd apps/web && npm test` | Passed: 13 domain regression tests |
| `cd apps/web && npx tsc --noEmit` | Passed |
| `cd apps/web && npx next build` | Passed; `/`, `/app`, `/privacy` generated |
| `git diff --check` | Passed |

Environment: Python 3.9.6, Node 24.14.1, Next.js 15.5.29. No development server was running
during production builds. An earlier full compile warned about existing CSS `start`/`end`
alignment compatibility; the final incremental build passed without those warnings. npm reports
an environment `http-proxy` configuration warning. Node marks the TypeScript stripping API used
by the domain-test loader experimental. None of these is a failing test.

## What the tests establish

- Legacy saved/API `not_recoverable` values load as `overloaded`.
- Outbound planning and workspace-save bodies omit calendar titles and unknown event fields;
  in-browser labels remain intact. Overlapping sources survive independent re-sync.
- Canvas pagination rejects cross-origin/cyclic/malformed/truncated collection results and
  course-level failures do not return a misleading partial success.
- Overlapping availability, past windows, protected time, breaks and invalid locks are handled.
- Deadline-local cumulative capacity detects shared overload even if individual tasks fit.
  A scheduler failure without a capacity proof is At risk, not proven Overloaded.
- Reserve excludes unusable gaps and keeps breaks across fragments and midnight.
- Exact 20%, 5%, 30-minute and 24-hour health boundaries are exercised.
- Empty, no-availability, pending, past-due and out-of-horizon work stay visible and qualified.
- IANA timezone validation, daylight-saving gaps/folds, imported absolute times and elapsed
  duration accounting are exercised. Distinct repeated-hour busy events are not deduplicated.
- New assessment/timezone/pending-work persistence round-trips; old clients omitting new
  workspace fields preserve timezone and pending work.
- Browser-domain tests cover actual TypeScript request/save/load modules using mocked fetch;
  they are not real browser interaction tests.

## Recovery-specific checks

Eleven API tests cover session/CSRF, shared rate limits, deterministic read-only previews,
revalidation without workspace writes, explicit caps/unlocks, overload, privacy, unchanged
missed-session workload, stale revisions/options, expiry, passed-session boundaries, partial
coverage, computation budgets and cap persistence. Existing DST tests exercise the shared
planner used by all candidates.

Six additional web domain tests cover slow ordered writes, deletion draining/cancellation,
continuing after save failure, privacy on both recovery routes, preservation of task pace/source
metadata when applying a patch, and manual protection surviving calendar re-sync. These do
not establish real browser Apply/Undo behavior.

## Not verified; do not call this release-ready

- **Browser interaction:** the available browser backend only controls existing connected app
  panels and cannot navigate to the local site. Desktop, 375px, light/dark, keyboard, reduced
  motion, onboarding, review, Apply/Undo and screen-reader behavior have not been verified in
  a real browser for this branch. A second attempt used Playwright with installed Chrome and
  an isolated test database; Chrome exited with SIGABRT before navigation. No screenshots or
  browser success are claimed. Both local test servers were stopped before the build.
- **Live integrations:** no real UCSC Canvas credentials, Google OAuth test-account flow,
  production database, or physical phone were used. No secrets were requested.
- **Postgres/Python 3.12:** not run locally; existing CI configuration must pass before release.
- **Feed completeness/SSRF:** DNS-bound egress, recurrence/cancellation, unknown timezone and
  strict truncated-feed validation remain open findings in `FOUNDATIONS_AUDIT.md`. Health
  calculations cannot guarantee omitted imported commitments are represented.
- **Autosave concurrency:** writes are now serialized within one mounted app tab, including
  Undo. Failed initial load blocks autosave, and deletion drains active/cancels queued writes.
  Domain regressions cover ordering, failure and deletion; browser integration and simultaneous
  tabs remain unverified. Server revision checks for multi-tab conflicts are not implemented.
- **Performance:** input/horizon bounds exist; no production concurrency/load test was run.

## Visual and roadmap gates

The approved SF concept remains the direction. No generated logo/video assets or cinematic
redesign were built. On 2026-11-21 both recordings were reviewed through extracted frames,
including a focused Patike opening pass. Both reference sites were reached in a newly
available real browser; Patike scroll and Skip behavior were inspected. This does not
establish browser validation of StudyFlow, nor exact reference easing/timing. Audio remains
untranscribed. See `VISUAL_MOTION.md` for timestamped observations, limitations and the
asset specification. Higgsfield has no selected workspace and its workspace-list request
fails without a response; no generation jobs were submitted and no credits were spent.

Flow Health and the recovery simulator were approved and are implemented on this branch.
Recovery previews compare current/disrupted/proposed Flow Health, revalidate before Apply and
retain Undo. No release or merge approval is inferred from those implementation approvals.
Ask StudyFlow remains roadmap item 7, with no assistant route, provider, key or UI added.
