# Phase 1: DOM snapshot tool

## Purpose

Catch unintended DOM changes during the refactor. A phase that should change only how things are
rendered internally should produce identical DOM.

This is a refactoring aid, not a long-term test:

- The tool is committed.
- Snapshots are git-ignored and never committed.
- A baseline is recorded from a commit whenever it's needed, and can always be regenerated.
- Nothing runs it automatically. CI and the normal spec runs don't use it.

## Status

Built. Files:

- `scripts/bin/dom-snapshot.js`: the launcher (record, compare, list).
- `premium/packages/vanilla-scheduler-tests/src/dom-snapshot/dom-snapshot.ts`: the opt-in spec that
  records them.
- `premium/packages/vanilla-scheduler-tests/src/lib/dom-snapshot/` (under `src/lib/`, which the
  Vitest config excludes from test files):
  - `fixtures.ts`: fixture definitions, free of runner specifics;
  - `counts.ts`: render-hook call-count scenarios (phase 2);
  - `serialize.ts`: the normalising serializer;
  - `plugins.ts`: the plugin list and CSS the fixtures render with (see Mechanism);
  - `mouse.ts`: synthetic mouse events for the drag fixtures.
- `.gitignore`: `/.dom-snapshots`.

Ported from Karma to Vitest after the merge of origin/main (which replaced Karma). Recordings
from before that (`p14b` and earlier) were made under Karma; see Findings for how they compare.

The fixtures live in the scheduler test package, because its bundle includes every standard view
too, so one run covers both packages.

## Usage

```sh
# the built packages must be current (`pnpm dev` or a build). The test package itself isn't built
node scripts/bin/dom-snapshot.js record <label> [--only <substring>]
FORCE_REACT=1 node scripts/bin/dom-snapshot.js record <label>   # the React builds
node scripts/bin/dom-snapshot.js compare <labelA> <labelB> [--stat]
node scripts/bin/dom-snapshot.js list
```

- Vitest's browser mode binds local ports, so `record` may need to run outside the sandbox. A full
  record takes about 80 seconds per runtime.
- **Runtime detection:** `record` detects the runtime from the rendered DOM (React leaves
  `__react*` keys on DOM nodes) and writes to `.dom-snapshots/<label>.<runtime>/`. `FORCE_REACT=1`
  selects the React builds, through the test config's aliases.
- **`compare`** takes labels with or without the runtime suffix. Without one, it compares every
  runtime recorded under both labels. It prints a per-fixture summary and unified diffs, and exits 1
  if anything differs.
- **`meta.json`** records:
  - the commit and whether the tree was dirty;
  - the fixture count;
  - whether classnames are readable (`pnpm dev` builds, `f-<name>`) or hashed (`pnpm build`,
    `fc-<hash>`). `compare` warns when the two sides differ;
  - which fixtures hit ResizeObserver loop errors.
- **Recording a baseline at another commit:** check that commit out in a separate worktree, build
  there, and point its `.dom-snapshots` at this one (or copy the folder over). If that commit
  predates this tooling (e.g. origin/main), copy in `scripts/bin/dom-snapshot.js`,
  `src/dom-snapshot/` and `src/lib/dom-snapshot/` of the scheduler test package. They need only the
  Vitest config, the built packages and `fullcalendar/protected-api`'s `whenSettled`.

## Mechanism

- **Launcher:** `record` starts Vitest through its Node API (`startVitest` from the test package's
  `vitest/node`) with the package's own `vitest.config.ts`, only the `browser` project, the spec file
  as filter and a `testNamePattern` for `--only`. No change to the shared Vitest config or commands.
- **Opt-in at runtime:** the Vitest config includes every `src/**/*.ts` as a test file, so the
  spec defines its `describe` only when `import.meta.env.VITE_DOM_SNAPSHOT` is set (Vite exposes
  `VITE_*` environment variables there), which `record` does. Otherwise it defines one skipped
  placeholder, since Vitest fails a file with no tests.
- **Transport:** each test puts its result on its task meta (`task.meta.domSnapshot = { name, html }`,
  `domSnapshotCounts`, `domSnapshotMeta`). Vitest sends task meta to reporters in Node, and an inline
  reporter's `onTestCaseResult` collects it; `record` writes the files once the run ends.
- **Calendars are constructed directly** (`new Calendar(el, { plugins, ...options })`), not through
  `initCalendar`, which would add the Vitest suites' `test-part-*` marker classes and option defaults
  (`eventDisplay: 'auto'`, `dragRevertDuration: 0`). `plugins.ts` reproduces the Karma suites'
  plugin list, including copies of their `theme-for-tests*` plugins, whose `fc-*` classnames the
  fixtures find elements by, and Karma's `.fc { max-width: 900px }` rule (Vitest's `global.css` puts
  it on `.test-part-root`). The serializer also drops any `test-part-*` class.
- **Drags** use synthetic mouse events, dispatched as jQuery's simulate did under Karma
  (`mouse.ts`), not Playwright's real pointer.
- **ResizeObserver loop errors** are swallowed per fixture through `window.onerror`, and listed in
  `meta.json` instead of failing the run.

## Fixtures

**Views:**

- dayGrid: month, week, day.
- timeGrid: week, day.
- list: day, week, month, year.
- multiMonthYear.
- timeline: day, week, month, year.
- resourceTimeline: day, week, month.
- resourceTimeGrid: day, week.
- resourceDayGrid: day, week, month.

**Variants**, applied where they make sense for the view:

- default;
- `dayMinWidth` (the pannable layouts);
- print mode, entered with `_beforeprint` after the first render;
- RTL;
- `dayMaxEvents` / `eventMaxStack` (more-links, and an opened popover);
- `weekNumbers`;
- `nowIndicator` with a fixed now;
- a date selection. Not a selected event: event selection is only reachable through a touch
  long-press;
- background events;
- nested and grouped resources, an expanded and a collapsed group, and `datesAboveResources`;
- render hooks: a `*Content` function returning a string, `{ html }`, `{ domNodes }` and `true`;
  `*Class` functions;
- themes: every fixture already runs with the classic theme plugin and the test theme
  (`theme-for-tests*.ts`), which the test globals load, so theme classnames are covered throughout;
- an empty list view (the `noEvents` area);
- a drag in progress, in RTL.

**Event data:** one set reused across fixtures:

- all-day, timed, multi-day timed and cross-midnight events;
- events touching hidden days;
- events with `url` and with custom colors;
- events assigned to resources.

**Outside the view tree:** the serializer also walks portal targets, because `MorePopover` renders
through `createPortal`. A mid-drag fixture also needs `document.body`, because `ElementMirror`
appends the drag mirror there by default. Include one mid-drag fixture in RTL, since `StandardEvent`
sets `dir` on a dragged event to cover that case.

## Determinism

- Fixed `now`, `timeZone: 'UTC'`, the `en` locale and an explicit container size set in the fixture.
  The viewport is fixed at 1280×1696 (`vitest.config.base.ts`, as Karma's window was), but don't rely
  on it. Remove the license banner.
- Wait for layout to settle before serialising: a 100ms timeout plus two animation frames, as under
  Karma, then `whenSettled()` from `fullcalendar/protected-api`.
- **Normalisation:**
  - Rewrite generated ids (`baseId`-derived ids, `aria-labelledby`/`aria-controls` targets) to stable
    tokens in order of first appearance.
  - Sort class names.
  - Sort inline style properties.
  - Round numbers in inline styles to 0.1px. Keep the styles themselves, because the measurement
    output is exactly what the refactor touches.
  - Drop comments and whitespace-only text.
  - Replace thin and narrow no-break spaces (U+2009, U+202F) with plain spaces. Chromium's ICU puts
    them in formatted ranges, and their use varies by browser version (Karma's Chrome used plain
    spaces). The library itself never emits them.
- Pretty-print one element per line, so diffs read well.

## Done when

- [x] Recording twice at the same commit gives zero diffs. Two separate Karma launches: 129
  fixtures, 0 changed.
- [x] A deliberate one-class change in `StandardEvent` shows up in every fixture that renders
  events: 127 of 129 changed, and only the two empty-list fixtures didn't. A full rebuild of all
  packages for that check shifted no other hashed classname.
- [x] A baseline is recorded at the phase-1 commit, under both runtimes: label `phase1`, commit
  `5a78a1142`, 129 fixtures each. Not at the phase-0 commit: the fixtures and runner don't exist
  there, and phase 1 changes no rendered DOM, so the two are equivalent. Snapshots are git-ignored,
  so re-record `phase1` from `5a78a1142` if the folder is lost.

## Findings

- **Run time:** a full record takes about 20 seconds per runtime (129 fixtures), so `--only` is a
  convenience, not a necessity.
- **Sub-pixel noise:** none seen with 0.1px rounding.
- **Preact vs React:** the two produce identical DOM apart from the hashed module classnames, whose
  hash includes the package path. Compare within one runtime only, as the tool does.
- **ResizeObserver loop errors** in 9 fixtures, all resource TimeGrid/DayGrid at a 1100px width:
  `resourceTimeGridWeek` (default, rtl, print, now-indicator, dates-above-resources),
  `resourceDayGridMonth` (default, rtl, print) and `resourceDayGridWeek` (print). They happen in
  both runtimes. Worth a look when phase 7 reaches those layouts, since a loop usually means a
  measurement feeding back into itself.
- **Vitest port (after the origin/main merge):** two records per runtime at the same commit gave 0
  DOM and 0 count differences (176 fixtures, 43 count scenarios). Against the last Karma recording
  (`p14b`), every fixture differs, for these reasons only:
  - harness/build: the skeleton's hashed classnames (`fc-XX`) all changed, because main's skeleton
    CSS came in with the merge (the classic theme's `fc-classic-*` hashes didn't change); and
    Chromium's thin spaces in time ranges, now normalised by the serializer;
  - DOM changes from the merge: toolbar prev/next/today buttons lost `aria-pressed="false"`;
    the timeGrid table's `aria-colcount` counts the axis column (+1); slot header cells got
    `data-time`, and an inline height outside liquid-height mode; multiMonthYear's hidden
    measurement slices got `bottom: 0px`;
  - counts: the first render of timeGrid/resourceTimeGrid calls `slotHeaderClass` and
    `slotHeaderInnerClass` 1.5-2x as often (the slot header's new `height` prop), and
    `dayGridMonth/next` now calls `dayHeaderContent` 7 times (was 0). Not caused by the new
    `whenSettled()` wait: the counts are the same without it.
- **Comparing against origin/main:** hashed classnames include the CSS module's path
  (`generateScopedName` in `rollup-presets.ts`), and this branch moved modules, so record both sides
  with `pnpm dev` (readable `f-<name>` classnames) or every class differs.
