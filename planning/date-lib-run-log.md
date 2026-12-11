# Date library plan: run log (2026-12-11)

The steps of `date-lib-plan.md`. Decisions and open questions first; then what each step did. Sizes
are min+gzip of `all/global.js` (`scripts/bin/perf/sizes.mjs`), against the step before.

## For your review

(none yet)

## Steps

| Step | Commit | Standard | Scheduler | Review |
|---|---|---|---|---|
| baseline (`3950c6466`) | | 92,054 | 35,646 | |
| 1: headless-grid into `preact-scheduler` | `a1d788b70` | +14 | +5 | Sol (high), Neon (high): clean |

### Step 1

- `col-positioning.ts` and `row-positioning.ts` now sit in `preact-scheduler/src/resource-timeline/`.
  `CssDimValue` comes from `@fullcalendar/preact/public-api`, `fracToCssDim` from the protected API
  (newly exported).
- The +14 B and +5 B: `fracToCssDim` is now a protected export, whose name the minifier keeps.
- 7 `package.json` dependencies, not 6: `react-scheduler` had one too.
- The lockfile was edited by hand to drop only headless-grid's entries, then checked with
  `pnpm install --frozen-lockfile`. A plain `pnpm install` also re-resolved an unrelated vite peer
  (7.3.0 to 7.3.2).
- The perf scripts' `@full-ui/*` external stays until step 2 (headless-calendar is still a package).
- Verified: full suites in both runtimes pass (standard 2,106 and 2,119; scheduler 939 and 951; the
  React package's 71), and the DOM snapshots are unchanged in both runtimes.
