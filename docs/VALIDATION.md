# Branch validation — 2026-11-20

Checkout: `StudyFlow-redesign`, branch `luxury-redesign`.
Baseline: `53b9f3ec739afbbc91d0d291f88ccf73c64b436b`.
This is local implementation evidence, not production release approval. Nothing was pushed,
merged into main, or deployed. The main branch remains the automatic deployment source.

## Passed on the Mac checkout

| Check | Result |
| --- | --- |
| `cd apps/api && .venv/bin/ruff check app tests` | Passed |
| `cd apps/api && .venv/bin/python -m pytest -q` | Passed: 159 tests, SQLite |
| `cd apps/web && npm test` | Passed: 7 domain regression tests |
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

## Not verified; do not call this release-ready

- **Browser interaction:** the available browser backend only controls existing connected app
  panels and cannot navigate to the local site. Desktop, 375px, light/dark, keyboard, reduced
  motion, onboarding, review, Apply/Undo and screen-reader behavior have not been verified in
  a real browser for this branch. No screenshots are claimed.
- **Live integrations:** no real UCSC Canvas credentials, Google OAuth test-account flow,
  production database, or physical phone were used. No secrets were requested.
- **Postgres/Python 3.12:** not run locally; existing CI configuration must pass before release.
- **Feed completeness/SSRF:** DNS-bound egress, recurrence/cancellation, unknown timezone and
  strict truncated-feed validation remain open findings in `FOUNDATIONS_AUDIT.md`. Health
  calculations cannot guarantee omitted imported commitments are represented.
- **Autosave concurrency:** obsolete plan responses are guarded, but workspace writes are not
  yet serialized or version-checked. Failed initial load and concurrent-save/delete behavior
  need hardening and browser regression coverage before release.
- **Performance:** input/horizon bounds exist; no production concurrency/load test was run.

## Visual and roadmap gates

The approved SF concept remains the direction. No generated logo/video assets or cinematic
redesign were built. The walkthrough videos have not been successfully reviewed with audio;
reference-site timing and cursor observations are not claimed. Higgsfield generation remains
unavailable in the connected workflow. No credits were spent.

Flow Health was approved and is implemented on this branch. The recovery simulator is only
proposed in `RECOVERY_SIMULATOR.md`; it requires the owner's approval before implementation.
Ask StudyFlow remains roadmap item 7, with no assistant route, provider, key or UI added.
