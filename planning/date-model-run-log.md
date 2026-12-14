# Date model: run log

What was built for `date-model-plan.md`, step by step: what differs from the plan, what was found, sizes
and timings. Sizes are the script-tag bundles, minified and gzipped (`scripts/bin/perf/sizes.mjs`).

Before step 1: `fullcalendar` 93,748 B, `fullcalendar-scheduler` 35,794 B.

## Step 1: numbers and the `TimeZone` object

- `core-types` declares `PlainMs` and `ZonedMs`. `DateMarker` and `DateTimeMarker` are gone, and `DayMarker` is
  a `PlainMs` at a day's start. "Marker" stays the word for a plain value in names (`createMarker`,
  `addMs(marker, …)`).
- `datelib/time-zone.ts`: `TimeZone` has `offsetAt`, `toPlain` and `toZoned`. `occurrences`, `nearest` and
  `nextTransition` come with their callers in step 2.
  - `getTimeZone(id)` gives one object per zone, so calendars share its memos, and the same zone is the same
    object, which step 3's memo inputs need.
  - `'UTC'` isn't memoized: its offset is always 0.
- `compareMarkers`, `markersEqual`, `wallClockMs`, `markerFromWallClockMs` and `isMarker` are gone: callers use
  `<`, `===` and the number. A script using the TypeScript parser rewrote them.
- **The brands don't stop `<`.** TypeScript refuses to pass, assign or `===` the two kinds, but allows
  `plain < zoned` and `plain - zoned`, as for any two numbers. Step 3's comparisons can't rely on the compiler
  for those.
- **The truthiness audit** used the type checker, in strict mode, to list every date in a boolean position, in
  both packages. 30 places now test for null. Raw inputs also take `0` as a date (`validRange: { start: 0 }`,
  `select({ start: 0 })`).
- **`isHiddenDay` takes only a date.** The plan made it two functions, but nothing asks about a weekday by its
  index. A custom `DateProfileGenerator` that does can read `isHiddenDayHash`.
- **One behavior change:** in the `local` time zone, a time without an offset keeps its milliseconds
  (`arrayToLocalDate` dropped them, in 7.1.5 too). Changelog.
- Adding a negative fraction of a day truncates toward zero, as adding a positive one does. Before,
  `add` and `subtract` of 1.5 days moved by 1 and 2 days.
- Specs: `datelib/time-zone.unit.ts` checks six zones against `Intl` around their clock changes (Lord Howe's half
  hour, Havana's midnight, Apia's skipped day). `time-zones/epoch.ts` and the scheduler's
  `resource-render/epoch.ts` render every view around 1970-01-01 and 1981-01-01, and expect the same DOM.
- Two frozen specs' call counts went down, because equal dates are now the same value and memos see that: a
  rejected `prev()` calls `validRange` once (it was 4), and a clock change during the day doesn't call it
  (it was 3).

**Verified:** all suites pass in both runtimes. DOM snapshots identical (176 fixtures), with the same hook
calls.

**Sizes:** `fullcalendar` 92,079 B (saved 1,669 B), scheduler 35,723 B (saved 71 B).

**Timings** (`scripts/bin/perf/bench.spec.ts`, which now has cases in `'local'` and New York too). Median ms
inside the call, over three interleaved runs:

| Scenario | Before 4c | Records | Step 1 |
|---|---|---|---|
| Preact, all scenarios | 217 | 283 | 186 |
| React, all scenarios | 493 | 612 | 463 |
| Preact, `dayGridMonth` next/prev | 15.4 | 21.2 | 14.1 |
| Preact, `resourceTimelineWeek` next/prev | 24.7 | 33.9 | 24.2 |
| the same, `'local'` | 25.0 | 35.1 | 25.0 |
| the same, New York | 36.9 | 43.0 | 24.6 |
| Preact, `timeGridWeek` refetch of new instants, New York | 11.8 | 14.7 | 9.2 |

**Review fixes:**
- An invalid date (`initialDate`, `gotoDate`, `changeView`, `formatIso`) became 1970, since `null` counts as 0 in
  arithmetic. The records threw. The first three are now ignored, and `formatIso` throws, as `formatDate` does.
- Durations are rounded to whole milliseconds when parsed. `{ seconds: 1.001 }` lost one once `addMs` truncated
  what it adds.
- `formatTimeZoneOffset` rounds before splitting, so an old offset with seconds can't give `-09:60`.
- `changeView(type, 0)`, and `now: 0`.
- Left as is: `startRecur: 0` alone doesn't make an event recurring. `exdate: 0` and other numbers in rrule input
  belong to step 4's rrule part.

## Step 2: callers move to the conversions

- `TimeZone` gains `occurrences`, `nearest` and `nextTransition`. `toZoned` is now the first of `occurrences`.
- The now timer and the timeline's axis lose their own versions, and `DateEnv.offsetForMarker` is gone.
- **The timeline resolves every slot with `occurrences`,** which returns early when the offsets a day before and
  after are equal.
- The now timer searches for a clock change within a day, not two: it never waits longer than a day.
- `formatting-interface.ts` still subtracts an instant from its marker: it has no time zone, only the pair.
  Step 3 changes the pair.
- `timestampToMarker` stays until step 3, for the instants that are still typed as plain `number`s.
- `now-indicator/timer.unit.ts` checks when the now timer wakes around clock changes, which nothing did.

**Verified:** all suites pass in both runtimes. DOM snapshots identical.

**Sizes:** `fullcalendar` 92,105 B (26 B more), scheduler 35,620 B (saved 103 B).

**Timings:** the same as step 1's (181 ms over all Preact scenarios, against 218 before 4c).
