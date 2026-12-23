# The time axes, in slot units (2026-12-23)

Status: a proposal, for review. Nothing here is built. It is phase 2 of
[refactor-phasing.md](refactor-phasing.md).

Scope: how Timeline and TimeGrid turn options into slots, where a date falls on them, which date a
position means, what the snaps are, and how header cells span slots. Also two date-side leftovers:
a view with no valid date (#7930), and MultiMonth's month profiles. "Today" means 7.1.5.

Paths starting `timeline/` are under `premium/packages/preact-scheduler/src/`. Paths starting
`timegrid/`, `date-profile/`, `store/` and `multimonth/` are under `standard/packages/preact/src/`.

## Summary

Each axis answers five questions: which slots exist, where a date falls, which date a position means,
what the snaps are, and how header cells span slots. Today the answers are spread out, and they
disagree with each other.

- **Timeline** has two ways of placing a date. A timed axis searches its slots. A day axis (slots of a
  day or longer) doesn't look at its slots at all: it counts snaps in a lookup table. Slots, snaps and
  hits each decide for themselves what is hidden, by looking only at the first day of a slot or snap.
- **TimeGrid** draws its lines from one rule (step by `slotDuration`) and places events by another (a
  fraction of `slotMinTime` to `slotMaxTime`). They agree only when the slot divides the hours.

The proposal: **each axis is a list of slots, and each slot knows what it really holds. A date's
position is its slot's index plus its share of what the slot holds. A hit is the same walk backwards.**
One function each way per axis, used by events, the now indicator, scrolling to a time and hits.
Positions are in slots, not pixels. Pixels stay the multiplication they are today.

Timeline and TimeGrid keep separate models, because earlier plans settled that they differ (below).

This fixes the two bugs the second pass reported. Both reproduce. Looking for more of the same kind
found four others on Timeline's day axis, two of which lose events, and two more ways for #7930 to
throw.

Expect size to stay about the same. This phase is for correctness and for handing FullGrid what it
will ask for, not for bytes.

## Bugs found

Checked 2026-12-23 by calling the source functions in Node, in `America/New_York` or UTC as noted.
**None of these was run in a browser:** this plan was written without builds or browser runs. Step 0
writes each as a browser spec, and a bug that doesn't show there is dropped. "Same on 7.1.5" means the
published bundle has the same code (read, not run).

### B1. Timeline: a hidden day inside a slot of several days

The second pass's first bug. It is also #6925, open and confirmed since 2022.

A four-day view from Monday 2026-01-05, `hiddenDays: [2]`, `slotDuration: { days: 2 }`,
`snapDuration: { days: 1 }`. At 100 px per slot:

| | Result |
|---|---|
| Slots drawn | 2 (Monday, Wednesday) |
| Slots counted (`slotCnt`) | 1.5, so the canvas is 150 px and its slats are 200 px |
| Wednesday | at 50 px, halfway through Monday's slot |
| Thursday, Friday (the end) | at 100 px, 150 px |
| A hit at 75 px | Tuesday to Wednesday: the hidden day |

Exactly as reported. Same on 7.1.5.

Cause: the day axis counts snaps, not slots (`timeline-date-profile.ts:206`). A snap is hidden if its
first day is. Tuesday's snap is hidden, so there are 3 snaps, and 3 snaps at 2 per slot is 1.5 slots.
The hit code (`computeSnapRange`, `timeline-positioning.ts:258`) adds whole snaps to the slot's start
and never asks whether the result is hidden.

### B2. TimeGrid: a slot that doesn't divide the visible hours

The second pass's second bug. `slotMinTime: '09:00'`, `slotMaxTime: '10:15'`, 30-minute slots, 100 px
per slot:

| Time | Its line | An event at that time |
|---|---|---|
| 09:00 | 0 px | 0 px |
| 09:30 | 100 px | 120 px |
| 10:00 | 200 px | 240 px |

A hit at 210 px gives 10:00 to 10:30, past the maximum. With 15-minute snaps, a hit at 260 px gives
10:15 to 10:30, all of it past the maximum. Exactly as reported. Same on 7.1.5.

It doesn't need an odd maximum. `slotMinTime: '07:30'` with one-hour slots gives 17 slots for 16.5
hours, and a 23:30 event is drawn 48 px below the 23:30 line. `scrollTime` and the now indicator use
the same function, so they are off by the same amount.

Cause: lines step by `slotDuration` until `slotMaxTime` (`timegrid/time-slat-meta.ts:39`), so the last
one can run past it. Events are placed at `(time - min) / (max - min)` of the canvas
(`computeTimeTopFrac`, `timegrid/components/time-geometry.ts:81`), as if the canvas ended at the
maximum.

This is a v7 regression. 6.1.22 places a time by slots covered, `(time - slotMinTime) / slotDuration`
(`computeTimeTop`). The fraction came in with the 2024 rewrite of TimeGrid positioning. The hit past
the maximum is older: 6.1.22 has the same arithmetic.

### B3. Timeline: a slot longer than a day exists only if its first day is shown

Found while checking B1. Same cause, at the slot level (`timeline-date-profile.ts:192`). Same on 7.1.5.

| Options | Result |
|---|---|
| A month, `slotDuration: { weeks: 1 }`, `weekends: false` (or `hiddenDays: [0]`) | **No slots at all.** Every week starts on a hidden Sunday. |
| 2026, `slotDuration: { months: 1 }`, `weekends: false` | 8 slots. February, March, August and November start on a weekend and are gone, with their events. |
| Two weeks, `slotDuration: { days: 2 }`, `weekends: false` | The Sunday-and-Monday slot is gone. An event on Monday the 12th has no width and isn't drawn. |

A view must never miss an event that belongs in it, so this is the most serious one here.

### B4. Timeline: the last week or month of the range has no slot

Same on 7.1.5. With slots of a week, month or year, the axis's end is rounded *down* to the unit
(`timeline-date-profile.ts:161`; the line above it says `TODO: why not use normalizeRange!?`).

| Options | Result |
|---|---|
| March 2026, `slotDuration: { weeks: 1 }` | 4 slots, ending March 29. An event on March 30 isn't drawn. |
| Ten weeks from January 11, `slotDuration: { months: 1 }` | January and February. March 1 to 21 isn't drawn. |

A test already records half of this as a known bug (`it.fails`, "makes the active range the slots'
range", in premium's `visible-range/timeline.ts`). It expects a different fix from the one proposed
here. See question 1 for Adam.

### B5. Timeline: nothing in a slot that sticks out of the range can be clicked

January 2026 with `slotDuration: { days: 7 }`: the last slot is January 29 to February 5. A hit
anywhere in it gives that whole range. The range isn't inside the active range, so `HitDragging`
throws the hit away (`HitDragging.ts:172`, read, not run). January 29 to 31 can't be clicked, selected
or dropped on. The same goes for the first slot of a month of week slots, unless the month starts on
the first day of the week.

### B6. Timeline: a date inside a month or year slot is placed by 30-day months

`countDurationsBetween` falls back to `asRoughMs` when the two dates aren't whole months apart. In a
year of month slots, August 31 is placed 7% into September, and January 31 at the start of February.
Events aren't affected, because they are rounded to whole slots first. The now indicator is.

### B7. A view with no valid date throws (#7930)

Three ways in, each checked:

| | Options | Throws in |
|---|---|---|
| a | `validRange` holds only hidden days (the ticket's own case) | `constrainMarkerToRange` (`date-profile/steps.ts:86`): trimming hidden days gave `null` |
| b | the view's range is all outside `validRange` (`follow-ups.md` item 3) | The profile builds, with a `null` active range. Then `buildTitleParts` (`store/title.ts:26`), and on a timeline `timeToCoord` (`timeline-positioning.ts:60`). |
| c | `visibleRange` holds only hidden days | `trimHiddenDays` (`date-profile/steps.ts:395`), given `null` |

### Seen, and left alone

- **A hit in a timed slot whose real length isn't `slotDuration` is not the reverse of where dates are
  drawn.** With 2-hour slots on New York's fall-back day, the first slot holds 3 real hours. Its third
  hour is drawn in the last third of the slot, but no hit can reach it: hits count 2 snaps of an hour.
  With `09:00` to `10:15` in 30-minute slots and 15-minute snaps, 10:00 to 10:15 is drawn across the
  whole last slot, and the right half of the slot gives no hit. **This is pinned on purpose:** "reports
  clicks in the transition slot by real time, ignoring the part past its real span"
  (`time-slots/timeline.ts:626`). Kept. Question 2 for Adam.
- **With 2-hour slots on a spring-forward day, the 2:00 slot is gone** and the midnight slot holds 3 real
  hours. Pinned by "renders the even-hour wall-clock grid". Settled, below.
- **With `slotMinTime: '22:00'`, `slotMaxTime: '26:00'` and Wednesday hidden,** Thursday 00:00 to 02:00
  is drawn (it belongs to Wednesday's hours) and Wednesday 00:00 to 02:00 isn't (it belongs to
  Tuesday's). A slot is shown by its own day. The date model plan chose this.
- **A header label's width is divided by `slotsPerLabel`** even when the label spans fewer slots (the
  10:00 label above one 15-minute slot). That is pixel sizing, held for FullGrid. The model keeps each
  header cell's real span for it.
- Two known bugs in the same file have `it.fails` specs already and are not part of this plan: #7026
  (`slotDuration: { days: 14 }` isn't aligned to weeks) and #4937 (`slotHeaderInterval` of a month
  over day slots). Both are in the option checks, which step 2 makes one function.

## What earlier plans settled

Not reopened here.

- **Timeline's timed axis is a wall-clock grid resolved into real slots** (`date-model-plan.md`, step 5;
  shipped in 7.1.0 for #7620). `buildTimeAxis` (`timeline/timeline-time-axis.ts`) takes the visible
  hours of each day, steps the grid by `slotDuration`, and turns each grid time into its moments. A
  time skipped by a clock change makes no slot. A repeated time makes two. A slot ends where the next
  starts, so it can be shorter or longer than `slotDuration`. It is drawn as wide as the others, and a
  moment inside it is placed by its share of the slot's real length.
- **TimeGrid keeps a plain 24-hour wall-clock axis** (`date-model-plan.md`; `dst-time-grid/README.md`).
  No repeated or removed rows, like every product checked. Hits are wall-clock spans.
- **A range that crosses a fold is projected onto a plain axis as start plus real length**
  (`date-model-plan.md`, "Projecting zoned ranges onto plain axes"). That is slicing, before the axis.
- **The date profile's steps stay overridable** through `DateProfileGenerator`, and hidden days are read
  through its `hiddenDays` value so a custom class's override applies (`phase-10-date-profile.md`).
- **Both endpoints of an event come from the projection,** never `start + size`, so two events that
  meet share a bit-identical coordinate (`event-placement-study.md`; the comment on
  `computeSegHorizontals`).
- **The first render assumes 50 px slots** (`timeline/slot-estimate.ts`, `timegrid/slat-estimate.ts`).
  Pixels. Not touched.

## What's there, and why it's hard

**Timeline.** `buildTimelineDateProfile` (`timeline/timeline-date-profile.ts`, 695 lines) starts with
`{ labelInterval, slotDuration } as TimelineDateProfile` and fills in the other 14 fields over 150
lines, passing the half-built object to helpers that read whichever fields happen to be set by then.
It does six jobs:

1. checks `slotDuration` and `slotHeaderInterval` against each other and against the cell limits;
2. picks whichever of them wasn't given, from a list of stock durations;
3. picks the header formats, one to three rows;
4. builds the slots: `buildTimeAxis` for a timed axis, a loop for a day axis;
5. for a day axis only, builds `snapDiffToIndex`, a table from "snaps since the start" to "visible
   snaps before", with `x.5` marking a hidden one;
6. builds the header rows, merging slots under one label.

Then there are two of everything:

| | Day axis | Timed axis |
|---|---|---|
| Where a date falls | `computeDateSnapCoverage` (the table) | `computeMsSlotCoverage` (a search of the slots) |
| Pixels | `dateToCoord` | `msToCoord` |
| A hit's dates | add snaps to the slot's date | add milliseconds to the slot's start, cut at its end |
| Slicing | `sliceTimelineRange` | `sliceMoments` |
| Slot count | `snapCnt / snapsPerSlot` | `slots.length` |

Five call sites choose between the pair with `tDateProfile.isTimeScale ? … : …` or
`seg.startMs != null ? … : …`. The timed column was rewritten in 7.1.0 and is right. The day column is
from v4 and is where B1, B3, B4, B5 and B6 live.

**TimeGrid.** The pieces are small and apart. `buildSlatMetas` (`timegrid/time-slat-meta.ts`) makes the
lines. `computeTimeTopFrac` (`time-geometry.ts`) places times. `processSlotOptions`, at the bottom of
`TimeGridCols.tsx`, works out the snaps, and the hit handler above it does the reverse arithmetic
inline. Nothing ties the three together, which is how B2 got in.

**What the tests pin.** Timeline's timed axis is well covered: 40 specs under "across DST" in
premium's `time-slots/timeline.ts` (30-minute, 2-hour and 90-minute slots, Lord Howe, Samoa, Sydney),
and DST cases in `date-click/`, `date-select/`, `event-drag/` and `event-resize/`. The day axis has a
handful: week and month slots in `visible-range/timeline.ts`, one click on a week slot. Hidden days on
a timeline are tested only in the DOM snapshots (`weekends: false`, day slots). TimeGrid's
`time-slots/` specs use slots that divide the hours. Nothing tests a null active range.

## The proposed model

### 1. Timeline: slots that know what they hold

```ts
// timeline/timeline-date-profile.ts, which keeps its name and loses two thirds of its lines

export interface TimelineSlot {
  key: string // as today: the moment on a timed axis, the date on a day axis
  date: PlainMs // what it's labeled by. On a day axis its first day, shown or not
  start: PlainMs | ZonedMs // its span, in the axis's kind: moments on a timed axis, days on a day axis
  end: PlainMs | ZonedMs
  size: number // what it really holds, in ms: its real length (timed), or its shown days (day axis)
  isMajor: boolean
}

export interface TimelineDateProfile {
  // from the options (part 3)
  slotDuration: Duration
  labelInterval: Duration
  slotsPerLabel: number
  snapDuration: Duration
  snapsPerSlot: number
  isTimeScale: boolean
  largeUnit: string | null

  normalizedRange: DateRange // what segs are cut to. Its end now rounds up (B4)
  slots: TimelineSlot[]
  cellRows: TimelineHeaderCellData[][] // each cell spans `colspan` slots, as today
  isDayShown: (day: PlainMs) => boolean // not hidden, and in the view's range
}
```

Gone: `snapDiffToIndex`, `snapCnt`, `slotCnt`, `timeWindowMs`, `headerFormats`, `headerFormatUnits`, and
`TimelineSlot.range`.

A day-axis slot is built by stepping `slotDuration`, as today, and counting its shown days:

```ts
for (let start = normalizedRange.start; start < normalizedRange.end;) {
  const end = dateEnv.add(start, slotDuration)
  let size = 0

  for (let day = start; day < end; day = addDays(day, 1)) {
    if (isDayShown(day)) {
      size += MS_PER_DAY
    }
  }

  if (size) { // a slot exists if any of its days is shown (B3)
    slots.push({ key: markerKey(start), date: start, start, end, size, isMajor: isMajorUnit(start, majorUnit, dateEnv) })
  }

  start = end
}
```

A timed slot is `buildTimeAxis`'s range, untouched, with `size = end - start`.

**Where a date falls.** One function for both kinds. It is today's `computeMsSlotCoverage` with one
branch added:

```ts
// How many slots come before a date: a slot's index plus the date's share of what the slot holds.
// 0 before the axis, slots.length after it. A date that isn't shown is where its neighbors meet
export function dateToSlot(axis: TimelineDateProfile, date: PlainMs | ZonedMs): number {
  const { slots } = axis
  let index = 0
  let end = slots.length

  while (index < end) { // the first slot that ends after it
    const middle = (index + end) >> 1

    if (slots[middle].end > date) {
      end = middle
    } else {
      index = middle + 1
    }
  }

  const slot = slots[index]

  if (!slot || date <= slot.start) {
    return index
  }

  if (slot.size === slot.end - slot.start) { // it holds all of its span: every timed slot, most day slots
    return index + (date - slot.start) / slot.size
  }

  let shown = 0 // a day slot with days that aren't shown

  for (let day = slot.start; day < date; day = addDays(day, 1)) {
    if (axis.isDayShown(day)) {
      shown += Math.min(MS_PER_DAY, date - day)
    }
  }

  return index + shown / slot.size
}
```

**Which date a position means.**

```ts
export interface TimelineSnap {
  start: number // the snap's cell, in slots
  end: number
  range: DateValueRange // its dates: moments on a timed axis, days on a day axis
}

// null where there's no date: past the axis, or in the part of a timed slot past its real length
export function slotToSnap(axis: TimelineDateProfile, position: number, dateEnv: DateEnv): TimelineSnap | null
```

- On a timed axis it is today's arithmetic exactly: the snap is `floor(fraction * snapsPerSlot)`, its
  moments are cut at the slot's end, and an empty one is `null`. The pinned behaviour stays.
- On a day axis it finds the shown day under the position (the walk above, backwards), then that day's
  snap, stepping `snapDuration` from the slot's start, and trims days that aren't shown off the
  snap's ends. Its cell is `dateToSlot` of its two ends, so a hit is always the reverse of the drawing.

`timeToSlot(axis, time, dateProfile, dateEnv)` is the date half of today's `timeToCoord`: which date a
`scrollTime` means, then `dateToSlot`.

**Worked example,** B1's calendar:

| | Today | Proposed |
|---|---|---|
| Slots | Monday, Wednesday | Monday (holds 1 day), Wednesday (holds 2) |
| Monday, Tuesday, Wednesday, Thursday, Friday | 0, 0.5, 0.5, 1, 1.5 | 0, 1, 1, 1.5, 2 |
| Position 0.75 | Tuesday (hidden) | Monday to Tuesday, cell 0 to 1 |
| Position 1.25 | Wednesday | Wednesday to Thursday, cell 1 to 1.5 |
| Slot count | 1.5 | 2 |

Monday fills its slot, because it is all the slot holds. That is the timed axis's rule (a slot is as
wide as the others, and what it holds shares the width), applied to days.

**Checked with a prototype** of the three pieces above, against today's functions, on 4,000 random day
axes (1 to 40 days, weeks, months; slots of 1, 2, 3, 4 and 7 days, a week, a month; snaps; hidden
days):

- On the 1,440 where today's result is right (every slot holds only shown days, and the slots cover the
  range), positions differ by at most 4.4e-16 of a slot over the whole range in six-hour steps, and
  57,600 hits give the same dates.
- On all 4,000: every shown day has width, no hidden day has any, the days fill the slots exactly, and
  every hit gives shown days inside the view's range, in a cell that contains the position.

### 2. Slicing and the callers

- `TimelineLaneSlicer`'s two paths become one. A day axis first rounds the range to days (and to the
  unit, for week, month and year slots), as today. Then both cut it to `normalizedRange` and keep it if
  `dateToSlot(start) < dateToSlot(end)`. A timed axis also keeps `startMs` and `endMs`, as today.
- `isStart` and `isEnd` keep today's answers: the edge is the event's own, and it is shown.
  `isValidDate` stays for that, as a function of the model. On an axis of weeks, months or years the
  "is shown" half goes, since the edge was rounded to a slot's start, which no longer has to be a shown
  day.
- `computeSegHorizontals`, the two now indicators and the scroll code call `dateToSlot` and multiply by
  the slot width. The `isTimeScale` and `startMs != null` choices at those five sites go. `msToCoord`
  goes; `dateToCoord` becomes the one-line multiplication.
- `computeSlotWidth`, `TimelineSlats` and the scroll limits read `slots.length`.

### 3. The builder, in three parts

| File | Holds | Lines today |
|---|---|---|
| `timeline/slot-options.ts` | `resolveSlotOptions(currentRange, dateEnv, options)`: the checks and warnings, the stock durations, the automatic `slotDuration` and `slotHeaderInterval`, the snaps. Returns the seven option fields above. | about 190 |
| `timeline/header-formats.ts` | `resolveHeaderFormats(labelInterval, currentRange, dateEnv, options)` and `buildHeaderRows(slots, formats, units, …)` | about 260 |
| `timeline/timeline-date-profile.ts` | the types, `buildTimelineDateProfile` (now: call the two above, build the slots, return the object), `dateToSlot`, `slotToSnap`, `timeToSlot`, `normalizeRange`, `isValidDate`, `isNowInTimelineRange` | about 250 |

Each part is a function of values that returns values. Nothing takes a half-built profile.
`timeline/timeline-time-axis.ts` stays as it is. `timeline/slot-coverage.ts` goes.

### 4. TimeGrid: one small object

```ts
// timegrid/time-slat-meta.ts

export interface TimeGridAxis {
  slotMinTime: Duration
  slotMaxTime: Duration
  slotDuration: Duration
  snapDuration: Duration
  snapsPerSlot: number
  slats: TimeSlatMeta[]
}

export function buildTimeGridAxis(
  slotMinTime: Duration,
  slotMaxTime: Duration,
  slotDuration: Duration,
  snapDuration: Duration | null,
  labelInterval: Duration | null,
  dateEnv: DateEnv,
): TimeGridAxis

// How many slats come before a time of day. Between 0 and where slotMaxTime falls
export function timeToSlat(axis: TimeGridAxis, timeMs: number): number {
  const minMs = asRoughMs(axis.slotMinTime)
  const slotMs = asRoughMs(axis.slotDuration)

  return Math.max(0, Math.min(asRoughMs(axis.slotMaxTime), timeMs) - minMs) / slotMs
}

export interface TimeGridSnap {
  start: number // the snap's cell, in slats
  end: number
  startMs: number // its times, since the day's start
  endMs: number
}

// null past slotMaxTime, in the unused part of a last slat
export function slatToSnap(axis: TimeGridAxis, position: number): TimeGridSnap | null {
  const minMs = asRoughMs(axis.slotMinTime)
  const slotMs = asRoughMs(axis.slotDuration)
  const snapMs = asRoughMs(axis.snapDuration)
  const slatIndex = Math.floor(position)
  const snapIndex = slatIndex * axis.snapsPerSlot + Math.floor((position - slatIndex) * axis.snapsPerSlot)
  const startMs = minMs + snapIndex * snapMs
  const endMs = Math.min(startMs + snapMs, asRoughMs(axis.slotMaxTime))

  return startMs < endMs
    ? { start: (startMs - minMs) / slotMs, end: (endMs - minMs) / slotMs, startMs, endMs }
    : null
}
```

`timeToSlat` is 6.1.22's rule. In B2's calendar: 10:00 is at 2 (200 px, on its line), 10:15 at 2.5.
A hit at 2.1 gives 10:00 to 10:15, in the cell 2 to 2.5. A hit at 2.6 gives `null`.

The last slat is still drawn whole, as in v6, with nothing in its lower part. TimeGrid doesn't stretch
a short slot the way Timeline does, because its rule is a wall-clock scale that is the same all the way
down. Making that slat shorter is a track size, which is FullGrid's.

`TimeGridLayout` builds the axis where it builds `slatMetas` now. `computeFgSegVerticals`, the two now
indicators and the scroll projection take the axis and call `timeToSlat(axis, date - dayStart) *
slatHeight`. `TimeGridCols`'s hit handler keeps the column lookup and the pixel division, and calls
`slatToSnap`. `processSlotOptions`, `computeDateTopFrac` and `computeTimeTopFrac` go. Where the slot
divides the hours, `(time - min) / slotMs * slatHeight` is the same number as today's
`(time - min) / (max - min) * slatHeight * slatCnt`, give or take the last bit.

TimeGrid's labels don't span: every slat has a header cell, labeled or empty (`isLabeled`). Unchanged.

### 5. A view with no valid date

A `null` active range becomes a state every reader handles, as `follow-ups.md` asked. The type already
says `DateRange | null`, and MultiMonth already makes one per month outside `validRange` (#8134), so
the day grid, the day-table model, `getDateMeta`, slicing and `HitDragging` cope. These don't:

| Reader | With no active range |
|---|---|
| `date-profile/steps.ts`, `build` | (a): when trimming hidden days leaves nothing of `validRange`, it stays untrimmed. No shown day is valid, so the active range comes out `null` and the rest of this table applies. |
| `store/title.ts` | the title is of the current range |
| `api/ViewImpl.ts` `activeStart`, `activeEnd`; `date-profile/dates-set.ts` | an empty range at the current range's start (question 3 for Adam) |
| `store/CalendarStore.ts:535`, `:743`; `store/reducers/event-store.ts` | nothing to expand; `currentDate` becomes the current range's start |
| `store/reducers/event-sources.ts`; premium's `resource-source.ts` | a source that needs a range isn't fetched until there is one. `addSources` already works this way. |
| `list/components/ListView.tsx` | no days: the empty-list message |
| `timeline/timeline-positioning.ts:60` | scrolls to the start |
| premium's `resource-filtering.ts`, from three views | no event is in range |
| the store's midnight probe (`CalendarStore.ts:571`) | installs the new profile. Its guard exists only because views couldn't render one. |

The view draws its days, all disabled. (c) is left as an error: a `visibleRange` of only hidden days
asks for a view with no days in it. See question 4.

### 6. MultiMonth's month profiles

`splitDateProfileByMonth` (`multimonth/components/MultiMonthView.tsx:170`) builds a `DateProfile` per
month by hand, in the view, with four `skipHiddenDays` calls marked `// yuck`. It moves to
`date-profile/month-profiles.ts` as `buildMonthDateProfiles(dateProfile, hiddenDays, dateEnv,
fixedWeekCount, showNonCurrentDates)`, using `hiddenDays.trim`, with unit tests. Same output. I had
only the phasing doc's one line on this, not the second pass's own words, so the scope is my reading.

## What FullGrid is handed

From `~/Code/fullgrid-planning`: "Project a date into an ordered slot interval, then use
`edge(index + fraction)`. Invert with `hit` and let the calendar reject illegal times or apply
snapping." (`Architecture.md`, "Windowing and data".)

| FullGrid asks for | The model gives |
|---|---|
| `series(items, { key })` | `slots` and `slats`, each with a `key` |
| `uniform` width, and a label's width over the `n` slots it covers | `slotsPerLabel`, and each header cell's `colspan` |
| `tiers`: runs of consecutive leaves | `cellRows`: each cell is a run of `colspan` slots |
| `toSlot(date)` for `x.slice(a, b)` and `x.edge(p)` | `dateToSlot`, `timeToSlat` |
| `x.hit(px)` gives `{ index, fraction }`; the calendar rejects or snaps | `slotToSnap(index + fraction)`, `slatToSnap`: `null`, or the dates and the snap's cell in slots, ready for `edge` |
| print ranges in track positions | the same numbers |

Nothing in the model is a pixel, a width, a window or an estimate.

## Where the line runs

| File | Changes now (the calendar's half) | Held for FullGrid (untouched) |
|---|---|---|
| `timeline/timeline-date-profile.ts` | all of it | |
| `timeline/slot-coverage.ts` | folded into `dateToSlot`; the file goes | |
| `timeline/timeline-time-axis.ts` | nothing | |
| `timeline/timeline-positioning.ts` | `computeSnapRange` and the date half of `timeToCoord` move to the model. `dateToCoord`, `computeSegHorizontals` and `computeTimelineHitData` keep their pixel halves (the multiplication, the clip, `eventMinWidth`, the RTL flip, the rect) and call the model. `msToCoord` goes. | `computeSlotWidth`, `timeToScrollX`, `computeTimelineScrollX`, `clampScrollX` |
| `timeline/TimelineLaneSlicer.ts` | one slicing path | |
| `timeline/slot-estimate.ts`, `timegrid/slat-estimate.ts` | | all |
| `timeline/components/TimelineHeaderRow.tsx`, `TimelineHeaderCell.tsx` | | all: widths, sticky labels, measuring |
| `timeline/components/TimelineSlats.tsx`, `TimelineSlatCell.tsx` | `slots.length`; `slot.start` in place of `slot.range?.start` | the rest |
| the Timeline and ResourceTimeline views and layouts, `useResourceTimelineScroll.ts`, `virtual/` | the two view files read `slots.length` | the rest |
| `timegrid/time-slat-meta.ts` | gains the axis, `timeToSlat`, `slatToSnap` | |
| `timegrid/components/time-geometry.ts` | `computeDateTopFrac` and `computeTimeTopFrac` go | `computeSlatHeight`. `computeNowIndicatorDayDate` stays too: it's a date question. |
| `timegrid/components/TimeGridCols.tsx` | the hit's dates come from `slatToSnap`; `processSlotOptions` goes | the column lookup and pixel division |
| `timegrid/seg-placement-adapter.ts` | `computeFgSegVerticals` takes the axis | `eventMinHeight`, `isShort` |
| `timegrid/components/TimeGridLayout.tsx` | builds the axis; the scroll projection calls `timeToSlat` | the rest |
| `TimeGridLayoutNormal.tsx`, `TimeGridLayoutPannable.tsx` | pass the axis down in place of `slatCnt` | the rest |

## What stays

- Every public option and its meaning, `CalendarApi` and the view object's types, and the rendered DOM
  and class names, except in the calendars the bugs above describe.
- `buildTimeAxis` and everything the DST specs pin, including the part of a slot past its real length.
- The automatic choice of `slotDuration`, `slotHeaderInterval` and header formats, and its warnings.
- Slot keys and header cell keys, so nothing remounts.
- `DateProfileGenerator`, its steps and its memo key.
- The names `TimelineDateProfile` and `tDateProfile`, so the held layout files change by a few lines
  and not by a rename.

## Alternatives considered

- **One model for both views.** They share the idea, not the code: Timeline's slots are moments or
  days with hidden stretches, and TimeGrid's are equal wall-clock steps with at most one short one. A
  shared type would need both, and TimeGrid's model is 30 lines.
- **Fix the snap table instead of removing it.** Counting snaps by their shown days would fix B1. It
  wouldn't fix B3 or B6, and it keeps two ways of placing a date.
- **Leave a slot's unshown days as empty space** (today's look for a slot that sticks out of the
  range), and only trim the hit. Then a week slot with weekends hidden would be 2/7 empty, which is
  what #6925 complains about.
- **Return pixels from the model.** It's what the functions do today, and it's the part FullGrid
  replaces.
- **An empty range in place of `null`** for B7. Most readers would work unchanged, but MultiMonth's
  months already use `null`, titles would read "May 1 – April 30", and sources would be asked for a
  range with nothing in it.

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes, one after the other;
the React packages' tests, after regenerating their source; the DOM snapshots against the step before;
and min+gzip size of the standard and scheduler bundles. A spec that changes from `it.fails` to `it`
is first shown to fail with its fix taken out.

0. **Specs and a baseline. No source change.**
   - B1 to B7 as `it.fails`, each in a browser where it shows: the canvas as wide as its slats and a
     click reporting a shown day (B1); an event's top on its line, and a selection ending at
     `slotMaxTime` (B2); week slots drawn with `weekends: false`, and an event in a month that starts
     on a hidden day (B3); an event in the last days of a month of week slots (B4); a click in the last
     slot of a month of 7-day slots (B5); the now indicator's place in a month slot (B6); the three
     calendars of B7.
   - A bug that doesn't show in a browser is taken off the list, and the plan says so.
   - Unit specs, in Node, of today's functions for what must not change and has no spec: day-axis
     positions and hits with slots of several days and smaller snaps, `isStart` and `isEnd` next to
     hidden days, header spans with hidden days, hours past midnight (`slotMaxTime: '26:00'`), and
     TimeGrid positions, `scrollTime` and hits where the slot divides the hours.
   - Snapshot fixtures for: a timeline of week slots, one of month slots, one with `weekends: false` and
     2-day slots, and a TimeGrid with `slotMinTime: '07:30'` and hour slots. Record the baseline and
     the sizes.
1. **TimeGrid's axis** (part 4). Fixes B2. Before the old functions go, both run on random options
   (minimum, maximum, slot, snap, times): where the slot divides the hours they agree within 1e-9 of a
   slat, and hits give the same times; where it doesn't, every time lands on its line. Expected DOM
   changes: event tops and heights in B2's calendars only.
2. **Timeline's builder in three parts** (part 3). No behaviour change, bugs included. The old builder
   is kept beside the new one until both give deeply equal profiles for random options (durations,
   slot and header options given and not, hidden days, hours, formats, time zones, DST days), then
   deleted. No DOM change.
3. **Slots that know what they hold; one way to place a date and one way back** (parts 1 and 2).
   `snapDiffToIndex`, `snapCnt`, `slotCnt`, `slot-coverage.ts`, `msToCoord` and the second slicing
   path go. Fixes B1, B3 and B6. Before the old functions go, the comparison in part 1 runs against
   the real code and not the prototype, and timed axes must agree exactly: positions, hits, segs,
   `isStart`, `isEnd`. Expected DOM changes: only calendars with a hidden day inside a slot of several
   days, and the now indicator in month and year slots.
4. **The ends of the range** (B4, B5). The axis's end rounds up, and `isDayShown` includes the view's
   range. Its own step because Adam may choose the other fix (question 1), which is a change to the date
   profile and not to the axis.
5. **A view with no valid date** (part 5). B7 a and b. Specs for each reader in the table.
6. **MultiMonth's month profiles** (part 6). Both versions run on random profiles (months, hidden days,
   `fixedWeekCount`, `showNonCurrentDates`, `validRange`) and must be deeply equal. No DOM change.

Steps 1, 5 and 6 depend on nothing else here. Steps 2, 3 and 4 are in order.

## Risks

- **A changed formula changes the last bit of a coordinate.** Placement compares one event's end with
  the next one's start exactly. Both still come from the same function with the same input, so they
  stay bit-identical to each other. The DOM snapshots round to 0.1 px.
- **The DST specs are the real protection for the timed axis,** and they only run in a browser. Step 3
  keeps the timed arithmetic statement for statement, and its comparison in Node is exact, not within a
  tolerance.
- **Hidden days from a custom generator.** `isDayShown` must read `dateProfileGenerator.hiddenDays`, not
  the option, so an override of `isHiddenDay` applies as it does today.
- **Render-hook counts.** B3 and B4 add slots that weren't drawn, so slot hooks run more in those
  calendars. Everywhere else the counts must not rise.
- **Counting shown days is a loop over a slot's days.** For a slot of a day it doesn't run. For year
  slots it's 366 steps per slot when built, and per date placed only if the slot has unshown days. The
  slot limit is 1,000.
- **B7 touches the store and fetching.** Each reader's change is a guard of a line or two, but there are
  about a dozen, and TypeScript runs without `strictNullChecks` here, so it won't find one that's
  missed. The table is from a search for `activeRange`; step 5's specs cover each row.
- **The fixes change what some calendars look like.** Anyone who worked around B1 or B2 (a CSS nudge, an
  adjusted `slotMaxTime`) will see the workaround show. The changelog says which options are affected.

## Success

- B1 to B7 fixed as far as the answers below allow, each with a spec that failed before.
- No other DOM change in the snapshots, and no render-hook count higher outside the fixed calendars.
- One function places a date on each axis, and one turns a position into dates. No `isTimeScale` choice
  outside the builder, the slicer's rounding and `slotToSnap`.
- No file in the "held" column changes beyond the lines listed.
- min+gzip not larger than before step 0 for the scheduler bundle. The standard bundle may grow by
  step 5's guards. Not measured for this plan: step 0 records the starting sizes.

## Docs owed

For `fullcalendar-evals/queues/docs-changes-big-refactor.md`, once built:

- **The release's changelog:** B1 (#6925), B2, B3, B4, B5, B6 and #7930 as fixes, naming the options
  that show them.
- **`date-display/slotDuration.md`:** on a timeline, a slot of several days holds only the days that
  are shown, and they share its width. In a time grid, a slot that doesn't divide the visible hours
  leaves the last one partly unused.
- **`date-display/slotMaxTime.md`, `slotMinTime.md`:** the same note for the time grid, and that a
  selection never ends past `slotMaxTime`.
- **`date-display/hiddenDays.md`, `weekends.md`:** timeline slots of a week or longer.
- **`event-dragging-resizing/snapDuration.md`:** snaps skip hidden days.
- **`date-navigation/validRange.md`:** what a view shows when none of its days is valid.
- **`date-display/datesSet.md`, `view-api/view-object.md`:** what `start`, `end`, `activeStart` and
  `activeEnd` are then.

## Questions for Adam

1. **B4 and B5: cut the slots to the view, or grow the view to the slots?** Proposed: a slot that
   sticks out of the view's range holds only the days inside it, so March's last week slot is March 29
   to 31, and `datesSet`, the fetch range and the title don't change. The existing `it.fails` spec
   expects the other fix: the active range becomes the slots' range (March 1 to April 5), so whole
   weeks are shown, fetched and reported. That reads better for week columns, but it changes
   `datesSet` and what is fetched, and the date profile would have to know `slotDuration`. If you want
   it, step 4 becomes that, and it's bigger.
2. **Hits in a timed slot with an odd real length** ("Seen, and left alone", first item). Keep what the
   spec pins, or make a hit the reverse of the drawing there too, as on the day axis? Kept unless you
   say otherwise.
3. **With no valid date, what do `view.activeStart`, `view.activeEnd` and `datesSet` report?** Proposed:
   an empty range at the current range's start, so the types don't change and an app that loads data
   for the range loads nothing.
4. **Should a `visibleRange` of only hidden days stay an error** (B7 c)? Proposed: yes, with a message
   that says so.
5. **TimeGrid, `slotMaxTime: '10:15'` with 30-minute slots:** a click on 10:00 selects 10:00 to 10:15.
   Proposed, since nothing past the maximum is shown. The other reading is that the snap is the unit
   and 10:00 to 10:30 was right.

## Questions for the reviewer

1. Is "a slot's width is shared by what it holds" the right rule for a day slot with hidden days, and
   for one cut short by the view's range? Look for a calendar where it draws something worse than
   today.
2. Does `dateToSlot` give today's answer for every day axis that today gets right? The comparison says
   yes for the shapes it generated. Which shapes did it miss?
3. `slotToSnap` on a day axis trims a snap to its shown days. Is there a snap and slot pair where the
   result isn't what a user would call the snap under the pointer?
4. A slot whose first day is hidden keeps that day as its `date` (label, `data-date`, key, nav link).
   Should it be its first shown day?
5. Is the `isStart` and `isEnd` rule in part 2 the same as today's wherever today has slots?
6. Step 2 moves 440 lines without changing what they do, before step 3 changes it. Is that worth a
   step, or should the split come last?
7. Should the object be renamed (`TimelineAxis`, `axis`) now, at the cost of touching every held layout
   file, or with FullGrid's adapter?
8. Is the table of `null` active range readers complete?
9. Is anything in the "held" column something this plan should have taken, or the reverse?
