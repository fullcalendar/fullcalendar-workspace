# Date model: plain and zoned numbers

Replace the date library's Temporal records with two kinds of millisecond number, plain and zoned.
Every stored value is one kind, with a rule for which. The timeline's time axis is a plain grid
resolved into zoned slots; the time grid keeps its plain wall-clock axis. `DateEnv`'s parts
become independent.

Follows `date-lib-plan.md` (steps 1 to 4c done, see `date-lib-run-log.md`). This plan reverses 4c's
representation: markers became `PlainDateTime` records there, which cost +716 B gzipped in
`fullcalendar` and made the calendar's synchronous work 20 to 60% slower (profile in the run log,
"Where the time goes").

Revised after Sol's and Neon's reviews (2026-12-11); "Review changes" at the end lists what they
found and where it went.

**Status (2026-12-12): nothing is built yet.** Steps 1 and 2 depend on no open decision, and wait
only for the owner's go-ahead. Steps 3 and 4 wait for the open decisions below. The owner is making
those in the decision documents, `.planning/*.html` in this worktree (git-excluded). **Don't port
decisions here one at a time:** they come over together, once all four documents are decided. Until
then, where this plan and a document disagree, the document is right.

## Decided with the owner (2026-12-11)

- **Milliseconds, not nanoseconds.** FullCalendar never resolves below a millisecond. A number
  holds epoch milliseconds exactly; epoch nanoseconds only fit in a `BigInt`.
- **Each stored value is plain or zoned, never both.** No more marker plus optional `instantMs`.
- **Records leave the core.** Temporal stays only for named-zone offsets (temporal-polyfill's
  `fns`) and in the non-ISO calendar module.
- **Backtracking on 4c is fine**, including changing the protected API's marker type again.
- **The timeline's time axis is a plain grid resolved into zoned slots,** as since v7.1.0
  (#7620). The wall-clock grid keeps every day's slots on round times. Resolving each grid time to
  its real instants skips spring-forward gaps and doubles fall-back folds.
- **The time grid keeps its plain wall-clock axis** (formerly default 5): 24 hours every day, no
  repeated or removed rows, like every product checked (`dst-time-grid/README.md`). The union-axis
  step is dropped. Slot headers keep getting today's 1970 reference date and `time`.
- **`DateEnv`'s parts become independent:** time zone, calendar system, week rules and locale don't
  reference each other. Anything needing two of them is derived from both. No signals yet.
- **`arrayToMarker` stays on `Date.UTC`.** It's faster than Temporal's add path (1.7 µs against
  4.7 µs in Node) and needs no polyfill code. The roll-over (`'2018-02-30'` is March 2) stays.
- **The two avoidable 1 ms subtractions become comparisons:** `DayGridCell`'s month-label check and
  `event-display-info`'s end-day check.
- **A mutation that changes no time keeps the event's exact moment** (formerly default 2). Moving an
  event to another resource, for example, leaves it completely unchanged. Today an event in a
  fold's second `01:30` falls into the first. The changelog lists this as a bug fix.
- **The gap rule: a wall-clock start in a spring-forward gap moves forward to a real time**
  (formerly default 1). Drawing a time that doesn't exist was a bug.
  - Today it's validated in wall-clock time and draws at its wall-clock times on the time grid. A
    New York `02:15`–`04:00` on the gap day draws from `02:15`.
  - After, its start resolves forward, so it draws from `03:15`.
  - If resolution leaves the range empty or reversed (`02:30`–`03:00` becomes
    `03:30`–`03:00`), the default keeps its wall-clock duration from the resolved start
    (`03:30`–`04:00`) and keeps `hasEnd`.
  - This applies only when the wall-clock range was valid and resolution broke it. Every other
    invalid range gets the default end, as today.
**Wording.** Every event displays in the calendar's `timeZone`. "Wall-clock input" below means a
date given without an offset (`'2026-03-08T02:15:00'`): it names a time on the calendar's clock,
not a moment. "Exact input" means a string with `Z` or an offset, a `Date`, or epoch milliseconds:
it names a moment, which the calendar then shows on its clock.

## Open decisions

The reviews found places where storing one kind changes behavior that today's pair hides. Each got a
numbered default, which the rest of this plan and "Review changes" refer to. Defaults 1, 2 and 5
are decided (above). The others are open, each in a decision document with examples and options.

| Default | Question | Recommendation | Document | Step |
|---|---|---|---|---|
| 3 | What a zone change does to wall-clock events | Keep the moment (option 1) | 2, event dates and time zones | 3 |
| 4 | rrule: each rule on the clock its `dtstart` names, exact occurrences kept exact | Yes | 3, recurrence | 4 |
| 6 | Sort by real start in a fold | Yes | 4, daylight saving | 3 |
| 7 | An all-day event dropped on a fold's second occurrence lands there | Yes | 4, daylight saving | 3 |

Also open, and not in this plan's steps:
- **iCalendar's `TZID`, and `Date` inputs to rrule** (document 3). The technical version is in
  `rrule-ical-time-zones.md`. The iCalendar part would be its own step after step 4.
- **Matching, skipping unchanged events, occurrence ids and stable API objects** (document 1). It's
  separate work that this plan doesn't need, and gets its own plan.

### Default 3: what a zone change does to wall-clock events

It was briefly decided as "re-read", on a wrong claim of mine that remote feeds already re-read.
They're refetched with the new `timeZone`, so the server answers for that zone.

**Today** is mixed. The store keeps the moment on a zone change, but any later reparse reads every
wall-clock event again in the new zone, and giving `events` again with one change reparses the whole
source (`replaceSourceEvents`). Confirmed on the built package: switch New York to Los Angeles, change
another event's title, switch back, and a 9:00 event shows at 12:00.

- **Option 1, keep the moment (recommended):** an event keeps its moment until its own date inputs
  change. Each entry remembers its raw `start`, `end` and `allDay`, and the `TimeZone` they were read
  in. Given again with equal date inputs, they're read in that zone; otherwise in the current one.
  This replaces an earlier version that compared the resulting moments, which could misfire after
  a drag.
  - Only events given directly (an array, `addEvent`) remember a zone. Fetched events are read in the
    zone the fetch asked for.
  - An event that can't be matched to its earlier self is read in the current zone.
  - Wall-clock recurring rules keep their zone, as today.
  - Every timed event is stored as `ZonedMs` and every all-day one as `PlainMs`, so `allDay` gives the
    kind and event instances need no tag.
- **Option 2, re-read:** a wall-clock time always means the calendar's current zone, with nothing
  remembered. It undoes the fixes for #5273, #7635 and #7704, so it's breaking.

**These sections still describe option 2.** Choosing option 1 changes them as follows:

| Section | Change |
|---|---|
| "The rule" | timed instances from wall-clock input move to the zoned table; instances lose `DateValueRange`'s tag (spans and constraints keep it); "A plain timed value's moment" goes |
| "Mutations" | no timed plain edges: the kind no longer follows the edit's input, and the elapsed delta's timed case for plain edges goes |
| "Parsing" | timed input without an offset resolves with `toZoned` at parse, where the gap rule then applies |
| "Recurrence" | wall-clock rules keep a `TimeZone`, so the framing range is converted to it |
| "Time-zone change and memoization" | only all-day values are read on the new clock |

`rezoneEventStoreDates` goes away under either option.

### Default 4: exact rrule occurrences in a fold

A rule with `DTSTART:20261025T063000Z` and `FREQ=DAILY` happens at 06:30 UTC every day. In New York,
on November 1 that's the second 1:30 AM (EST). Today the plugin hands core only the wall-clock `01:30`,
which resolves to the first one (EDT), so the occurrence draws an hour early. `expand` returns tagged
starts instead.

### Default 6: sorting in a fold

Events sort by real start. Today `01:00 EST` sorts before `01:30 EDT`, which starts 30 minutes earlier.

### Default 7: an all-day event dropped on a fold's second occurrence

On a zoned axis (the time-scale timeline; the time grid has no second-occurrence row) it lands there.
Today the drop is a civil delta and lands in the first occurrence.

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

> Describes option 2 of default 3, which is open. See "Open decisions".

**Plain** when the value means a position on the calendar, the same reading wherever you are:

| Value | Where it's stored today |
|---|---|
| All-day event instances and spans | `EventInstance.range`, `DateSpan.range` (`allDay`) |
| Timed event instances from wall-clock input | `EventInstance.range` without `instantStartMs`/`instantEndMs` |
| Spans from hits on a plain axis (day grid, time grid) | `DateSpan` from `TimeGridCols`, `DayGridLayout` |
| The view's ranges | `DateProfile`: `currentRange`, `activeRange`, `renderRange`, `validRange`, `currentDate` |
| Fetch ranges | event and resource sources' `fetchRange`, `range` |
| Days, day series, day-table cells, header dates | `day-table/*`, `DayGridCell`, header tiers, `ListDay` |
| Today | `todayRange` |
| Wall-clock templates | business hours; simple recurrence (`startRecur`, `endRecur`, `startTime`, `endTime`) |
| The time grid's row times | `buildSlatMetas` (1970-01-01) |

**Zoned** when the value means one real moment:

| Value | Where it's stored today |
|---|---|
| Timed event instances from exact input | `EventInstance.range` plus `instantStartMs`/`instantEndMs` |
| Spans from hits on a zoned axis (time-scale timeline) | `DateSpan` plus `instantStartMs`/`instantEndMs` |
| Timed constraint ranges with an offset (open edges allowed) | `constraint.ts` instances, `allowOpenRange` |
| Now | `nowDate` plus `nowMs` |
| Time-axis slots | `TimelineTimeSlot` (`date`, `startMs`, `endMs`) |

**A hit's kind is its axis's kind.** A click or drag on the time grid's wall-clock axis yields a
plain span, because two rows can resolve to the same instant (`02:30` and `03:30` on a
spring-forward day). The plain span derives a moment only where one is needed, such as the
`select` callback's `Date`s.

**Values whose kind can vary carry a tag:**

```ts
type DateValueRange =
  | { kind: 'plain', range: PlainRange }
  | { kind: 'zoned', range: ZonedRange }
```

This applies to event instances, spans and constraints. `allDay: true` implies `'plain'`. A timed
value's kind is its input's: wall-clock input or a plain-axis hit is `'plain'`, exact input or a
zoned-axis hit is `'zoned'`. A range with one exact edge is `'zoned'`, its wall-clock edge resolved
with `toZoned` at parse.

**A plain timed value's moment** is derived, never stored: each edge through `toZoned`, then the gap
rule. It's memoized per `TimeZone`. Every axis draws the event from that moment, so the time grid
draws a New York `02:15` start at `03:15` on the spring-forward day even while it's a plain axis.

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
| `nextTransition(z: ZonedMs, horizonMs): ZonedMs \| null` | the now timer's short-horizon search, moved as is: it compares the offsets at the two ends (horizon at most 48 hours) and binary-searches between them. Two transitions inside the horizon would hide each other, as today, which can't happen in a 48-hour horizon |

- **`occurrences`** uses Temporal's algorithm: the offsets a day before and a day after `p` give
  the candidates, and a candidate counts if `toPlain` of it gives back `p`.
- **No `PlainDateTimeFns` needed:**
  - for a named zone, `offsetAt` is `ZonedDateTimeFns.offsetNanoseconds` of
    `InstantFns.toZonedDateTimeISO`;
  - for `'UTC'`, the offset is 0;
  - for `'local'`, everything goes through `Date`, whose fold and gap choices match `toZoned`.
- **Memo, not interval cache.** For named zones and `'UTC'`, `offsetAt` and `toZoned` memoize
  exact inputs in a bounded map per `TimeZone`. `'local'` isn't memoized, because the host's zone
  can change while the page is open. That's always correct, and the same values recur across renders: event edges, day
  starts, window edges. There's no span cache:
  - spans proven from two equal offsets can hide a whole DST season;
  - `getTimeZoneTransition` in the polyfill without native Temporal scans thousands of `Intl`
    calls on zones without recent changes.

These replace the hand-written forms:
- `resolveMarkerOccurrences`, now `occurrences`;
- `resolveSnappedInstant`, now `nearest`;
- `NowTimerRunner`'s `offsetAt`;
- 5 copies of `wallClockMs(timestampToMarker(ms)) - ms`, now `offsetAt`;
- 4 copies of `(wallClockMs(m) - instantMs) / 60000`, now `offsetAt(z) / 60000`. The ISO-string
  copies round, and formatting's `timeZoneOffset` keeps its unrounded value, as today.

## Projecting zoned ranges onto plain axes

A plain axis (day grid, list, day-scale timeline, the time grid, custom views'
`Date`s) sees a zoned range as `toPlain` of each edge. A range that crosses a fold can project to
an end at or before its start. New York `01:30 EDT`–`01:00 EST` is 30 real minutes, but projects
to `01:30`–`01:00`. In that case:

- **Rule:** the projected end is the projected start plus the real duration (`01:30`–`02:00`).
- This is today's `buildValidInstanceRange` exception, moved from storage to this one projection
  function.
- Slicing, `computeAlignedDayRange` (which also gets `Math.max(1, …)`), sorting and custom-view
  `Date`s all use the projection, never a raw `toPlain` per edge.

## Comparing across kinds

Each comparison names its domain:

- **Both sides plain:** compare plain. This keeps today's wall-clock containment for plain-axis
  hits against `validRange`, `activeRange` and wall-clock constraints. A 15-minute selection
  inside `02:00`–`03:00` on New York's spring-forward day still passes a wall-clock constraint over
  those wall times.
- **Both sides zoned:** compare zoned.
- **Plain against zoned:** promote the plain side with `plainRangeToZoned`, then compare zoned.
  - The promoted start is the first occurrence of the start, and the promoted end the **last**
    occurrence of the end. So a plain bound covers both readings of an ambiguous time: an
    `activeRange` ending at `01:30` still accepts a hit at the second `01:00`, as today.
  - A plain range that resolution would empty or reverse keeps its wall-clock duration
    (the gap rule), so the promoted range is never inverted.
  - Converting a fold-crossing zoned range to plain instead would misorder it.
- **Resource filtering:**
  - the timeline's plain window is promoted;
  - the resource day grid's per-date filtering uses the projected range **after**
    `nextDayThreshold`, as today. A Tuesday `23:00`–Wednesday `01:00` event with a `09:00`
    threshold earns only Tuesday's column.
- **Constraint subjects** passed to recurrence as a framing range are projected to plain first.
- **Sorting** (`buildSegCompareObj`, shared by every view): keys are the **original instance's**
  range in zoned form, with plain ranges promoted. They're never the segment's sliced or
  day-normalized range, which would tie a list's `09:00` and `10:00` events. That orders all-day
  against timed by real time (in Tokyo, all-day May 1 starts at April 30 15:00Z, before a timed
  `02:00`), and orders a fold by real start (default 6). `sortEventSegs` takes the `TimeZone`.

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

> Describes option 2 of default 3, which is open. See "Open decisions".

A mutation says which kind of change it carries, matching today's two paths
(`addDeltaToRangeEdge`):

```ts
type DateDelta =
  | { kind: 'civil', duration: Duration } // a calendar distance: plain-axis drags, API Durations
  | { kind: 'elapsed', ms: number }       // a real distance: zoned-axis drags, API dates with an exact instant
```

| Delta | Applied to a zoned edge | Applied to a plain edge |
|---|---|---|
| Civil | `toZoned(toPlain(z) + duration)` | `p + duration` |
| Zero, either kind | the event unchanged | the event unchanged |
| Elapsed | `z + ms` | timed: `toZoned(p) + ms`, and the range becomes zoned. All-day: `toPlain(toZoned(p) + ms)`, then start of day (today's instant path) |

- **The kind after an edit follows the edit's input**, as parsing does. A civil delta (a plain-axis
  drag, a wall-clock string, a `Duration`) keeps the event's kind. An elapsed delta (a zoned-axis
  drag, a `Date`, a string with an offset) makes a timed event zoned, so a wall-clock event dragged
  on the time-scale timeline keeps its moment on a later zone change.
- **A zero delta** leaves the event unchanged, kind included. A time-scale timeline drag that only
  changes the resource keeps a wall-clock event wall-clock.

- **Setters** (`setStart`, `setEnd`, `setDates`, `moveStart`, …) apply to the whole `groupId`
  cohort, as today.
  - A setter with an exact destination computes an elapsed delta from the anchor event,
    `destination - toZoned(anchor's start)`, and applies it to every related instance.
  - A destination without an exact instant gives a civil delta. A `granularity` option also
    gives a civil delta in whole units, as today.
- **Callbacks** (`eventDrop`, `eventResize`) keep getting a `Duration`: the civil duration, or
  `createDuration(ms)` for an elapsed delta, as today.
- **Order**, as today:
  1. forced all-day alignment, before the delta;
  2. the deltas;
  3. clearing the end and deriving the default end;
  4. the all-day day starts;
  5. validity.
- **Validity:**
  - a plain range is validated in wall-clock time, and the gap rule applies when its moment is
    derived;
  - a zoned range whose civil result was valid before `toZoned` and invalid after gets the gap
    rule;
  - any other invalid timed range gets the default end (`defaultTimedEventDuration`), as today.
    For example, `moveStart('03:00')` on a `10:00`–`12:00` event gives `13:00`–`12:00`.
  - Exact-edge ranges are validated in real time, as today.
- **All-day to timed onto a zoned hit:**
  - the event is promoted to zoned (`toZoned` of its start) **before** the delta;
  - the delta is then elapsed: the hit's instant minus that start (default 7);
  - with `allDayMaintainDuration`, the end keeps the event's day count as a civil duration, as
    today.

## `setAllDay` and switching kinds

The existing alignment (`computeAlignedDayRange`, `util/date.ts:9`) stays and runs on the
projection:
- with `maintainDuration: true`, the day count is `Math.max(1, floor(projected days))`, so
  Monday `23:30` to Wednesday `01:00` stays one day;
- otherwise the end clears.

Going from all-day to timed:
- the start is the day's start, plain (no exact input was given);
- the default end is derived in the destination kind;
- `setDates` without `allDay` keeps `def.allDay` undefined, which counts as timed, as today.

Step 3 adds tests: cross-lane drags both ways, a drop on a fold's second occurrence (default 7),
and grouped setters.

## Parsing

> Describes option 2 of default 3, which is open. See "Open decisions".

Parsing keeps where each value came from until it's stored:

- **Timed, with an offset, a `Date`, or epoch milliseconds:** zoned directly.
- **Timed, without an offset:** plain, and stored plain. Its moment is derived (see "A plain timed
  value's moment").
- **A range with one exact edge** is zoned. Its wall-clock edge goes through `toZoned` at parse.
- **Validity, as today:**
  - two wall-clock edges are validated in wall-clock time, and the gap rule applies when the
    moment is derived;
  - a pair with an exact edge is validated in real time, and an invalid one discards the explicit
    end for the default end. For example, a wall-clock `02:30` start with an exact `03:00-04:00` end
    on New York's spring-forward day.
- **Default ends** follow today's `addDurationToEdge`:
  - from an exact start, a clock-only duration is added as elapsed time;
  - a duration with calendar units is added civilly (`toPlain`, add, `toZoned`);
  - from a wall-clock start, any duration is added in plain space, and the range stays plain.
- **All-day** (explicit, or inferred from both edges): a timed-looking input (offset, `Date`)
  becomes zoned, then `startOfDay(toPlain(z))`. A date-only input is plain.
- **Constraints** keep open edges (`OpenZonedRange`, `OpenPlainRange`).
- `createMarkerMeta`'s pair (`marker` plus `instantMs`) becomes a tagged parse result in step 3. Its
  `core-types` declaration and rrule's callers change in the same step.

## Recurrence

> Describes option 2 of default 3, which is open. See "Open decisions".

Recurring rules follow the single-event rule: a wall-clock rule is read on the calendar's current
clock, and an exact rule keeps its moments.

- **No stored rule zone.** `SimpleRecurringData.dateEnv` and `EventRRuleData.dateEnv` go away.
  After switching from New York to UTC, a 09:00 rule shows at 09:00.
- **The framing range** is the calendar's plain range, widened back by the duration as today.
  Constraint validation's subject ranges arrive projected (see "Comparing across kinds").
- **`RecurringType.expand`** (protected; rrule implements it) returns tagged starts:
  - plain readings for simple rules and rrules without an offset;
  - zoned moments for rrules with `Z` or an offset, which keeps a fold's second occurrence
    (default 4).
- **Ends** are added as today's `expandRecurring` does, `dateEnv.add(start, duration)` in wall-clock
  time:
  - for a plain start: `start + duration`, and the instance is plain. Simple `01:00`–`04:00`
    business hours on the spring-forward day still end at `04:00`;
  - for a zoned start: `toZoned(toPlain(start) + duration)`. A New York rrule at `05:30Z` on the
    fall-back day with a one-hour duration still ends at `02:30 EST`.
- The **duration** is resolved as today: an explicit `duration` overrides `endTime`, and the
  all-day or timed default otherwise. All-day results are normalized to day starts, as today.
- **rrule** depends only on `@fullcalendar/core`. Its `RecurringType` declaration and its
  implementation change in step 4, through the facade.

## Now

- `nowMs` (zoned) is the only stored "now". `todayRange` is plain, derived by projecting `nowMs`.
- **On the time grid:** the now indicator's position and its snapping are computed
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

### The timeline's builder, with the caller's windows

`buildTimeAxis(windows, slotDuration, timeZone, isVisible)` takes the caller's windows. A window is
a plain anchor (a day start) plus plain offsets from it (`slotMinTime`, `slotMaxTime`), and an
optional zoned clip. The caller decides windowing:

- **The timeline** enumerates window starts through its **normalized** end. With `01:00`–`26:00`
  that includes the final next-day `01:00`–`02:00` window, as today. It caps each window at 24
  hours, clips to the normalized range and filters slot visibility, as `buildTimelineTimeAxis`
  does now (`timeline-time-axis.ts:44`).

For each window the builder:

1. steps the plain grid from the window's start by `slotDuration`;
2. resolves each grid time with `occurrences`, keeping those inside the window;
3. sorts the occurrences by instant;
4. keeps today's leading-boundary rule: a window starting inside a gap gets a slot from its real
   start to the first surviving grid time. New York `slotMinTime: '02:15'` on the spring-forward
   day keeps `03:15`–`04:15`;
5. makes each occurrence a slot ending at the next one's start, or the window's end.

Each slot is `{ row, range: ZonedRange, key }`:
- `row` is the grid offset from the window's anchor (so `02:00` and `26:00` differ), plus the
  occurrence index;
- a leading-boundary slot's `row` is its resolved wall-clock offset, marked as a boundary, so it
  never shares a row with a grid time;
- `key` is built from `row` and the anchor.

### Timeline (step 5)

The timeline lays its windows end to end, so its axis is the builder's slots in order, which is
what it renders today.

- A slot is a `ZonedRange` and a key. `applyExactSlotMeta` goes away: the render-prop date, past
  and future come straight from the zoned start.
- Header text is formatted from the zoned start.
- Day-scale timelines keep a plain axis.
- **`isEnd`** (`TimelineLaneSlicer.ts`): the event's own end equals the sliced end, and the end is
  in a visible slot (`slot.start < end && end <= slot.end`), and the end point's day is visible.
  - The containment check replaces today's `isValidDate(end - 1 ms)`.
  - The day check keeps today's answer when a slot runs into a hidden day. With `22:00`–`26:00`,
    3-hour slots and Wednesday hidden, an event ending Wednesday `00:30` stays `isEnd: false`.

### Time grid: a plain axis, as today

Owner's decision, after the competitive analysis in `dst-time-grid/README.md`: every day has the
same wall-clock rows, as in Schedule-X, Bryntum, Mobiscroll and Google Calendar.
- Rows come from `buildSlatMetas` (1970-01-01), unchanged. `slotHeaderContent`, `slotHeaderClass`
  and the other slot-header hooks keep getting that reference date as `date`, plus `time`.
- Events are placed by the projection above. A one-hour event from a fold's first `01:30` to its
  second draws as `01:30`–`02:30` instead of a sliver, as today.
- An event across a spring-forward gap draws through the gap's rows, an hour taller than its real
  length, as today and as everyone else.
- Hits are plain spans. A drop or selection in the repeated hour means its first occurrence.

## Slicing

- **Zoned axes** (the time-scale timeline): zoned event ranges against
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

> Describes option 2 of default 3, which is open. See "Open decisions".

Stored values don't change when `timeZone` does: zoned ones keep their moment, and plain ones are
read on the new clock. So `rezoneEventStoreDates` goes away. Today the event store's
new identity is what makes views re-slice. Instead, the `TimeZone` becomes an explicit memo input
wherever values are projected, compared or sorted, or a plain timed value's moment is derived:
- `sliceEventStore`;
- `sliceDayTableEvents`, and `useDayTableSegs` including its drag, resize and selection caches;
- `useResourceDayTableSegs` and the resource day table's slicing;
- the five `sortEventSegs` callers (`DayGridRow`, `TimeGridCol`, `ListDay`, `TimelineFg`,
  `useTimelinePrintBands`);
- `ListView`;
- resource filtering and `ResourceTimeGridView`;
- `buildViewContentDateSpan` (`view-config.tsx`).

Two more rules:
- **`createEventRangeReuse`** (`range-reuse.ts`) compares the `TimeZone` before reusing a range.
- **Custom views' `sliceEvents`** reads the `TimeZone` from `props.view`, because
  `ViewContentInfo` carries no `dateEnv`.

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
- the facade's contract is declared in `core-types/src/protected-api.ts` before step 7 changes
  anything;
- rrule's and icalendar's local `markerToUtcDate(m, days)` becomes `new Date(m + days * 86400000)`
  in step 1, keeping the padding.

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

**Plugins land with their types.** `core-types` declarations and the connectors that read them
change in the same step as the type: step 1, step 3, step 4, step 7.

1. **Numbers and the `TimeZone` object.**
   - Markers become `PlainMs`.
   - Today's marker/instant pairs stay, as numbers, so behavior doesn't change.
   - `TimeZone` replaces `DateEnv`'s conversions (`timestampToMarker`, `toDate`,
     `offsetForMarker`), so `PlainDateTimeFns` leaves the bundles.
   - Includes the truthiness audit, the `isHiddenDay` split, and specs at and near `1970-01-01`
     in UTC.
   - `core-types`: `DateMarker` becomes `PlainMs`, and `ZonedInstant.marker` with it.
   - rrule's and icalendar's `markerToUtcDate(m, days)` becomes `new Date(m + days * 86400000)`,
     keeping their one-day padding.
2. **Callers move to the conversions.** The hand-written offset and occurrence code listed under
   "Time zone conversions" goes. No behavior change.
3. **One kind per stored value.**
   - Tagged ranges for instances, spans and constraints, with hits taking their axis's kind.
   - The projection and cross-kind comparison rules; sorting by instance.
   - Typed mutations; group setters; parsing provenance; `setAllDay`; `nowMs` only.
   - `TimeZone` as a memo input; `rezoneEventStoreDates` removed.
   - The gap, zero-delta and zone-change rules, and defaults 6 and 7, land here, each with specs
     and a changelog entry.
   - Custom-view projection.
   - `core-types`: the tagged parse result. rrule's `createMarkerMeta` callers change with it.
4. **Recurrence contract.**
   - Typed `expand`; the rules' stored `dateEnv` removed, so wall-clock rules follow the
     zone-change rule; ends as today.
   - `core-types`: `RecurringType`. rrule changes with it.
   - Default 4 with specs.
5. **The timeline's builder.**
   - `buildTimeAxis` with caller windows replaces `buildTimelineTimeAxis`'s internals.
   - `applyExactSlotMeta` goes; `isEnd` by containment plus the day check.
   - No behavior change.
6. **The two 1 ms comparisons.** The month boundary comes from `CalendarSystem`, with a Hebrew
   leap-year spec.
7. **Independent parts and the plugin facade.**
   - The facade's contract goes into `core-types` first.
   - google-calendar keeps its zoned ISO request bounds.
   - The connectors are checked: rrule, icalendar, google-calendar, format-moment, format-luxon3.
Steps 1 and 2 give back the size and the speed and can ship alone. Steps 3 and 4 carry the behavior
fixes. Steps 5 to 7 are cleanups.

## Size and speed

- **Size:** step 1 should give back most of 4c's +716 B (`fullcalendar`; scheduler +85 B).
  `PlainDateTimeFns` and its validation leave the bundle once `toDate` no longer uses them, which
  is part of step 1. Steps 3 and 5 remove the pair, the fold exception and `applyExactSlotMeta`.
  Steps 3 and 4 add the tags, the projection and the recurrence contract. Each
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
- **`isEnd` and the month boundary (S13):** containment plus the day check; `CalendarSystem`
  boundaries.
- **Union-axis parity and coverage (S14, N5):** the two paths, step 8's specs. Step 8 was later dropped: the time grid keeps its plain axis.
- **Bundle and benchmark claims (S15, N12):** `toDate` moves in step 1; baseline `a181fdc0a`; the
  35 ns figure corrected.
- **Plugins can't take a method-less `DateEnv` (N9):** "The plugin facade".
- **`allDay` inputs with an offset (N14):** "Parsing".
- **Non-ISO details (N13):** "Calendar math".

### Second round

- **Setters apply to the group (S1, N2):** elapsed deltas from the anchor; callback `Duration`s;
  today's order of alignment.
- **Elapsed delta on a plain edge (N2):** `toPlain(toZoned(p) + ms)`, as today's instant path.
- **Default 1 too broad (S2, N2):** limited to civil ranges that resolution breaks. Exact-edge
  validation and the default end stay as today. Default 1 also states the gap shift of ranges that
  stay ordered.
- **Default ends from exact starts (S2):** today's `addDurationToEdge` rule.
- **Recurrence ends and zone (S3, N1):** ends in wall-clock time, as today; the rule's `TimeZone`
  on `recurringDef`; the framing range converted; the `duration` override kept. The owner's
  zone-change decision later removed the stored rule zone and the conversion. That decision is open
  again (default 3).
- **Validation domains (S4, N3):** per check. Plain against plain stays plain. Promotion covers
  both readings of an ambiguous bound and never inverts.
- **Sorting and resource filtering inputs (S6, N3):** sort by the instance's zoned range (default
  6); per-date filtering after `nextDayThreshold`.
- **Time-grid parity (S5):** a separate parity path when no transition is in range.
- **Union-axis details (S7, N5):** boundary rows and their tie-break; whole-view fallback;
  half-open edge lookup.
- **Timeline window through the normalized end (S7) and `isEnd` with hidden days (S8).**
- **`nextTransition` limits; `'local'` not memoized; unrounded formatter offsets (S9).**
- **Memo inputs (N4):** sorting, the drag, resize and selection caches, range reuse, and custom
  views.
- **Plugins with their types; one-day padding; stale step numbers (S10, N6).**
- **All-day drop onto a fold's second occurrence (N2):** default 7.

