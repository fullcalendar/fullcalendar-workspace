# Date model: plain and zoned numbers

Replace the date library's Temporal records with two kinds of millisecond number, plain and zoned.
Every stored value is one kind, with a rule for which. The timeline's time axis is a plain grid
resolved into zoned slots; the time grid keeps its plain wall-clock axis. `DateEnv`'s parts
become independent.

Follows `date-lib-plan.md` (steps 1 to 4c done, see `date-lib-run-log.md`). This plan reverses 4c's
representation: markers became `PlainDateTime` records there, which cost +716 B gzipped in
`fullcalendar` and made the calendar's synchronous work 20 to 60% slower (profile in the run log,
"Where the time goes").

Revised after Sol's and Neon's reviews (2026-12-11), and after Neon's and Astra's reviews of the finished
plans (2026-12-13). "Review changes" at the end lists what they found and where it went.

**Status (2026-12-14): every step is built,** on the branch `t3/component-data-architecture-review`. What was done
differently is in `date-model-run-log.md`. Matching events to their earlier selves and skipping unchanged ones is separate work,
in `data-model-plan.md`. That plan's "How it fits with the date model" lists where the two meet, and the
best order across both.

Every bug and ticket that the plans fix or touch is in `date-and-data-fixes.md`.

The research behind the decisions, with examples and the options not chosen, is in `decisions/`
(documents 2, 3 and 4).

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

## Decided with the owner (2026-12-13)

- **An event keeps its moment when the calendar's zone changes** (formerly default 3), until its own
  `start`, `end` or `allDay` input changes. So every timed event is stored as a moment. It isn't
  breaking: it's what users asked for in #5273, #7635 and #7704, and what v6.1.6 and v6.1.17 already do
  right after a zone change. See "Remembering the zone".
  - **Fetched events are always read in the zone the fetch asked for.** Only events given directly (an
    array, or `addEvent`) remember a zone.
  - **An event that can't be matched to its earlier self** is read in the current zone. An app avoids
    that by giving an `id`.
- **Each rrule runs on the clock its `dtstart` names** (formerly default 4): UTC, a named zone, a fixed
  offset, or the calendar's. An exact occurrence stays exact. The goal is to do what RFC 5545 says. The
  details are in `rrule-ical-time-zones.md`.
  - **An offset in an rrule object** runs on the offset's own clock. In an rrule string it stays invalid,
    as in the standard, with a clearer error.
  - **A `Date` in an rrule** stays a clock reading in its UTC fields, as rrule.js defines it. The plugin
    is a connector that hands the rule to that library.
  - **rrule.js stays** for this v7 minor release.
- **iCalendar feeds respect `TZID`.** It's step 8.
- **Events sort by when they really happen** (formerly default 6). In a fold, `01:30 EDT` comes before
  `01:00 EST`, which starts 30 minutes later. Today the clock readings decide.
- **An all-day event dropped on a fold's second occurrence lands there** (formerly default 7). Only the
  time-scale timeline has such a slot. Today the drop is a civil delta and lands in the first occurrence.

- **An end is a moment worked out from the start's moment,** and the calendar's zone only decides how both
  are shown. See "Ends".

**Left for v8,** each with a ticket in fullcalendar-architecture's `planning/features/`:
- `require-event-time-zone.md`: timed events that don't name a zone;
- `stricter-rrule-input.md`: offsets and `Date`s in an rrule object;
- `replace-rrule-js.md`.

**Wording.** Every event displays in the calendar's `timeZone`. "Wall-clock input" below means a
date given without an offset (`'2026-03-08T02:15:00'`): it names a time on the calendar's clock,
not a moment. "Exact input" means a string with `Z` or an offset, a `Date`, or epoch milliseconds:
it names a moment, which the calendar then shows on its clock.

## The numbered defaults

The reviews found places where storing one kind changes behavior that today's pair hides. Each got a
numbered default, which "Review changes" still refers to. All are decided, above:

| Default | Now |
|---|---|
| 1 | The gap rule |
| 2 | A mutation that changes no time keeps the exact moment |
| 3 | A zone change keeps the moment |
| 4 | Each rrule on its own clock, exact occurrences kept exact |
| 5 | Dropped: the time grid keeps its plain axis |
| 6 | Sort by real start |
| 7 | An all-day event lands on the slot it's dropped on |

## Open decisions

None.

## Remembering the zone

**Replaced on December 14 by the `eventTimeZone` option** (the end of `date-model-run-log.md`). This is what was built
first.

Today the store keeps the moment on a zone change, but any later reparse reads every wall-clock event
again in the new zone, and giving `events` again with one change reparses the whole source
(`replaceSourceEvents`). On 7.1.5: switch New York to Los Angeles, change another event's title, switch
back, and a 9:00 event shows at 12:00.

**The rule:** each event given directly remembers its raw dates, and the `TimeZone` they were read in. Given
again with equal dates, it's read in that zone. Otherwise it's read in the current one.

```ts
function chooseZone(prev: EventEntry | undefined, datesKey: string, currentZone: TimeZone) {
  return prev && prev.datesKey === datesKey
    ? prev.readIn      // the dates didn't change, so neither does the moment
    : currentZone      // new dates are read in the zone the user sees now
}
```

- **`datesKey` is the raw dates as text:** `JSON.stringify` of `start` (or `date`, its alias), `end` and
  `allDay`, plus a rule's own inputs. It's made when an event is parsed, so skipped events cost nothing.
  - It has to be a copy by value. `start: [2026, 5, 10, 9]`, a `Date` or an rrule object can be edited in
    place, and `rawCopy` then holds the same edited object. The stricter rule for named options can't tell
    either: it would call an unchanged one edited, and move the event.
  - A rule's inputs are the simple rule's fields, and the ones a plugin names on its `RecurringType`
    (`rrule`, `exrule`, `exdate`).
- It compares raw inputs. An earlier version compared the resulting moments, which could misfire after a
  drag.
- **The chosen zone also picks an all-day event's day** when its input is exact (`allDay: true` with
  `'2026-06-10T02:00:00Z'`). Otherwise the day could change when the app changes another field.
- **`prev` is `data-model-plan.md`'s `Entry`,** which this adds `datesKey` and `readIn` to.
- **A known weak spot:** two events with the same text can show different times, if one was added after
  the zone changed. After a page reload they agree again.

**Which comes first.** The best order is this plan's steps 1 and 2, then the matching function
(`data-model-plan.md`, step 3), then step 3 here:
- if step 3 here comes first, it has to add `datesKey` and `readIn` to the store itself, and the
  matching function then takes them over;
- if the matching function comes before step 3, its saved parse results still hold readings in the old
  zone, so `rezoneEventStoreDates` has to run on them too, until step 3 removes it.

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
| Spans from hits on a plain axis (day grid, time grid) | `DateSpan` from `TimeGridCols`, `DayGridLayout` |
| Wall-clock constraint ranges with fixed dates (open edges allowed) | `constraint.ts` instances, `allowOpenRange` |
| The view's ranges | `DateProfile`: `currentRange`, `activeRange`, `renderRange`, `validRange`, `currentDate` |
| Fetch ranges | event and resource sources' `fetchRange`, `range` |
| Days, day series, day-table cells, header dates | `day-table/*`, `DayGridCell`, header tiers, `ListDay` |
| Today | `todayRange` |
| Wall-clock templates: a rule's inputs, not its occurrences | business hours and simple recurrence (`startRecur`, `endRecur`, `startTime`, `endTime`) |
| The time grid's row times | `buildSlatMetas` (1970-01-01) |

**Zoned** when the value means one real moment:

| Value | Where it's stored today |
|---|---|
| Every timed event instance, recurring occurrences included (also a business-hours or recurring constraint's) | `EventInstance.range`, plus `instantStartMs`/`instantEndMs` for exact input |
| Spans from hits on a zoned axis (time-scale timeline) | `DateSpan` plus `instantStartMs`/`instantEndMs` |
| Timed constraint ranges with an offset (open edges allowed) | `constraint.ts` instances, `allowOpenRange` |
| Now | `nowDate` plus `nowMs` |
| Time-axis slots | `TimelineTimeSlot` (`date`, `startMs`, `endMs`) |

**An event's kind is its `allDay`.** Instances need no tag:

```ts
type EventDates =
  | { allDay: true, start: PlainMs, end: PlainMs }
  | { allDay: false, start: ZonedMs, end: ZonedMs }
```

`allDay` is on the def and the range on the instance, so one function reads both and returns this type,
and code that needs an event's dates goes through it. Changing `allDay` always changes both records
together, **for every occurrence of the def** ("`setAllDay` and switching kinds").

**A hit's kind is its axis's kind.** A click or drag on the time grid's wall-clock axis yields a
plain span, because two rows can resolve to the same instant (`02:30` and `03:30` on a
spring-forward day). **A selection made with `select()` has no axis,** so its input decides, as for a
constraint: `select('2026-11-01T01:15-05:00', …)` stays in the second hour, in any view. The plain span
derives a moment only where one is needed, such as the
`select` callback's `Date`s.

**Spans and constraints carry a tag,** because a timed one can be either kind:

```ts
type DateValueRange =
  | { kind: 'plain', range: PlainRange }
  | { kind: 'zoned', range: ZonedRange }
```

`allDay: true` implies `'plain'`. A timed span's kind is its axis's. A timed constraint's kind is its
input's: wall-clock is `'plain'`, exact is `'zoned'`, and one exact edge makes it `'zoned'`, its
wall-clock edge resolved with `toZoned` at parse.

Constraints go through the event parser, so the parser returns tagged ranges. The event path then
resolves a plain timed range and drops the tag, and the constraint path keeps it.

**An object constraint gets a type of its own.** Today it's an `EventStore` (`constraint.ts`, and the
resource constraints in `resource/validation.ts`), whose timed instances are zoned and have no tag. It
becomes a list of the parser's output: each def, with its tagged, possibly open range.
- The def stays because resource constraints read its `resourceIds`.
- A def with a recurring rule has no range. It's expanded when checked, like business hours, so it's zoned.

**Derived, never stored:**

- a plain timed span's moment: each edge through `toZoned`, then the gap rule;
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
- **Memo, not interval cache.** For named zones, `offsetAt` and `toZoned` memoize
  exact inputs in a bounded map per `TimeZone`. `'local'` isn't memoized, because the host's zone
  can change while the page is open. That's always correct, and the same values recur across renders: event
  edges, day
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
- Slicing, `computeAlignedDayRange` (which also gets `Math.max(1, …)`), the "+more" popover's range
  and custom-view `Date`s all use the projection, never a raw `toPlain` per edge. Sorting doesn't: it
  uses the real start ("Comparing across kinds").

## Comparing across kinds

Each comparison names its domain:

- **`validRange`, `activeRange` and resource filtering's window:** compare plain. These ranges are always
  plain, and a zoned event or hit is projected, as today's markers are. So an `activeRange` ending at `01:30`
  accepts a hit at the second `01:00`. A `validRange` ending on a day excludes that whole day, also where
  midnight happens twice (Havana, November 1, 2026).
  - The resource day grid's per-date filtering uses the projected range **after** `nextDayThreshold`, as
    today. A Tuesday `23:00`–Wednesday `01:00` event with a `09:00` threshold earns only Tuesday's column.
- **Anything else, both sides plain:** compare plain. A 15-minute selection inside `02:00`–`03:00` on New
  York's spring-forward day still passes a fixed wall-clock constraint over those times.
- **Anything else, one side zoned:** resolve the plain side with `toZoned` on both edges and the gap rule,
  then compare zoned. As today, a `01:00`–`01:30` selection is 30 minutes in the first hour, and so is a
  wall-clock constraint with those times.
- **`constraint: 'businessHours'`**, a constraint naming a `groupId` and one written as a recurring rule
  compare with event instances, which are zoned, so a plain hit is resolved. On a spring-forward day, a
  constraint over the skipped hour
  then also accepts the hour after it, because both are the same real time.
- **Constraint subjects** passed to recurrence as a framing range are projected to plain first.
- **Sorting** (`buildSegCompareObj`, shared by every view): keys are the **original instance's**
  range in zoned form, with all-day ones through `toZoned`. They're never the segment's sliced or
  day-normalized range, which would tie a list's `09:00` and `10:00` events. That orders all-day
  against timed by real time (in Tokyo, all-day May 1 starts at April 30 15:00Z, before a timed
  `02:00`), and orders a fold by real start. `sortEventSegs` takes the `TimeZone`.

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

A mutation says which kind of change it carries, matching today's two paths
(`addDeltaToRangeEdge`):

```ts
type DateDelta =
  | { kind: 'civil', duration: Duration } // a calendar distance: plain-axis drags, API Durations
  | { kind: 'elapsed', ms: number }       // a real distance: zoned-axis drags, API dates with an exact instant
```

For an event whose `allDay` stays the same:

| Delta | A timed event's edge (zoned) | An all-day event's edge (plain) |
|---|---|---|
| Civil | `toZoned(toPlain(z) + duration)` | `p + duration` |
| Elapsed | `z + ms` | `toPlain(toZoned(p) + ms)`, then start of day (today's instant path) |
| Zero, either kind | the event unchanged | the event unchanged |

When `allDay` changes, so does the kind of the range:

| | Civil delta | Elapsed delta |
|---|---|---|
| Timed to all-day | `computeAlignedDayRange` of the projection, then add | doesn't happen: the delta is always civil |
| All-day to timed | add to the plain value, then `toZoned` and the gap rule | `toZoned` first, then add |

- **The stored kind never depends on the edit,** only on `allDay`. `applyMutationToEventInstance` gets only
  the changed def today, so it needs the old `allDay` too: that says which kind it's starting from.
- **A zero delta** leaves the event's exact moment alone, for example in a time-scale timeline drag that
  only changes the resource.
- **An edit doesn't change the raw dates the event remembers.** Those are the app's. When the app gives
  equal input again and something else in `events` changed, the edit is undone, as in 7.1.5
  (`data-model-plan.md`, "Unsaved edits").

- **Setters** (`setStart`, `setEnd`, `setDates`, `moveStart`, …) apply to the whole `groupId`
  cohort, as today.
  - A setter with an exact destination computes an elapsed delta from **the same edge** of the anchor event:
    `setStart` from its start, `setEnd` from its end (through `toZoned` if the anchor is all-day). It applies
    that delta to every related instance.
  - `setDates` moves the whole event only if both edges have the same delta, civil and elapsed, as today.
  - `setDates` with `allDay: true` always gives civil deltas, also for an exact destination. They're
    measured from the anchor's aligned day range, as today.
  - A destination without an exact instant is a reading on the calendar's current clock, and gives a
    civil delta. A `granularity` option also gives a civil delta in whole units, as today.
- **Callbacks** (`eventDrop`, `eventResize`) keep getting a `Duration`: the civil duration, or
  `createDuration(ms)` for an elapsed delta, as today.
- **Order**, as today:
  1. forced all-day alignment, before the delta;
  2. the deltas;
  3. clearing the end and deriving the default end;
  4. the all-day day starts;
  5. validity.
- **Validity** of a timed result:
  - if both edges are readings, they're in order, and one is in a gap, it gets the gap rule;
  - any other invalid range gets the default end (`defaultTimedEventDuration`), as today.
    For example, `moveStart('03:00')` on a `10:00`–`12:00` event gives `13:00`–`12:00`. Neither is
    `setEnd('…T01:45')` on an event that starts at
    a fold's second `01:30`: `01:45` means the first one, which is earlier;
  - elapsed results are validated in real time, as today.
- **An all-day event onto a zoned hit:** the event is promoted to zoned (`toZoned` of its start) **before**
  the delta, which is elapsed.
  - From an all-day lane or another calendar, the delta is the hit's instant minus that start, so a drop on a
    fold's second occurrence lands there. With `allDayMaintainDuration`, the end keeps the event's day count
    as a civil duration, as today.
  - Within a time-scale timeline, both hits are timed, though the event is all-day. The delta is the distance
    between the hits, so it doesn't matter where the event was grabbed. The event becomes timed only if the
    delta isn't whole days, and keeps its end, as today.
- **External elements:** the new event's kind is separate from the drop's. With a `startTime`, dropped on a
  day, it's a timed event at that time, with a timed default end. Today it's an all-day event with a time (#6598).
  The `drop` callback still reports the day.
  - With only a `duration`, it stays all-day. A duration shorter than a day counts as one day. Today the event
    ends at 2 AM (#5755).

## `setAllDay` and switching kinds

The existing alignment (`computeAlignedDayRange`, `util/date.ts:9`) stays and runs on the
projection:
- with `maintainDuration: true`, the day count is `Math.max(1, floor(projected days))`, so
  Monday `23:30` to Wednesday `01:00` stays one day;
- otherwise the end clears.

Going from all-day to timed:
- the start is the day's start on the calendar's current clock, through `toZoned`;
- with `maintainDuration: true`, so is the end. A two-day event then runs from midnight to midnight, two
  days later, as today;
- otherwise the default end is added to the start ("Ends");
- `setDates` without `allDay` keeps `def.allDay` undefined, which counts as timed, as today.

**A recurring event's occurrences share a def, so they change kind together.** Today only the edited one is
converted, and the others keep their times under `allDay: true`. With numbers that would be worse: the others'
moments would be read as days.
- The other occurrences are converted without the delta: timed ones by the alignment above, all-day ones to
  their day's start.
- Expansion follows the changed def. After a navigation, a `09:00`–`12:00` rule that became all-day gives
  whole days. Today it gives midnight to 3 AM.

Step 3 adds tests: cross-lane drags both ways, a drop on a fold's second occurrence, grouped setters, and
`setAllDay` on one of two visible occurrences.

## Parsing

Parsing keeps where each value came from until the range is validated. Then a timed event is stored
zoned and an all-day one plain:

- **Timed, with an offset, a `Date`, or epoch milliseconds:** zoned directly.
- **Timed, without an offset:** read with `toZoned` in the zone "Remembering the zone" picks, or the
  fetch's zone.
- **Validity, as today:**
  - two wall-clock edges are validated in wall-clock time, then resolved. If an edge in a gap empties or
    reverses the range, the gap rule applies;
  - a pair with an exact edge is validated in real time, and an invalid one discards the explicit
    end for the default end. For example, a wall-clock `02:30` start with an exact `03:00-04:00` end
    on New York's spring-forward day becomes `03:30`–`04:30`.
- **Default ends** are added to the resolved start ("Ends"). So one in a gap can't be empty: `02:15` with the
  default hour is `03:15`–`04:15`.
- **All-day** (explicit, or inferred from both edges): a timed-looking input (offset, `Date`)
  becomes zoned, then `startOfDay(toPlain(z))` in the zone "Remembering the zone" picks. A date-only input
  is plain.
- **Constraints** keep their tag and open edges (`OpenZonedRange`, `OpenPlainRange`).
- `createMarkerMeta`'s pair (`marker` plus `instantMs`) becomes a tagged parse result in step 3. Its
  `core-types` declaration and rrule's callers change in the same step.

## Ends

One rule for every timed event, single or recurring. Resolve the start to a moment first. Then:

- **An end given as a duration** (`duration`, or a default duration) is added to that moment. Hours, minutes
  and seconds are real time. Days, weeks and months are calendar units, added first, on the event's own
  clock: the zone it was read in, or the one its rule names. That's RFC 5545's rule (3.3.6).
  - An edit that needs a default end (`setEnd(null)`, for example) uses the calendar's current clock, like the
    rest of an edit.
- **An end given as a time** (`end`, or a simple rule's `endTime`) is resolved to a moment by itself.
  - **`endTime` stays a clock time for every occurrence** (decided 2026-12-13). A simple rule may have no
    first occurrence to take a length from, `duration` already says "for 8 hours", and 7.1.5 does this.
- **A recurring iCalendar event's `DTEND`** is the first occurrence's end only. Every occurrence gets the first
  one's real length, as a duration in milliseconds, because RFC 5545 says so (decided 2026-12-13). See
  `rrule-ical-time-zones.md`.

One function does it, from a start, a duration and a clock. Parsing, recurrence, mutations, external drops and
the iCalendar connector share it, through the facade. It replaces `addDurationToEdge` and
`computeDefaultEventEnd`.

So with `duration: '08:00'`, an event from 10 PM ends at 5 AM on the night New York repeats an hour, and at
7 AM on the night it skips one. With `endTime: '30:00'` it ends at 6 AM on both. `duration: { days: 1 }` ends
at the same time the next day. In a feed, a nightly event whose first `DTEND` is 6 AM, 8 hours after its start,
ends at 5 AM and 7 AM on those nights, like `duration: '08:00'`.

**What this changes from 7.1.5,** only for events that span a clock change: a recurring event's `duration`,
and the default duration of an event whose start has no offset. 7.1.5 adds both to the clock reading, so 10
PM plus 8 hours is 6 AM, 9 hours later. A `Z` rule's event even changes its length with the calendar's zone:
9 hours in New York, 8 in UTC (run on 7.1.5). Exact single events already do it right (`addDurationToEdge`),
except with a duration that mixes days and hours. Recurring events in iCalendar feeds change the same way.

## Recurrence

Recurring rules follow the single-event rule: a wall-clock rule keeps the clock it was first read on,
and an exact rule keeps its moments. What each form of rrule means is in `rrule-ical-time-zones.md`.

```ts
type RecurringStart =
  | { kind: 'plain', start: PlainMs }   // "9:30" on the rule's remembered clock
  | { kind: 'zoned', start: ZonedMs }   // "13:30 UTC"

interface RecurringDef {
  readIn: TimeZone // the zone it was given in, as for a single event
  clock: TimeZone  // the one it runs on: what dtstart names, or else readIn
  // … typeId, typeData, duration
}

expand: (typeData, framingRange, clock) => RecurringStart[] // framingRange is on that clock
```

- **A wall-clock rule remembers a `TimeZone`,** as `SimpleRecurringData.dateEnv` and
  `EventRRuleData.dateEnv` do today. Core keeps it on the recurring def instead, by the same rule as a
  single event: the rule's raw inputs (`rrule`, `exdate`, `daysOfWeek`, `startTime` and the rest) play
  the part of `start` and `end`. Both plugins' `dateEnv` fields go away.
- **`expand` returns tagged starts.** Plain ones come from simple rules, and from rrules with no zone or
  with `Date`s. Core resolves them with the remembered zone. Zoned ones come from rrules with `Z`,
  `TZID`/`tzid` or an offset, which keeps a fold's second occurrence.
- **`expand` gets the rule's clock, not the calendar's zone.** A floating rule with an exact `UNTIL` or
  `EXDATE` needs it, to compare its readings with those moments. The calendar's zone would be wrong after
  a zone change.
- **The framing range** is the calendar's plain range converted to the rule's clock, when that differs from
  the calendar's. Then it's widened back by the event's length on that clock (`endTime - startTime` for an
  `endTime`), **plus a day on each side.** The day covers clock changes, which can make an event longer than
  its duration reads.
  - Core drops the occurrences that don't touch the view, so `getEvents()` doesn't grow. (Built for rrules too,
    whose extra ones stayed in the store before. See the run log.)
  - The conversion comes first, because a day isn't enough alone: Kiritimati and Pago Pago are 25 hours apart.
  - **A plain all-day rule skips the conversion.** Its occurrences are days, the same in every zone.
  - Constraint validation's subject ranges arrive projected (see "Comparing across kinds").
- **A zone change expands again, right away.** The visible range then covers other moments. On 7.1.5 and this
  branch, take one day, Monday, in New York, with a rule for Tuesdays at `01:00`. After a switch to Los
  Angeles that's Monday at 10 PM, but it only shows after navigating.
  - An occurrence that's already in the store stays as it is, unsaved edits included. Names
    (`data-model-plan.md`, step 2) tell which those are.
- **An all-day occurrence with a plain start stays on that day, whatever the zones.** Today it can move.
  On 7.1.5, take an all-day event with `daysOfWeek: [1]` in New York, switch to Los Angeles, then go
  forward and back: it shows on **Sundays**, because Monday's midnight in New York is still Sunday in Los
  Angeles. An all-day rrule does the same. An all-day rule with an exact start takes the day in the
  zone it was given in (`readIn`), as a single event does.
- **Ends** follow "Ends" above. The rule's clock matters only for days and longer, and for `endTime`.
  - Today the simple rule's parser turns `endTime` into a duration (`endTime - startTime`). It has to say
    which one it was given instead. As before, an explicit `duration` wins. `hasEnd` is then true for either
    one. Today it's read from the duration, so `event.end` would become null.
  - A simple `01:00`–`04:00` rule on the spring-forward day still ends at `04:00`. The gap rule applies to
    `startTime` and `endTime`, as to a single event's two wall-clock edges.
- **Business hours** keep today's behavior, which differs by where they're set. Checked on this branch,
  with 9–17 hours and a switch from New York to Los Angeles:
  - the calendar's `businessHours` stay at 9–17, because they're parsed again;
  - a resource's `businessHours` move to 6–14, because they're parsed once, with the resource.

  Which is right isn't decided. `require-event-time-zone.md` (v8) asks it. Step 4 adds a spec for both.
- With neither `duration` nor `endTime`, the all-day or timed default applies, as today. All-day results are
  normalized to day starts, as today.
- **rrule** depends only on `@fullcalendar/core`. Its `RecurringType` declaration and its
  implementation change in step 4, through the facade.

## Now

- **The runner stores only the raw now** (zoned). It derives the rest from it: the snapped moment, the
  snapped reading and `todayRange` (both plain).
- **On the time grid:** the now indicator's position is the snapped reading: raw now, then `toPlain`, then
  the snap rule, as today.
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

Each slot is a `ZonedRange`, and its start is its key: no two slots share a moment.

### Timeline (step 5)

The timeline lays its windows end to end, so its axis is the builder's slots in order, which is
what it renders today.

- `applyExactSlotMeta` goes away: the render-prop date, past
  and future come straight from the zoned start.
- Header text is formatted from the zoned start.
- Day-scale timelines keep a plain axis.
- **`isEnd`** (`TimelineLaneSlicer.ts`): the event's own end equals the sliced end, and the end is
  in a visible slot (`slot.start < end && end <= slot.end`), and the end point's day is visible.
  - The containment check replaces today's `isValidDate(end - 1 ms)`.
  - The day check keeps today's answer when a slot runs into a hidden day. With `22:00`–`26:00`,
    3-hour slots and Wednesday hidden, an event ending Wednesday `00:30` stays `isEnd: false`.
  - An end exactly at a day's start belongs to the day before. One ending at midnight, as a hidden
    Wednesday begins, stays `isEnd: true`.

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

Stored values don't change when `timeZone` does: a timed event keeps its moment and shows on the new
clock, and an all-day one keeps its day. So `rezoneEventStoreDates` goes away. Today the event store's
new identity is what makes views re-slice, and what fires `eventsSet`. That callback has to fire on a zone
change too, once, because an app may copy `startStr` from it. Recurring events are expanded again
("Recurrence"). For the rest, the `TimeZone` becomes an explicit memo input
wherever values are projected, compared or sorted, or a plain span's moment is derived:
- `sliceEventStore`;
- `sliceDayTableEvents`, and `useDayTableSegs` including its drag, resize and selection caches;
- `useResourceDayTableSegs` and the resource day table's slicing;
- the five `sortEventSegs` callers (`DayGridRow`, `TimeGridCol`, `ListDay`, `TimelineFg`,
  `useTimelinePrintBands`);
- `ListView`;
- resource filtering, memoized in `ResourceDayGridView`, `ResourceTimelineView` and `ResourceTimeGridView`;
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
- `weekDow`;
- from step 4, the function that adds a duration ("Ends"), and a method that gives the `TimeZone` for any
  zone id or offset, which rrule and icalendar need
  for `TZID`s.

The context value stays one object. It holds the parts, plus that facade as thin methods
delegating to the parts. Rules for it:
- `timeZone` stays the id string;
- the `TimeZone` object gets another field name;
- the facade's contract is declared in `core-types/src/protected-api.ts` before step 7 changes
  anything. The `TimeZone` method is declared there in step 4;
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
- **Docs owed:** see "Changelog and docs".

## Steps

Each step:
- is verified with the full suites in both runtimes and the DOM snapshots, plus the
  `datelib` unit suites (non-ISO calendars included);
- is sized (gzipped `fullcalendar` and scheduler);
- is benchmarked against `a181fdc0a` (before 4c) and the previous step, in UTC, `'local'` and a
  named zone;
- is reviewed, and logged in `date-model-run-log.md`.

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
   - Every timed instance zoned, every all-day one plain. Tagged ranges for spans and constraints, with
     hits taking their axis's kind.
   - The zone each directly given event was read in ("Remembering the zone").
   - The projection and cross-kind comparison rules; sorting by instance.
   - Typed mutations; group setters; parsing; `setAllDay`; only the raw now stored.
   - The object constraint's own type.
   - Code that's easy to miss:
     - `fabricateEventRange` (`date-span.ts`) puts a selection's plain range in a timed instance. The
       instance is resolved, and the range that's drawn keeps the span's tag, so a selection in a skipped
       hour still draws where it was dragged;
     - `getEventRangeMeta` (`event-display-info.ts`): `isToday` uses the projection, and `isPast` and
       `isFuture` use the real now;
     - `MoreLinkContainer.tsx`, `coord-range.ts` and `MorePopover.tsx`: the earliest start and latest end of
       segments of both kinds;
     - containment across kinds in `HitDragging.ts` (`activeRange`) and `validation.ts` (`validRange`);
     - `select()` and `formatIso()` in `CalendarApiImpl.ts`. `formatIso(event.start)` loses a fold's second
       hour today;
     - `eventsSet` on a zone change (`core-plugin.ts`);
     - `computeEventForDateSpan` (`ExternalElementDragging.ts`).
   - Recurring rules still return plain readings on the calendar's clock here, and `expandRecurring` resolves
     them with `toZoned`. Step 4 replaces that line.
   - The zone change expands recurring events again.
   - `TimeZone` as a memo input; `rezoneEventStoreDates` removed.
   - The gap, zero-delta and zone-change rules, sorting by real start, and the all-day drop land here,
     each with specs and a changelog entry.
   - Custom-view projection.
   - `core-types`: the tagged parse result. rrule's `createMarkerMeta` callers change with it.
4. **Recurrence contract.**
   - Typed `expand`; the remembered zone moves from the plugins to core's recurring def; the framing
     range on the rule's clock; all-day occurrences stay on their day.
   - `core-types`: `RecurringType`, and the facade's two methods. rrule changes with them.
   - The parse result keeps the offset that was written. `21:00-04:00` and `01:00Z` are the same moment, but
     different clocks for a rule.
   - rrule's part of `rrule-ical-time-zones.md`, with a failing spec per issue first.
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
8. **iCalendar's time zones.** iCalendar's part of `rrule-ical-time-zones.md`. Any time after step 4.

Steps 1 and 2 give back the size and the speed and don't need the later steps. But nothing on this branch can
ship before `data-model-plan.md`'s steps 3 and 4, which fix its missed nested edits. Steps 3, 4 and 8 carry
the behavior
fixes. Steps 5 to 7 are cleanups. Reading several `EXDATE`s on one line, which throws today, can be fixed
on its own at any time.

## Changelog and docs

Drafts. Each entry goes into `standard/CHANGELOG.md` (the premium one only points to it) in the commit that
builds it. The docs changes are in fullcalendar-evals' `queues/docs-changes.md`, under "Dates,
time zones and recurrence", and go live on release day.

Step 3:

```md
- FIX: After a `timeZone` change, changing one event in the `events` array moved others. An event whose time has no zone or offset (`2026-06-10T09:00:00`) is read in the calendar's time zone when you first give it, and now stays at that moment until you change its `start`, `end` or `allDay`
- FIX: An event that starts in the hour skipped by daylight saving was drawn at that nonexistent time. It's now drawn at the time its text says, an hour later
- FIX: Resource TimeGrid: moving an event to another resource during the hour repeated by daylight saving changed its time
- FIX: In the hour repeated by daylight saving, events were ordered by their clock times instead of by when they happen
- FIX: An all-day event dragged from another calendar to a timeline, onto the second of two repeated hours, landed on the first
- FIX: Calling `setAllDay` on one occurrence of a recurring event left the others with times, and gave part of a day after navigating
- FIX: An external element with a `startTime`, dropped on a day, made an all-day event with a time. It now makes a timed event (#6598)
- FIX: An external element with a `duration` shorter than a day, dropped on a day, made an all-day event that ended partway through it. It now lasts the whole day (#5755)
- FIX: `formatIso` gave the wrong offset for a time in the second of two repeated hours
- FIX: An event with no `end` lasted an hour too long or too short if daylight saving changed during its default duration
```

Step 4:

```md
- FIX: After a `timeZone` change, navigating could move all-day recurring events to another day
- FIX: After a `timeZone` change, a recurring event that belongs in the view in the new time zone could be missing
- FIX: A recurring event with a `duration` lasted an hour too long or too short if daylight saving changed during it. An `endTime` still names a time on the clock
```

Step 4 for rrule, and step 8 for iCalendar: the drafts are in `rrule-ical-time-zones.md`.

## Size and speed

- **Size:** step 1 should give back most of 4c's +716 B (`fullcalendar`; scheduler +85 B).
  `PlainDateTimeFns` and its validation leave the bundle once `toDate` no longer uses them, which
  is part of step 1. Steps 3 and 5 remove the pair, the fold exception and `applyExactSlotMeta`.
  Steps 3 and 4 add the projection, the tags on spans and constraints, and the recurrence contract. Each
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
- **Up-front resolution broke gap validation and default ends (S2):** "Parsing" validates before it
  resolves; default 1.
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
- **Union-axis parity and coverage (S14, N5):** the two paths, and specs in a step of their own. That
  step was later dropped: the time grid keeps its plain axis.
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
  zone-change decision briefly removed the stored rule zone and the conversion. With the moment kept
  (default 3), both are back.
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

### Third round: the finished plans (Neon, 2026-12-13)

All 13 findings were checked against the code and accepted. The numbers are Neon's:

- **Promotion stretched selections in a fold (1):** only bounds used the last occurrence of their end (the next round
  dropped that too).
- **Recurring ends moved with the calendar's zone, and `expand` got the wrong zone (2, 4):** `expand` uses the
  rule's clock, which is on the recurring def. Ends were then simplified with the owner: a duration is added
  to the start's moment ("Ends").
- **A default end could be empty in a gap (3):** the same rule covers it.
- **Switching `allDay` with a delta (5):** a table of its own under "Mutations".
- **Constraints written as a recurring rule (6):** the text said both plain and zoned. They're zoned, like
  business hours, and fixed-date ones get a type of their own.
- **`isEnd` at midnight before a hidden day (7).**
- **`date`, in-place edits and exact all-day input in `chooseZone` (11).**
- **Code missing from step 3 (12):** listed in the step.
- **Smaller ones (13):** sorting isn't projected; the facade's `TimeZone` method; padding after converting;
  the raw now.
- **Saved results, `EventApi` objects and `reconcileList` (8, 9, 10):** in `data-model-plan.md`.

### Fourth round: the finished plans (Astra, and part of a Sol review, 2026-12-13)

Astra's findings were checked against the code and accepted. Sol was stopped after five, and four of them were
Astra's too. The numbers are Astra's:

- **A def's occurrences change kind together (2):** "`setAllDay` and switching kinds".
- **A zone change expands recurring events again (3).**
- **The raw dates are remembered by value (4):** `datesKey`.
- **iCalendar's ends (5):** in `rrule-ical-time-zones.md`.
- **Default ends in an edit (6):** they use the calendar's current clock. Astra proposed keeping the event's
  clock on its def. It only matters for a default duration in days, after a zone change, across a clock
  change, so it isn't worth storing.
- **The framing range (7, 8):** a day on each side, and no conversion for all-day rules.
- **`setEnd` measured from the start (9).**
- **Constraints keep their def (10).**
- **Bounds (11), and Sol's finding about constraints in a fold:** the "last occurrence" rule is gone. Comparing
  with `validRange` and `activeRange` projects the event, as today, and constraints resolve with `toZoned`.
- **External drops (13), `eventsSet` (14), drags within a timeline (15), `select()` (16), the gap rule only
  in gaps (18).** For 15, today's end is kept instead of following `allDayMaintainDuration`.
- **Order of steps:** an interim line in step 3 for recurrence, `hasEnd`, and the written offset.
- **Simplifications:** slots without rows, and one function that adds a duration.
- **The live `EventApi`, removals and the edit flag (1, 12, 19):** in `data-model-plan.md`.
