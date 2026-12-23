# The time axes, in slot units (2026-12-23)

Status: a proposal, revised once after review
([time-axis-plan-review-1.md](time-axis-plan-review-1.md)). Nothing here is built. It is phase 2 of
[refactor-phasing.md](refactor-phasing.md).

Scope: how Timeline and TimeGrid turn options into slots, where a date falls on them, which date a
position means, what the snaps are, and how header cells span slots. Also two date-side leftovers:
a view with no valid date (#7930), and MultiMonth's month profiles. "Today" means 7.1.5.

Paths starting `timeline/` are under `premium/packages/preact-scheduler/src/`. Paths starting
`timegrid/`, `date-profile/`, `store/`, `options/` and `multimonth/` are under
`standard/packages/preact/src/`.

## Summary

Each axis answers five questions: which slots exist, where a date falls, which date a position means,
what the snaps are, and how header cells span slots. Today the answers are spread out, and they
disagree with each other.

- **Timeline** has two ways of placing a date. A timed axis searches its slots. A day axis (slots of a
  day or longer) doesn't look at its slots at all: it counts snaps in a lookup table. Slots, snaps and
  hits each decide for themselves what is hidden, by looking only at the first day of a slot or snap.
- **TimeGrid** draws its lines from one rule (step by `slotDuration`) and places events by another (a
  fraction of `slotMinTime` to `slotMaxTime`). They agree only when the slot divides the hours.
- **`slotMinTime` and `slotMaxTime`** are read three ways by three pieces of code, which agree only
  when the bound has no `days` part.

The proposal: **each axis is a list of slots, and each slot knows what it holds. One function per
axis places a date, and one turns a position back into dates.** Events, the now indicator, scrolling
to a time and hits all use that pair. Positions are in slots, not pixels.

The first version of this plan said a date's position is "its slot's index plus its share of what the
slot holds", as one number. The review showed that is too loose in three places, and the model is
changed in each:

- **A slot is made of whole units** (days, months or years, whichever `slotDuration` is written in).
  Each unit with a shown day gets an equal share of the slot. So February is a third of a quarter
  slot, as today, and not 28 parts in 90.
- **Where today's result is right, the arithmetic is today's,** operation for operation, so no
  coordinate moves by its last bit. An event's coordinates feed a comparison with no tolerance, and a
  floor (`eventMinWidth`, `eventMinHeight`) that turns a last bit into a different layout.
- **A hit keeps the slot's index and the fraction inside it apart,** as today and as FullGrid's `hit`
  returns them. Joined into one number, exact snap boundaries land in the wrong snap.

Timeline and TimeGrid keep separate models, because earlier plans settled that they differ (below).

This fixes the two bugs the second pass reported. Both reproduce. Looking for more of the same kind
found six others, three of which lose events, and three ways for #7930 to throw.

The phase is smaller than it was in one way: **#7930 moves out of its sequence,** behind phase 4's
"the dates moved" step. Without that step a calendar that comes back from "no valid date" through an
option would show no events.

Expect size to stay about the same. This phase is for correctness and for handing FullGrid what it
will ask for, not for bytes.

## What the first review changed

Each finding was checked again in Node before it was taken. All eight hold. Five are accepted as
written, three in part. The review reproduced all seven bugs.

| # | Finding | Verdict | Why, and what changed |
| --- | --- | --- | --- |
| 1 | One `normalizedRange` for both kinds of segs drops timed events and turns a day into an instant for slot hooks. | **Accepted.** | Run: in New York the axis's range for Jan 5 is plain `00:00` to `24:00`, a 22:00 event is 03:00Z on Jan 6, and intersecting the two gives nothing. Today's timed slicer returns the seg. A plain Jan 5 read as an instant is the evening of Jan 4 there. **Changed:** the timed slicer keeps its own clip, in moments, to the first slot's start and the last slot's end, with its empty guard. `normalizedRange` stays plain and is for the day axis, labels and the now indicator. A slot's moment is passed to hooks and header formatting only on a timed axis. The ban on `isTimeScale` is narrowed to "no second projection". |
| 2 | Step 5 misses three readers of a null active range, and its fallback reports a hidden Saturday as valid. | **Accepted.** | Run: `TimelineLaneSlicer` throws destructuring a null framing, with an empty store; `sliceDayTableNowIndicator` and custom views' `sliceEvents` throw in `intersectRanges`. With weekends hidden and `validRange` of Saturday Jan 10 only, "stays untrimmed" gave an active range of Jan 10 to 11 and `isValid: true`. **Changed:** `build` records that no valid day is shown and forces "no active range, not valid". The three readers, the toolbar's probes, the midnight comparison and the spec that pins the old profile are in the step. |
| 3 | A calendar can stay empty after validity returns: nothing resumes deferred fetches on `SET_OPTION` or `RESET_OPTIONS`. | **Accepted, and the step moves.** | Run: the event-source reducer returns the same object for both actions and calls no fetch; `CHANGE_DATE` fetches. Initial arrays are deferred too. This is one case of phase 4's bug B2 ("an option that moves the dates fetches nothing"), and that plan's step 6 replaces the lists of action names with one signal. Handling it here would be a fourth list. **Changed:** #7930 is no longer in this phase's sequence. It is the last step, and it waits for that signal. See "A view with no valid date". |
| 4 | TimeGrid's new arithmetic changes the last bit of an edge, and the minimum-height branch then makes two adjacent events overlap. | **Accepted.** | Run with the real adapter: 01:48 to 02:03 and 02:03 to 02:18, 30 px slats, `eventMaxStack: 1`. Old edges 123 and 123. `(time - min) / slotMs * slatHeight` gives 122.99999999999999 for the second start. Two placements became one placement and one hidden group. **Changed:** the projection stays a share of the axis, multiplied by the total height, as today. Only its denominator changes: the slats' real span in place of `max - min`. On a divisible axis those are the same integer, so every operation is the same. 7,374 sets of verticals and 44,244 placement results compare equal in bits. |
| 5 | Index plus fraction as one number changes hits at exact snap boundaries. | **Accepted.** | Run: 90 px slots of 90 minutes with 30-minute snaps, x = 120: today 02:00, the prototype 01:30. Monday Jan 12 at `1 + 1/7` went back to Sunday. **Changed:** `slotToSnap(axis, index, fraction, …)` and `slatToSnap(axis, index, fraction)`. The snap is chosen from the fraction alone, by today's expression. `slatToSnap` rejects a negative index. On 2,684,348 day-axis hits, 184,328 timed hits and 4,450,352 TimeGrid hits that are valid today, through the pixel entry points, the dates and the rect's bits are the same, but for 8 where today reports a hidden day (below). |
| 6 | "Share by shown days" moves whole-month and whole-year boundaries inside slots of several months or years. | **Accepted.** | Run: quarter slots, Feb 1 is at 1/3 today and 31/90 in the prototype; two-year slots, Jan 1 2025 is at 0.5 today and 366/731. **Changed:** units, not days, share a slot. Inside one unit a date is placed by shown days (that part is B6's fix). The comparison now generates slots of 2, 3, 4, 6, 12 and 18 months, 1 and 2 years, snaps that divide them, and mixed units. Event rounding (`normalizeRange`: floor to the unit, add a whole `slotDuration` for a partial end) is kept as it is and pinned. |
| 7 | Which range is used for drawing, hits and flags: disabled days inside a slot, and `isEnd` next to a hidden day. | **Accepted in part.** | The hit half is accepted: disabled days keep their width, a pointer over one gives no hit, and a valid pointer's snap and cell are cut to the active days. Run: January, 7-day slots, `validRange.end` Jan 31: over Jan 29 or 30 the hit is Jan 29 to 31, over Jan 31 there is none. The flag half: the finding is right that the first version changed `isEnd` without saying so. It offered "keep today's result or list it as a fix". **Neither as offered:** today's result is a bug (B8, below), and the rule proposed is a third one. Listed as a fix, with its reason. A hidden-only event on a rounded axis is pinned as today (it is drawn). |
| 8 | Step-by-step corrections. | **Accepted.** | All in the steps: B6's spec uses `nowIndicatorSnap: false` and adds a scroll check; the "1.5 counted, 2 drawn" expectation moves to the projection step; the two contrary `it.fails.each` cases are replaced; the builder split compares warnings and formatted rows; TimeGrid's step covers the hand-off in `TimeGridCol`, both indicators, scroll, and hook counts when only `snapDuration` changes; MultiMonth keeps its four `skip` calls. |

From the review's answers to the questions:

- **A snap's dates** (its answer 3: trim the ends of a multi-day snap). **Taken in part.** The start
  moves to the snap's first shown day, and both ends are cut to the active range. The end is not
  trimmed back over hidden days: with week slots and Saturdays hidden, a hit is Sunday to Sunday
  today, and that is a fine week. Trimming it would change hits on slots that work today.
- **A slot whose first day is hidden** (4): its key, label and `data-date` stay its first day. Its nav
  link goes to its first shown day.
- **Split the builder first** (6), **rename with FullGrid's adapter** (7), **keep pixels held** (9):
  as proposed. The tier claim is qualified: today's header rows merge independently, FullGrid's tiers
  nest. See "What FullGrid is handed".
- **Line 178** is corrected: start plus elapsed length applies only when the projected end is at or
  before the start.

One input came from phase 1's plan ([event-placement-plan.md](event-placement-plan.md), "A bug found:
a fractional-day slot bound is read two ways"). Checked in Node: it holds, there is a third reading,
Timeline has it too, and one form of it loses events. It is B9 here, with its own step.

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

The count is wrong without a hidden day too: three days from January 5 in 2-day slots is 2 slots
drawn and 1.5 counted.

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

A test already records half of this as a known bug (`it.fails.each`, "makes the active range the
slots' range", in premium's `visible-range/timeline.ts:44`). It expects a different fix from the one
proposed here. See question 1 for Adam.

### B5. Timeline: nothing in a slot that sticks out of the range can be clicked

January 2026 with `slotDuration: { days: 7 }`: the last slot is January 29 to February 5. A hit
anywhere in it gives that whole range. The range isn't inside the active range, so `HitDragging`
throws the hit away (`HitDragging.ts:172`). January 29 to 31 can't be clicked, selected or dropped on.
The same goes for the first slot of a month of week slots, unless the month starts on the first day
of the week, and for a slot that `validRange` cuts.

### B6. Timeline: a date inside a month or year slot is placed by 30-day months

`countDurationsBetween` falls back to `asRoughMs` when the two dates aren't whole months apart. In a
year of month slots, August 31 is placed 7% into September, and January 31 at the start of February.
Events aren't affected, because they are rounded to whole slots first. The now indicator is, with
`nowIndicatorSnap: false` (with the default it snaps to the month). So is the first scroll: it goes to
the active range's start, and with `validRange.start` on January 31 that is the start of February.

A `slotDuration` of mixed units has the same arithmetic at every boundary. With
`{ years: 1, months: 6 }`, February 1 is at 1/18.17 of the slot, not 1/18. With
`{ months: 1, days: 15 }` an event on the last day of a slot can be dropped.

### B7. A view with no valid date throws (#7930)

Three ways in, each checked:

| | Options | Throws in |
|---|---|---|
| a | `validRange` holds only hidden days (the ticket's own case) | `constrainMarkerToRange` (`date-profile/steps.ts:86`): trimming hidden days gave `null` |
| b | the view's range is all outside `validRange` (`follow-ups.md` item 3) | The profile builds, with a `null` active range. Then `buildTitleParts` (`store/title.ts:26`), and on a timeline `timeToCoord` (`timeline-positioning.ts:60`). |
| c | `visibleRange` holds only hidden days | `trimHiddenDays` (`date-profile/steps.ts:395`), given `null` |

### B8. Timeline: on week, month or year slots, an event's ends are judged by a day that isn't its own

Found by the review's finding 7. On these axes an event is rounded out to whole slots, and then
`isStart` and `isEnd` are decided by whether the *rounded* edge's day is hidden
(`TimelineLaneSlicer.ts:169–172`). January 2026, `slotDuration: { weeks: 1 }`, `hiddenDays: [6]`: an
event on Monday the 5th is rounded to Sunday the 4th to Sunday the 11th. The day before that end is a
Saturday, so `isEnd` is false. It is false for every event in the view. `isEndResizable` needs `isEnd`
(`useEventDisplay.ts:85`), so no event can be resized from its end, and each is drawn as continuing.

With month slots and one weekday hidden, it happens in the months that end on that weekday.

### B9. `slotMinTime` and `slotMaxTime` are read three ways

From phase 1's plan, which found two of the readings. A bound is a Duration, and three pieces of code
turn it into a time of day:

| Reader | How | `{ days: 0.5 }` | `{ days: 1, hours: 2 }` |
|---|---|---|---|
| The column's range, slat labels, a hit's time, Timeline's range (`dateEnv.add`) | whole days only | midnight | 02:00 the next day |
| The slat count, where a time is drawn, Timeline's visible hours (`asRoughMs`) | everything | noon | 26 hours |
| What events are sliced to (`computeActiveRange`, `event-segs/slicing.ts:162`) | `.milliseconds` only | midnight | 04:00 the *same* day |

They agree for `'09:00'`, `'26:00'` and `{ hours: 26 }`, which is how the docs write a bound. They
don't for a bound with a `days` part, which a Duration may have.

| Options | Result (Node) |
|---|---|
| TimeGrid, `slotMinTime: { days: 0.5 }` | 24 slats labeled 00:00 to 11:30, drawing noon to midnight. A 09:00 to 10:00 event is kept in the column and projected to `[0, 0)`: no height on the first paint, 15 px at the top once the slats are measured. |
| Timeline, `slotMinTime: { days: 0.5 }` | **No slots.** The hours are taken from midnight, 12 hours long, and every slot in them fails a test that counts from noon. |
| TimeGrid or Timeline, `slotMaxTime: { days: 1, hours: 2 }` or `'1.02:00'` | The last day's events are sliced to 00:00 to 04:00. A 09:00 event is outside that. Seen as the range the slicer is given, not run through a view. |

The zero height is the only way phase 1 found for an empty span to reach event placement, and its
step 2 waits for this.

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
- **An event whose days are all hidden is drawn on a week, month or year axis.** A Saturday-only event
  with Saturdays hidden and week slots is rounded to its week first, and the week has width. A day
  axis drops it. Kept as it is and pinned in step 0.
- **With `slotMaxTime: '26:00'`, events are sliced to two hours more than is shown** (04:00, the bound
  added twice). Nothing is drawn there: the timed slicer clips to the slots, and TimeGrid to its
  columns.
- **A header label's width is divided by `slotsPerLabel`** even when the label spans fewer slots (the
  10:00 label above one 15-minute slot). That is pixel sizing, held for FullGrid. The model keeps each
  header cell's real span for it.
- Two known bugs in the same file have `it.fails` specs already and are not part of this plan: #7026
  (`slotDuration: { days: 14 }` isn't aligned to weeks) and #4937 (`slotHeaderInterval` of a month
  over day slots). Both are in the option checks, which step 3 makes one function.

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
- **A zoned range keeps its wall-clock ends on a plain axis.** Only when a fold puts its projected end
  at or before its start is it projected as start plus real length (`date-model-plan.md`, "Projecting
  zoned ranges onto plain axes"). A New York 00:30 to 02:30 event on the fall-back day is still two
  wall-clock hours. That is slicing, before the axis.
- **The date profile's steps stay overridable** through `DateProfileGenerator`, and hidden days are read
  through its `hiddenDays` value so a custom class's override applies (`phase-10-date-profile.md`).
- **Both endpoints of an event come from the projection,** never `start + size`, so two events that
  meet share a bit-identical coordinate (`event-placement-study.md`; the comment on
  `computeSegHorizontals`). The one derived end is an event stretched to its minimum size.
- **What event placement shows may not change** (Adam's rule; `event-placement-plan.md`). For this
  plan that means: where today's coordinates are right, the new ones are the same numbers, to the bit.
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
from v4 and is where B1, B3, B4, B5, B6 and B8 live.

**What the day column does get right,** and the new model has to keep: a slot of whole units is
divided into equal units. The table's arithmetic comes to `units before the date / units per snap /
snaps per slot`, two divisions, and every event edge on a day axis is one of those numbers times the
slot width.

**TimeGrid.** The pieces are small and apart. `buildSlatMetas` (`timegrid/time-slat-meta.ts`) makes the
lines. `computeTimeTopFrac` (`time-geometry.ts`) places times. `processSlotOptions`, at the bottom of
`TimeGridCols.tsx`, works out the snaps, and the hit handler above it does the reverse arithmetic
inline. Nothing ties the three together, which is how B2 got in.

**What the tests pin.** Timeline's timed axis is well covered: 40 specs under "across DST" in
premium's `time-slots/timeline.ts` (30-minute, 2-hour and 90-minute slots, Lord Howe, Samoa, Sydney),
and DST cases in `date-click/`, `date-select/`, `event-drag/` and `event-resize/`. The day axis has a
handful: week and month slots in `visible-range/timeline.ts`, one click on a week slot. Hidden days on
a timeline are tested only in the DOM snapshots (`weekends: false`, day slots). TimeGrid's
`time-slots/` specs use slots that divide the hours, or count odd ones without checking where anything
is (`time-slots/slot-duration.ts:10`). Nothing tests a null active range, except one spec that pins
the old profile staying (`visible-range/date-profile-locks.ts:289`).

## The proposed model

### 1. A slot bound has one reading

`slotMinTime` and `slotMaxTime` become milliseconds where the options are refined:

```ts
// options/options.ts, in place of `createDuration` for the two bounds
function createSlotBound(input: DurationInput): Duration | null {
  const duration = createDuration(input)

  return duration && createDuration(asRoughMs(duration)) // milliseconds only
}
```

A refined option keeps its identity while its raw value is unchanged, so the date profile generator's
memo is not disturbed. Doing this where the generator's props are built would give it a new object on
every pass.

With only milliseconds in it, `dateEnv.add`, `asRoughMs` and `.milliseconds` give the same number, so
no reader changes. `{ days: 0.5 }` behaves as `'12:00'` does today, and `{ days: 1, hours: 2 }` as
`'26:00'`. Run in Node: with `'12:00'` the column starts at noon, the 09:00 event isn't in it, the 24
slats are labeled 12:00 to 23:30, and the timeline has 12 slots. A bound written as hours and minutes
is already milliseconds only, so nothing changes for it.

Then the column's range and the projection's bounds are one pair of numbers. Inside them the
projection strictly increases, so no event in a column has zero height. That closes phase 1's route.

### 2. Timeline: slots made of units

```ts
// timeline/timeline-date-profile.ts, which keeps its name and loses two thirds of its lines

export interface TimelineSlot {
  key: string // as today: the moment on a timed axis, the date on a day axis
  date: PlainMs // what it's labeled by. On a day axis its first day, shown or not
  start: PlainMs | ZonedMs // its span, in the axis's kind: moments on a timed axis, days on a day axis
  end: PlainMs | ZonedMs
  held: number // on a day axis, how many of its units have a shown day. 1 on a timed axis
  isMajor: boolean
}

export interface TimelineDateProfile {
  // from the options (part 5)
  slotDuration: Duration
  labelInterval: Duration
  slotsPerLabel: number
  snapDuration: Duration
  snapsPerSlot: number
  isTimeScale: boolean
  largeUnit: string | null

  unit: Duration | null // a day axis's unit: one day, month or year, whichever slotDuration is written in
  unitsPerSlot: number
  normalizedRange: DateRange // plain, as today. On a day axis, what segs are cut to
  timeWindowMs: number // as today
  slots: TimelineSlot[]
  cellRows: TimelineHeaderCellData[][] // each cell spans `colspan` slots, as today
  isDayShown: (day: PlainMs) => boolean // not hidden, and in the view's render range
}
```

Gone: `snapDiffToIndex`, `snapCnt`, `slotCnt`, `headerFormats`, `headerFormatUnits`, and
`TimelineSlot.range`.

**The unit** is the smallest part of `slotDuration`: a day for `{ days: 2 }` and `{ weeks: 1 }`, a
month for `{ months: 3 }` and `{ years: 1, months: 6 }`, a year for `{ years: 2 }`. It is what
`greatestDurationDenominator` gives, with a week counted as seven days. A snap is always a whole number
of units, because `wholeDivideDurations` only accepts a snap in the slot's own unit.

A day-axis slot is built by stepping `slotDuration`, as today, and counting its units:

```ts
for (let start = normalizedRange.start; start < gridEnd;) {
  const end = dateEnv.add(start, slotDuration)
  let held = 0

  for (let unitStart = start; unitStart < end;) {
    const unitEnd = dateEnv.add(unitStart, unit)

    if (hasShownDay(isDayShown, unitStart, unitEnd)) {
      held += 1
    }

    unitStart = unitEnd
  }

  if (held) { // a slot exists if any of its days is shown (B3)
    slots.push({ key: markerKey(start), date: start, start, end, held, isMajor: isMajorUnit(start, majorUnit, dateEnv) })
  }

  start = end
}
```

Units are stepped with `dateEnv.add`, so they are the calendar system's months and years.

A timed slot is `buildTimeAxis`'s range, untouched, with `held: 1`.

**Where a date falls.** One function for both kinds. The search and the timed line are today's
`computeMsSlotCoverage`:

```ts
// How many slots come before a date. 0 before the axis, slots.length after it.
// A date that isn't shown is where its neighbors meet
export function dateToSlot(axis: TimelineDateProfile, date: PlainMs | ZonedMs, dateEnv: DateEnv): number {
  const { slots, unitsPerSlot, snapsPerSlot } = axis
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

  if (axis.isTimeScale) { // by its share of the slot's real length
    return index + (date - slot.start) / (slot.end - slot.start)
  }

  const before = countUnitsBefore(axis, slot, date as PlainMs, dateEnv)

  return slot.held === unitsPerSlot
    // every unit is shown. Divided as the snap table divided, so no coordinate moves by a bit
    ? (index * unitsPerSlot + before) / (unitsPerSlot / snapsPerSlot) / snapsPerSlot
    : index + before / slot.held
}

// The slot's shown units before a date. A date inside a unit counts the share of its shown days
function countUnitsBefore(axis: TimelineDateProfile, slot: TimelineSlot, date: PlainMs, dateEnv: DateEnv): number {
  let before = 0

  for (let unitStart = slot.start as PlainMs; unitStart < date;) {
    const unitEnd = dateEnv.add(unitStart, axis.unit)

    if (unitEnd <= date) {
      if (hasShownDay(axis.isDayShown, unitStart, unitEnd)) {
        before += 1
      }
    } else {
      const shownMs = countShownMs(axis.isDayShown, unitStart, unitEnd)

      if (shownMs) {
        before += countShownMs(axis.isDayShown, unitStart, date) / shownMs
      }
    }

    unitStart = unitEnd
  }

  return before
}
```

Why two return lines for a day slot:

- **A slot with every unit shown** is what today gets right. Today's value at a unit boundary is the
  count of shown units before it, divided by the units per snap, then by the snaps per slot. The first
  line is those operations. Written as `index + before / held` it is the same number on paper and a
  different one in the last bit: it differed from today at 37,184 of 802,870 unit boundaries, on slots
  as ordinary as 3 days, a week and a quarter.
- **A slot with a unit missing** has no result today worth keeping. The second line gives exactly
  `index + 1` when every held unit is before the date, so an event that ends on a hidden day at a
  slot's end meets the next slot's start to the bit. The first line, used there, was off by one bit
  in 30 of 1.8 million days in the prototype's first run.

Every event edge on a day axis is on a unit boundary (events are rounded to days, and to the unit on
week, month and year slots), so `before` is a whole number for them. The share of a unit's shown days
is only reached by the now indicator and the first scroll, and is B6's fix.

**Which date a position means.**

```ts
export interface TimelineSnap {
  range: DateValueRange // its dates: moments on a timed axis, days on a day axis
  start: number // its cell: from part `start` to part `end` of the slot's `of` equal parts
  end: number
  of: number
}

// `index` and `fraction` are what the pixel half (and FullGrid's `hit`) gives: a slot, and how far into it.
// null where there's no date to pick: past the axis, in the part of a timed slot past its real length,
// or over days outside the active range
export function slotToSnap(
  axis: TimelineDateProfile,
  index: number,
  fraction: number,
  activeRange: DateRange | null,
  dateEnv: DateEnv,
): TimelineSnap | null
```

A position on a boundary belongs to the cell that starts there. The choice is made from `fraction`
alone, never from `index + fraction`:

- **A timed slot:** today's arithmetic exactly. The snap is `Math.floor(fraction * snapsPerSlot)`, its
  moments are cut at the slot's end, an empty one is `null`, and its cell is the nominal snap,
  `{ start: snap, end: snap + 1, of: snapsPerSlot }`, even when its real time is shorter. The pinned
  behaviour stays.
- **A day slot with every unit shown:** the same expression, so equal snaps, as today. Its dates are
  `slot.start` plus that many `snapDuration`s, and one more.
- **A day slot with a unit missing:** `Math.floor(fraction * slot.held)` is which of its shown units is
  under the position. The snap is the one that unit is in, stepping `snapDuration` from the slot's
  start.

Then, for both kinds of day slot:

1. If the snap starts on a day that isn't shown, it starts on its first shown day.
2. Both ends are cut to the active range.
3. If that changed nothing, the cell is the nominal snap. Otherwise it is the shown units of the slot
   between the two dates, `{ start: countUnitsBefore(start), end: countUnitsBefore(end), of: slot.held }`.
4. If the position isn't inside the cell, the result is `null`: it is over days that can't be picked.

The pixel half is today's `computeTimelineHitData`, with the snap's cell in place of the snap index:

```ts
const x = isRtl ? canvasWidth - positionLeft : positionLeft
const slatIndex = Math.floor(x / slotWidth)
const slatLeft = slatIndex * slotWidth
const snap = slotToSnap(tDateProfile, slatIndex, (x - slatLeft) / slotWidth, dateProfile.activeRange, dateEnv)

if (!snap) {
  return null
}

const partWidth = slotWidth / snap.of
const startCoord = slatLeft + partWidth * snap.start
const endCoord = startCoord + partWidth * (snap.end - snap.start)
```

For a nominal snap `partWidth` is today's `snapWidth` and the last line multiplies by 1, so the rect is
today's, to the bit. `HitDragging` intersects that rect with the dragged element to choose where a drag
starts, which is why it is kept.

`timeToSlot(axis, time, activeStart, dateEnv)` is the date half of today's `timeToCoord`: which date a
`scrollTime` means (through the zone on a timed axis, the start of the day on a day axis), then
`dateToSlot`.

**Worked examples,** run with the prototype.

B1's calendar:

| | Today | Proposed |
|---|---|---|
| Slots | Monday, Wednesday | Monday (holds 1 of 2 units), Wednesday (holds 2) |
| Monday, Tuesday, Wednesday, Thursday, Friday | 0, 0.5, 0.5, 1, 1.5 | 0, 1, 1, 1.5, 2 |
| Slot 0, fraction 0.75 | Tuesday (hidden) | Monday to Tuesday, the whole slot |
| Slot 1, fraction 0.25 | Wednesday | Wednesday to Thursday, the first half |
| Slot count | 1.5 | 2 |

Monday fills its slot, because it is all the slot holds. That is the timed axis's rule (a slot is as
wide as the others, and what it holds shares the width), applied to units.

2026 in quarter slots with month snaps: February 1 at 1/3, March 1 at 2/3, as today. February 15 at
0.5 (14 of 28 days into the second third; today's 0.5 is 45 days over 90, right by accident). Fraction
0.34 of the first slot is February, 0.32 is January.

2026 in month slots with weekends hidden: 12 slots where today has 8. August 31 at 7.95, where today
puts it in September. A hit in February gives February 2 (its first shown day) to March 1.

January 2026 in 7-day slots (after step 6): the last slot holds January 29, 30 and 31, a third each. A
hit anywhere in it is January 29 to February 1, where today's is thrown away. With `validRange.end` on
January 31: over the 29th or 30th the hit is January 29 to 31 and its cell is the first two thirds;
over the 31st there is none.

### 3. Slicing and flags

- **The timed slicer (`sliceMoments`) is not changed,** apart from calling `dateToSlot`. It clips to
  the first slot's start and the last slot's end, in moments, with its guard for an axis with no
  slots, and keeps `startMs` and `endMs`. Its flags keep today's rule, including the millisecond
  before the end.
- **The day slicer** rounds the range to days, and to the unit on week, month and year slots, with
  today's `normalizeRange` unchanged. It keeps the range if `dateToSlot(start) < dateToSlot(end)`, and
  cuts it to `normalizedRange`.
- **Flags on a day axis of day slots:** today's rule, unchanged. The edge is the event's own, and its
  day isn't hidden.
- **Flags on week, month and year slots (B8's fix):** the edge is the event's own. The day test goes.
  On these axes the bar is rounded out to whole slots, so the event's real end is inside the bar, and
  whether the slot's last day is hidden says nothing about the event. This only ever turns a false
  flag true. Slots recovered by B3 need a rule here in any case: under today's, every event in a week
  that starts on a hidden Sunday would have no start.
- The event range's own `isStart` and `isEnd` are still ANDed in by `sliceEventRangesToSegs`.
- `computeSegHorizontals`, the two now indicators and the scroll code call `dateToSlot` and multiply by
  the slot width, in that order, as today. The minimum-width branch is untouched. The `isTimeScale` and
  `startMs != null` choices between two projections go. `msToCoord` goes. `dateToCoord` keeps its one
  conversion (a plain date goes through the zone on a timed axis) and the multiplication.
- `computeSlotWidth`, `TimelineSlats` and the scroll limits read `slots.length`.
- A slot's moment goes to `useSlotMeta` and to header formatting only on a timed axis:
  `tDateProfile.isTimeScale ? slot.start : undefined`, at the two places that read `slot.range?.start`
  today. On a day axis they get the plain date, as today.

### 4. Header cells and slot hooks

`cellRows` is built as today. A cell's key, text and `data-date` come from the slot's `date`, its
first day, shown or not, so a recovered slot lines up with its neighbors. Two things read a different
day:

- **A nav link** goes to the cell's first shown day. A slot of Sunday and Monday with Sundays hidden
  links to Monday.
- **`isDisabled`** (after step 6) is true when none of the slot's shown days is in the active range.
  Today it is judged by the first day, so the first week slot of a month that starts midweek is
  marked disabled though its days can be seen and, after step 6, picked.

`isToday`, `isPast`, `isFuture` and the hook's `date` stay on the slot's own date.

### 5. The builder, in three parts

| File | Holds | Lines today |
|---|---|---|
| `timeline/slot-options.ts` | `resolveSlotOptions(currentRange, dateEnv, options)`: the checks and warnings, the stock durations, the automatic `slotDuration` and `slotHeaderInterval`, the snaps, the unit. Returns the option fields above. | about 190 |
| `timeline/header-formats.ts` | `resolveHeaderFormats(labelInterval, currentRange, dateEnv, options)` and `buildHeaderRows(slots, formats, units, …)` | about 260 |
| `timeline/timeline-date-profile.ts` | the types, `buildTimelineDateProfile` (now: call the two above, build the slots, return the object), `dateToSlot`, `slotToSnap`, `timeToSlot`, `normalizeRange`, `isValidDate`, `isNowInTimelineRange` | about 300 |

Each part is a function of values that returns values. Nothing takes a half-built profile.
`timeline/timeline-time-axis.ts` stays as it is. `timeline/slot-coverage.ts` goes.

### 6. TimeGrid: one small object

```ts
// timegrid/time-slat-meta.ts

export interface TimeGridAxis {
  minMs: number // slotMinTime and slotMaxTime, from the day's start
  maxMs: number
  slotMs: number
  snapMs: number
  snapsPerSlot: number
  slats: TimeSlatMeta[]
}

export function buildTimeGridAxis(
  slats: TimeSlatMeta[], // from buildSlatMetas, memoized on its own as today
  slotMinTime: Duration,
  slotMaxTime: Duration,
  slotDuration: Duration,
  snapDuration: Duration | null,
): TimeGridAxis

// The share of the slats' height that comes before a time of day:
// 0 at slotMinTime, 1 at the last slat's end. In slats, it is this times slats.length
export function timeToShare(axis: TimeGridAxis, timeMs: number): number {
  return Math.max(0, Math.min(timeMs, axis.maxMs) - axis.minMs) / (axis.slats.length * axis.slotMs)
}

export interface TimeGridSnap {
  startMs: number // its times, from the day's start
  endMs: number
  index: number // which snap of its slat
}

// null above the first slat, and at or past slotMaxTime: the unused part of a last slat
export function slatToSnap(axis: TimeGridAxis, slatIndex: number, fraction: number): TimeGridSnap | null {
  const { minMs, maxMs, slotMs, snapMs, snapsPerSlot } = axis
  const index = Math.floor(fraction * snapsPerSlot) // from the fraction alone, as today

  if (slatIndex < 0 || minMs + (slatIndex + fraction) * slotMs >= maxMs) {
    return null
  }

  const startMs = minMs + (slatIndex * snapsPerSlot + index) * snapMs

  return { startMs, endMs: Math.min(startMs + snapMs, maxMs), index }
}
```

**`timeToShare` is today's `computeTimeTopFrac` with one number changed:** the denominator is the
slats' real span, not `max - min`. Callers multiply it by `slatHeight * slats.length`, as today.

- Where the slot divides the hours, `slats.length * slotMs` and `maxMs - minMs` are the same integer.
  The subtraction, the division, the clamps and the multiplication are today's, so every edge is
  today's, to the bit, and so is everything placement does with it.
- Where it doesn't, the slats' span is longer than the hours, and a time lands on its line. In B2's
  calendar: 10:00 is at 2/3 of three slats, which is 200 px. 10:15 at 250 px.

The first version returned slats, `(time - min) / slotMs`, and multiplied by the slat height. That
reorders the arithmetic and moved the edge in the review's example by a bit, which the minimum-height
branch turned into an overlap. It is not done.

`slatToSnap` in B2's calendar: slat 2, fraction 0.1 gives 10:00 to 10:15. Fraction 0.6 gives `null`.
The hit's rect stays the nominal snap cell, as on Timeline.

The last slat is still drawn whole, as in v6, with nothing in its lower part. TimeGrid doesn't stretch
a short slot the way Timeline does, because its rule is a wall-clock scale that is the same all the way
down. Making that slat shorter is a track size, which is FullGrid's.

`TimeGridLayout` builds the axis beside `slatMetas`, in a second memo, so a change to `snapDuration`
alone makes a new axis and the same slats: no slat or label hook runs again. The axis goes down in
place of `slatCnt` to `computeFgSegVerticals` (through `TimeGridCol`'s `computeSegVerticals`), the two
now indicators and the scroll projection. `TimeGridCols`'s hit handler keeps the column lookup and the
pixel division, and calls `slatToSnap`. `processSlotOptions`, `computeDateTopFrac` and
`computeTimeTopFrac` go.

TimeGrid's labels don't span: every slat has a header cell, labeled or empty (`isLabeled`). Unchanged.

### 7. A view with no valid date

A `null` active range becomes a state every reader handles, as `follow-ups.md` asked. The type already
says `DateRange | null`, and MultiMonth already makes one per month outside `validRange` (#8134), so
the day grid, the day-table model, `getDateMeta` and `HitDragging` cope.

**`build` says so itself.** The first version kept `validRange` untrimmed and expected the active
range to come out `null`. It doesn't: the month's render range keeps its interior Saturdays, so a
`validRange` of one hidden Saturday intersects it.

```ts
// date-profile/steps.ts, in build()
let shownValidRange = gen.trimHiddenDays(validRange) // null: every valid day is hidden

validRange = shownValidRange || validRange // usable bounds either way
…
activeRange = shownValidRange ? intersectRanges(activeRange, validRange) : null
isValid = Boolean(shownValidRange) && rangesIntersect(currentInfo.range, validRange)
```

The toolbar's three probes (`toolbar/toolbar-props.ts:17`) go through the same lines and get
`isValid: false`. The midnight probe (`CalendarStore.ts:561`) compares the same value `build` stores,
`trimHiddenDays(range) || range`, or an unchanged all-hidden range would look changed every night.

**The readers.** The first version's table, with the three it missed (marked):

| Reader | With no active range |
|---|---|
| `store/title.ts` | the title is of the current range |
| `api/ViewImpl.ts` `activeStart`, `activeEnd`; `date-profile/dates-set.ts` | both are the current range's start, as Dates and as strings (question 3 for Adam) |
| `store/CalendarStore.ts:535`, `:743`; `store/reducers/event-store.ts` | nothing to expand; `currentDate` becomes the current range's start |
| `store/reducers/event-sources.ts`; premium's `resource-source.ts` | a source that needs a range isn't fetched. `addSources` already works this way. |
| **`timeline/TimelineLaneSlicer.ts:128`** | no framing: no segs of any kind, interactions included. Timeline and ResourceTimeline |
| **`day-table/now-indicator.ts:23`** | no now indicator. Both TimeGrids |
| **`views/view-props.ts:113`** (a custom view's `sliceEvents`) | no ranges, before slicing. Inverse backgrounds too |
| `list/components/ListView.tsx` | no days: the empty-list message |
| `timeline/timeline-positioning.ts:60` | scrolls to the start |
| premium's `resource-filtering.ts`, from three views | no event is in range |
| the store's midnight probe (`CalendarStore.ts:571`) | installs the new profile. Its guard exists only because views couldn't render one. `visible-range/date-profile-locks.ts:289` pins the old profile staying, and is rewritten. |

The view draws its days, all disabled. (c) is left as an error, with a message that says a
`visibleRange` of only hidden days has no days to show. See question 4.

**Why this waits for phase 4.** A source that needs a range isn't fetched while there is none, and
initial event arrays aren't loaded either. When validity comes back through navigation, the reducers
fetch. When it comes back through `setOption('validRange', …)` or a reset of the options, they don't:
they react to five action names, and an option change isn't one. Run: the event-source reducer
returns its input for `SET_OPTION` and `RESET_OPTIONS`. Today that state can't be reached, because the
calendar has already thrown. After this step it could be: a valid calendar with no events until the
next navigation.

That is one case of a bug phase 4's plan already has ([data-lifecycle-plan.md](data-lifecycle-plan.md),
B2: an option that moves the dates fetches nothing and expands nothing), and its step 6 fixes it with
one signal from the dates stage in place of the lists of action names. Carrying a special case for
"none to some" here would add a fourth list for that step to delete, and would need the previous
profile in three reducers that don't have it.

So this step comes after that one, and asks two things of it:

- its signal fires when the active range goes from none to some, and from some to none, under any
  action (its comparison of the two active ranges has to take `null`);
- its fetch and its expansion skip a `null` range.

That plan is under review too. If its step 6 changes shape, the requirement is the same: whatever
tells the reducers the dates moved must cover this.

### 8. MultiMonth's month profiles

`splitDateProfileByMonth` (`multimonth/components/MultiMonthView.tsx:170`) builds a `DateProfile` per
month by hand, in the view. It moves to `date-profile/month-profiles.ts` as
`buildMonthDateProfiles(dateProfile, hiddenDays, dateEnv, fixedWeekCount, showNonCurrentDates)`, with
unit tests. Same output.

It keeps its four `skip` calls. The first version replaced them with `hiddenDays.trim`, and that is a
different override: a custom generator that overrides only `trimHiddenDays` to return its input would
then keep weekend days at a month's edges. `hiddenDays.skip` is the same method the four calls reach
today.

I had only the phasing doc's one line on this, not the second pass's own words, so the scope is my
reading.

## Checked with a prototype

The model above was written as a prototype and run against today's functions in Node. The scripts are
in the scratchpad, not the repository. Step 4 runs the same comparison against the real code.

**Timeline's day axis.** 6,008 axes: 6,000 random and 8 chosen. Views from one day to several years.
Slots of 1 to 21 days, 1 to 3 weeks, 1 to 18 months, 1 and 2 years, and mixed units. A snap that
divides the slot, or none. Hidden days in about half of them, a `validRange` in about one in eleven.
Four in ten are made to start on a unit and hold whole slots, so that enough of them are axes today
gets right. 3,344 axes have a unit of a day, 1,786 of a month, 878 of a year.

2,653 of the axes are ones today gets right: the same slots, every unit of every slot shown, the
slots covering the range exactly. On those, exact comparisons, no tolerance:

| Compared | Count | Different |
|---|---|---|
| A unit boundary's pixel position, at 5 slot widths | 802,870 | 1,339 |
| A hit that is valid today, through the pixel entry point: its dates, its slot, both edges of its rect. At every snap boundary, 1e-9 px to each side, and a random point; left-to-right and right-to-left; 5 widths | 2,684,348 | 8 |
| An event's seg: its dates and flags, by today's flag rule | 92,589 | 3 |
| The same, by B8's flag rule | 92,589 | 1,040 |
| A seg's pixel range, through `computeSegHorizontals` and its minimum width | 461,835 | 1,172 |

What differs, all of it:

- **Mixed units.** 1,330 positions, 1,154 pixel ranges and the 3 segs are on slots of
  `{ years: 1, months: 6 }` or `{ months: 1, days: 15 }`. Today's arithmetic is rough there (B6). A fix.
- **One axis, chosen to find it.** 9 positions and 18 pixel ranges, by one bit: 9 days in 3-day slots
  with Thursday to Saturday hidden, so a whole slot is hidden. The table subtracts the hidden slot
  after dividing by 3, and the model before. It needs a slot of 3, 5 or 6 days hidden whole, which
  the weekdays allow only on an axis a few slots long. None of the 6,000 random axes had one. Listed
  as a known difference. Step 4 compares placements on that shape and stops if they differ.
- **The 8 hits** are right-to-left, at a position one bit short of a slot's edge, where today's
  arithmetic steps into the next day and that day is hidden. Today reports the hidden day. The model
  gives no hit. A fix, of B1's kind.
- **The 1,040 flags** each go from false to true, on a week, month or year axis with hidden days. B8.

Also on those axes, 31,572 hits that today are thrown away for reaching outside the active range:
1,138 now give the part inside it, and 30,434 are over disabled days and give none.

On all 6,008 axes: 2,257,311 days checked for order, a width for every shown day, none for a day that
isn't (day units), and the range's end at `slots.length`; and on the 3,355 changed axes, 240,316
random hits that each start on a shown day, sit inside the active range, and have a cell that holds
the position. No failures.

**Timeline's timed axis.** 75 New York axes: spring forward, fall back and January; five slot and snap
pairs from 30 minutes to 3 hours, 90-minute slots with 30-minute snaps among them; five windows
including negative hours, `26:00` and a start in the gap; Wednesday hidden. 37,875 positions and
184,328 hits, boundaries and both directions as above: all the same, to the bit.

**TimeGrid.** 4,000 random option sets (bounds, slots from 5 minutes to 7 hours, five slat heights,
up to 14 events cut to the column, many touching). 2,458 divide the hours: 7,374 sets of verticals
are the same to the bit, with `eventMinHeight` 15, 0 and held back; 44,244 placement results from the
real adapter are the same (`eventMaxStack` unset, 1 and 2; strict order and not). 1,542 don't divide:
all 53,825 slat times land on their line. No event in a column had zero height.

Hits, on 3,000 more sets: 4,450,352 on divisible axes, all the same, rect included. On the others, of
2,654,628 hits, 38,682 end past the maximum today; the model gives none for the 26,607 of them at or
past the maximum line and cuts the rest to it. Where today's hit is inside the hours, the model's is
the same.

## What FullGrid is handed

From `~/Code/fullgrid-planning`: "Project a date into an ordered slot interval, then use
`edge(index + fraction)`. Invert with `hit` and let the calendar reject illegal times or apply
snapping." (`Architecture.md`, "Windowing and data".) `hit` returns `{ index, fraction }`, apart
(`proposal/grid.d.ts:39`).

| FullGrid asks for | The model gives |
|---|---|
| `series(items, { key })` | `slots` and `slats`, each with a `key` |
| `uniform` width, and a label's width over the `n` slots it covers | `slotsPerLabel`, and each header cell's `colspan` |
| `tiers` | `cellRows`: each cell is a run of `colspan` slots. Today's rows merge independently of each other: a week label that starts January 29 crosses the February header above it. FullGrid's tiers group within their parents (`proposal/API.md:305`). Turning one into the other is the adapter's job. |
| a track position for `x.slice(a, b)` and `x.edge(p)` | `dateToSlot`; `timeToShare(axis, t) * slats.length` |
| `x.hit(px)` gives `{ index, fraction }`; the calendar rejects or snaps | `slotToSnap(axis, index, fraction, …)`, `slatToSnap(axis, index, fraction)`: `null`, or the dates and the snap's cell |
| print ranges in track positions | the same numbers |

Nothing in the model is a pixel, a width, a window or an estimate.

One thing to know for that adapter: this phase keeps the *order* of today's pixel arithmetic (a
position times the slot width; a share times the total height) because placement depends on its last
bit. `edge()` will do its own arithmetic, for every view at once. That is a change to every event
coordinate, and it needs its own comparison against placement results, in that plan.

## Where the line runs

| File | Changes now (the calendar's half) | Held for FullGrid (untouched) |
|---|---|---|
| `options/options.ts` | the two bounds' refiner | |
| `timeline/timeline-date-profile.ts` | all of it | |
| `timeline/slot-coverage.ts` | folded into `dateToSlot`; the file goes | |
| `timeline/timeline-time-axis.ts` | nothing | |
| `timeline/timeline-positioning.ts` | `computeSnapRange` and the date half of `timeToCoord` move to the model. `dateToCoord`, `computeSegHorizontals` and `computeTimelineHitData` keep their pixel halves (the multiplication, the clip, `eventMinWidth`, the RTL flip, the rect) and call the model. `msToCoord` goes. | `computeSlotWidth`, `timeToScrollX`, `computeTimelineScrollX`, `clampScrollX` |
| `timeline/TimelineLaneSlicer.ts` | calls `dateToSlot`; the day path's flag rule. Both paths stay. | |
| `timeline/slot-estimate.ts`, `timegrid/slat-estimate.ts` | | all |
| `timeline/components/TimelineHeaderRow.tsx`, `TimelineHeaderCell.tsx` | the nav link's date | the rest: widths, sticky labels, measuring |
| `timeline/components/TimelineSlats.tsx`, `TimelineSlatCell.tsx` | `slots.length`; the slot's moment on a timed axis only | the rest |
| the Timeline and ResourceTimeline views and layouts, `useResourceTimelineScroll.ts`, `virtual/` | the two view files read `slots.length`; the two layouts' hit handlers pass the active range | the rest |
| `timegrid/time-slat-meta.ts` | gains the axis, `timeToShare`, `slatToSnap` | |
| `timegrid/components/time-geometry.ts` | `computeDateTopFrac` and `computeTimeTopFrac` go | `computeSlatHeight`. `computeNowIndicatorDayDate` stays too: it's a date question. |
| `timegrid/components/TimeGridCols.tsx` | the hit's dates come from `slatToSnap`; `processSlotOptions` goes | the column lookup and pixel division |
| `timegrid/components/TimeGridCol.tsx`, the two now-indicator components | take the axis in place of `slatCnt` and the profile | the rest |
| `timegrid/seg-placement-adapter.ts` | `computeFgSegVerticals` takes the axis. Its arithmetic is not reordered. | `eventMinHeight`, `isShort` |
| `timegrid/components/TimeGridLayout.tsx` | builds the axis; the scroll projection calls `timeToShare` | the rest |
| `TimeGridLayoutNormal.tsx`, `TimeGridLayoutPannable.tsx` | pass the axis down in place of `slatCnt` | the rest |

## What stays

- Every public option and its meaning, `CalendarApi` and the view object's types, and the rendered DOM
  and class names, except in the calendars the bugs above describe.
- Every event coordinate, to the bit, on every axis today gets right.
- `buildTimeAxis` and everything the DST specs pin, including the part of a slot past its real length.
- The timed slicer's clip, in moments.
- `normalizeRange`, and so how an event is rounded on week, month and year slots.
- The automatic choice of `slotDuration`, `slotHeaderInterval` and header formats, and its warnings.
- Slot keys and header cell keys, so nothing remounts.
- `DateProfileGenerator`, its steps and its memo key.
- The names `TimelineDateProfile` and `tDateProfile`, so the held layout files change by a few lines
  and not by a rename.

## Alternatives considered

- **One model for both views.** They share the idea, not the code: Timeline's slots are moments or
  units with hidden stretches, and TimeGrid's are equal wall-clock steps with at most one short one. A
  shared type would need both, and TimeGrid's model is 30 lines.
- **Fix the snap table instead of removing it.** Counting snaps by their shown days would fix B1. It
  wouldn't fix B3 or B6, and it keeps two ways of placing a date.
- **Share a slot by its shown days** (the first version). Right for day slots, where a unit is a day.
  It moves month and year boundaries inside longer slots, which are right today.
- **One formula for every day slot.** `index + before / held` is off by a bit on slots today gets
  right. The two-division form is off by a bit at the end of a slot with a unit missing. Each is used
  where it is exact.
- **Leave a slot's unshown days as empty space** (today's look for a slot that sticks out of the
  range), and only trim the hit. Then a week slot with weekends hidden would be 2/7 empty, which is
  what #6925 complains about.
- **Return pixels from the model.** It's what the functions do today, and it's the part FullGrid
  replaces.
- **Return slats from TimeGrid's projection.** It reads better and reorders the arithmetic. See part 6.
- **Fix a bound's reading in each reader.** Three readers today, and the next one would have to know.
  One number at the source is smaller and can't drift.
- **Judge a rounded event's ends by its own first and last day** (for B8). Prototyped: it changes
  2,823 flags where the proposed rule changes 1,040, and it turns flags *off* for an event whose own
  last day is hidden, on an axis where that day isn't drawn as a day at all.
- **An empty range in place of `null`** for B7. Most readers would work unchanged, but MultiMonth's
  months already use `null`, titles would read "May 1 – April 30", and sources would be asked for a
  range with nothing in it.
- **Handle "no valid date" coming back, in this phase.** See part 7.

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes, one after the other;
the React packages' tests, after regenerating their source; the DOM snapshots against the step before;
and min+gzip size of the standard and scheduler bundles. A spec that changes from `it.fails` to `it`
is first shown to fail with its fix taken out.

The first version had seven steps. This has nine: the bound's reading is new (1), the Timeline
change is split into drawing (4) and hits (5) because the review found most of its problems in hits,
and #7930 is last and waits for phase 4 (8).

0. **Specs and a baseline. No source change.**
   - B1 to B9 as `it.fails`, each in a browser where it shows:
     - B1: the canvas as wide as its slats; a click reporting a shown day.
     - B2: an event's top on its line; `scrollTime` and the now indicator on theirs; a selection
       ending at `slotMaxTime`; no hit below the maximum line. Geometry added to
       `time-slots/slot-duration.ts`'s odd counts.
     - B3: week slots drawn with `weekends: false`; an event in a month that starts on a hidden day.
       Each on a complete interior week or month, so B4 isn't in it.
     - B4: an event in the last days of a month of week slots.
     - B5: a click in the last slot of a month of 7-day slots; and with `validRange` cutting a slot.
     - B6: the now indicator in a month slot, with `nowIndicator: true, nowIndicatorSnap: false`; and
       the first scroll of a year of months with `validRange.start` on January 31.
     - B7: its three calendars. (c) asserts the error's message.
     - B8: an event on week slots with Saturdays hidden has an end, and its end can be dragged.
     - B9: TimeGrid with `slotMinTime: { days: 0.5 }`: labels from 12:00, no 09:00 event, a 13:00
       event on its line. Timeline with the same: 12 slots. TimeGrid day with
       `slotMaxTime: { days: 1, hours: 2 }`: a 09:00 event is drawn.
   - A bug that doesn't show in a browser is taken off the list, and the plan says so.
   - Passing specs, in Node and in a browser, of what must not change and has no spec:
     - day-axis positions and hits with slots of several days, months and years, and smaller snaps:
       at boundaries and both sides, thirds and sevenths, right-to-left;
     - `isStart` and `isEnd` on day slots next to hidden days, and a hidden-only event on week slots;
     - how an event is rounded on a quarter slot (February 1 to 2 ends on May 1);
     - header spans with hidden days; hours past midnight (`slotMaxTime: '26:00'`);
     - slot and header hook dates, `isPast` and `isFuture` and header text in New York, with the last
       local evening, on a day axis and a timed one;
     - a timed event in the last evening of a New York timeline (finding 1's case);
     - a click in a timed slot longer than `slotDuration` (fall back, 2-hour slots);
     - disabled slots outside `validRange` (premium's `visible-range/scheduler-views.ts:97`, already
       there);
     - TimeGrid positions, `scrollTime`, the now indicator and hits where the slot divides the hours.
   - Snapshot fixtures for: a timeline of week slots, one of month slots, one of quarter slots with
     month snaps, one with `weekends: false` and 2-day slots, and a TimeGrid with
     `slotMinTime: '07:30'` and hour slots. Record the baseline and the sizes.
1. **A slot bound has one reading** (part 1). Fixes B9. Two refiners in `options/options.ts`. A Node
   spec that the profile's bounds are milliseconds only for `{ days: 0.5 }`, `{ days: 1, hours: 2 }`
   and `'1.02:00'`, and unchanged for `'09:00'` and `'26:00'`. No DOM change in any snapshot: none
   uses a bound with a `days` part. Phase 1's step 2 can follow this.
2. **TimeGrid's axis** (part 6). Fixes B2. Before the old functions go, both run on random options, as
   in "Checked with a prototype" but through the real `computeFgSegVerticals` and
   `buildTimeGridSegPlacements`: where the slot divides the hours, verticals, admission, hidden groups
   and `isShort` are equal exactly, with the height measured and assumed, and hits give the same times
   and rects; where it doesn't, every time lands on its line. Render-hook counts the same after a
   change to `snapDuration` alone. Expected DOM changes: event tops and heights in B2's calendars only.
3. **Timeline's builder in three parts** (part 5). No behaviour change, bugs included. The old profile
   fields are all still there after this commit. The old builder is kept beside the new one until
   both give equal profiles for random options (durations, slot and header options given and not,
   invalid ones, hidden days, hours, formats and user formatters, the cell cap at other values, time
   zones, DST days), then deleted. Compared by value: slots, rows and their text, and the warnings
   each printed, not formatter identities. No DOM change.
4. **Timeline: slots made of units, and one way to place a date** (parts 2 and 3). `snapDiffToIndex`,
   `snapCnt`, `slotCnt`, `slot-coverage.ts` and `msToCoord` go. Fixes B1's drawing, B3, B6 and B8.
   `isDayShown` is "not hidden" in this step; the view's range comes in step 6. Hits still use
   `computeSnapRange`, so B1's click stays `it.fails`. Before the old functions go, the day-axis
   comparison runs against the real code: positions, segs and pixel ranges, exact, on the shapes
   listed there, plus placement results through the real Timeline adapter with `eventMinWidth` at its
   threshold. The one-bit shape (a slot of 3, 5 or 6 days hidden whole) is generated on purpose; if
   any placement differs there, the step stops and the plan is revised. Timed axes must agree
   exactly. Expected DOM changes: calendars with a hidden day inside a slot of several days; the
   canvas width where slots were miscounted (three days in 2-day slots: 2 slots wide, was 1.5, and
   that expectation and its snapshot change here); the now indicator in month and year slots with
   snapping off; event end classes on week, month and year slots with hidden days.
5. **Timeline: one way back** (part 2's `slotToSnap`). `computeSnapRange` goes. Fixes B1's click. The
   hit comparison runs against the real code through `computeTimelineHitData`: every valid hit's
   dates, slot and rect equal, but for hits that report a hidden day today. Timed hits exactly, the
   pinned dead areas included.
6. **The ends of the range** (B4, B5). The axis's end rounds up, `isDayShown` includes the view's
   render range, hits are cut to the active range, and a slot's `isDisabled` follows its shown days
   (part 4). The two `it.fails.each` cases in `visible-range/timeline.ts:44` expect the other fix and
   are replaced: the active range is unchanged, the last days of the range have a slot and an event
   there is drawn, and an event before the active range isn't, with `slotDuration` in weeks and with
   only `slotHeaderInterval` in weeks. Its own step because Adam may choose the other fix (question 1),
   which is a change to the date profile and not to the axis.
7. **MultiMonth's month profiles** (part 8). Both versions run on random profiles (months, hidden days,
   `fixedWeekCount`, `showNonCurrentDates`, `validRange`) and on generators that override
   `skipHiddenDays` and ones that override `trimHiddenDays`, and must be equal. No DOM change.
8. **A view with no valid date** (part 7). B7 a and b. **After phase 4's "the dates moved" step.**
   Specs for each reader in the table, the toolbar's buttons, and the midnight probe going to none
   and back. And for coming back: at creation, through `setOption`, through a reset of the options,
   at midnight, with `refetchEvents` and through a time-zone change, each with an event array, a
   recurring event, a function source, and resources with `refetchResourcesOnNavigate` on and off.

Steps 1 and 7 depend on nothing else here. Step 2 follows 1. Steps 3 to 6 are in order. Step 8 depends
on phase 4, not on the others.

## Risks

- **A changed formula changes the last bit of a coordinate, and a floor turns that into a layout.**
  This is what the first version got wrong. Now: timed positions and TimeGrid's are today's
  operations; day positions on slots today gets right are today's operations but for one named
  shape. The comparisons in steps 2, 4 and 5 are exact, include placement results, and run against
  the real code. The DOM snapshots round to 0.1 px, so they would not catch a bit; the comparisons do.
- **The DST specs are the real protection for the timed axis,** and they only run in a browser. Steps 4
  and 5 keep the timed arithmetic statement for statement.
- **Hidden days from a custom generator.** `isDayShown` must read `dateProfileGenerator.hiddenDays`, not
  the option, so an override of `isHiddenDay` applies as it does today.
- **Render-hook counts.** B3 and B4 add slots that weren't drawn, so slot hooks run more in those
  calendars. Everywhere else the counts must not rise.
- **Walking a slot's units.** `dateToSlot` on a day axis steps the units of one slot before the date:
  at most 21 for the slots generated here, and none when the date is a slot's start, which it is for
  every event on week, month and year slots given as one unit. Counting a unit's shown days runs only
  for a date inside a unit.
- **B8 changes event classes and resizers** on week, month and year slots with hidden days. Anyone who
  styled around the missing end will see it.
- **B9 changes what a bound with a `days` part shows.** It becomes what the same bound written in
  hours shows today.
- **B7 touches the store and fetching.** Each reader's change is a guard of a line or two, but there are
  about fifteen, and TypeScript runs without `strictNullChecks` here, so it won't find one that's
  missed. The review found three that a search for `activeRange` missed, because they read it through
  `computeActiveRange` and `buildFraming`. Step 8's specs cover each row, in each view.
- **Step 8 depends on a plan that is itself under review.** If phase 4's step 6 is dropped, #7930 needs
  its own decision.
- **The fixes change what some calendars look like.** Anyone who worked around B1 or B2 (a CSS nudge, an
  adjusted `slotMaxTime`) will see the workaround show. The changelog says which options are affected.

## Success

- B1 to B6, B8 and B9 fixed as far as the answers below allow, each with a spec that failed before.
  B7 fixed in step 8.
- No other DOM change in the snapshots, and no render-hook count higher outside the fixed calendars.
- Every event coordinate equal to the bit on the axes today gets right, in the comparisons against the
  real code, with the one named shape checked at the level of placements.
- One function places a date on each axis, and one turns a position into dates. `isTimeScale` chooses
  between kinds (framing, formatting, which slicer), never between two projections.
- No file in the "held" column changes beyond the lines listed.
- min+gzip not larger than before step 0 for the scheduler bundle. The standard bundle may grow by
  step 1's refiner and step 8's guards. Not measured for this plan: step 0 records the starting sizes.

## Docs owed

For `fullcalendar-evals/queues/docs-changes-big-refactor.md`, once built:

- **The release's changelog:** B1 (#6925), B2, B3, B4, B5, B6, B8, B9 and #7930 as fixes, naming the
  options that show them.
- **`date-display/slotDuration.md`:** on a timeline, a slot of several days, months or years is shared
  equally by its days, months or years that have a shown day. In a time grid, a slot that doesn't
  divide the visible hours leaves the last one partly unused.
- **`date-display/slotMaxTime.md`, `slotMinTime.md`:** the same note for the time grid, that a
  selection never ends past `slotMaxTime`, and that a bound is a time of day however the Duration is
  written.
- **`date-display/hiddenDays.md`, `weekends.md`:** timeline slots of a week or longer.
- **`event-dragging-resizing/snapDuration.md`:** on a timeline, a snap starts on its first shown day
  and stops at the valid range.
- **The event render hooks' `isStart` and `isEnd`:** on week, month and year slots they say whether
  the view's range cut the event.
- **`date-navigation/validRange.md`:** what a view shows when none of its days is valid.
- **`date-display/datesSet.md`, `view-api/view-object.md`:** what `start`, `end`, `activeStart` and
  `activeEnd` are then.

## Questions for Adam

The review gave a view on the first five. It is noted with each.

1. **B4 and B5: cut the slots to the view, or grow the view to the slots?** Proposed: a slot that
   sticks out of the view's range holds only the days inside it, so March's last week slot is March 29
   to 31, and `datesSet`, the fetch range, the title and navigation don't change. The existing
   `it.fails` specs expect the other fix: the active range becomes the slots' range (March 1 to
   April 5). That changes `datesSet`, what is fetched and day and week titles, and neighboring pages
   would overlap. The review says cut.
2. **Hits in a timed slot with an odd real length** ("Seen, and left alone", first item). Keep what the
   spec pins, or make a hit the reverse of the drawing there too? Kept unless you say otherwise. The
   review says keep, and step 0 adds the long-slot case.
3. **With no valid date, what do `view.activeStart`, `view.activeEnd` and `datesSet` report?** Proposed:
   both are the current range's start, so the types don't change and an app that loads data for the
   range loads nothing. Inside, the range stays `null`. The review agrees.
4. **Should a `visibleRange` of only hidden days stay an error** (B7 c)? Proposed: yes, with a message
   that says so. The review agrees.
5. **TimeGrid, `slotMaxTime: '10:15'` with 30-minute slots:** a click on 10:00 selects 10:00 to 10:15,
   and a click below the 10:15 line does nothing. Proposed, since nothing past the maximum is shown.
   The review agrees.
6. **B9: a bound with a `days` part is read as a time of day,** so `slotMinTime: { days: 0.5 }` is
   noon and morning events are no longer drawn at the noon line. Proposed, in step 1. Phase 1's plan
   asks the same thing (its question 2), and its step 2 follows this one.
7. **#7930 waits for phase 4.** The phasing doc put it in this phase. Fixed here alone, a calendar
   that gets a valid date back through `setOption` would show no events until the next navigation. Is
   waiting right, or do you want it sooner with its own handling, to be replaced by phase 4's?

## Questions for the reviewer

1. Is the unit the right thing to share a slot by? Look for a `slotDuration` where
   `greatestDurationDenominator`'s unit doesn't tile the slot, or where a snap isn't whole units.
2. `dateToSlot` has two return lines for a day slot, chosen by `held === unitsPerSlot`. Is there an
   axis where an event's end on the first line must meet an event's start on the second, and doesn't,
   to the bit? (A slot's start is always the plain `index`.)
3. The one-bit shape: a slot of 3, 5 or 6 days hidden whole. Is "compare placements there, stop if
   they differ" enough, or should the slot carry the table's offset so the arithmetic is the same?
4. B8's rule (on a rounded axis, only the range's cut counts). Is there an event it gives the wrong
   look to?
5. A snap's dates: its start moves to its first shown day, its end is cut only at the active range.
   Is there a hit that reports days a user would not call the cell under the pointer?
6. `isDisabled` by a slot's shown days: does anything read it and expect the first day's answer?
7. Is the refiner the right place for B9, or does something read the two bounds before refinement?
8. Is the table of `null` active range readers complete now, counting readers that go through
   `computeActiveRange` and `buildFraming`?
9. Is making #7930 wait for phase 4 right, and are the two things asked of that step enough?
