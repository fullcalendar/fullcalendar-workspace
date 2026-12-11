# Date model: plain and zoned numbers

Replace the date library's Temporal records with two kinds of millisecond number, plain and zoned.
Every stored value is one kind, with a rule for which. Time axes (the timeline's, later the time
grid's) are a plain grid resolved into zoned slots, built by one shared builder. `DateEnv`'s parts
become independent.

Follows `date-lib-plan.md` (steps 1 to 4c done, see `date-lib-run-log.md`). This plan reverses 4c's
representation: markers became `PlainDateTime` records there, which cost +716 B gzipped in
`fullcalendar` and made the calendar's synchronous work 20 to 60% slower (profile in the run log,
"Where the time goes").

Revised after Sol's and Neon's reviews (2026-12-11); "Review changes" at the end lists what they
found and where it went.

## Decided with the owner (2026-12-11)

- **Milliseconds, not nanoseconds.** FullCalendar never resolves below a millisecond. A number
  holds epoch milliseconds exactly; epoch nanoseconds only fit in a `BigInt`.
- **Each stored value is plain or zoned, never both.** No more marker plus optional `instantMs`.
- **Records leave the core.** Temporal stays only for named-zone offsets (temporal-polyfill's
  `fns`) and in the non-ISO calendar module.
- **Backtracking on 4c is fine**, including changing the protected API's marker type again.
- **A time axis is a plain grid resolved into zoned slots.** The wall-clock grid keeps every day's
  slots on round times. Resolving each grid time to its real instants skips spring-forward gaps
  and doubles fall-back folds.
- **The time grid** gets zoned slots through a union of the days' rows. It's a behavior change, so
  it's the last step, and its look comes to the owner first.
- **`DateEnv`'s parts become independent:** time zone, calendar system, week rules and locale don't
  reference each other. Anything needing two of them is derived from both. No signals yet.
- **`arrayToMarker` stays on `Date.UTC`.** It's faster than Temporal's add path (1.7 µs against
  4.7 µs in Node) and needs no polyfill code. The roll-over (`'2018-02-30'` is March 2) stays.
- **The two avoidable 1 ms subtractions become comparisons:** `DayGridCell`'s month-label check and
  `event-display-info`'s end-day check.

## Proposed defaults needing the owner's OK

The reviews found places where storing one kind changes behavior today's pair hides. Each is
listed with the default this plan takes.

1. **A zoneless timed event that a spring-forward gap reverses or empties.** For example New York
   `02:30`–`03:00` on the gap day resolves to `03:30`–`03:00`.
   - Today it passes civil validation and draws as `02:30`–`03:00` on the time grid's wall-clock
     axis.
   - **Default:** keep its civil duration from the resolved start, giving `03:30`–`04:00`, and
     keep `hasEnd`. The same rule applies to mutations and to recurrence.
2. **A civil mutation of zero** (for example moving an event to another resource only) keeps the
   stored instant.
   - Today the event in the second `01:30` of a fold drops its instant and falls into the first.
   - **Default:** this is a fix.
3. **Time-zone change for an event in a fold.** Stored instants don't move.
   - Today, for example, a zoneless event parsed in UTC at `06:30Z` maps to New York's second
     `01:30`, is re-projected without its instant, and resolves to `05:30Z`.
   - **Default:** this is a fix.
4. **rrule results in a fold's second occurrence** keep it. Today they collapse into the first.
   **Default:** this is a fix.
5. **Time grid (step 7):**
   - on days without the transition, events are drawn continuously across rows that only the
     transition day owns;
   - the fold's two rows are told apart by the formatter's offset ("1 AM GMT-4", "1 AM GMT-5");
     `NativeDateFormatter` already turns `timeZoneName` into `'shortOffset'`.

## The two kinds

```ts
// a wall-clock reading: milliseconds since 1970 as if the reading were UTC
type PlainMs = number & { readonly [plainBrand]: true }
// an exact instant: epoch milliseconds, read in the calendar's time zone
type ZonedMs = number & { readonly [zonedBrand]: true }

interface PlainRange { start: PlainMs, end: PlainMs } // end exclusive
interface ZonedRange { start: ZonedMs, end: ZonedMs }
interface OpenPlainRange { start: PlainMs | null, end: PlainMs | null } // constraints, validRange
interface OpenZonedRange { start: ZonedMs | null, end: ZonedMs | null }
```

The brands exist only in types (`declare const`), so the compiler refuses to mix the two kinds.
Comparisons are `<` and `===`.

- **Fields** come from a `Date` read in UTC: `new Date(ms).getUTCFullYear()` and the rest. Years 0
  to 99 keep `marker.ts`'s 400-year shift.
- **Zero is a valid value.** `1970-01-01T00:00` is `0`, and so is the epoch instant. Code tests
  for `null` or `undefined`, never for truthiness. Step 1 audits every `if (date)`, `date ||`,
  `!date` and `?? date` on a marker. Its known sites include `event-parse.ts:202` and
  `reducers/date-profile.ts:16`.
- **A number is never also a weekday.** `isHiddenDay` (`date-profile/steps.ts:412`) accepts a
  weekday or a marker and tells them apart by whether the marker is a record. It becomes two
  functions.

## The rule: which kind to store

**Plain** when the value means a position on the calendar, the same reading wherever you are:

| Value | Where it's stored today |
|---|---|
| All-day event instances and spans | `EventInstance.range`, `DateSpan.range` (`allDay`) |
| Spans from hits on a plain axis (day grid; the time grid until step 7) | `DateSpan` from `TimeGridCols`, `DayGridLayout` |
| The view's ranges | `DateProfile`: `currentRange`, `activeRange`, `renderRange`, `validRange`, `currentDate` |
| Fetch ranges | event and resource sources' `fetchRange`, `range` |
| Days, day series, day-table cells, header dates | `day-table/*`, `DayGridCell`, header tiers, `ListDay` |
| Today | `todayRange` |
| Wall-clock templates | business hours; simple recurrence (`startRecur`, `endRecur`, `startTime`, `endTime`) |
| The time grid's row times (until step 7) | `buildSlatMetas` (1970-01-01) |

**Zoned** when the value means one real moment:

| Value | Where it's stored today |
|---|---|
| Timed event instances | `EventInstance.range` plus `instantStartMs`/`instantEndMs` |
| Spans from hits on a zoned axis (time-scale timeline; time grid after step 7) | `DateSpan` plus `instantStartMs`/`instantEndMs` |
| Timed constraint ranges with an offset (open edges allowed) | `constraint.ts` instances, `allowOpenRange` |
| Now | `nowDate` plus `nowMs` |
| Time-axis slots | `TimelineTimeSlot` (`date`, `startMs`, `endMs`) |

**A hit's kind is its axis's kind.** A click or drag on the time grid's wall-clock axis yields a
plain span until step 7, because two rows can resolve to the same instant (`02:30` and `03:30` on a
spring-forward day). The plain span becomes zoned only where a moment is needed: the `select`
callback's `Date`s, a new event, or a mutation. At that point the originating plain value is still
known.

**Values whose kind can vary carry a tag:**

```ts
type DateValueRange =
  | { kind: 'plain', range: PlainRange }
  | { kind: 'zoned', range: ZonedRange }
```

This applies to event instances, spans and constraints. `allDay: true` implies `'plain'`. A timed
value is `'zoned'`, except a span from a plain axis, as above.

**Derived, never stored:**

- segments, with their axis's kind;
- render props and API objects (`Date`, `startStr`), built at output.

## Time zone conversions

A `TimeZone` object per `timeZone` option. Everything else that converts calls it:

| Function | Result |
|---|---|
| `offsetAt(z: ZonedMs): number` | the offset in ms at an instant |
| `toPlain(z: ZonedMs): PlainMs` | `z + offsetAt(z)` |
| `occurrences(p: PlainMs): ZonedMs[]` | every instant reading `p`: none (gap), one, or two (fold), in order |
| `toZoned(p: PlainMs): ZonedMs` | the first occurrence. In a gap, `p` minus the offset before the gap, which lands later by the gap's length (as `Date` and Temporal's `'compatible'` do) |
| `nearest(p: PlainMs, near: ZonedMs): ZonedMs` | the occurrence with `near`'s offset if it exists, else `toZoned(p)`. The now timer's same-side-of-the-fold choice |
| `nextTransition(z: ZonedMs, horizonMs): ZonedMs \| null` | the first offset change within the horizon, by bounded binary search on `offsetAt`, as `NowTimerRunner` does now |

- **`occurrences`** uses Temporal's algorithm: the offsets a day before and a day after `p` give
  the candidates, and a candidate counts if `toPlain` of it gives back `p`.
- **No `PlainDateTimeFns` needed:**
  - for a named zone, `offsetAt` is `ZonedDateTimeFns.offsetNanoseconds` of
    `InstantFns.toZonedDateTimeISO`;
  - for `'UTC'`, the offset is 0;
  - for `'local'`, everything goes through `Date`, whose fold and gap choices match `toZoned`.
- **Memo, not interval cache.** `offsetAt` and `toZoned` memoize exact inputs in a bounded map per
  `TimeZone`. That's always correct, and the same values recur across renders: event edges, day
  starts, window edges. There's no span cache:
  - spans proven from two equal offsets can hide a whole DST season;
  - `getTimeZoneTransition` in the polyfill without native Temporal scans thousands of `Intl`
    calls on zones without recent changes.

These replace the hand-written forms:
- `resolveMarkerOccurrences`, now `occurrences`;
- `resolveSnappedInstant`, now `nearest`;
- `NowTimerRunner`'s `offsetAt`;
- 5 copies of `wallClockMs(timestampToMarker(ms)) - ms`, now `offsetAt`;
- 4 copies of `(wallClockMs(m) - instantMs) / 60000`, now `offsetAt(z) / 60000`, rounded in
  every one (formatting's copy doesn't round today).

## Projecting zoned ranges onto plain axes

A plain axis (day grid, list, day-scale timeline, the time grid until step 7, custom views'
`Date`s) sees a zoned range as `toPlain` of each edge. A range that crosses a fold can project to
an end at or before its start. New York `01:30 EDT`–`01:00 EST` is 30 real minutes, but projects
to `01:30`–`01:00`. In that case:

- **Rule:** the projected end is the projected start plus the real duration (`01:30`–`02:00`).
- This is today's `buildValidInstanceRange` exception, moved from storage to this one projection
  function.
- Slicing, `computeAlignedDayRange` (which also gets `Math.max(1, …)`), sorting and custom-view
  `Date`s all use the projection, never a raw `toPlain` per edge.

## Comparing across kinds

Where a plain value meets a zoned one, the comparison runs in the domain of the thing being
displayed or validated:

- **Validation** (`validRange`, `activeRange`, constraints, overlap, `HitDragging`): convert the
  plain bounds with `toZoned`, and compare zoned.
  - Converting a fold-crossing zoned range to plain would misorder it.
  - All-day against timed overlap converts the all-day range's edges with `toZoned`.
- **Resource filtering** (`resource-filtering.ts:120`) works the same way: its plain window is
  converted to zoned.
- **Slicing onto an axis:** the event is converted to the axis's kind, by projection or
  `toZoned`.
- **Sorting a mixed list** (`buildSegCompareObj`, day grid and list with all-day and timed events
  together): sort keys are the segment's projected plain values, never the stored numbers. In
  Tokyo, a timed `02:00` on May 1 is April 30 17:00Z as a zoned number, which would sort before an
  all-day May 1.

## Calendar math

Calendar math (add days or months, start of week or month, week numbers, diffs in calendar units)
runs on plain values only. Elapsed-time math (add milliseconds, slot spans) runs on zoned values.

- **Gregorian:** field arithmetic through `Date.UTC` and `getUTC*`, as before 4c. Months keep
  today's overflow (Jan 31 plus a month is Mar 2).
- **Non-ISO calendars:**
  - `CalendarSystem` takes and returns plain numbers, and keeps Temporal `PlainDate` inside
    `calendar-systems-non-iso.ts`.
  - Its field arrays are the calendar's own fields, never ISO arrays.
  - Month boundaries (for example the month-label check) come from `CalendarSystem`, never ISO
    month arithmetic.

## Mutations

A mutation says which kind of change it is, as today's code does implicitly:

```ts
type DateDelta =
  | { kind: 'civil', duration: Duration } // a calendar distance: from a plain-axis drag, an API Duration
  | { kind: 'elapsed', ms: number }       // a real distance: from a zoned-axis drag, an API date with an offset
```

| Delta | Applied to a zoned edge | Applied to a plain edge |
|---|---|---|
| Civil | `toZoned(toPlain(z) + duration)`, as today's `addDeltaToRangeEdge` does when it has no instant delta | `p + duration` |
| Civil, zero | leaves the edge unchanged (default 2) | |
| Elapsed | `z + ms` (today's `instantDatesDeltaMs` path) | the delta's civil form (as today) |

- Setters with an exact destination (`setStart`, `setEnd`, `setDates` with an offset, a `Date` or
  epoch milliseconds) store that destination directly.
- Granularity options (`moveStart(…, { granularity })`) stay civil, as today.
- After the delta, the existing order of steps stays: all-day alignment, clearing the end and
  deriving the default end, then validity. An invalid zoned range is repaired by default 1, and an
  invalid plain range by the default end, as today.

## `setAllDay` and switching kinds

The existing alignment (`computeAlignedDayRange`, `util/date.ts:9`) stays and runs on the
projection:
- with `maintainDuration: true`, the day count is `Math.max(1, floor(projected days))`, so
  Monday `23:30` to Wednesday `01:00` stays one day;
- otherwise the end clears.

Going from all-day to timed:
- the start is `toZoned` of the day's start;
- the default end is derived in the destination kind;
- `setDates` without `allDay` keeps `def.allDay` undefined, which counts as timed, as today.

The drag between the time grid's all-day row and its timed area keeps its reference dates in each
direction. Step 3 adds tests: cross-lane drags both ways, and a drop on a fold's second
occurrence.

## Parsing

Parsing keeps where each value came from until it's stored:

- **Timed, with an offset, a `Date`, or epoch milliseconds:** zoned directly.
- **Timed, without an offset:** plain first. Its default end (`defaultTimedEventDuration`) is
  added in plain space, as today. Both edges then go through `toZoned`, and default 1 repairs a
  reversed result.
- **All-day** (explicit, or inferred from both edges): a timed-looking input (offset, `Date`)
  becomes zoned, then `startOfDay(toPlain(z))`. A date-only input is plain.
- **Constraints** keep open edges (`OpenZonedRange`, `OpenPlainRange`).
- `createMarkerMeta`'s pair (`marker` plus `instantMs`) becomes a tagged parse result. Plugins get
  the same information through the plugin facade (see "Independent parts").

## Recurrence

The recurrence contract gets typed results and keeps the zone it was written in:

- **Each rule keeps its `TimeZone`.** That's the zone it was parsed in, as today's expansion uses.
  A New York 09:00 rule still gives 14:00 UTC in winter after the calendar switches to UTC.
- **`RecurringType.expand`** (protected; rrule implements it) returns tagged starts:
  - plain wall readings for simple rules and floating rrules;
  - zoned instants for rrules with a zone or offset, which keeps a fold's second occurrence
    (default 4).
- **Ends are derived per rule kind before storing:**
  - simple rules and business hours: the civil range (`startTime` to `endTime`, or the default
    duration added in plain space), then both edges through `toZoned`. New York `01:00`–`04:00` on
    the spring-forward day stays ending at `04:00`;
  - rrule: its duration added to its start in the start's kind, as today.
- **rrule** keeps reading dates through the plugin facade, since it depends only on
  `@fullcalendar/core`.

## Now

- `nowMs` (zoned) is the only stored "now". `todayRange` is plain, derived by projecting `nowMs`.
- **On the time grid until step 7:** the now indicator's position and its snapping are computed
  from raw now, then `toPlain`, then the snap rule, as today.
  - The civil snap isn't derived from a stored snapped instant. On Lord Howe's spring-forward day,
    hourly snapping at `02:45` gives civil `02:00` but the instant `02:30`.
- The timer's next wake uses `nearest` and `nextTransition` (bounded).

## Formatting

Formatting works as today: a value is formatted as an instant, with `Intl` in the calendar's time
zone.

- **Zoned values** format directly.
- **Plain values** format as `toZoned(p)`. Today's markers do this through `toZonedInstant`. It
  keeps `timeZoneName` output and the gap normalization of `formatDate('…T02:30')`.
- **Formatter plugins** (format-moment, format-luxon3, functions): `ZonedInstant.marker` (protected)
  becomes `PlainMs`, and `ExpandedZonedInstant.marker` stays a `Date`. `instantMs` is the zoned
  value. Both shapes are declared in `core-types` in the same step.
- The standalone `formatDate`/`formatRange` factory (`format-api.ts`) builds its parts the same
  way as the options refiner, and formatter callbacks keep access to the week rules.

## Time axes

### One builder, with the caller's windows

`buildTimeAxis(windows, slotDuration, timeZone, isVisible)` takes the caller's windows. A window is
a plain anchor (a day start) plus plain offsets from it (`slotMinTime`, `slotMaxTime`), and an
optional zoned clip. The caller decides windowing:

- **The timeline** caps each window at 24 hours, clips to its normalized range and filters slot
  visibility, as `buildTimelineTimeAxis` does now (`timeline-time-axis.ts:44`).
- **The time grid** (step 7) gives each column its own window, overlapping when `slotMaxTime` is
  past 24 hours.

For each window the builder:

1. steps the plain grid from the window's start by `slotDuration`;
2. resolves each grid time with `occurrences`, keeping those inside the window;
3. sorts the occurrences by instant;
4. keeps today's leading-boundary rule: a window starting inside a gap gets a slot from its real
   start to the first surviving grid time. New York `slotMinTime: '02:15'` on the spring-forward
   day keeps `03:15`–`04:15`;
5. makes each occurrence a slot ending at the next one's start, or the window's end.

Each slot is `{ row, range: ZonedRange, key }`:
- `row` is the grid offset from the window's anchor (so `02:00` and `26:00` differ) plus the
  occurrence index;
- `key` is built from `row` and the anchor.

### Timeline (step 4)

The timeline lays its windows end to end, so its axis is the builder's slots in order, which is
what it renders today.

- A slot is a `ZonedRange` and a key. `applyExactSlotMeta` goes away: the render-prop date, past
  and future come straight from the zoned start.
- Header text is formatted from the zoned start.
- Day-scale timelines keep a plain axis.
- `TimelineLaneSlicer`'s `isEnd` (today `isValidDate(end - 1 ms)`) becomes "the slot that contains
  the end": `slot.start < end && end <= slot.end`, and that slot is visible. An end in an
  off-hours gap has no containing slot, so `isEnd` is false, as today.

### Time grid (step 7, behavior change)

The time grid's days are columns side by side, so a row means the same wall-clock time in every
column. The axis is the union of the columns' rows:

- **Order:** each column's slots are in time order. The union merges the columns' sequences,
  keeping every column's order. With 30-minute New York slots the fold day's sequence is
  `01:00`, `01:30`, `01:00′`, `01:30′`, `02:00`, and the union keeps exactly that. The merge
  never sorts by wall time.
  - If two columns' orders conflict (only possible with different transitions in one range), the
    columns in conflict fall back to the plain axis for that range.
- **Cells:** a column with no slot for a row shows that cell disabled. That's the other days in a
  fold's extra rows, and the gap day in its missing rows.
- **Placing events:** an event is placed by mapping each zoned edge to its column's slot and
  interpolating within the slot's real span.
  - On a day without the transition, an event across the extra rows is drawn continuously across
    them (default 5).
  - The same mapping serves hit testing, snapping, `scrollTime`, the now indicator and its arrow.
    `ResourceTimeGrid` shares it.
- **Labels:** each row's label is formatted from the zoned start of the first column that has the
  row. The fold's rows add the formatter's offset ("GMT-4", "GMT-5"). `slotHeaderInterval` counts
  wall-clock time, not rows. Custom `slotHeaderFormat` functions get the zoned date.
- **Parity:** a range without a transition renders exactly as now. That includes a partial last
  slot (`09:00`–`10:10` with 30-minute slots), whose current linear placement is kept. The tests
  compare against today's geometry.

## Slicing

- **Zoned axes** (time-scale timeline, the time grid after step 7): zoned event ranges against
  zoned slots, as integer comparisons. Clipped edges keep their exact instants for the render
  props, so a clipped edge in a fold's second occurrence isn't formatted as the first.
- **Plain axes:** the projection above, then slicing by days or wall-clock time.
- **Inverse backgrounds and clipping** work in the axis's kind.
- **The two 1 ms subtractions that become comparisons:**
  - **`DayGridCell`:** "spans more than one month" becomes "end is after the start of the month
    after start's month", where the month boundary comes from `CalendarSystem`.
  - **`event-display-info`:** compares each end rounded up to the next midnight.
- **`constrainMarkerToRange` keeps its 1 ms**, because it must return a value inside the range.

## Time-zone change and memoization

Stored zoned values don't change when `timeZone` does, and plain ones don't either, so
`rezoneEventStoreDates` goes away (default 3). Today the event store's new identity is what makes
views re-slice. Instead, the `TimeZone` becomes an explicit memo input wherever zoned values are
projected or compared:
- `sliceEventStore`;
- `sliceDayTableEvents` and `useDayTableSegs`;
- `ListView`;
- the resource day table's slicing;
- resource filtering;
- `ResourceTimeGridView`.

Refetching on a zone change (`CalendarStore.ts:718`) stays.

## Independent parts and the plugin facade

Today `DateEnv` is one class of about 40 methods. `DateFormatting` owns the time zone, calendar
and locale, and `DateEnv` takes the first two from it. The week rules are three loose fields.

After:

| Part | Inputs | References |
|---|---|---|
| `TimeZone` | `timeZone` | none |
| `CalendarSystem` | `calendar` id | none (already) |
| `WeekRules` | locale week data, `firstDay`, `weekNumberCalculation` | none. `{ dow, doy, numberFunc }` |
| `Locale` | `locale` | none (already) |
| `DateFormatting` | locale, time zone, calendar, week text, `cmdFormatter` | derived from the parts it's given |

- Week math is functions of the parts each needs. For example `startOfWeek(p, weekRules)`, and
  `weekNumber(p, weekRules, calendar, timeZone)`.
- Each part is memoized on its own inputs (`options/refiner.ts`, and `format-api.ts` for the
  standalone formatters).

**The plugin facade.** rrule, icalendar and google-calendar depend only on `@fullcalendar/core`.
So they can't import `preact`'s helpers; they call methods on the `dateEnv` they're handed:
- `createMarkerMeta`, `createMarker`, `toDate`, `formatIso`;
- `timeZone` as a string;
- `weekDow`.

The context value stays one object. It holds the parts, plus that facade as thin methods
delegating to the parts. Rules for it:
- `timeZone` stays the id string;
- the `TimeZone` object gets another field name;
- the facade's contract is declared in `core-types/src/protected-api.ts` before step 6 changes
  anything;
- rrule's and icalendar's local `markerToUtcDate` becomes `new Date(ms)`.

## API surface

- **Public:** callbacks, info objects, `EventApi` and the formatting functions keep getting
  `Date`s and strings.
- **Protected** (`getCurrentData()`, `DateProfileGenerator` subclasses, `ZonedInstant`,
  `RecurringType`): plain and zoned numbers and tagged ranges instead of records and pairs.
- **Custom views** keep `ViewContentDateProfile`'s `Date`s. `sliceEvents` and the selection get
  projected ranges (`toPlain` through the projection), so a custom view in New York still sees
  New York wall-clock times as UTC fields.
- **Docs owed:** the protected API's date types, the recurrence contract, and the plugin facade, in
  `fullcalendar-evals/queues/docs-changes.md`.

## Steps

Each step:
- is verified with the full suites in both runtimes and the DOM snapshots, plus the
  `datelib` unit suites (non-ISO calendars included);
- is sized (gzipped `fullcalendar` and scheduler);
- is benchmarked against `a181fdc0a` (before 4c) and the previous step, in UTC, `'local'` and a
  named zone;
- is reviewed by Sol (high) and Neon (high), and logged in `date-model-run-log.md`.

The automated DST guards are:
- the vanilla `time-zones/*` and `event-api/*` specs;
- the scheduler's timeline slot, resize, render and now-indicator specs.

The `timeline-dst-*` HTML files are manual fixtures, not tests.

1. **Numbers and the `TimeZone` object.**
   - Markers become `PlainMs`.
   - Today's marker/instant pairs stay, as numbers, so behavior doesn't change.
   - `TimeZone` replaces `DateEnv`'s conversions (`timestampToMarker`, `toDate`,
     `offsetForMarker`), so `PlainDateTimeFns` leaves the bundles.
   - Includes the truthiness audit, the `isHiddenDay` split, and specs at and near `1970-01-01`
     in UTC.
2. **Callers move to the conversions.** The hand-written offset and occurrence code listed under
   "Time zone conversions" goes. No behavior change.
3. **One kind per stored value.**
   - Tagged ranges for instances, spans and constraints, with hits taking their axis's kind.
   - The projection and cross-kind comparison rules.
   - Typed mutations; parsing provenance; `setAllDay`; `nowMs` only.
   - `TimeZone` as a memo input; `rezoneEventStoreDates` removed.
   - Defaults 1 to 3 land here, each with specs.
   - Custom-view projection.
4. **Recurrence contract.**
   - Typed `expand`; each rule keeps its `TimeZone`; ends derived per rule kind.
   - rrule moved to it, through the facade.
   - Default 4 with specs.
5. **The shared builder; the timeline on zoned slots.**
   - `buildTimeAxis` with caller windows moves to `preact`, and the timeline uses it.
   - `applyExactSlotMeta` goes; `isEnd` by containment.
   - No behavior change.
6. **The two 1 ms comparisons.** The month boundary comes from `CalendarSystem`, with a Hebrew
   leap-year spec.
7. **Independent parts and the plugin facade.** The facade's contract goes into `core-types`
   first. Connectors are checked (rrule, icalendar, google-calendar, format-moment,
   format-luxon3).
8. **The time grid's union axis (behavior change).** Shown to the owner before landing, with:
   - specs for fold and gap days, alone and in a week, with 30-minute slots and with `'26:00'`;
   - labels, hits, snapping, `scrollTime`, the now indicator and arrow, and the resource time
     grid;
   - screenshots of a fold week and a gap week.

Steps 1 and 2 give back the size and the speed and can ship alone. Steps 3 and 4 carry the
behavior fixes (defaults 1 to 4). Steps 5 to 7 are cleanups. Step 8 is a feature.

## Size and speed

- **Size:** step 1 should give back most of 4c's +716 B (`fullcalendar`; scheduler +85 B).
  `PlainDateTimeFns` and its validation leave the bundle once `toDate` no longer uses them, which
  is part of step 1. Steps 3 and 5 remove the pair, the fold exception and `applyExactSlotMeta`.
  Steps 3, 4 and 8 add the tags, the projection, the recurrence contract and the union axis. Each
  step is measured, not estimated.
- **Speed:** comparisons become number comparisons, and creating a value allocates nothing.
  - The browser profile's native `compare` took 549 ns. Comparing two numbers is a few ns. The run
    log's 35 ns is for comparing two `Date`s.
  - Step 1 should bring the benchmark back to about its level before 4c. The baseline is
    `a181fdc0a`, not the earlier plan's start, which predates steps 1 to 4b too.
  - The `offsetAt` memo matters most for the timeline, which looks up two offsets per day window.
    It's measured with a cold and a warm memo.

## Risks

- **Mixing kinds where types can't see it:** `any`, plugin code, or a number from an old helper.
  The brands catch most of it. The tags make runtime kind checks explicit.
- **Truthiness on zero:** the step 1 audit, and the specs at the epoch.
- **Step 3's size:** it touches events, spans, mutations, validation, slicing and memo inputs
  together. If the review finds it too large, it splits at instances and spans versus mutations
  and validation, with the pair kept for the not-yet-converted half.
- **The union axis's look and interactions:** owner sign-off first.

## Review changes

What Sol (S) and Neon (N) found in the first draft, and where each went:

- **Delta recipe wrong (S1, N1):** the draft's plain-days-then-elapsed recipe moved a fold's
  second occurrence into the first, and changed API `Duration` moves. Replaced by typed
  mutations ("Mutations") matching today's two paths, plus default 2.
- **Up-front resolution broke gap validation and default ends (S2):** "Parsing" keeps provenance;
  default 1.
- **Plain-axis hits can't be zoned (S3); fold-crossing ranges vanish on plain axes (N2):** "A hit's
  kind is its axis's kind"; "Projecting zoned ranges onto plain axes".
- **Union rows sorted by wall time were out of order (S4, N5):** the order-preserving merge, and
  drawing across rows a day doesn't own (default 5).
- **The builder's windowing (S5, N6):** caller windows, the leading-boundary rule, anchored row
  keys.
- **Recurrence (S6, N4):** "Recurrence", default 4.
- **Zero and weekday ambiguity (S7, N3):** "The two kinds", step 1.
- **Inventory gaps (S8, N10):** open ranges, constraints, resource filtering, mixed-kind sorting,
  custom views, `setDates` without `allDay`. Covered in "The rule", "Comparing across kinds",
  "Parsing" and "API surface".
- **`setAllDay` order (S9):** "`setAllDay` and switching kinds".
- **Zone change and memoization (S10, N11):** "Time-zone change and memoization", default 3.
- **Offset cache (S11, N7):** replaced by exact-input memos. `nearest` added, and `nextTransition`
  kept bounded. The draft's interval cache could return a fold's second occurrence, and probing
  transitions without native Temporal is slow.
- **Formatting plain values in UTC was wrong (S12, N8):** today's markers format as instants in the
  calendar's zone. "Formatting" keeps that.
- **`isEnd` and the month boundary (S13):** containment; `CalendarSystem` boundaries.
- **Union-axis parity and coverage (S14, N5):** "Parity", step 8's specs.
- **Bundle and benchmark claims (S15, N12):** `toDate` moves in step 1; baseline `a181fdc0a`; the
  35 ns figure corrected.
- **Plugins can't take a method-less `DateEnv` (N9):** "The plugin facade".
- **`allDay` inputs with an offset (N14):** "Parsing".
- **Non-ISO details (N13):** "Calendar math".
