# Date library plan

Fold the two headless packages into the FullCalendar packages, split the date environment, and move
all date work onto Temporal's function API (`temporal-polyfill/fns/*`). Priorities: readability, then
bugs, then min+gzip size. Background, measurements and rejected alternatives are at the end, for
anyone who needs to revisit a decision.

## Goals

- No `@full-ui/headless-calendar` or `@full-ui/headless-grid` packages; their code lives in
  FullCalendar packages. The npm packages get deprecated at release (the owner does that).
- The date environment split into independent pieces, so a change to one input doesn't rebuild the
  rest.
- One way to create formatters, built once and stored.
- Temporal records replace the date marker everywhere. This prepares for the Hebrew, Islamic and
  Persian calendars, and for a later codemod from the `fns` API to native Temporal plus
  `temporal-utils`.

## Rules for the implementer

- **Speed doesn't steer the work.** Date math runs behind memoization, only when data changes. Write
  the clearest code; no speed benchmarks while developing. The calendar benchmarks run once at the
  end, for the record.
- **Report sizes every step** (`node scripts/bin/perf/sizes.mjs $PWD`), as "saved X B" or the increase.
- **Use scoped `fns` functions, never the generic ones:** `addDays`/`addMonths`, not `add`;
  `startOfMonth`/`withDayOfMonth`, not `with`/`withFields`; `diffDays`/`diffMilliseconds`, not
  `diff`; no `Duration.total`. The generic ones cost 0.7 KB to 3.2 KB each. `fns` helpers with no
  native Temporal method are fine (the codemod maps them to `temporal-utils`).
- **Import calendars by their getter** (`Calendar.getHebrew`), never by id string; `Calendar.getAny`
  pulls in every calendar (+4.2 KB).
- **Formatting uses `Intl.DateTimeFormat` directly**, fed epoch milliseconds. Not
  `Instant.createFormat`.
- **Verify each step:** full Vitest suites in both runtimes (`FORCE_REACT=1` for React), DOM snapshots
  (`node scripts/bin/dom-snapshot.js record|compare`, both runtimes), sizes, and a Sol review. Before
  each build, regenerate both React sources (`pnpm run dev:pre`, `pnpm run dev:pre:scheduler`); never
  edit them by hand. Mirror `vanilla` changes in `vanilla-w-react`.
- **Log** decisions, quirks and sizes in `planning/date-lib-run-log.md`. One commit per step or
  sub-step.

## Design

### Where the code goes

- **headless-grid → `preact-scheduler`**, next to the resource timeline, its only user.
- **headless-calendar → `preact/src/datelib/`.** The five plugins that use it (`rrule`,
  `google-calendar`, `icalendar`, `format-luxon3`, `format-moment`) depend only on `@fullcalendar/core`
  (`standard/packages/core-types`), never on `preact`, because they work with every connector. So
  they stop importing date code:
  - Date math (rrule's and icalendar's `addDays`): `temporal-polyfill/fns` directly, already their
    peer dependency. Before step 4, markers are UTC `Date`s with no DST, so inline ms math works.
  - FullCalendar's input formats: through the `dateEnv` they're already handed. rrule parses with
    `dateEnv.createMarkerMeta` (it gives the marker, whether a time was given, and `instantMs` exactly
    when an offset was); google-calendar already uses `dateEnv.formatIso` and `timeZone`.
  - Types (`DateEnv`'s shape, `DateRange`, `DateMarker`, `DateInput`, `VerboseFormattingData`):
    declared in `@fullcalendar/core/protected-api`, which `preact` implements. Core gains no date code.

### The date environment

Two context values, each memoized on its own inputs:

- **`DateEnv`**, the math: time zone (converting, parsing, ISO output, now), calendar system (fields,
  month and year math), week rules (`startOfWeek`, week numbers). Three modules, each memoized on its
  inputs (`timeZone`; the calendar id; locale week data, `firstDay`, `weekNumberCalculation`). A
  function `weekNumberCalculation` needs the time zone to build its `Date`.
- **`DateFormatting`**, from locale, time zone, calendar, `weekTextLong`, `weekTextShort` and the
  plugins' `cmdFormatter`. Not built from the `DateEnv` object, so a `firstDay` change keeps every
  formatter. Week numbers get the week rules at format time.

Not split further: most callers of the math need two or three of its pieces (`NowTimerRunner`,
`DateProfileGenerator`, rrule), so separate values would mean passing three arguments through ~20
functions.

### Formatters

A formatter input (an options object, a command string, a function) is a shareable description.
Its `Intl.DateTimeFormat`s are built once per options object, locale, time zone and calendar:
`DateFormatting` holds a `WeakMap` from options objects to them. Command strings and functions need
no cache. Formatter options built inline on each call (`title.ts`, `day-header-format.ts`,
`TimeGridSlatHeader.tsx`) become module-level constants or memoized, so they hit the cache;
`calendar.formatDate(d, { ... })` with a fresh object builds one per call, as today. Values are passed
as epoch milliseconds (native `Intl` rejects a `Temporal.ZonedDateTime`, so the codemod never touches
formatting).

### Temporal types

- **`PlainDate`**: values without a time. All-day event dates and ranges, day cells, day series,
  `validRange`, today's range, week and month starts.
- **`PlainDateTime`**: wall-clock values with a time. Timed events, time slots, the date profile's
  `activeRange` (it has a time when `slotMinTime` is negative or `slotMaxTime` is over 24 hours),
  business hours (recurring timed events).
- **`Instant`**: exact moments, where `instantMs` is today.
- **`ZonedDateTime`**: only inside time-zone conversion.

Containers that hold both kinds today become discriminated unions or stay `PlainDateTime` with
conversion at the edge, decided per structure: `EventInstance.range` (`allDay` is on the def),
`DateSpan.range`, `DateProfile`'s ranges, and the range helpers that compare all-day with timed
(`sliceEventStore`, `date-meta.ts`, `intersectRanges`, `rangeContainsMarker`).

### Durations and times of day

`createDuration` parses every duration-like option today, but they're two kinds:

- **Spans:** `duration`, `dateIncrement`, `slotDuration`, `snapDuration`, `slotHeaderInterval`,
  `defaultTimedEventDuration`, `defaultAllDayEventDuration`, `calendar.incrementDate(delta)`,
  `event.moveStart`/`moveEnd`/`moveDates(delta)`. These become Temporal `Duration` records: weeks stay
  weeks (replacing the `specifiedWeeks` flag), hours and minutes stay as given.
- **Times of day:** `slotMinTime`, `slotMaxTime`, `scrollTime`, `nextDayThreshold`, business hours'
  and recurring events' `startTime`/`endTime`, the external drag's `startTime` (`drag-meta.ts`). These
  become a `TimeOfDay` type: a `Duration` measured from the start of the day, placed on a day with
  `PlainDateTime.add(PlainDate.toPlainDateTime(day), time)` (wall-clock, so `'08:00'` is 8 o'clock on
  a DST-change day too). Not `PlainTime`: FullCalendar accepts `'-02:00'`, `'26:00'`, `'30:00'` and
  `'1.02:00'` (tested in `day-table-slicing.ts`, `event-render/timegrid.ts`,
  `now-indicator/timegrid.ts`, `date-profile-oracle.ts`), which `PlainTime` can't hold.

One parser for both: our regex reads the fields, `Duration.fromFields` builds the record, and a
`TimeOfDay` refiner sits on top. The public `Duration` type keeps today's shape
(`{ years, months, days, milliseconds }`) for `eventDrop`'s `delta` and `eventResize`'s
`startDelta`/`endDelta`.

### Parsing dates

Our ISO regex stays: it accepts `'2018-06'`, `'2018'` and leading spaces, and reports whether a time
and an offset were given, which Temporal's parsers don't. Its fields go to `PlainDate.create`,
`PlainDateTime.create` or an `Instant`, which validate them (`'2018-02-30'` is rejected; today it rolls
over to March 2).

### Calendars

Calendar-aware month and year math sits behind the existing `CalendarSystem` interface. Core's
ISO/Gregorian implementation uses only scoped functions and field arithmetic (whole-month diffs from
the fields). The non-ISO implementation is separate code that imports its calendar getters and
`diffMonths`/`diffYears`, so a later calendar plugin can move it out whole and a Gregorian-only
bundle pays nothing for it. For now `calendarSystem` stays internal (Gregorian); a public option is a
follow-up.

`diffMonths`/`diffYears` return fractions (Jan 15 to Mar 20 is 2.16 months): whole-unit diffs check
the fraction. Calendars are records in `fns` and id strings natively.

## Steps

### Step 1: move headless-grid into `preact-scheduler`

- Move `col-positioning.ts` and `row-positioning.ts` next to the resource timeline (folder per
  `planning/src-layout.md`). Take `CssDimValue` from `@fullcalendar/preact/public-api` and
  `fracToCssDim` from its protected API (export it), instead of headless-grid's copies; drop the
  "dedup with @full-ui/headless-grid" TODOs in `preact/src/util/html.ts` and
  `scrollgrid/layout-options.ts`.
- Delete headless-grid's `ScrollerSyncer` (unused; the scheduler has its own) and the "detangle"
  TODO in `preact-scheduler/src/scrollgrid/ScrollerSyncer.ts`.
- Remove the package: its folder, 6 `package.json` dependencies, 4 `tsconfig.json` references (root
  included), `scripts/bin/prepare-dist-dirs.sh`, `scripts/bin/perf/breakdown.mjs` and `marginal.mjs`,
  `pnpm-lock.yaml`.
- Expected: no behavior change; size the same or smaller.

### Step 2: move headless-calendar into `preact/src/datelib/`

- `git mv` its files into `preact/src/datelib/` (merge the two `locale.ts` files). Rewrite the 114
  `preact` imports as relative ones; the scheduler imports from `@fullcalendar/preact/protected-api`.
- The plugins stop importing it, as in "Where the code goes". rrule's `duration: createDuration`
  refiner probably duplicates the simple-recurrence one the core plugin registers; drop it if so.
- Move the 75 tests from `headless-calendar/tests/` to `vanilla-tests/src/datelib/*.unit.ts`,
  importing `../../../preact/src/datelib/...` directly (as the other unit tests do), with explicit
  `vitest` imports (globals aren't enabled). Fix `date-env.unit.ts`'s import, and
  `src/lib/legacy-date-profile.ts`'s.
- Remove the package: its folder, 19 `package.json` dependencies (`core-types`' peer dependency
  included), 10 `tsconfig.json` references (root and `standard/` included), `prepare-dist-dirs.sh`,
  the `@full-ui/` hack at `standard/scripts/src/pkg/json.ts:123`, both import maps in
  `vanilla-tests/manual/`, the perf scripts, both lockfiles.
- Expected: no behavior change; `fullcalendar` the same or smaller; `rrule`'s and `icalendar`'s
  script-tag bundles smaller (they no longer inline copied date helpers).

### Step 3: split the date environment; stored formatters

- `DateEnv` and `DateFormatting` as in "The date environment"; stored formatters as in
  "Formatters", replacing `NativeDateFormatter`'s `cachedContext`. `format-api.ts` builds both.
- Update the protected-API users: `recurringType.parse`/`expand`, `eventSourceDef.fetch`,
  `DateProfileGeneratorProps`, `format-api.ts`, `legacy-date-profile.ts`, rrule, google-calendar.
  Check the docs and connectors before changing the shape of `calendar.getCurrentData().dateEnv`.
- Expected: size the same or smaller.

### Step 4: Temporal

Each behavior change gets a changelog entry.

- **4a: name the two kinds.** `DayMarker` and `DateTimeMarker` as branded aliases of today's marker,
  assigned as in "Temporal types", with explicit conversions where they meet. Day-kind exclusive ends
  stop subtracting 1 ms and use the previous day (`DayGridCell.tsx:402`, `constrainMarkerToRange`,
  `formatRangeToParts`; timed ends keep 1 ms, as in `event-display-info.ts:131` and
  `TimelineLaneSlicer.ts:243`). `startOfWeek` becomes pure day math (it mixes the calendar's year and
  month with the Gregorian day today).
- **4b: calendar-aware month and year math**, as in "Calendars". Also:
  - One month-numbering convention (today 0-based; Temporal 1-based; Hebrew leap years have 13
    months): `isMajorUnit` (`DateProfileGenerator.ts:238`), `diffWholeMonths` (the `* 12`),
    `diffWholeYears` (compare month codes, not ordinals). `VerboseFormattingData.month`, which
    formatting plugins receive, stays 0-based Gregorian.
  - Mixed durations add years and months by the calendar, then days and time.
  - `MultiMonthView`: the year check (`getUTCFullYear`, line 233) and the tiles' keys and `data-date`
    (`formatIsoMonthStr`, lines 61 and 136), which collide when two lunar months start in one
    Gregorian month.
  - Rough durations (`asRoughYears`, `asRoughMonths` in `countDurationsBetween` and `steps.ts:251`)
    use whole-unit calendar diffs where it matters.
  - Formatters get the calendar in their options and memo key.
  - Unit tests for Hebrew, Islamic and Persian: month starts, adding months across a leap month,
    whole-month and whole-year diffs in a Hebrew leap year, a 13-month multi-month year.
  - The manual import maps gain the new `temporal-polyfill/fns/*` modules.
- **4c: replace the markers with records.** An area per commit: range and duration helpers; the date
  profile, day table and time grid; event parsing and slicing; interactions; the scheduler's views;
  last, the public-API boundary (callbacks keep receiving `Date`s). `<` and `valueOf()` comparisons
  become `compare`; sort and memo keys get an explicit key. The last commit deletes `marker.ts`.
- **4d: parsing**, as in "Parsing dates".
- **4e: durations and times of day**, as in "Durations and times of day", alongside the 4c areas that
  use them.
- **4f: instants.** `Instant` where `instantMs` is now; time-zone conversion keeps the `ZonedDateTime`
  and `Instant` functions it uses today.
- Then run the calendar benchmarks once and log the numbers.

## Decisions to make during step 4

Behavior changes; bring each to the owner when it comes up:

- Jan 31 plus one month gives Feb 29 (Temporal clamps), not Mar 2 (today's `Date.UTC` overflows).
- `'2018-02-30'` is rejected instead of rolling over to March 2.
- Whether Gregorian formatters pass `calendar: 'gregory'` to `Intl`. Today locales like `th` and `fa`
  format in their own default calendar while the math is Gregorian.
- How week numbers count in non-Gregorian calendars (by the calendar's own year, or ISO weeks).

## Out of scope

- A public `calendarSystem` option and calendar plugins.
- Native Temporal and the codemod.
- Temporal types in the public API (options, callbacks).
- The plugins' script-tag bundles inlining `@fullcalendar/core`'s `requestJson` and `identity`.

## Background

### The code today

- **headless-calendar** (`standard/packages/headless-calendar`, 1,861 lines, 75 tests): `DateEnv`, the
  marker helpers, durations, ranges, the three formatter classes, ISO parsing, the calendar-system
  registry. The `fullcalendar` ES modules import it as an external package.
- **headless-grid** (`premium/packages/headless-grid`, 589 lines): column widths (`DimConfig`), row
  heights and tops (`GenericLayout`, `computeHeights`, `findEntityByCoord`), an unused `ScrollerSyncer`.
  8 files in `preact-scheduler` import it.
- **The marker**: a `Date` whose UTC fields hold the wall-clock reading in the calendar's zone (like a
  `PlainDateTime`); math through a 7-number array (`dateToUtcArray`, `Date.UTC`); `instantMs` alongside
  where the exact instant matters.
- **`DateEnv`** (built by `buildDateEnvMemo` in `options/refiner.ts`, and separately in
  `datelib/format-api.ts`) holds four concerns: time zone (`toDate` 30 uses, `timestampToMarker` 24,
  `createMarkerMeta` 15, `formatIso` 10), calendar system (`add` 30, `countDurationsBetween` 8, …;
  Gregorian only), week rules, and formatting (`formatToParts` 17, `formatRangeToParts` 7). A change to
  any input rebuilds it, restarting the now-timer and rebuilding the view API and title.
- **Formatters**: `NativeDateFormatter` caches its `Intl.DateTimeFormat`s against one `DateEnv` by
  identity. 13 are module-level constants shared by every calendar on the page, so any two calendars
  evict each other's cache once per render pass.

### Measurements

Scripts in `planning/date-lib-bench/` (temporal-polyfill 1.0.7; esbuild, minify, gzip -9; Node 24).
Bundle size of the polyfill, every row including today's five time-zone functions:

| What's imported | Gzipped | vs today |
|---|---|---|
| Today's time-zone functions | 7,427 B | |
| Scoped `PlainDate` math | 9,263 B | +1.8 KB |
| Plus scoped `PlainDateTime` math | 10,046 B | +2.6 KB |
| Plus `Duration` records (`create`, `fromFields`) | 10,913 B | +3.5 KB |
| Plus `diffMonths`/`diffYears` (non-ISO only) | 12,034 B | +4.6 KB |
| Plus the first non-ISO calendar / each further one | | +1.2 KB / +0.35 KB more |
| `Calendar.getAny` instead of getters | | +4.2 KB more |

The Gregorian core is about +3.5 KB before deleting our own code (an estimated 1 KB to 2 KB back).
Generic functions, for comparison, alone: `PlainDate.diff` +3.2 KB, `withFields` +1.4 KB,
`Duration.total` +2.5 KB, `add` +0.7 KB. `Duration` records are 0.9 KB of the core; our own
`{ years, months, days, milliseconds }` is the fallback if size demands it.

Speed (information only): 200k `addDays` take 25 ms on today's marker, 112 ms on `PlainDate`, 205 ms
on `PlainDateTime`; compare is about equal. Parsing 100k strings: today 29 ms; regex then `create`
108 ms.

### Alternatives considered

- **headless-calendar into `@fullcalendar/core`**, or into `preact` with a second copy of the
  plugins' helpers in core: rejected, since the plugins need only types once they use `fns` and the
  `dateEnv` they're handed.
- **`DateEnv` split four ways** (time zone, calendar, week rules, formatting as separate values):
  rejected for argument threading; only formatting changes independently in practice.
- **Records only at the edges, fast markers in hot loops**: rejected; records everywhere, speed isn't
  a concern behind memoization.
- **`Instant.createFormat`**: same speed as `Intl`, but +0.56 KB, and with options naming no date or
  time field it prints date and time (`{ timeZone: 'UTC' }` gives "6/15/2024, 12:00:00 PM" where `Intl`
  gives "6/15/2024"). `ZonedDateTime` has no `createFormat` at all; temporal-polyfill's docs point to
  `Intl.DateTimeFormat`.
- **Temporal's string parsers** (`fromString`, after a regex pre-pass to normalize): they reject
  `'2018-06'`, `'2018'`, leading spaces and `Z` on plain values, can't report whether a time or offset
  was given, and cost 1.8× the time and +0.6 KB over regex then `create`. Note: `fns` parsers need a
  calendar lookup as their second argument (`Calendar.getBasic`).
- **`PlainTime` for times of day**, with the minus sign stripped first: handles negatives but not
  hours of 24 or more or a day prefix.
- **Generic `fns` functions** (`add`, `with`, `diff`): 3 KB+ more for the same work.
