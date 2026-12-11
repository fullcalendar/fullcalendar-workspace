# Date model: plain and zoned numbers

Replace the date library's Temporal records with two kinds of millisecond number, plain and zoned,
with a rule for which one each stored value is. Build time axes (the timeline's, later the time
grid's) as a plain grid resolved into zoned slots, with one shared builder. Reshape `DateEnv` into
independent inputs plus derived values.

Follows `date-lib-plan.md` (steps 1 to 4c done, see `date-lib-run-log.md`). This plan reverses 4c's
representation: markers became `PlainDateTime` records there, which cost +716 B gzipped in
`fullcalendar` and made the calendar's synchronous work 20 to 60% slower (profile in the run log,
"Where the time goes").

## Decided with the owner (2026-12-11)

- **Milliseconds, not nanoseconds.** FullCalendar never resolves below a millisecond. A number
  holds epoch milliseconds exactly, but epoch nanoseconds only fit in a `BigInt`.
- **Each stored value is plain or zoned, never both.** No more marker plus optional `instantMs`.
- **Records leave the core.** Temporal stays only where it's the only option: named time zones
  (through temporal-polyfill's `fns`) and the non-ISO calendar module.
- **Backtracking on 4c is fine**, including changing the protected API's marker type again.
- **A time axis is a plain grid resolved into zoned slots.** The wall-clock grid keeps every day's
  slots on round times. Resolving each grid time to its real instants skips spring-forward gaps
  and doubles fall-back folds.
- **The time grid** gets zoned slots through a union of the days' rows (below). It's a behavior
  change, so it's the last step and separate.
- **`DateEnv`'s parts become independent:** time zone, calendar system, week rules and locale don't
  reference each other. Anything needing two of them is derived from both. No signals yet; this
  shapes things so they could become signals.
- **`arrayToMarker` stays on `Date.UTC`.** It's faster than Temporal's add path (1.7 µs against
  4.7 µs in Node) and needs no polyfill code. The roll-over (`'2018-02-30'` is March 2) stays.
- **The two avoidable 1 ms subtractions become comparisons:** the month-label check in
  `DayGridCell` and the end-day check in `event-display-info`.

## The two kinds

```ts
// a wall-clock reading: milliseconds since 1970 as if the reading were UTC
type PlainMs = number & { readonly [plainBrand]: true }
// an exact instant: epoch milliseconds, read in the calendar's time zone
type ZonedMs = number & { readonly [zonedBrand]: true }

interface PlainRange { start: PlainMs, end: PlainMs } // end exclusive
interface ZonedRange { start: ZonedMs, end: ZonedMs } // end exclusive
```

The brands exist only in types (`declare const`), so the compiler refuses to mix the two kinds.
Comparisons are `<` and `===` on numbers. Sort keys and memo keys are the numbers themselves.

A plain value is today's `wallClockMs(marker)`. Fields come from a `Date` read in UTC:
`new Date(ms).getUTCFullYear()` and the rest, which is native and fast. Years 0 to 99 keep the
400-year shift `marker.ts` has now.

## The rule: which kind to store

**Plain** when the value means a position on the calendar, the same reading wherever you are:

| Value | Where it's stored today |
|---|---|
| All-day event instances | `EventInstance.range` (def `allDay`) |
| All-day spans: selection, all-day drag hits | `DateSpan.range` (`allDay`) |
| The view's ranges | `DateProfile`: `currentRange`, `activeRange`, `renderRange`, `validRange`, `currentDate` |
| Fetch ranges | event and resource sources' `fetchRange`, `range` |
| Days, day series, day-table cells, header dates | `day-table/*`, `DayGridCell`, header tiers, `ListDay` |
| Today | `todayRange` |
| Wall-clock templates | business hours; simple recurrence (`startRecur`, `endRecur`, `startTime`) before expansion |
| A time grid's row times | `buildSlatMetas` (today on 1970-01-01) |

**Zoned** when the value means one real moment:

| Value | Where it's stored today |
|---|---|
| Timed event instances | `EventInstance.range` plus `instantStartMs`/`instantEndMs` |
| Timed spans: selection, timed drag and resize hits | `DateSpan.range` plus `instantStartMs`/`instantEndMs` |
| Now | `nowDate` plus `nowMs` |
| Time-axis slots | `TimelineTimeSlot` (`date`, `startMs`, `endMs`) |

**Derived, never stored:**

- **Segments** are slices of an event range for one axis. Their kind is the axis's: a zoned axis
  slices zoned, a day axis slices plain.
- **Render props and API objects** (`Date`, `startStr`) are built from the stored value at output.

Values whose kind depends on `allDay` (event instances, spans) are a tagged union, so no code reads
a range without knowing its kind:

```ts
type EventRange =
  | { allDay: true, range: PlainRange }
  | { allDay: false, range: ZonedRange }
```

## Conversions

There are two, each with one policy, on the time zone object (see "Independent parts"):

- **Plain to zoned:** `toZoned(plain): ZonedMs`. In a fall-back fold it takes the first
  occurrence. In a spring-forward gap it moves forward by the gap, as `Date` and Temporal's
  `'compatible'` do. Used when a wall-clock input becomes a timed event or span, and for a plain
  date that has to name a moment.
- **Zoned to plain:** `toPlain(zoned): PlainMs`, which looks up the offset at that instant. Used
  to slice a zoned range onto a day axis, to compare with days (`todayRange`), and for fields.

For time axes, there's also `occurrences(plain, nearZoned): ZonedMs[]`, returning none, one or
two. It replaces the three hand-written forms that exist now:

- `resolveMarkerOccurrences` in the timeline axis;
- `resolveSnappedInstant` in `NowTimerRunner`;
- the offset-at-instant and offset-of-a-pair calculations: 5 copies of
  `wallClockMs(timestampToMarker(ms)) - ms`, and 4 of `(wallClockMs(m) - instantMs) / 60000`
  (formatting's copy doesn't round).

**Offsets.** For `'UTC'`, plain and zoned are the same number. For `'local'`, the conversions use
`Date`. For a named zone, the offset comes from temporal-polyfill's `fns`, as `DateEnv` does now
(`ZonedDateTimeFns`, `InstantFns`). That's a native Temporal call where the browser has Temporal,
at 0.3 to 0.9 µs each. The time zone object caches each offset with the span it holds for. Offsets
change a few times a year, so nearly every lookup is a cache hit. The cache is an internal detail
of the time zone object and doesn't change results.

## Calendar math

Calendar math (add days or months, start of week or month, week numbers, diffs in calendar units)
runs on plain values only. Zoned values that need it convert to plain, do the math, and convert
back. Elapsed-time math (add milliseconds, slot spans) runs on zoned values.

- **Gregorian:** field arithmetic through `Date.UTC` and `getUTC*`, as before 4c. Months keep
  today's overflow (Jan 31 plus a month is Mar 2).
- **Non-ISO calendars** (`calendar-systems-non-iso.ts`): `CalendarSystem` takes and returns plain
  numbers and keeps using Temporal `PlainDate` inside. No bundle imports the module.

**Drag and resize deltas** keep FullCalendar's mixed-sign durations ("1 day, −1 hour"). A delta
applies to a zoned value like this: convert to plain, add the years, months and days, convert
back, then add the milliseconds. That's today's behavior: an event keeps its wall-clock time across
a DST change, and the time part is real time. 4e's problem (Temporal `Duration` can't hold mixed
signs) no longer applies, because no `Duration` record is used.

## Time axes

### One builder

`buildTimeAxis(days: PlainMs[], slotMinTime, slotMaxTime, slotDuration, timeZone)` returns the
axis for a run of days. For each day it:

1. steps a plain grid from `slotMinTime` to `slotMaxTime` by `slotDuration`;
2. resolves each grid time with `occurrences`;
3. makes each occurrence a slot whose zoned end is the next slot's start, or the window's end.

Each slot is `{ row, range: ZonedRange, key }`. `row` is the grid time plus which occurrence it is
(0, or 1 for a fold's second), and `key` is built from the row and the day. This is the timeline's
current algorithm (`buildTimelineTimeAxis`), moved to `preact` and given rows.

### Timeline

A timeline lays its days end to end, so its axis is the builder's slots in order: what it renders
today. Changes:

- A slot is a `ZonedRange` and a key. `applyExactSlotMeta` goes away, because the render-prop date,
  past and future, come straight from the zoned start.
- Header text is formatted from the zoned start in the calendar's time zone (`Intl` takes epoch
  milliseconds). There's no separate marker.
- Day-scale timelines (slot unit of a day or more) keep a plain axis.

### Time grid (last step, behavior change)

The time grid's days are columns side by side, so a row has to mean the same wall-clock time in
every column. The axis is the **union of the days' rows**:

- **Rows:** the sorted union of every visible day's `row` keys. A fall-back day adds a row for the
  fold's second occurrence; a spring-forward day adds none.
- **Cells:** a day with no occurrence for a row shows that cell disabled, like a hidden or invalid
  time. That's the other days in a fold's extra row, and the gap day in its missing row. No event
  lands there, because no instant of that day maps to that row.
- **Placing events and now:** each column maps a zoned instant to its own slots. An event across a
  fold runs through both rows on that day.
- **Row labels:** formatted from the zoned start of the first day that has the row, in the
  calendar's time zone. The two rows of a fold would both read "1 AM". Those two get the short zone
  name ("1 AM EDT", "1 AM EST"), the only rows that do.
- **A one-day view** is just that day's zoned slots.
- **No DST change in range:** each day contributes the same rows, so the grid is what it is today.

When a DST shift isn't a whole number of slots (a 30-minute shift with hourly slots), the affected
slot covers more or less real time at the same height, as on the timeline.

Until this step lands, the time grid keeps its plain row axis. Events are sliced per column by
converting to plain, which is today's behavior.

## Slicing

- **Zoned axes** (timeline with a time scale; the time grid after its step): zoned event ranges
  against zoned slots, as integer comparisons.
- **Day axes** (day grid, list, multi-month, day-scale timeline, the time grid's all-day row and
  its columns until its step): convert each timed event's range to plain, then slice by whole days.
  All-day events are plain already.
- **The two 1 ms subtractions that become comparisons:**
  - `DayGridCell`'s "does the range span more than one month?" becomes
    `end > start of start's month + 1 month`.
  - `event-display-info`'s "does the slice end on a different day from the event?" compares each
    end rounded up to the next midnight.
- **The other two stay:**
  - `constrainMarkerToRange` must return a value inside the range.
  - `TimelineLaneSlicer`'s check asks whether the slot just before the end is valid. On a zoned
    axis that becomes "the last slot that starts before the end", with no subtraction.

## Events

- **Parsing:**
  - an all-day input gives a plain range;
  - a timed input with an offset, a `Date` or epoch milliseconds gives a zoned value directly;
  - a timed input without an offset gives a plain reading, then `toZoned`.

  `createMarkerMeta`'s `instantMs` and the pair go away.
- **`EventInstanceRange`** becomes the tagged range above. `buildEventInstanceRange`,
  `buildValidInstanceRange`'s fold exception (an end marker re-expressed in the start's offset),
  `getRangeInstantEndMs` and `resolveEdgeInstantMs` go away, because a zoned range is always
  ordered.
- **Time-zone change:** `rezoneEventStoreDates` already keeps each timed event's instant. Zoned
  instances need nothing; all-day ones are plain and need nothing either. The reducer goes away or
  becomes a no-op.
- **Mutations:** `instantDatesDeltaMs` and the like go away. A delta applies as in "Calendar math".
- **`setAllDay`:** converts between kinds through `toPlain`/`toZoned` and start of day, as now.
- **Recurrence:** simple recurrence expands in plain space (days, `startTime`), then resolves each
  timed occurrence with `toZoned`. rrule gives `Date`s, which become zoned values, or plain values
  for floating rules, as it chooses today.

## Now

`nowMs` (zoned) is the only stored "now". `todayRange` is plain, derived from `toPlain(nowMs)`.
The now timer's next-wake computation uses `occurrences` and the offset cache. Its transition
search (`findNextOffsetTransitionMs`) can ask the time zone object for the next offset change
directly.

## Formatting

- **Zoned values** format with `Intl` in the calendar's time zone, from the epoch milliseconds.
- **Plain values** format with `timeZone: 'UTC'`, as markers do now.
- The formatter plugins' `ZonedInstant`/`ExpandedZonedInstant` (protected) are built at the
  formatting boundary: `marker` is a `Date` from the plain value, and `instantMs` is the zoned value
  or `toZoned` of the plain one. Their shape doesn't change.
- **The offset of a zoned value** (`startStr`, the `timeZoneOffset` of `ExpandedZonedInstant`)
  comes from one place: `toPlain(z) - z`, in minutes.

## Independent parts (`DateEnv`)

Today `DateEnv` is one class of about 40 methods. `DateFormatting` owns the time zone, calendar
and locale, and `DateEnv` takes the first two from it. The week rules are three loose fields.

After:

| Part | Inputs | References |
|---|---|---|
| `TimeZone` | `timeZone` | none. `toZoned`, `toPlain`, `occurrences`, `nextTransition`, now, offset cache |
| `CalendarSystem` | `calendar` id | none (already) |
| `WeekRules` | locale week data, `firstDay`, `weekNumberCalculation` | none. `{ dow, doy, numberFunc }` |
| `Locale` | `locale` | none (already) |
| `DateFormatting` | locale, time zone, calendar, week text, `cmdFormatter` | derived from the parts it's given |

- Week math is functions of the parts each needs. For example, `startOfWeek(plain, weekRules)`,
  and `weekNumber(plain, weekRules, calendar, timeZone)` (the function form of
  `weekNumberCalculation` builds a `Date`).
- `DateEnv` stays as a plain bag, `{ timeZone, calendar, weekRules, locale, formatting }`, with no
  logic. That keeps the one context value and the ~20 call sites' threading.
- Each part is memoized on its own inputs in `options/refiner.ts`, so changing `firstDay` rebuilds
  only `WeekRules`.
- Parsing (`createMarkerMeta`) becomes a function of the time zone.
- `calendar.getCurrentData().dateEnv` changes shape. Check the docs and connectors (rrule,
  icalendar, google-calendar, format-moment, format-luxon3) before the step.

## API surface

- **Public:** callbacks, info objects, `EventApi` and the formatting functions keep getting
  `Date`s and strings.
- **Protected** (`getCurrentData()`, `DateProfileGenerator` subclasses): plain and zoned numbers
  instead of records. `DateMarker` in core-types becomes `PlainMs`, and core declares both brands.
- **Custom views** keep `ViewContentDateProfile`'s `Date`s (`new Date(plainMs)` is the same `Date`
  they get now).
- **Plugins:** rrule and icalendar read marker fields in two files; they move to the helpers.
- **Docs owed:** the protected API's date types, in `fullcalendar-evals/queues/docs-changes.md`.

## Steps

Each step is verified with the full suites in both runtimes and the DOM snapshots, sized (gzipped,
`fullcalendar` and scheduler), reviewed by Sol (high) and Neon (high), and logged in a new run log,
`date-model-run-log.md`.

1. **Markers become `PlainMs`.** This replaces records everywhere a marker is stored. It's
   mechanical behind `marker.ts`'s helpers, which 4c phase 1 already routes every operation
   through. Named-zone conversion stays on `fns`; `PlainDateTimeFns` leaves the bundles.
   - Measure: size against `3950c6466` and `c578ae5a5`, and the benchmark.
2. **The time zone object, with conversions and offset cache.** `toZoned`, `toPlain`,
   `occurrences` and `nextTransition` replace the hand-written forms in the timeline axis, the now
   timer, `event-instance`, `buildRangeEdgeOutput` and formatting. No behavior change.
3. **Events, spans and now are zoned or plain.** The tagged `EventRange`; the pair and the fold
   exception go away; `nowMs` only; mutations and `setAllDay`; parsing. No behavior change
   intended. The DST test files (`timeline-dst-*`, `time-zones/*`, `event-api/*`) are the guard.
4. **The shared time-axis builder; the timeline on zoned slots.** `buildTimeAxis` moves to
   `preact`; the timeline uses it; `applyExactSlotMeta` goes away. No behavior change.
5. **The two 1 ms subtractions become comparisons.**
6. **`DateEnv` into independent parts.** As in "Independent parts"; connectors checked first.
7. **The time grid's union axis.** A behavior change, so it's shown to the owner before landing:
   - its tests (fold and gap days, alone and in a week; labels; event placement; now);
   - screenshots of a fold week and a gap week.

Steps 1 and 2 give the size and speed back and can ship alone. Steps 3 to 6 are cleanups with no
behavior change. Step 7 is a feature.

## Size and speed

- **Size:** step 1 should give back most of 4c's +716 B (`fullcalendar`; scheduler +85 B). It may
  give back more, since `PlainDateTimeFns` and its validation leave the bundle. Steps 3 and 4
  remove code: the pair, the fold exception, and `applyExactSlotMeta`. Step 7 adds the union axis.
- **Speed:** comparisons become number comparisons (35 ns against 549 ns for native `compare`), and
  creating a value allocates nothing. Step 1 should bring the benchmark back to about where it was
  before 4c. The offset cache (step 2) also makes named-zone conversion cheaper than before 4c.

## Risks

- **Mixing kinds where the types can't see it:** for example a number from an old helper, or an
  `any`. The brands catch most of it. Step 1 keeps the helper names, so a missed site fails to
  compile rather than misbehaving.
- **`'local'` time zone:** conversion stays on `Date`, whose fold and gap handling matches the
  policy above (first occurrence, forward in gaps).
- **The offset cache across a transition:** a cached span must end at the next transition, never
  past it. Unit tests at the edges of transitions in a few zones (New York, Lord Howe's 30-minute
  shift, a zone that changed its standard offset).
- **Step 7's look:** disabled cells in the fold row on the other days. Owner sign-off first.
