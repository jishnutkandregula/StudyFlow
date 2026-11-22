# Branch validation — 2026-11-22

Checkout: `StudyFlow-redesign`, branch `luxury-redesign`.
Baseline: `53b9f3ec739afbbc91d0d291f88ccf73c64b436b`.
This is local implementation evidence, not production release approval. Nothing was pushed,
merged into main, or deployed. The main branch remains the automatic deployment source.

## Passed on the Mac checkout

| Check | Result |
| --- | --- |
| `cd apps/api && .venv/bin/ruff check app tests` | Passed |
| `cd apps/api && .venv/bin/python -m pytest -q` | Passed: 171 tests, SQLite |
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

- **Browser interaction:** the local production landing opened in the in-app browser and
  its accessibility tree showed the SF intro, navigation, recovery story and computed demo.
  The next screenshot request lost the Mac connection. This is not visual acceptance: desktop,
  375px, light/dark, keyboard, reduced motion, onboarding, Apply/Undo and screen-reader use
  still require browser checks. No successful screenshots are claimed.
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

The SF vector, intro, first landing implementation and shared theme are now written.
Both recordings were visually sampled, including a focused Patike opening pass; both audio
tracks were transcribed locally and reviewed. The reference's remaining particle/scroll/cursor
work is tracked in `VISUAL_MOTION.md`. Higgsfield's web catalog includes the requested image
models but reports authentication required. CLI workspace listing also failed. No generation
job was submitted, no credits spent and no substitute provider selected.

The new API regression recomputes the public landing fixture and verifies the unchanged
Overloaded → Tight tradeoff with zero reserve. All frontend domain tests remain passing.

Flow Health and the recovery simulator were approved and are implemented on this branch.
Recovery previews compare current/disrupted/proposed Flow Health, revalidate before Apply and
retain Undo. No release or merge approval is inferred from those implementation approvals.
Ask StudyFlow remains roadmap item 7, with no assistant route, provider, key or UI added.
