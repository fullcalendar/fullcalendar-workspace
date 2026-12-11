# Date library plan: run log (2026-12-11)

The steps of `date-lib-plan.md`. Decisions and open questions first; then what each step did. Sizes
are min+gzip of `all/global.js` (`scripts/bin/perf/sizes.mjs`), against the step before.

## For your review

- **Size (step 2): `fullcalendar` +583 B gzipped, though only +21 B minified.** The date code used to
  sit in one block (the bundled package); now its modules are spread through the bundle where they're
  first imported, which compresses worse. Importing the date modules first in `public-api.ts` didn't
  help (6 B). Left as is: step 4 rewrites this code. The plugins' script-tag bundles got smaller
  (rrule saved 610 B, icalendar saved 89 B).
- **Fixed in passing (step 2): an rrule `exdate` given as a `Date` threw** (it went through the
  string parser). It's now passed to rrule as is, as a `Date` `dtstart` or `until` already is. Step
  2 first parsed it as an exact instant, which made a floating rule zoned and shifted its events
  (Sol's review); the review fixes pass it through instead. Specs in `event-api/recurrence-rrule.ts`.
- **Left as on `main`: `exdate: 0` (the epoch as a number) is ignored**, by the `|| []` that makes the
  list. Found by Sol; not a regression, and numbers aren't documented for `exdate`.

## Steps

| Step | Commit | Standard | Scheduler | Review |
|---|---|---|---|---|
| baseline (`3950c6466`) | | 92,054 | 35,646 | |
| 1: headless-grid into `preact-scheduler` | `a1d788b70` | +14 | +5 | Sol (high), Neon (high): clean |
| 2: headless-calendar into `preact/src/datelib/` | `12b7c0723` | +583 | −11 | Sol (high): 2 bugs, fixed below; 1 kept as on `main` |
| 2, review fixes | | 0 | 0 | |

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

### Step 2

- The 12 modules moved with `git mv`; the two `locale.ts` files merged. 115 files' imports rewritten
  (to the specific module, no barrel). The scheduler's one import now comes from the protected API,
  which newly exports `joinDateTimeFormatParts`.
- The types plugins see (`DateMarker`, `DateInput`, `DateRange`, `DateMarkerMeta`, `ZonedInstant`,
  `ExpandedZonedInstant`, `VerboseFormattingData`, and a `DateEnv` interface of what plugins call)
  are declared once, in `@fullcalendar/core/protected-api`. `preact`'s datelib re-exports them, and
  its `DateEnv` class `implements` the interface.
- rrule parses with `dateEnv.createMarkerMeta` (the exact instant when an offset was given, else the
  wall-clock reading, as before); rrule and icalendar widen their ranges by a day with ms math.
  rrule's `duration` refiner is gone: the simple recurrence plugin, which every calendar has,
  registers the same one.
- Tests: the 75 headless-calendar tests are `vanilla-tests/src/datelib/{date-env-formatting,
  formatting-adapters,native-date-formatter}.unit.ts`, with explicit `vitest` imports. The oracle
  (`legacy-date-profile.ts`) imports the date functions from `preact`'s source.
- Kept: `vanilla-tests/manual/importmap.public.html` still maps `@full-ui/headless-calendar`. It loads
  `fullcalendar@7.0.2` from the CDN, which imports it. Only the local import map lost the entry.
- Also removed: the `@full-ui/` keywords hack in `standard/scripts/src/pkg/json.ts`, `@full-ui/*` in
  `.changeset/config.json` and the perf scripts. There's no `standard/pnpm-lock.yaml`; the root
  lockfile was edited by hand and checked with `pnpm install --frozen-lockfile`.
- Verified: full suites in both runtimes pass (standard 2,181 and 2,194, with the moved unit tests;
  scheduler 939 and 951; the React package's 71), and the DOM snapshots are unchanged.
- Review fixes: rrule's non-string `exdate` (above), and `standard/pnpm-lock.yaml`, which the first
  commit missed. It's tracked but hidden in this checkout (`meta:hide`), so it was edited in the index.
