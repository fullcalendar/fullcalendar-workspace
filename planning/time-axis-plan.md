# The time axes, in slot units (2026-12-23)

Status: implemented locally. See [implementation results](#implementation-results). [Slot precision and day grouping](#slot-precision-and-day-grouping) decided 2026-12-28, after three reviews
([time-axis-plan-review-1.md](time-axis-plan-review-1.md),
[time-axis-plan-review-2.md](time-axis-plan-review-2.md),
[time-axis-plan-review-3.md](time-axis-plan-review-3.md)). The third review's verdict is "ready with
the changes listed", and they are applied below. Its statements about today were then run again on
7.2.0: see "Run again on 7.2.0". Implementation and review notes follow. It is phase 2 of
[refactor-phasing.md](refactor-phasing.md).

## Implementation results

- TimeGrid keeps the final slat full height and ends events, selections and hits at the
  actual closing time. Day-valued bounds use the same wall-clock offsets everywhere.
- Timeline groups visible days independently of snap duration. The v7 compatibility
  exception keeps multiples of seven days on calendar intervals. Month fractions use
  actual boundaries, with one division for a shared edge to preserve stacking.
- The display policy applies to screen and print. Business hours and highlights retain
  their boundaries. Inverse fills shrink at event edges and keep partial view edges.
- MultiMonth builds month profiles independently of rendering. Empty active ranges
  clear stale requests, emit equal endpoints and recover when valid days return.
- D01 separates eligible days from the timed window. The fetch range covers both.
  Extended hours on date axes are checked before rounding, including events crossing
  either outer bound. At time precision only the drawing coordinates are projected.
  The indicator uses the same scale and hooks keep actual times.
- The first review checked 2,496 generated axes and 276,748 pointer samples in both
  directions. Targeted checks after the first corrections passed on each renderer
  (288 standard and 204 Scheduler). The second corrections passed 16 standard and
  40 Scheduler checks on each, including a resize starting outside the visible page.
  These runs overlap. The historical prototype counts below are separate from the
  implementation checks. We did not repeat every historical random comparison at each step.
- At final review, a start-only extension no longer changes whether the end passes the
  next-day threshold. Mixed inverse backgrounds use one frame in either definition order.
  All three checks failed on the prior build and passed on both renderers after the fix.
- The three-part builder split was completed after the geometry work. A temporary old/new
  comparison matched 3,000 generated profiles, 153,137 slots and 2,235 warnings. It compared
  rendered header cells, including their text, instead of formatter object identity.
  Cases included UTC and local time, DST transitions, hidden days, different week starts,
  custom formats and different limits on the number of slots. The old copy was then removed.

Scope: how Timeline and TimeGrid turn options into slots, where a date falls on them, which date a
position means, what the snaps are, and how header cells span slots. Also two date-side leftovers:
a view with no valid date (#7930), and MultiMonth's month profiles. "Today" means 7.2.0, the latest
release.

Paths starting `timeline/` are under `premium/packages/preact-scheduler/src/`. Paths starting
`timegrid/`, `date-profile/`, `datelib/`, `store/`, `options/` and `multimonth/` are under
`standard/packages/preact/src/`.

## Summary

Each axis answers five questions: which slots exist, where a date falls, which date a position means,
what the snaps are, and how header cells span slots. Today some of the answers disagree with each
other, and that is where the bugs are.

Two earlier versions of this plan replaced the arithmetic with a new model. Both reviews found the new
arithmetic changing results that are right today, by one bit, and a floor (`eventMinWidth`,
`eventMinHeight`) turning that bit into a different layout. So this version is smaller:

Keep the existing arithmetic for unchanged axes. Steps 0–6 cover geometry and default rendering.
Step 6a fixes calendar positions before adding the public precision option. The earlier reviews and prototype results predate the
decision below.

- **Timeline's timed axis** retains its DST-aware slots and exact projection.
- **Timeline's day axis** groups visible days independently of snaps. Calendar weeks and the v7
  multiples-of-seven exception keep their calendar boundaries. B1 and B3 change the grouping,
  and B4 rounds up the axis end without extending the view.
- **TimeGrid keeps its projection, with one number changed:** the denominator is the slats' real
  span. Where the slot divides the hours that is the same integer as today's. Where it doesn't, the
  result is exactly what today's code gives on the axis whose maximum is the last slat's end.
- **A hit keeps the slot's index and the fraction inside it apart,** as today and as FullGrid's `hit`
  returns them.
- **Timeline month and year positions (B6)** use actual calendar boundaries in step 6a,
  including slots that combine months or years with days. This corrects the existing projection
  as well as supporting the new precision modes. Decided 2026-12-29, after review.

Scope limits and dependencies

- Slots of part days (`{ days: 2.5 }`) keep their existing arithmetic. Snaps of part of a day
  fall back to the slot.
- **#7930 comes last,** after phase 4's fix for an option that moves the dates.

This fixes the two bugs the second pass reported, three that lose events (B3, B4, and B9's
`slotMaxTime` form), and four smaller ones.

The third review upheld one minimum-height floor for TimeGrid. Its five changes are recorded
under [What the third review changed](#what-the-third-review-changed).

**Size.** Earlier versions counted on deleting the table and one of the two projections. This one
keeps both. Measure the cost of the date map, precision options, hit clipping and #7930 guards
at each step. This phase is for correctness and for handing FullGrid what it
will ask for, not for bytes.

## Slot precision and day grouping

**Decided 2026-12-28** ([decision record](decisions/5-phases-1-to-4.html#p2-shared-slot),
[calendar examples](timeline-hidden-days.html)). This replaces the reviewed proposal to keep
every original pair and stretch Friday and Monday into separate columns.

### What each option owns

- `slotDuration` forms the columns of Timeline and Resource Timeline or the rows of TimeGrid.
- **`slotPrecision: 'auto' | 'slot' | 'day' | 'time'`** is a new v7 option on all three.
  The default is `'auto'` in both releases. It sets the displayed extent of events and the position
  of the now indicator. Stored event dates, fetch ranges and public date values stay intact.
- `snapDuration` sets interaction steps. Varying it alone must leave slot membership, header and
  body widths, event positions and the indicator unchanged. Resolve hits from the displayed axis.

| Precision | Event bounds | Indicator when following precision |
|---|---|---|
| `'auto'` | Keep existing event rounding. Exact on timed axes, otherwise the unit written in the duration (day, week, month or year). | Start of that unit, or actual time on timed axes. |
| `'slot'` | Expand to full slots touched. An exclusive end on a boundary stays there. | Start of the containing slot. |
| `'day'` | Whole visible days on day or coarser axes, respecting `nextDayThreshold`. Exact on timed axes. | Start of the day, or actual time on timed axes. |
| `'time'` | Actual times, including fractions of days. | Actual time. |

In a two-day column a one-day bar fills half under `'auto'` and all under `'slot'`. On a 12-hour
TimeGrid the default shows actual appointment times. `'slot'` fills the shift. In a calendar week,
`'auto'` fills the week, `'day'` shows Wednesday alone, and `'time'` can show just Wednesday afternoon.

### Indicator compatibility

| v7 `nowIndicatorSnap` | v7 `slotPrecision` | Result |
|---|---|---|
| `'auto'` (default) | `'auto'` (default) | Preserve the legacy indicator rule and update cadence, including hourly Timeline. |
| `'auto'` | `'slot'`, `'day'` or `'time'` | Follow the chosen precision. |
| Explicit `true` or `false` | Any | Honor legacy unit snapping or exact tracking respectively. Only the indicator has this override. |

Deprecate `nowIndicatorSnap` in v7. An omitted value and an explicit `'auto'` are identical.
With hourly Timeline slots at 10:35, the default event at 10:15–10:45 keeps those edges and the
line stays at 10:00. Opt into `'time'` for a 10:35 line. Preserve v7's default hook values and
timer behavior as well as the pixels.

In v8 remove `nowIndicatorSnap`. The line always follows precision, moving to 10:35 by default
in that example. Derive past/future state from actual now independently of the line's coordinate.
Keep the same event defaults. An app that used a separate indicator override should review it
during migration, since conflicting event and indicator precision will no longer be selectable.

### Day grouping on Timeline

| Duration | v7 | v8 |
|---|---|---|
| Positive whole `{ days: N }`, N not divisible by seven | N visible days | N visible days |
| `{ days: 7 }`, `{ days: 14 }` and other positive multiples of seven | N calendar days from the view start | N visible days |
| `{ weeks: 1 }` | Calendar week aligned to `firstDay` | Same |

Use the unit as specified (`specifiedWeeks`). Converting seven days to one week would also
change alignment and automatic rounding. The v7 exception affects counting only. All columns
remain equal width. In day and week columns, visible days split the available width equally.
Starting Monday January 5, 2026 with weekends hidden, two-day columns hold 5+6, 7+8, 9+12,
13+14 and 15+16. Seven-day columns start on January 5 and 12 in v7, January 5 and 14 in v8.
The change to non-week multiples can move events and headers in v7.

For [#6925](https://github.com/fullcalendar/fullcalendar/issues/6925), recommend this configuration
in both releases. Set `firstDay` to match the desired week boundary.

```ts
slotDuration: { weeks: 1 },
slotPrecision: 'day',
snapDuration: { days: 1 },
weekends: false,
```

## Run again on 7.2.0

The plan was written against 7.1.5. 7.2.0 is out and `main` is merged into the branch, so every
statement here about what today does was run again, in Node, on the v7.2.0 tag's source. No builds
and no browser.

**The release changed nothing this plan reads.** Between the two tags, every file under premium's
`timeline/`, the date arithmetic, `DateProfileGenerator.ts`, TimeGrid's slats, projection and
placement, and the title code are the same bytes. (The one date-library file that changed only moved
the English strings.) Three changes come near, and the branch has all three already:

| 7.2.0 | For this plan |
|---|---|
| A TimeGrid hit's rect is its snap's cell, not the whole slat (#6382). The dates are computed as before. | Part 7 keeps the rect as the snap's cell. B2's hits are the same. |
| A month outside `validRange` no longer throws in MultiMonth: the slicer and `HitDragging` take a `null` active range (#8134). | Part 8 already names it. B7's three ways in still throw, in the same places. |
| MultiMonth's month profiles had `slotMinTime` and `slotMaxTime` swapped. Fixed. | Part 9 moves the fixed code. "Same output" means 7.2.0's. |

**The merge changed nothing of this plan's on the branch.** It touched the resource timeline's
column types and spreadsheet cells, `calendar/Calendar.tsx`, one comment in `options/options.ts` and
`vdom.ts`. No file a probe here reads, and none of the specs cited.

**What was run on 7.2.0, and held:**

- B1 to B10, every row of their tables, through 7.2.0's own functions and its lane slicer. All the
  same, with one addition under B9.
- The items under "Seen, and left alone" that a function call can show, the "today" column of
  part 3's table, and the examples the three reviews' tables quote as today's.
- The three known bugs with specs already (`visible-range/timeline.ts`: the active range that isn't
  the slots' range, #7026, #4937), as far as Node reaches: the same slots, ranges and warning.
- The three timed-axis behaviours listed as pinned (the fall-back slot, the spring-forward slot,
  `22:00` to `26:00` with Wednesday hidden).

**The branch against 7.2.0, side by side.** The comparisons under "Checked with a prototype" have
the branch's functions on the "today" side. So the same random axes were run through both source
trees and the results compared as text, every number printed in full:

| | Axes | Compared | Different |
|---|---|---|---|
| Timeline, day axis: 4,500 random, 1,000 with slots of part days, 1,500 with hours past midnight | 7,000 | ranges, slots, table and counts; 1,759,412 positions; 3,611,888 hits with their rects, both directions; 168,000 events through each tree's lane slicer, giving 107,619 segs; 322,857 pixel ranges; 21,000 placement results | 335 hits |
| Timeline, timed: the 90 New York axes | 90 | 2,188 slots; 35,526 moments placed; 185,328 hits with their rects | 0 |
| TimeGrid: the 6,000 option sets | 6,000 | 206,775 slats and labels; 128,589 events' edges; 108,000 placement results; 2,069,656 hits with their rects | 0 |

So "today" in those comparisons is 7.2.0 as well, but for the 335.

**Two differences found.** Both come from one line in the date library, and the branch has had it
since the date model's first step. Adding days, 7.2.0 hands `Date.UTC` the day of the month plus the
count and lets it drop the fraction. The branch drops the fraction of the count. For a count above
zero those agree. Below zero they don't: from January 5, `{ days: -0.5 }` is January 4 on 7.2.0 and
January 5 on the branch, and `{ days: -1.5 }` is January 3 and January 4. (7.2.0 isn't steady
either: from the 1st of a month `{ days: -1.5 }` goes back one day, not two.)

1. **A hit a bit short of a slot's edge, with a snap of part of a day.** All 335. Where the pixel
   arithmetic gives a fraction just below zero, the hit is the slot's date less one snap. A 34-day
   view from 2024-07-24 in 1.5-day slots, right to left, 33.3 px a slot, in the cell before the
   August 13 slot: August 11 on 7.2.0, August 12 on the branch. August 12 is that cell's own slot, so
   the branch's is the right one. Same rect. It needs a pointer on the exact bit, on a `slotDuration`
   or `snapDuration` of part days. Nothing in this plan causes it or relies on it: a snap of part of
   a day becomes the slot (part 2), and a slot of part days keeps the branch's arithmetic. Listed
   under "Seen, and left alone".
2. **A bound of part of a day below zero.** `slotMinTime: { days: -0.5 }` on a one-day timeline:
   7.2.0 starts the day before at 00:00 and draws 48 slots, the branch starts on the day and draws
   24. B9's fix makes it 12 hours before midnight, whichever of the two it is measured against. Added
   to B9.

**Not run on 7.2.0, and why:**

- The comparisons under "Checked with a prototype" themselves. Their "today" side is the branch,
  the merge touched none of it, and the table above ties the branch to 7.2.0.
- Blocker 5's probe and part 8's reducer run. They are about the branch's source reducers and a
  state 7.2.0 can't reach: it throws first (B7).
- What 6.1.22 does (B2's history).
- The specs that pin the timed axis, and the `it.fails` specs as specs. They need a browser. The
  merge didn't touch those files.
- A header label's width ("Seen, and left alone"). It is a component's pixel sizing, in a file the
  release didn't change.

## What the third review changed

Verdict: ready with the changes listed. Each of the five blockers was reproduced in Node before it
was applied. **All five are applied as stated. There is no departure.** Where applying one needed a
choice the review left open, the choice is in the last column.

| # | Blocker | Reproduced | Applied |
| --- | --- | --- | --- |
| 1 | A custom view's `content(info)` reads the converted bound off `info.dateProfile`. | `slotMinTime: { days: -1 }`: `info.dateProfile.slotMinTime` is `{ days: -1 }` today and `{ milliseconds: -86400000 }` after step 1. | **As stated.** The conversion stays internal. The content profile is built with both refined bounds, in the memo's dependencies, put back after the spread. The profile behind it (the one `toMarkerDateProfile` returns) keeps the converted bounds. The refined options are the objects the profile holds today, so the callback gets the same object it gets today. Step 1 pins the callback values beside both getters. Part 1. |
| 2 | `slotDuration: { days: 2.5 }` with a hidden day loses a visible event. | Five days from Jan 5, Thursday hidden: the Jan 9 event is at [160, 200) px today and had no width in the last version (the Wednesday slot got `shownBefore` `[0, 1, 1]`). | **As stated.** A slot is shared only if `slotDuration.days` is a whole number above zero, with no years or months. With the guard: [160, 200), and every position on that axis is today's. The fallback for a snap of part of a day stays. Part 2, step 4. |
| 3 | The recovered last week draws next month's event. | March 2026, week slots, `slotMaxTime: '26:00'`: an April 1 noon event has no bar today and got a whole March 29 to April 5 bar. An April 1 01:00 event too. | **As stated.** On a day axis whose end was extended, the event framing stops at the render range's end, before rounding. With it: March 31 noon is drawn, both April 1 events are not, and an event from March 31 20:00 to April 1 01:00 is drawn without an end. Public ranges, the fetch range and timed framing are not touched. *Choice:* the cut is taken only where the axis's end was extended, which is how the review words it. Taken on every day axis it changes what is drawn on mixed-unit slots, where today's result has to stay (run: 60 of 32,000 timed events around the ends. With slots of `{ months: 1, days: 15 }`, an event from 23:00 on July 31 to 01:00 on August 1 is drawn today and wasn't). Part 4, step 6. |
| 4 | A snap of a month or year that the range cut can't be reached. | 2026, month slots, `validRange.start: '2026-01-31'`: no pointer in January gets a hit, in either direction. The same for August 31 and December 31. | **As stated.** For a cut snap of months or years only, the cut is placed inside the snap's nominal cell by its own days. January 31 is the last 1/31 of the slot: a pointer at 99 of 100 px gets January 31, rect [96.77, 100). Uncut cells and where events are drawn don't change. The comparison now fails on any snap that can be picked and can't be reached. Part 3, step 6. |
| 5 | An old answer can be accepted in the same drain that loses the dates. | Through the real resource reducer: after an option makes the range null, the source is untouched, the old answer is accepted and records January as fetched, and when January comes back the source isn't asked. Voided first: the answer is refused and the source is asked. | **As stated.** Both source reducers void a source that needs dates at the top of any reduction that has no active range, before the action is looked at, so before either reducer can take a reply. Creation, a reset and an explicit refetch don't ask such a source while there are no dates. A source that doesn't need dates is left alone. Specs for that queue order and for A, empty, A in one drain, by option and by props. Part 8, step 8. |

Its implementation notes, all taken:

- **Step 4 compares losses only for events with a shown day,** and keeps the control of a hidden-only
  event on rounded slots. B4's recovery and B5's reachability are checked in step 6, where they land.
- **Step 6's last comparison** is against step 5's code, for the end change alone.
- **TimeGrid's maximum.** The fraction is compared with the rest of the slat as a quotient, not a
  product. Run: `00:00` to `03:05`, 120-minute slats of 24 px, y = 37 is on the maximum line.
  `13 / 24 * 7200000` is `3899999.9999999995`, under the 3,900,000 left, so the product let the
  pointer through. `13 / 24 >= 3900000 / 7200000` is true. Over 15,177 maximum lines that fall on a
  whole pixel, the product gives a hit on the line in 310 and the quotient in none, and neither
  refuses a pointer one pixel above. The whole-millisecond start guard stays. Step 2 tests the line
  itself.
- **The scroll projection keeps `scrollTime.milliseconds`** as its operand.
- **The name.** `TimeGridAxis` is taken (`timegrid/components/useTimeGridAxis.ts:8`, the axis
  column's measurements). The new object is `TimeSlatAxis`.
- **B10's reason.** The claim that a fix would change what a custom view's `sliceEvents` is handed
  is removed: the public `sliceEvents` slices to the active range it is given.
- **What counts as unchanged geometry** now includes that no slot is shared, the snap in effect and
  the snaps per slot, not only the slots, table, counts and range.

Its rulings on the second round stand: findings 1, 2, 4 and 6 settled, 3, 5 and 7 settled by the
blockers above.

Found while checking these, and not in the review. Neither changes a step:

- **The start has the same shape as blocker 3, and it is today's behaviour.** April 2026, week
  slots, `slotMinTime: '-02:00'`: an event at noon on March 31 is drawn as a bar in the first week
  slot, today. The active range starts at 22:00 on March 31, the event's day touches it, and the
  rounding does the rest. Nothing is cut at the start, so today's result stays. A first slot that B3
  or B4 recovers gets it too. Run on 2,000 axes with hours past midnight at one end or both, 32,000
  timed events around the ends: 55 such events are drawn today and after, and 67 more are drawn after,
  each in a first slot that today doesn't have. It is B10's family and is listed there, under one
  question for Adam.
- **Slots of part days are rough today and stay rough.** With `{ days: 1.5 }` or `{ days: 2.5 }`
  slots, addition steps whole days and the coverage divides by the fraction. Run on 1,500 such axes:
  today loses 943 of 30,570 events that have a shown day, and 165 are still lost. No event today
  draws is lost. Listed in "Seen, and left alone".

## What the second review changed

Each finding was checked again in Node before it was taken. All seven reproduce. Five are accepted,
two in part. Where a finding offered a new rule for an exotic shape, the smaller answer was taken:
today's behaviour, or the slot.

| # | Finding | Verdict | What was run, and what changed |
| --- | --- | --- | --- |
| 1 | A slot hidden whole changes admission: step 4's own stop condition fires. | **Accepted.** | Run through the real Timeline adapter: nine days from Jan 5, 3-day slots, Thursday to Saturday hidden, 60 px slots, `eventMinWidth: 20`, `eventMaxStack: 1`, all-day events on Jan 12 and Jan 13. Today: `80.00000000000001` to `100.00000000000001` and `99.99999999999999` to `120`, so 1 bar and 1 more link. The last version: 80 to 100 and 100 to 120, 2 bars. **Changed:** the table and `computeDateSnapCoverage` stay. On that axis the new builder makes the same table, `[0, 0.5, 1]`, so the numbers are today's and so is the result: 1 bar and 1 more link. The pair is pinned in step 4. |
| 2 | B2's fix can hide an adjacent event on an axis that doesn't divide, and `slatToSnap` can return an empty range at the maximum. | **Accepted in part.** | Both reproduce. The empty range is accepted: `00:00` to `00:50`, 30 px half-hours, 10-minute snaps, y = 50 gave 00:50 to 00:50. **Changed:** the snap's start is compared with the maximum as whole milliseconds, and the fraction with the rest of the slat. Run: 23,980 pointers on and beside the maximum line, none empty, none past it. The hidden event: `00:00` to `01:15`, events 00:11 to 00:26 and 00:26 to 00:41, gives edges 11 to 26 and `25.999999999999996` to 41, 1 placement and 1 hidden. **But today's code gives the same edges and the same 1 and 1 on `00:00` to `01:30`, an axis that divides.** It is how the minimum-height floor behaves at exactly the minimum, on every axis: of 1,411 back-to-back pairs of 15-minute events on a 24-hour axis with 30 px slats, today hides one of the pair in 147. So the fix doesn't add it. It makes an odd axis behave as the same scale does everywhere else. **Disputed:** a second floor rule for odd axes only. The floor is event placement's, under the rule that what shows may not change, and two axes at the same scale would then lay the same events out differently. **Changed:** step 2's gate now compares admission on odd axes too, exactly, against today's code on the axis whose maximum is the last slat's end. The floor is reported to phase 1 in "Seen, and left alone". |
| 3 | B9's fix at the refiner undoes `validRange` clipping and changes a public value. | **Accepted in part.** | Both reproduce. `slotMinTime: { days: -1 }`, `validRange.start` Jan 5, an event at 23:00 on Jan 4: no seg today, one after the conversion. And `view.getOption('slotMinTime')` would return the converted value. **Changed:** the conversion moves to where the date profile generator's props are built, behind a memo, so the option's value is untouched. A bound with only hours comes back as the same object, so nothing changes for the documented forms by construction. **Not changed:** after the conversion `{ days: -1 }` behaves as `'-24:00'` does today, and `'-24:00'` draws that event today. So does the documented form: `slotMaxTime: '26:00'` with `validRange.end` on Jan 6 draws a 01:00 event on Jan 6. That is a bug of its own (B10: the bound is added twice), in the hour form. Listed, given an `it.fails` spec, and left to question 1. |
| 4 | A snap need not hold an equal number of units. | **Accepted.** | Run: slots of `{ months: 2, days: 2 }` with snaps of `{ months: 1, days: 1 }`. The last version picked Feb 2 to Mar 3 in a 61-day view and Jan 1 to Feb 2 in a 120-day view, for the same pointer. **Changed:** the unit model is gone. A slot of mixed units is never on the new path, so its hits are today's in both views (Feb 2 to Mar 3). A snap of part of a day (1.5 days in a 3-day slot) is refused, as a snap that doesn't divide the slot already is: the slot is the snap. Today that snap steps a day at a time and counts 13.5 slots for 9. No rule for unequal subdivisions was added. |
| 5 | Day hits need a civil limit and an explicit rule for a missing unit. | **Accepted.** | Run: January, 7-day slots, `slotMaxTime: '26:00'`: the last version's hit ended Feb 1 02:00. **Changed:** a day hit is cut to the active range *and* the render range, so it ends Feb 1 00:00. The nominal cell is kept only for a whole slot whose snap nothing cut. And the family the last version missed is now named: in a slot with a hidden day inside, a pointer picks what is drawn under it, so a hit that is valid today can change (eight days from Jan 5, 4-day slots, 2-day snaps, Tuesday hidden, x = 40 of 100: Monday today, Wednesday now, because Wednesday is drawn there now). Hits are compared with today's only on slots whose geometry didn't change. |
| 6 | B8's rule on rounded axes, and which day a nav link goes to. | **Accepted.** | Run: Jan to Mar 2026 in one quarter slot, an event on Feb 1: rounded to Feb 1 to May 1, cut at Apr 1, `isEnd: false`, today and in the last version. The review offered two ways. **Taken: the smaller one.** B8 now only drops the hidden-day test. The comparison of the rounded range with the axis stays, so that event keeps `isEnd: false`, as today, and is pinned. The promise in the docs is narrowed to match. The nav link goes to the slot's first shown day *in the active range*, and a slot with none is disabled. |
| 7 | Landing contracts and comparison gates. | **Accepted.** | The claim that B9 releases phase 1's step 2 is removed: that step stays held on its own grounds. `slot.range` and `asRoughMs` are no longer touched (run: a timed slot of `{ days: 1, hours: 2 }` with the default snap is 26 hours by `asRoughMs` and 2 by `.milliseconds`). Steps 5 and 6 name their exceptions and end with a comparison after the cut. The hand-off to phase 4 is rewritten: see "A view with no valid date". |

The review's two rulings on the objections are taken as given: B8 holds, applied to starts as well as
ends, with the hidden-only bar kept and timed ends left alone. A week that ends on a hidden day stays
a week.

From its answers to the questions: carry the table's offset (done by keeping the table), and add
`MERGE_EVENTS` to the readers of a null range (done).

## What the first review changed

All eight findings held. Where they stand after the second revision:

| # | Finding | Now |
| --- | --- | --- |
| 1 | One range for both kinds of segs drops timed events. | The timed slicer is not edited at all. |
| 2 | Three more readers of a null active range; the fallback reports a hidden day as valid. | As revised then. One reader added (`MERGE_EVENTS`). |
| 3 | A calendar can stay empty after validity returns. | #7930 is the last step and follows phase 4. The split of work is restated below. |
| 4 | TimeGrid's new arithmetic moves an edge by a bit. | The projection is today's statements, with one operand changed. |
| 5 | Index plus fraction as one number changes hits at snap boundaries. | Kept apart, in both views, and in the maximum check too. |
| 6 | Sharing a slot by shown days moves month and year boundaries. | Month and year slots keep their calendar boundaries. Step 6a corrects positions between them. |
| 7 | Disabled days inside a slot; `isEnd` next to a hidden day. | Disabled days keep their width and give no hit. B8 is narrowed (above). |
| 8 | Step-by-step corrections. | Kept, where the step still exists. |

Phase 1's plan ([event-placement-plan.md](event-placement-plan.md), "A bug found: a fractional-day
slot bound is read two ways") is B9 here, with its own step.

## Bugs found

Checked 2026-12-23 by calling the source functions in Node, in `America/New_York` or UTC as noted:
first on the branch, then on the v7.2.0 tag's source. **None of these was run in a browser:** this
plan was written without builds or browser runs. Step 0 writes each as a browser spec, and a bug that
doesn't show there is dropped. All ten give the same results on 7.2.0. "Same on 7.2.0" below marks
the four that were first checked against the release by reading. File and line references are the
branch's.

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

Exactly as reported. Same on 7.2.0.

Cause: the day axis counts snaps, not slots (`timeline-date-profile.ts:206`). A snap is hidden if its
first day is. Tuesday's snap is hidden, so there are 3 snaps, and 3 snaps at 2 per slot is 1.5 slots.
The hit code (`computeSnapRange`, `timeline-positioning.ts:258`) adds whole snaps to the slot's start
and never asks whether the result is hidden.

Three more forms of the same miscount:

- **The count is wrong without a hidden day.** January in 7-day slots with day snaps is 31 snaps, so
  4.43 slots counted and 5 drawn.
- **A snap of months that starts on a hidden day.** 2026 in quarter slots with month snaps and
  weekends hidden: February, March, August and November start on a weekend, their snaps are hidden,
  and 4 slots are counted as 2.67.
- **With no `snapDuration`,** a two-day slot starting on Friday can show Saturday's event even
  with weekends hidden. The next pair starts on Sunday and loses Monday (B3). With daily snaps,
  Monday can appear beside Friday while a click below Monday reports Saturday. See the
  [branch screenshots](timeline-hidden-days.html).

### B2. TimeGrid: a slot that doesn't divide the visible hours

The second pass's second bug. `slotMinTime: '09:00'`, `slotMaxTime: '10:15'`, 30-minute slots, 100 px
per slot:

| Time | Its line | An event at that time |
|---|---|---|
| 09:00 | 0 px | 0 px |
| 09:30 | 100 px | 120 px |
| 10:00 | 200 px | 240 px |

A hit at 210 px gives 10:00 to 10:30, past the maximum. With 15-minute snaps, a hit at 260 px gives
10:15 to 10:30, all of it past the maximum. Exactly as reported. Same on 7.2.0, where the hit's rect
is the snap's cell.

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

Found while checking B1. Same cause, at the slot level (`timeline-date-profile.ts:192`). Same on 7.2.0.

| Options | Result |
|---|---|
| A month, `slotDuration: { weeks: 1 }`, `weekends: false` (or `hiddenDays: [0]`) | **No slots at all.** Every week starts on a hidden Sunday. |
| 2026, `slotDuration: { months: 1 }`, `weekends: false` | 8 slots. February, March, August and November start on a weekend and are gone, with their events. |
| Two weeks, `slotDuration: { days: 2 }`, `weekends: false` | The Sunday-and-Monday slot is gone. An event on Monday the 12th has no width and isn't drawn. |

A view must never miss an event that belongs in it, so this is the most serious one here.

### B4. Timeline: the last week or month of the range has no slot

Same on 7.2.0. With slots of a week, month or year, the axis's end is rounded *down* to the unit
(`timeline-date-profile.ts:161`; the line above it says `TODO: why not use normalizeRange!?`).

| Options | Result |
|---|---|
| March 2026, `slotDuration: { weeks: 1 }` | 4 slots, ending March 29. An event on March 30 isn't drawn. |
| Ten weeks from January 11, `slotDuration: { months: 1 }` | January and February. March 1 to 21 isn't drawn. |
| Six days from July 28, 2027, one quarter slot | The slot is there, but events are cut at August 1, so one on August 2 isn't drawn. |

A test already records half of this as a known bug (`it.fails.each`, "makes the active range the
slots' range", in premium's `visible-range/timeline.ts:44`). It expects a different fix from the one
proposed here. See question 2 for Adam.

### B5. Timeline: nothing in a slot that sticks out of the range can be clicked

January 2026 with `slotDuration: { days: 7 }`: the last slot is January 29 to February 5. A hit
anywhere in it gives that whole range. The range isn't inside the active range, so `HitDragging`
throws the hit away (`HitDragging.ts:172`). January 29 to 31 can't be clicked, selected or dropped on.
The same goes for the first slot of a month of week slots, unless the month starts on the first day
of the week, and for a slot that `validRange` cuts.

### B6. Timeline: a date inside a month or year slot is placed by 30-day months

**[Decided 2026-12-29](decisions/5-phases-1-to-4.html#p2-month-slots). Fix in Phase 2, step 6a.**

`countDurationsBetween` falls back to `asRoughMs` when the two dates aren't whole months apart. In a
year of month slots, August 31 is placed 7% into September, and January 31 at the start of February.
Events aren't affected, because they are rounded to whole slots first. The now indicator is, with
`nowIndicatorSnap: false` (with the default it snaps to the month). So is the first scroll: it goes to
the active range's start, and with `validRange.start` on January 31 that is the start of February.

A `slotDuration` of mixed units has the same arithmetic at every boundary, and there it reaches
events. With `{ months: 1, days: 15 }` slots and a view from January 10, 2027, an event on March 30,
2028 isn't drawn. In the comparison below, 118 of 15,653 events on mixed-unit axes are lost this way,
both in 7.2.0 and in the prototype that preceded this decision.

Two earlier rewrites of `computeDateSnapCoverage` moved correct event edges on other axes.
Limit the change to calendar slots containing months or years. Keep whole-unit rounding,
hidden-day rules and the existing hit fixes. The stored dates and public ranges stay unchanged.

### B7. A view with no valid date throws (#7930)

Three ways in, each checked:

| | Options | Throws in |
|---|---|---|
| a | `validRange` holds only hidden days (the ticket's own case) | `constrainMarkerToRange` (`date-profile/steps.ts:86`): trimming hidden days gave `null` |
| b | the view's range is all outside `validRange` (`follow-ups.md` item 3) | The profile builds, with a `null` active range. Then `buildTitleParts` (`store/title.ts:26`), and on a timeline `timeToCoord` (`timeline-positioning.ts:60`). |
| c | `visibleRange` holds only hidden days | `trimHiddenDays` (`date-profile/steps.ts:395`), given `null` |

### B8. Timeline: on week, month or year slots, an event's ends are judged by a hidden day that isn't its own

Found by the first review's finding 7. On these axes an event is rounded out to whole slots, and then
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

"Whole days only" is the branch's first reader. 7.2.0's is the same for a bound above zero. For part
of a day below zero it goes back a whole day: from January 5, `{ days: -0.5 }` is January 4 at 00:00
on 7.2.0 and January 5 on the branch ("Run again on 7.2.0"). A one-day timeline with that
`slotMinTime` draws 48 slots from the day before on 7.2.0 and 24 on the branch. After the fix it is
12 hours before midnight, whichever of the two it is measured against.

| Options | Result (Node) |
|---|---|
| TimeGrid, `slotMinTime: { days: 0.5 }` | 24 slats labeled 00:00 to 11:30, drawing noon to midnight. A 09:00 to 10:00 event is kept in the column and projected to `[0, 0)`: no height on the first paint, 15 px at the top once the slats are measured. |
| Timeline, `slotMinTime: { days: 0.5 }` | **No slots.** The hours are taken from midnight, 12 hours long, and every slot in them fails a test that counts from noon. |
| TimeGrid or Timeline, `slotMaxTime: { days: 1, hours: 2 }` or `'1.02:00'` | The last day's events are sliced to 00:00 to 04:00. A 09:00 event is outside that. Seen as the range the slicer is given, and on 7.2.0 through the timeline's lane slicer (no seg). Not run through a view. |

Fixing this does **not** release phase 1's step 2. That step stays held for its own reason: rounding
alone can leave an empty span.

### B10. Hours past midnight let in events from outside the view

**D01 supersedes the original deferral.** Found by the second review's finding 3.

The active range is already widened for a bound below 00:00 or above 24:00 (`adjustActiveRange`,
`date-profile/steps.ts:205`), and then cut to `validRange`. The framing that events are sliced to adds
the bound a second time (`event-segs/slicing.ts:162`). Run through the timeline's lane slicer, on
January 5:

| Options | An event at | Sliced today |
|---|---|---|
| `slotMaxTime: '26:00'`, no `validRange` | Jan 6, 02:30 to 03:30 | no seg: the slots end at 02:00 |
| `slotMaxTime: '26:00'`, `validRange.end: '2026-01-06'` | Jan 6, 01:00 to 02:00 | **one seg,** in a slot that is disabled |
| `slotMinTime: '-02:00'`, `validRange.start: '2026-01-05'` | Jan 4, 23:00 to 24:00 | **one seg** |

The same widening has a second form, on a day axis of week, month or year slots. The active range
starts at 22:00 the day before, an event anywhere on that day touches it, and the event is then rounded
to its slot:

| Options | An event at | Sliced today |
|---|---|---|
| April 2026, `slotDuration: { weeks: 1 }`, `slotMinTime: '-02:00'` | March 31, noon to 13:00 | **one seg,** March 29 to April 5: a bar in April's first week slot |

Whether the hours past midnight of a valid day are themselves valid, and whether they pull the day
before into a view of weeks, is a product call. Step 0 writes the second row of the first table and
the row above as `it.fails` specs. Question 1 for Adam.

At the far end the second form doesn't happen today, because today's axis never runs past the view's
last day. Step 6 extends the axis (B4) and stops the event framing at the render range's end, so that
it still doesn't (part 4).

### Seen, and left alone

- **Event placement: the minimum-height floor can make two back-to-back events overlap.** For phase 1,
  not this plan. On a 24-hour axis with 30 px half-hour slats, events at 00:11 to 00:26 and 00:26 to
  00:41 project to 11 to `25.999999999999996` and `25.999999999999996` to 41. The first is under 15 px
  by a bit, so its end becomes 11 + 15 = 26, past the second's start. With no stack limit they are
  drawn side by side at half width. With `eventMaxStack: 1` one is hidden. 147 of 1,411 such pairs, at
  one-minute steps through the day. Run on the branch and on 7.2.0: the same edges and the same 147.
  Timeline's floor has the same shape: the pair in the second review's finding 1 is one, and it
  gives 1 bar and 1 more link on 7.2.0 too.
- **A slot of part days is rough.** `slotDuration: { days: 2.5 }` steps two days at a time (adding a
  duration drops the half day) while positions divide by 2.5, so slots and positions drift apart. Run
  on 1,500 axes with slots of 1.5 to 6.5 days: today loses 943 of 30,570 events that have a shown
  day in the view. Such a slot is never shared out and keeps today's arithmetic. B3 still recovers
  one whose first day is hidden, which brings 778 of those events back and leaves 165 lost. In a
  recovered one a hidden day has width, as it has in every such slot today, so an event only on that
  day is drawn (48 of the 30,570).
- **A hit in a timed slot whose real length isn't `slotDuration` is not the reverse of where dates are
  drawn.** With 2-hour slots on New York's fall-back day, the first slot holds 3 real hours. Its third
  hour is drawn in the last third of the slot, but no hit can reach it. **This is pinned on purpose:**
  "reports clicks in the transition slot by real time, ignoring the part past its real span"
  (`time-slots/timeline.ts:626`). The timed axis isn't edited, so it stays.
- **With 2-hour slots on a spring-forward day, the 2:00 slot is gone** and the midnight slot holds 3 real
  hours. Pinned by "renders the even-hour wall-clock grid". Settled, below.
- **With `slotMinTime: '22:00'`, `slotMaxTime: '26:00'` and Wednesday hidden,** Thursday 00:00 to 02:00
  is drawn (it belongs to Wednesday's hours) and Wednesday 00:00 to 02:00 isn't (it belongs to
  Tuesday's). A slot is shown by its own day. The date model plan chose this.
- **An event whose days are all hidden is drawn on a week, month or year axis.** A Saturday-only event
  with Saturdays hidden and week slots is rounded to its week first, and the week has width. A day
  axis drops it. Kept as it is and pinned in step 0.
- **A hidden day inside a month or year slot keeps a sliver of the slot.** A month slot is not shared
  out by its shown days: that would move the month boundaries inside a quarter, which are right
  today. Only the now indicator with snapping off can land on a sliver.
- **Right-to-left, a pointer one bit short of a slot's edge** gets a negative fraction from the pixel
  arithmetic, so today's hit is the day before the slot. Where that day is a shown one, it is the
  right day and nothing changes. Where it is hidden, today reports the hidden day and after step 5
  there is no hit. 2 of 3,023,988 hits in the comparison.
- **The same pointer, with a snap of part of a day,** is where the branch already differs from 7.2.0.
  The hit is the slot's date less one snap, and the two round a count like -1.5 days differently:
  7.2.0 reports a day earlier than the branch. The branch's date is the cell's own slot. 335 of
  3,611,888 hits, all with such a snap ("Run again on 7.2.0"). Not caused here and not changed here.
- **A header label's width is divided by `slotsPerLabel`** even when the label spans fewer slots (the
  10:00 label above one 15-minute slot). That is pixel sizing, held for FullGrid.
- For #7026, day durations retain the view start. Replace the `it.fails` expectation that
  `slotDuration: { days: 14 }` must align to `firstDay` with a passing distinction between days
  and weeks. The separate `slotHeaderInterval` question and #4937 remain outside this change.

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
  zoned ranges onto plain axes"). That is slicing, before the axis.
- **The date profile's steps stay overridable** through `DateProfileGenerator`, and hidden days are read
  through its `hiddenDays` value so a custom class's override applies (`phase-10-date-profile.md`).
- **Both endpoints of an event come from the projection,** never `start + size`, so two events that
  meet share a bit-identical coordinate (`event-placement-study.md`; the comment on
  `computeSegHorizontals`). The one derived end is an event stretched to its minimum size.
- **What event placement shows may not change** (Adam's rule; `event-placement-plan.md`). For this
  plan that means: where today's coordinates are right, the new ones are the same numbers, to the bit,
  and placement makes the same bars, groups and more links of them.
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

The timed column was rewritten in 7.1.0 and is right. The day column is from v4 and is where B1, B3,
B4, B5, B6 and B8 live.

**What the day column gets right,** and has to keep: its arithmetic. A date's place is the count of
`snapDuration`s since the axis's start, minus the hidden snaps before it, divided by the snaps per
slot. Every event edge on a day axis is one of those numbers times the slot width, and placement
compares them with no tolerance. The bugs are not in that arithmetic. They are in the two loops that
decide which slots and which snaps exist, each by looking at a first day only, and in the hit code.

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

### Which path each axis takes

This table covers default precision. Step 6a describes explicit modes.

| Axis | Path | Bug |
|---|---|---|
| Timeline, timed (slots shorter than a day) | **Today's. No function is edited:** `buildTimeAxis`, `computeMsSlotCoverage`, `msToCoord`, `sliceMoments`, `slot.range`. A hit's dates are today's lines, moved. | none |
| Timeline, unchanged day axes outside B6 | **Today's.** `computeDateSnapCoverage`, `dateToCoord` and `computeSegHorizontals` are not edited, and they are given the same numbers. | none |
| Whole-day groups crossing hidden dates | Accumulate visible days, including across weekends. | B1, B3 |
| Calendar weeks and v7 day multiples of seven | Keep the calendar span and divide it among visible days. | B1, #6925 |
| A calendar span whose first day is hidden and another isn't | The slot exists. | B3 |
| A snap of months that starts on a hidden day | The snap counts. Arithmetic today's. | B1 |
| The slot count | `slots.length`. | B1 |
| The range ends inside a week, month or year | One more slot. Keep the full nominal span. | B4 |
| A slot that sticks out of the range, or that `validRange` cuts | Drawn as today. Its hit is cut to what can be picked. A cut snap of months or years is placed in its cell by its own days. | B5 |
| Week, month and year slots: an event's flags | Today's, without the hidden-day test. | B8 |
| Slots containing months or years, including mixed calendar units | Actual boundaries for each slot and positions within it. | B6 |
| Slots of fractional days | Existing arithmetic. | unchanged |
| A snap of part of a day | Falls back to the slot, as a snap that doesn't divide it does today. | B1 |
| TimeGrid, a slot that divides the hours | **Today's** statements and the same numbers. | none |
| TimeGrid, a slot that doesn't | Today's statements, with the slats' span as the denominator. | B2 |

"The same slots and the same table" is the test of unchanged geometry, and step 4 runs it: the old
builder and the new one, side by side, on random options. Equal means all of: the slots, the table,
both counts, the range, the snap in effect, the snaps per slot, and no slot with `shownBefore`. Where
the profiles are equal, verify identical downstream results. Otherwise account for each change
by the new grouping rule or a listed bug.

### 1. A slot bound has one reading

`slotMinTime` and `slotMaxTime` become milliseconds where the date profile generator's props are
built, so everything that reads them off the date profile reads one number. The options themselves
are not touched: `view.getOption('slotMinTime')` returns what it does today.

```ts
// datelib/duration.ts

// A slot bound as a time of day, however the Duration was written: `{ days: 0.5 }` is noon, as '12:00' is.
// A bound with only hours and smaller comes back as it is
export function toTimeOfDay(bound: Duration): Duration {
  return bound.years || bound.months || bound.days
    ? createDuration(asRoughMs(bound))
    : bound
}
```

```ts
// store/CalendarStore.ts, beside the other memos
const toSlotMinTime = memoize(toTimeOfDay)
const toSlotMaxTime = memoize(toTimeOfDay)

// in computeCurrentViewData, lines 794 and 795
slotMinTime: toSlotMinTime(refinedOptions.slotMinTime),
slotMaxTime: toSlotMaxTime(refinedOptions.slotMaxTime),
```

A refined option keeps its identity while its raw value is unchanged, and `memoize` returns the same
converted object for the same input, so the generator's memo (a shallow comparison of its props) holds
as it does today.

`'09:00'`, `'26:00'`, `'-02:00'` and `{ hours: 26 }` have no `days` part. They come back as the same
object, so for every documented form nothing changes, by construction.

With only milliseconds in it, `dateEnv.add`, `asRoughMs` and `.milliseconds` give the same number, so
no reader changes. No reader reads the options directly: all of them read `dateProfile.slotMinTime`
or the generator's props (searched). `{ days: 0.5 }` then behaves as `'12:00'` does today: run, the
column starts at noon, the 09:00 event isn't in it, the 24 slats are labeled 12:00 to 23:30, and the
timeline has 12 slots.

What `asRoughMs` makes of the parts, for the docs: half a day is 12 hours, minus half a day is minus
12 hours, a week is seven days, a month is 30 days and a year 365. The last two make no sense as a
time of day and are not refused.

**A custom view still reads the bounds as given.** `content(info)` gets a copy of the date profile,
and `info.dateProfile.slotMinTime` is public. The copy is built with the two options put back:

```ts
// views/view-props.ts
export function buildViewContentDateProfile(
  dateProfile: DateProfile,
  slotMinTime: Duration, // as the options give them
  slotMaxTime: Duration,
): ViewContentDateProfile {
  const contentDateProfile: ViewContentDateProfile = {
    ...dateProfile,
    currentDate: markerToUtcDate(dateProfile.currentDate),
    // …the ranges, as today
    slotMinTime,
    slotMaxTime,
  }
  markerDateProfiles.set(contentDateProfile, dateProfile)
  return contentDateProfile
}
```

```ts
// views/view-config.tsx, in ViewHookComponent
const { headerToolbar, footerToolbar, slotMinTime, slotMaxTime } = options
const contentDateProfile = useMemo(
  () => buildViewContentDateProfile(viewProps.dateProfile, slotMinTime, slotMaxTime),
  [viewProps.dateProfile, slotMinTime, slotMaxTime],
)
```

`options` there is the view's refined options, the same objects the profile holds today, so the
callback is handed the object it is handed today. The profile behind the copy, which
`toMarkerDateProfile` returns to a view using the protected API, keeps the converted bounds. Run:
`{ days: -1 }` reads back as `days: -1` from the copy and as milliseconds from the profile behind it.

This does not change what a bound past midnight draws next to `validRange` (B10). `{ days: -1 }`
becomes what `'-24:00'` is today, that included.

### 2. Timeline's day axis: what the slots and the table are built from

Build the slot boundaries before doing any snap arithmetic. Keep the existing projection on
unchanged axes. The following replaces the prototype's fixed stride for every day slot.

1. **Classify the duration.** Only positive whole-day durations without a month, year or time
   component qualify. Preserve the distinction between explicit weeks and days. Exclude explicit
   weeks and, in v7 only, multiples of seven from visible-day counting. Keep existing single-day
   behavior. Mixed and fractional slots stay on the old path.
2. **Visible-day groups.** Walk civil dates with `addDays` and the generator's `isHiddenDay`.
   Start each column at its first shown date. Close it after N shown dates, skipping intervening
   hidden dates. For Friday + Monday, the column starts Friday and ends Tuesday exclusive.
   A partial last group still occupies a full column. Reserve the remaining positions without
   extending the view or searching indefinitely for future visible dates. No hit in that padding.
3. **Fixed calendar spans.** Step weeks from the aligned week boundary and v7 seven-day multiples
   from the view start. Keep the nominal start even when hidden. Include a slot if any of its days
   is visible (B3). For weeks, months and years include a final partial slot (B4). In day and week
   slots give hidden days zero width. Use the calendar boundaries in step 6a for months and years (B6).
4. **Index by actual dates.** For a regrouped axis keep ordered slot starts, exclusive ends and
   the visible dates in each group. A prefix count (`shownBefore`) can map each civil boundary to
   the number of shown days before it. Use the same map in both directions. Once a hidden day has
   shifted the grouping, even later columns with no hidden day can have different start dates.
   Use the actual starts for headers, keys, scroll and slicing throughout that axis.
5. **Count.** `slotCnt = slots.length`. Keep the legacy snap table where its indexing still applies,
   including calendar snaps starting on hidden days. A snap of part of a day still falls back to the
   slot. Do not divide a snap count by a nominal duration to infer the number of columns.

**Where a date falls.** In `computeDateSlotCoverage`, look up the containing column by its actual
boundaries on regrouped axes. The old snap table cannot locate the Monday half of a Friday column.
Use the same projection for fixed day/week spans with hidden dates. The denominator is N for
visible-day groups, including a partial last group, and the shown count of the full span for
fixed day/week columns. Keep calendar slots that straddle the view whole per B5.

```ts
// In a mapped column. A hidden day contributes zero, including its fractional part.
const before = shownBefore[dayIndex]
const dayWidth = shownBefore[dayIndex + 1] - before
return slotIndex + (before + dayWidth * dayFraction) / capacity
```

Use exact integers for full column edges. A hidden gap between columns collapses to their common
edge. At either end clamp to the covered extent, excluding empty padding. The slicer's visibility
guard compares the two mapped endpoints, so a hidden-only event at day precision has no segment.
For unchanged axes retain `computeDateSnapCoverage(...) / snapsPerSlot` in its original order and
verify equal results for different valid snap choices. Never use that shortcut on regrouped axes.
Keep `dateToCoord` as coverage times slot width.

Share `countShownBefore(slot, date)` between projection and hit clipping. For a civil midnight
read its prefix count. For an interior time interpolate between neighboring counts as above.
Clamp to zero before the first day and the final count after the last day.

For FullGrid, expose both branches through one projection:

```ts
// How many slots come before a date
export function dateToSlot(date: PlainMs, dateEnv: DateEnv, tDateProfile: TimelineDateProfile): number {
  return tDateProfile.isTimeScale
    ? computeMsSlotCoverage(dateEnv.zone.toZoned(date), tDateProfile)
    : computeDateSlotCoverage(date, tDateProfile, dateEnv)
}
```

**Acceptance examples for the new grouping.** Positions are in slots. The earlier prototype
kept the original pairs, so these expectations need new tests.

In B1's four-day window (Monday through Thursday, Tuesday hidden), the first column holds
Monday and Wednesday. Thursday fills half of the second column and the other half is outside
the view. Monday, Tuesday, Wednesday, Thursday and the Friday boundary fall at 0, 0.5, 0.5, 1
and 1.5. The axis has two full columns. At 75% of column one a daily snap picks Wednesday.

For #6925 in v7, seven calendar days starting Monday span five visible weekdays. Tuesday
starts at 0.2. Friday ends at 1. With daily snaps the middle picks Wednesday and 90% picks
Friday. In v8 use a calendar week with day precision for the same result.

2026 in quarter slots with month snaps: the same table, so February 1 at 1/3 and March 1 at 2/3, the
same bits as today. With weekends hidden: today counts 2.67 slots. Proposed: 4 slots, February 1 at
1/3, and a hit over February is February 2 (its first shown day) to March 1.

2026 in month slots with weekends hidden: 12 slots where today has 8. An event on February 10 is
drawn. August 31 starts 30/31 of the way through August (B6).

January 2026 in Sunday-aligned week slots with weekends hidden has five slots where today it has
none. Under automatic precision a Monday January 5 event fills its week's slot.

### 3. Timeline: which date a position means

`computeSnapRange` becomes `slotToSnap`. It takes the slot's index and the fraction inside it, apart,
which is what the pixel half has today and what FullGrid's `hit` returns.

```ts
// timeline/timeline-positioning.ts

export interface TimelineSnap {
  range: DateValueRange // its dates: moments on a timed axis, days on a day axis
  start: number // its cell: from part `start` to part `end` of the slot's `of` equal parts
  end: number
  of: number
}

export function slotToSnap(
  slatIndex: number,
  fraction: number, // how far into the slot
  tDateProfile: TimelineDateProfile,
  dateProfile: DateProfile,
  dateProfileGenerator: DateProfileGenerator,
  dateEnv: DateEnv,
): TimelineSnap | null {
  const { snapDuration, snapsPerSlot } = tDateProfile
  const slot = tDateProfile.slots[slatIndex]

  if (!slot) {
    return null
  }

  // Regrouped day slots use the visible-day map described below, including after a skipped day.
  if (tDateProfile.usesVisibleDayGroups) {
    return hitVisibleDayGroup(slot, fraction, tDateProfile, dateProfile)
  }

  const localSnapIndex = Math.floor(fraction * snapsPerSlot) // today's line
  let cell = { start: localSnapIndex, end: localSnapIndex + 1, of: snapsPerSlot }

  if (slot.range) { // a timed slot: today's lines
    const snapMs = asRoughMs(snapDuration)
    const start = slot.range.start + localSnapIndex * snapMs as ZonedMs
    const end = Math.min(start + snapMs, slot.range.end) as ZonedMs

    return start < end ? { range: { kind: 'zoned', range: { start, end } }, ...cell } : null
  }

  // what a day hit may hold: active days, and no hours past midnight
  const bounds = dateProfile.activeRange && intersectRanges(dateProfile.activeRange, dateProfile.renderRange)
  const { shownBefore } = slot
  let pointed = 0
  let start: PlainMs

  if (!bounds) {
    return null
  }

  if (shownBefore) { // its shown days share it: which of them is under the position
    pointed = Math.floor(fraction * shownBefore[shownBefore.length - 1])
    const dayIndex = shownBefore.indexOf(pointed + 1) - 1

    start = addDays(slot.date, Math.floor(dayIndex / snapDuration.days) * snapDuration.days)
  } else { // today's line
    start = dateEnv.add(slot.date, multiplyDuration(snapDuration, localSnapIndex))
  }

  const snapStart = start
  const end = dateEnv.add(start, snapDuration)

  while (start < end && dateProfileGenerator.isHiddenDay(start)) { // it starts on its first shown day
    start = addDays(start, 1)
  }

  const cutStart = Math.max(start, bounds.start) as PlainMs
  const cutEnd = Math.min(end, bounds.end) as PlainMs

  if (cutStart >= cutEnd) {
    return null
  }

  if (shownBefore) {
    cell = {
      start: countShownBefore(slot, cutStart),
      end: countShownBefore(slot, cutEnd),
      of: shownBefore[shownBefore.length - 1],
    }

    if (pointed < cell.start || pointed >= cell.end) { // over days that can't be picked
      return null
    }
  } else if (cutStart !== start || cutEnd !== end) { // the range cut it
    const isCalendarSnap = Boolean(snapDuration.years || snapDuration.months)
    const placeCut = (date: PlainMs) => (
      isCalendarSnap
        // a month isn't 30 days: by the snap's own days, inside its own cell
        ? (localSnapIndex + (date - snapStart) / (end - snapStart)) / snapsPerSlot
        // days: where the date is drawn
        : computeDateSlotCoverage(date, tDateProfile, dateEnv) - slatIndex
    )

    cell = {
      start: cutStart !== start ? placeCut(cutStart) : cell.start / snapsPerSlot,
      end: cutEnd !== end ? placeCut(cutEnd) : cell.end / snapsPerSlot,
      of: 1,
    }

    if ((cutStart !== start && fraction < cell.start) || (cutEnd !== end && fraction >= cell.end)) {
      return null
    }
  }

  return { range: { kind: 'plain', range: { start: cutStart, end: cutEnd } }, ...cell }
}
```

**`hitVisibleDayGroup` contract (proposed implementation, separate from the API decision).** For a group of capacity N, find
`floor(fraction * N)` in the column's ordered visible dates. Reject padding or an inactive date.
A one-day snap returns that date up to the next civil midnight. With the default whole-column
snap, the Friday–Monday pair returns Friday through Tuesday exclusive. For a smaller integral
day snap, group visible positions by that step within the column. Return the first included
date through the day after the last, clipped to active and render bounds. Return the matching
visible indices as `start` and `end` with `of: N`. Hidden interior dates remain inside a single
contiguous date range. No position starts a hit on a hidden day. Exercise this contract in
both directions. The code below the early return covers calendar spans and unchanged axes.

Read by case:

- **A timed slot:** today's lines. Nothing else applies to it.
- **A whole day slot whose snap nothing cut:** today's dates and today's cell.
- **A snap that starts on a hidden day** starts on its first shown day. Its end is not pulled back
  over hidden days: with week slots and Saturdays hidden, a hit is Sunday to Sunday today, and that is
  a fine week. Its cell doesn't shrink for this.
- **A snap the range cut** (B5) is cut to the active range and to the render range, the second so that
  a day hit never ends at 02:00 with `slotMaxTime: '26:00'`. A pointer over the part that was cut off
  gets no hit. Its cell is what is left of it:
  - **a snap of days:** where its remaining dates are drawn, which is exact;
  - **a snap of months or years:** its nominal cell, divided by the snap's own days. Step 6a aligns the
    drawing with these real calendar boundaries. With `validRange.start` on January 31
    in a year of month slots, the cell is the last 1/31 of the slot, and a pointer at 99 of 100 px
    gets January 31. The same for August 31 and December 31, in both directions.
- **A fixed calendar span with hidden days:** look up the visible date under the pointer,
  then its calendar snap. In a seven-calendar-day column with weekends hidden, a daily snap
  at 90% picks Friday. The following Monday belongs to the next column.
- **A visible-day group:** derive both the date and its rectangle from the visible-day map.
  With Tuesday hidden, four-day groups and two-day snaps, 40% into the first column lands
  on Wednesday in the Monday + Wednesday snap.

The pixel half is today's `computeTimelineHitData`, with the snap's cell in place of the snap index:

```ts
const x = isRtl ? canvasWidth - positionLeft : positionLeft
const slatIndex = Math.floor(x / slotWidth)
const slatLeft = slatIndex * slotWidth
const snap = slotToSnap(slatIndex, (x - slatLeft) / slotWidth, tDateProfile, dateProfile, dateProfileGenerator, dateEnv)

if (!snap) {
  return null
}

const partWidth = slotWidth / snap.of
const startCoord = slatLeft + partWidth * snap.start
const endCoord = startCoord + partWidth * (snap.end - snap.start)
```

For today's cell `partWidth` is today's `snapWidth` and the last line multiplies by 1, so the rect is
today's, to the bit. `HitDragging` intersects that rect with the dragged element to choose where a drag
starts, which is why it is kept.

Examples, run:

| Calendar | Pointer | Today | Proposed |
|---|---|---|---|
| January, 7-day slots | last slot, 10% in | Jan 29 to Feb 5, thrown away | Jan 29 to Feb 1, the first 3/7 of the slot |
| | last slot, 90% in | the same, thrown away | none |
| The same, `validRange` Jan 3 to Jan 31 | first slot, 10% in | Jan 1 to Jan 8, thrown away | none |
| | first slot, half in | the same, thrown away | Jan 3 to Jan 8, from 2/7 on |
| | last slot, 10% in | thrown away | Jan 29 to Jan 31 |
| January, week slots, day snaps | first slot (from Dec 28), 65% in | Jan 1 | Jan 1, the same cell |
| Ten weeks from Jan 11, month slots | January, 60% in | Jan 1 to Feb 1, thrown away | Jan 11 to Feb 1, from 10/31 on |
| 2026, month slots, `validRange.start` Jan 31 | January, 99% in | Jan 1 to Feb 1, thrown away | Jan 31, the last 1/31 |
| | January, half in | the same, thrown away | none |
| 2026, month slots, `validRange.end` Feb 2 | February, 1% in | Feb 1 to Mar 1, thrown away | Feb 1, the first 1/28 |

### 4. Timeline: slicing and flags

This section describes the compatibility path with automatic precision. See step 6a for overrides.

- **The timed slicer (`sliceMoments`) is not edited.**
- **The day slicer** is today's, with two changes, and one more to what it is given (below). Its guard compares `computeDateSlotCoverage`. And
  on week, month and year slots the hidden-day test is dropped (B8's fix):

```ts
// timeline/TimelineLaneSlicer.ts, in sliceTimelineRange
const isRounded = Boolean(tDateProfile.largeUnit) // the bar is whole slots: the day at its edge isn't the event's

segs.push({
  startDate: slicedRange.start,
  endDate: slicedRange.end,
  isStart: slicedRange.start === normalRange.start
    && (isRounded || isValidDate(slicedRange.start, tDateProfile, dateProfile, dateProfileGenerator)),
  isEnd: slicedRange.end === normalRange.end
    && (isRounded || isValidDate(addMs(slicedRange.end, -1), tDateProfile, dateProfile, dateProfileGenerator)),
})
```

- This only ever turns a false flag true, and only where a hidden day sits at a rounded edge. Slots
  recovered by B3 need it in any case: under today's test, every event in a week that starts on a
  hidden Sunday would have no start.
- The comparison with the rounded range stays. So an event on February 1 in a quarter slot of a
  January-to-March view, rounded to May 1 and cut at April 1, keeps `isEnd: false`. That is today's,
  it comes from the rounding and not from a hidden day, and it is pinned.
- Day slots keep today's rule entire. Timed ends are not touched.
- The event range's own `isStart` and `isEnd` are still ANDed in by `sliceEventRangesToSegs`.
- `normalizeRange`, and so how an event is rounded, is not edited.

**Where the axis runs past the view's last day, events stop at that day.** Step 6 extends the axis to
the end of the week, month or year (B4). An event is cut to the framing and then rounded out to its
slot, and with `slotMaxTime: '26:00'` the framing reaches 02:00 on the day after the view. So an event
on that day would touch the framing, be rounded back to the last slot, and be drawn as a bar across
it. The framing of a day axis that was extended stops at the render range's end:

```ts
// timeline/TimelineLaneSlicer.ts
function buildAxisFraming(nextDayThreshold: Duration | null, axis: Axis): DateValueRange {
  const [dateProfile, , tDateProfile, dateEnv] = axis
  const framing = buildFraming(dateProfile, Boolean(nextDayThreshold), tDateProfile.isTimeScale ? dateEnv.zone : undefined)
  const renderEnd = dateProfile.renderRange.end

  // the axis was extended to the end of its last week, month or year: an event after the view's last
  // day is not in the view
  if (framing && !tDateProfile.isTimeScale && tDateProfile.normalizedRange.end > renderEnd) {
    return { kind: 'plain', range: { start: framing.range.start, end: Math.min(framing.range.end, renderEnd) as PlainMs } }
  }

  return framing
}
```

Run, March 2026 in week slots with `slotMaxTime: '26:00'`:

| Event | Today | Axis extended, no cut | With the cut |
|---|---|---|---|
| March 31, noon | not drawn (B4) | March 29 to April 5 | March 29 to April 5 |
| April 1, noon | not drawn | **March 29 to April 5** | not drawn |
| April 1, 01:00 | not drawn | **March 29 to April 5** | not drawn |
| March 31 20:00 to April 1 01:00 | not drawn (B4) | March 29 to April 5, no end | the same |

- Only an extended axis takes the branch. Every other axis gets the framing it gets today, the same
  object.
- The active range, the fetch range, `datesSet` and the timed framing are not touched.
- Without hours past midnight the framing already ends at the render range's end, and the `Math.min`
  changes nothing.
- The start is not cut. There the axis already runs before the view today, and today draws the day
  before's event (B10's second form).

### 5. Header cells and slot hooks

Use the slot's own start for the key, text, `data-date`, `isToday` and hook `date`. For calendar
spans this is the nominal start even if hidden. For visible-day groups use the first visible date
(Friday for Friday + Monday). Derive spans from the grouped columns. Do not infer a new label
from elapsed calendar days across a skipped weekend.

Two things read a different day, on a day axis: **the slot's first shown day in the active range.**

- **`isDisabled`** is true when the slot has no such day. Today it is judged by the first day, so the
  first week slot of a month that starts midweek is marked disabled though its days can be seen and,
  after step 6, picked. `isPast` and `isFuture` are off for a disabled slot (`timeline/slot-meta.ts:31`)
  and so come on for a slot this enables, still judged by the slot's own date.
- **A nav link** goes to that day. A week starting on hidden Sunday links to Monday.
  January in 7-day slots with `validRange.start` on January 3: the first header links to January 3,
  not January 1. A disabled slot has no link, as today.

### 6. The builder, in three parts

| File | Holds | Lines today |
|---|---|---|
| `timeline/slot-options.ts` | `resolveSlotOptions(currentRange, dateEnv, options)`: the checks and warnings, the stock durations, the automatic `slotDuration` and `slotHeaderInterval`, the snaps. | about 190 |
| `timeline/header-formats.ts` | `resolveHeaderFormats(labelInterval, currentRange, dateEnv, options)` and `buildHeaderRows(slots, formats, units, …)` | about 260 |
| `timeline/timeline-date-profile.ts` | the types, `buildTimelineDateProfile` (now: call the two above, build the slots and the table, return the object), `normalizeRange`, `isValidDate`, `isNowInTimelineRange` | about 250 |

Each part is a function of values that returns values. Nothing takes a half-built profile. The
profile's fields don't change. `timeline/timeline-time-axis.ts` and `timeline/slot-coverage.ts` stay.

This is a move with no behaviour change, and steps 4 to 6 would work without it. It goes first so
that they edit one short loop and not a 150-line function.

### 7. TimeGrid: one small object

```ts
// timegrid/time-slat-meta.ts

// `TimeGridAxis` is taken: the axis column's measurements, in useTimeGridAxis.ts
export interface TimeSlatAxis {
  minMs: number // asRoughMs of slotMinTime and slotMaxTime, as today
  maxMs: number
  slotMs: number
  snapMs: number
  snapsPerSlot: number
  slats: TimeSlatMeta[]
}

export function buildTimeSlatAxis(
  slats: TimeSlatMeta[], // from buildSlatMetas, memoized on its own as today
  slotMinTime: Duration,
  slotMaxTime: Duration,
  slotDuration: Duration,
  snapDuration: Duration | null,
): TimeSlatAxis

// The share of the slats' height that comes before a time of day.
// computeTimeTopFrac, with the slats' span where it has max - min
export function timeToShare(axis: TimeSlatAxis, timeMs: number): number {
  let frac = (timeMs - axis.minMs) / (axis.slats.length * axis.slotMs)

  frac = Math.max(0, frac)
  frac = Math.min(1, frac)

  return frac
}

export interface TimeGridSnap {
  startMs: number // its times, from the day's start
  endMs: number
  index: number // which snap of its slat
}

export function slatToSnap(axis: TimeSlatAxis, slatIndex: number, fraction: number): TimeGridSnap | null {
  const { minMs, maxMs, slotMs, snapMs, snapsPerSlot } = axis
  const index = Math.floor(fraction * snapsPerSlot) // from the fraction alone, as today
  const startMs = minMs + (slatIndex * snapsPerSlot + index) * snapMs

  // nothing to pick above the first slat, in a snap that starts at or past slotMaxTime,
  // or in the unused part of a last slat
  if (slatIndex < 0 || startMs >= maxMs || fraction >= (maxMs - (minMs + slatIndex * slotMs)) / slotMs) {
    return null
  }

  return { startMs, endMs: Math.min(startMs + snapMs, maxMs), index }
}
```

**`timeToShare` is `computeTimeTopFrac`, statement for statement, with one operand changed.** Callers
multiply it by `slatHeight * slats.length`, as today.

- Where the slot divides the hours, `slats.length * slotMs` and `maxMs - minMs` are the same whole
  number, so every operation has today's operands and every edge is today's, to the bit.
- Where it doesn't, the slats' span is longer than the hours, and a time lands on its line. In B2's
  calendar 10:00 is at 2/3 of three slats, which is 200 px, and 10:15 at 250 px. The arithmetic is
  then exactly today's on the axis whose `slotMaxTime` is the last slat's end, `10:30` here. Nothing
  about it is new: it is the scale every other calendar with 30-minute slots already has.

**`slatToSnap`** never joins the index and the fraction. A snap's start is whole milliseconds, compared
with the maximum as such, so no range is ever empty. The fraction is compared with the share of the
slat that is left, as a quotient: multiplying the fraction by the slot's milliseconds can land a bit
under a whole number and let a pointer on the line through (`13 / 24 * 7200000` is
`3899999.9999999995`). Both tests can only be true in the last slat of an axis that doesn't divide, so
on one that does the result is today's. In B2's calendar: slat 2, fraction 0.1 gives 10:00 to 10:15, and fraction 0.6
gives none. On `00:00` to `00:50` with 10-minute snaps, at the 50-minute line itself: none. One bit
above it: 00:40 to 00:50.

The hit's rect stays the snap's nominal cell, as on Timeline.

The last slat is still drawn whole, as in v6, with nothing in its lower part. TimeGrid doesn't stretch
a short slot the way Timeline does, because its rule is a wall-clock scale that is the same all the way
down. The label can set a minimum row height, so shortening the row proportionally
is unreliable. [D14](decisions/5-phases-1-to-4.html#D14) keeps the unused portion blank.
Clip visible event bars, mirrors and selection highlights at the actual maximum, even if
`eventMinHeight` would extend a bar into that space. Apply the visual clip after placement
to preserve the existing minimum-height and overlap calculations. Keep the stored end intact.
Clicks and drag, resize and selection hits at or below the cutoff return no target.

`TimeGridLayout` builds the axis beside `slatMetas`, in a second memo, so a change to `snapDuration`
alone makes a new axis and the same slats: no slat or label hook runs again. The axis goes down in
place of `slatCnt` to `computeFgSegVerticals` (through `TimeGridCol`'s `computeSegVerticals`), the two
now indicators and the scroll projection. The scroll projection passes `scrollTime.milliseconds`, the
operand `computeTimeTopFrac` reads today, and not the whole duration in milliseconds.
`computeFgSegVerticals` keeps every line below the two projections, the minimum-height branch
included. `TimeGridCols`'s hit handler keeps the column lookup
and the pixel division, and calls `slatToSnap`. `processSlotOptions`, `computeDateTopFrac` and
`computeTimeTopFrac` go.

TimeGrid's labels don't span: every slat has a header cell, labeled or empty (`isLabeled`). Unchanged.

### 8. A view with no valid date

A `null` active range becomes a state every reader handles, as `follow-ups.md` asked. The type already
says `DateRange | null`, and MultiMonth already makes one per month outside `validRange` (#8134), so
the day grid, the day-table model, `getDateMeta` and `HitDragging` cope.

**`build` says so itself.** Keeping `validRange` untrimmed is not enough: the month's render range
keeps its interior Saturdays, so a `validRange` of one hidden Saturday intersects it.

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

**The readers.**

| Reader | With no active range |
|---|---|
| `store/title.ts` | the title is of the current range |
| `api/ViewImpl.ts` `activeStart`, `activeEnd`; `date-profile/dates-set.ts` | both are the current range's start, as Dates and as strings ([D15](decisions/5-phases-1-to-4.html#D15), decided) |
| `store/CalendarStore.ts:535`, `:743`; `store/reducers/event-store.ts` | nothing to expand; `currentDate` becomes the current range's start |
| `store/reducers/event-store.ts:134`, `MERGE_EVENTS` turning a recurring all-day event into a timed one | nothing to expand |
| `store/reducers/event-sources.ts`; premium's `resource-source.ts` | a source that needs dates is voided and isn't asked (below). `addSources` already doesn't ask. |
| `timeline/TimelineLaneSlicer.ts:128` | no framing: no segs of any kind, interactions included. Timeline and ResourceTimeline |
| `day-table/now-indicator.ts:23` | no now indicator. Both TimeGrids |
| `views/view-props.ts:113` (a custom view's `sliceEvents`) | no ranges, before slicing. Inverse backgrounds too |
| `list/components/ListView.tsx` | no days: the empty-list message |
| `timeline/timeline-positioning.ts:60` | scrolls to the start |
| `slotToSnap` (part 3) | no hit |
| premium's `resource-filtering.ts`, from three views | no event is in range |
| the store's midnight probe (`CalendarStore.ts:571`) | installs the new profile. Its guard exists only because views couldn't render one. `visible-range/date-profile-locks.ts:289` pins the old profile staying, and is rewritten. |

In (a) and (b) the view draws its days, all disabled. In (c) every requested date is hidden.
Throw a configuration error before passing a null range to `trimHiddenDays`. For
[D16](decisions/5-phases-1-to-4.html#D16), test a weekend-only `visibleRange` with
`weekends: false` and assert the message below.

> Every day in visibleRange is hidden. Check weekends and hiddenDays.

**Who does what, with phase 4.** When the dates come back through navigation, the reducers fetch.
When they come back through `setOption('validRange', …)` or a reset of the options, today they don't:
run, the event-source reducer returns its input for `SET_OPTION` and `RESET_OPTIONS`. That is phase
4's bug ([data-lifecycle-plan.md](data-lifecycle-plan.md): an option that moves the dates fetches
nothing and expands nothing), and its fix covers a move from dates to none and from none to dates. So
this step lands after that fix, and the work splits:

- **Phase 4 says when the dates moved.** By any option, in either direction.
- **This plan says what the reducers do with no dates,** whatever took the dates away:
  - Nothing is expanded.
  - **A source that needs dates is voided in the very reduction that has no dates,** not in a
    catch-up after it. Its record is cleared: not fetching, no latest request, no dates asked. Both
    source reducers do it first, before they look at the action:

    ```ts
    // store/reducers/event-sources.ts, at the top of reduceEventSources.
    // The resource source reducer does the same for a source that refetches on navigation
    if (!activeRange) { // no dates: nothing that needs them is pending, or counts as fetched
      eventSources = voidDatedSources(eventSources, context)
    }
    ```

    ```ts
    function voidDatedSources(eventSources: EventSourceHash, context: CalendarContext): EventSourceHash {
      let voided: EventSourceHash | undefined

      for (const sourceId in eventSources) {
        const eventSource = eventSources[sourceId]

        if (doesSourceNeedRange(eventSource, context) && (eventSource.latestFetchId || eventSource.fetchRange)) {
          voided = voided || { ...eventSources }
          voided[sourceId] = { ...eventSource, isFetching: false, latestFetchId: '', fetchRange: null }
        }
      }

      return voided || eventSources
    }
    ```

    The reducers run on every action with the profile that action leaves. So the option that empties
    the view voids the source in its own reduction, and a reply queued behind it in the same drain
    finds no matching request, in the source reducer and in the store reducer after it. `loading`
    ends, and the dates' return asks afresh. Run through the real resource reducer: today the source
    is untouched by the option, the old answer is accepted and records its range as fetched, and
    when the same range comes back the source isn't asked. Voided first: refused, and asked.
  - Creation, a reset of a source and an explicit refetch don't ask a source that needs dates while
    there are none. (`addSources` already works this way. The resource reducer's three entry points
    ask with a null range today.)
  - A source that doesn't need dates is left alone: a time-zone change rereads it, and resources
    without `refetchResourcesOnNavigate` load once, as today.
- **Specs,** by whichever of the two lands second, since before this step no view can be empty: load a
  range, make it empty, change the zone or call `refetchEvents`, bring the range back. One fresh
  request, and nothing from the old answer. With an old answer still pending across both moves. By
  option, by a reset of the options, by props and by navigation. And in one drain: the option that
  empties the view with the old reply queued right behind it, and range A, empty, A again, for events
  and for resources.

If phase 4's fix changes shape, the requirement on it is the same: whatever tells the reducers the
dates moved must fire when they go from none to some under an option.

### 9. MultiMonth's month profiles

`splitDateProfileByMonth` (`multimonth/components/MultiMonthView.tsx:170`) builds a `DateProfile` per
month by hand, in the view. It moves to `date-profile/month-profiles.ts` as
`buildMonthDateProfiles(dateProfile, hiddenDays, dateEnv, fixedWeekCount, showNonCurrentDates)`, with
unit tests. Same output.

It keeps its four `skip` calls. Replacing them with `hiddenDays.trim` is a different override: a
custom generator that overrides only `trimHiddenDays` to return its input would then keep weekend
days at a month's edges.

I had only the phasing doc's one line on this, not the second pass's own words, so the scope is my
reading.

## Checked with a prototype

**Historical results.** The reviewed prototype kept calendar pairs and did not have `slotPrecision`.
It was run against today's functions in Node. These numbers do not validate the December 28
grouping or the new precision options. Repeat the comparisons with the revised expectations. The scripts are
in the scratchpad, not the repository. The steps run the same comparisons against the real code.
Nothing here was run in a browser.

"Today's functions" here are the branch's. The branch and the v7.2.0 source give the same results on
7,000 day axes, 90 timed axes and 6,000 TimeGrid option sets, but for 335 hits on a snap of part of a
day ("Run again on 7.2.0"). So the counts below hold against 7.2.0 as they stand. The one line that
doesn't carry over as it stands is "valid hits, all the same" on slots of part days. That is the
same as the branch, and there the branch's edge hits are a day later than 7.2.0's.

"Exact" below means `Object.is` on every number. No tolerance anywhere.

**Timeline's day axis.** 6,017 axes: 6,000 random and 17 chosen, the second review's among them. Views
from one day to several years. Slots of 1 to 21 days, 1 to 3 weeks, 1 to 18 months, 1 and 2 years,
and mixed units. A snap that divides the slot, or none, or 1.5 days, or a month and a day. Hidden days
in about half, with a slot hidden whole generated on purpose. A `validRange` in about one in eleven.
`slotMaxTime: '26:00'` in some.

| Axes | Count |
|---|---|
| The same slots, table and counts as today | 3,222 |
| The same, but for the slot count (B1's count) | 126 |
| Changed | 2,669 |

Of the 3,348 that are the same: 1,656 have day slots, 818 month, 417 year and 457 mixed units, and 789
have hidden days. On them, exact, through the real functions:

| Compared | Count | Different |
|---|---|---|
| A date's pixel position: every day and half day, at 5 to 7 slot widths, among them a day as wide as `eventMinWidth` | 12,111,193 | 0 |
| An event's seg, dates and flags, by today's flag rule | 90,205 | 0 |
| The same, with B8's rule | 90,205 | 1,490 flags, each false to true, each on week, month or year slots with hidden days |
| A seg's pixel range, through `computeSegHorizontals`, with `eventMinWidth` 30, 20 and none | 1,571,463 | 0 |
| What placement makes of one lane's events, through the real `buildTimelineSegSources` and `buildTimelineSegPlacements`: bars, their tops, more links and what each hides, content height. `eventMaxStack` unset, 1 and 2, strict order and not, many events back to back. 120,192 of these have a more link | 360,936 | 0 |
| A hit that is valid today, through the pixel entry point: dates, slot, both edges of its rect. At every snap boundary, 1e-9 px to each side, and a random point. Both directions | 3,023,988 | 2 |

The 2 are the right-to-left edge case in "Seen, and left alone": today reports a hidden day, and the
model gives no hit.

A second run with another seed, 3,017 axes, 1,666 of them the same: 5,918,775 positions, 44,755
segs, 784,656 pixel ranges, 180,648 placement results and 1,477,418 hits. No difference.

Both runs were repeated after the third review's changes, with the same axes. Every number above
came out the same.

Hits that today are thrown away for reaching outside the active range: 26,918 now give the part
inside it, and 61,601 are over days that can't be picked and give none.

Why each of the 2,669 changed (an axis can have more than one reason, and none has none):

| Reason | Axes |
|---|---|
| A slot that starts on a hidden day (B3) | 1,328 |
| A day slot with a hidden day inside (B1) | 1,243 |
| The end rounds up (B4) | 1,211 |
| Only the table: a snap of months starts on a hidden day (B1) | 195 |
| A snap of part of a day, now the slot | 109 |

On all 6,017 axes in the earlier prototype, before the B6 fix was added to scope:

- **Order.** 1,917,236 steps of a day. On day slots every one is in order. The 36,505 that aren't are
  inside month, year or mixed-unit slots, where today puts the 31st past the 1st (B6). They are
  today's numbers.
- **Edges.** A slot's start is its index and its end the next, exactly, on every axis but the
  mixed-unit ones. 209,927 days inside shared slots: each shown one has width, no hidden one has.
- **No event is lost.** 132,407 events with a shown day in the view, on axes that aren't mixed-unit:
  every one is drawn. Today loses 17,004 of them. And no event with a shown day that today draws is
  lost, on any axis. On mixed-unit axes, 15,653 events: today loses 1,587, and 118 are still lost
  (B6).
- **An event only on a hidden day.** 552 such events are drawn today, in the hidden day's empty share
  of a slot of several days, and aren't drawn after: the slot is shared and the day has no width, as
  on day slots today. On week, month and year slots such an event is rounded to its slot and drawn,
  before and after.
- **Through the framing.** 96,272 timed events around both ends of the range, taken the way the lane
  slicer takes them: turned into days, cut to the framing, rounded, cut to the axis. On the axes that
  are the same, the segs and flags are today's. 1,211 axes have their end extended, 53 of them with
  hours past midnight. There, 89 events that start after the view's last day would be drawn without
  the framing's cut, and none is with it. No event with a shown day in the view that today draws is
  lost.
- **Every day can be picked.** On day slots, 429,342 pointers over the middle of where a shown, active
  day is drawn, in both directions: each gets a hit, and the hit holds that day, starts on a shown
  day, stays in the active and render ranges, and its rect holds the pointer. On month and year
  slots, 74,598 pointers, six across each snap's cell, the cell worked out apart from the model:
  each gets that snap, cut to what can be picked. 1,145 of those snaps are cut by the range. A snap
  that can be picked and has no cell fails the run, and none does. A pointer over the part of a cell
  that was cut off gets nothing. No pointer is let off for getting no hit.
- **A whole slot on a changed axis keeps its hits.** 71,680 hits that are valid today, on slots today
  has too and that hold all their days: the same dates and the same cell.

**Two more sets of day axes,** for the third review's shapes, through the same comparison:

- **Slots of part days.** 1,500 axes with slots of 1.5 to 6.5 days, most with hidden days. 797 are
  the same as today: 183,905 positions, 471,780 valid hits, 12,926 segs, 190,920 pixel ranges and
  71,730 placement results, no difference. The other 703 all change for one reason, a slot that
  starts on a hidden day (B3). No slot is shared. Their lost events are in "Seen, and left alone".
- **Hours past midnight at both ends.** 2,000 axes with `slotMinTime: '-02:00'`, `slotMaxTime:
  '26:00'` or both. 1,107 are the same as today: 3,754,326 positions, 30,084 segs, 523,584
  pixel ranges and 120,114 placement results with no difference, and 4 hits that differ, all the
  right-to-left edge case. (1,107 counts the 35 that differ only in the slot count.) 32,000 timed events through the framing: 394 axes have their end
  extended, 246 of them with hours past it. 487 events from after the view would be drawn without
  the cut, none with it, and none of them is drawn today. At the start, 55 events from the day
  before the view are drawn today and after (B10's second form), and 67 more in a first slot that
  today doesn't have.

**Timeline's timed axis.** Not edited, so positions and segs are not compared. Hits go through the new
`slotToSnap` and pixel half: 90 New York axes (spring forward, fall back and January; six slot and
snap pairs, among them 90-minute slots with 30-minute snaps and a slot of a day and two hours; five
windows including negative hours, `26:00` and a start in the gap; Wednesday hidden), 185,328 hits,
boundaries and both directions: all the same, rect included.

**TimeGrid.** 6,000 random option sets: bounds, slots from 5 minutes to 7 hours, six slat heights, up
to 14 events cut to the column, many back to back and many exactly at the minimum height.

| | Sets | Verticals | Placement results | Different |
|---|---|---|---|---|
| The slot divides the hours: against today | 3,081 | 9,243 | 55,458 | 0 |
| It doesn't: against today's code with the maximum at the last slat's end | 2,919 | 8,757 | 52,542 | 0 |

Verticals with `eventMinHeight` 15, 0 and held back. Placements through the real
`buildTimeGridSegPlacements`, `eventMaxStack` unset, 1 and 2, strict order and not: levels,
thicknesses, stack depths and hidden groups. 23,600 of the odd-axis results have a hidden group. On
the odd axes all 103,230 slat times land on their line, and no event in a column has zero height.

Hits, on 3,000 more sets: 4,117,036 on 1,801 axes that divide, all the same, rect included. On the
1,199 that don't, of 2,993,264 hits, 2,951,127 are today's, 13,021 are today's cut at the maximum, and
29,116, all at or below the maximum line, give none. Every one of 593,988 snaps that start before the
maximum is reached from the middle of its part above the line. 23,980 pointers on the line and to
1e-12 and 1e-9 px either side: none empty, none past the maximum. Those numbers are the same with the
fraction compared as a quotient. And on the line itself: of 15,177 axes whose maximum line falls on a
whole pixel, a pointer exactly on it gets nothing in every one, and a pointer one pixel above gets a
hit in every one. Compared as a product, 310 of them let the pointer on the line through.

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
| `x.hit(px)` gives `{ index, fraction }`; the calendar rejects or snaps | `slotToSnap(index, fraction, …)`, `slatToSnap(axis, index, fraction)`: `null`, or the dates and the snap's cell |
| the slot count | `slots.length`, which `slotCnt` now always equals |

Timeline keeps two projections behind `dateToSlot`, the timed one and the day one. Making them one is
not needed for FullGrid, and both attempts at it changed results.

Two things to know for that adapter:

- This phase keeps the *order* of today's pixel arithmetic (a position times the slot width; a share
  times the total height) because placement depends on its last bit. `edge()` will do its own
  arithmetic, for every view at once. That is a change to every event coordinate, and it needs its
  own comparison against placement results, in that plan.
- The day axis's position is a table lookup plus a remainder, not `index + fraction` of anything. The
  adapter should take the number as given.

## Where the line runs

The file boundaries below cover the original geometry work. Step 6a additionally touches the
shared option types, view adapters, event projections and indicator policy. Keep the legacy paths
for automatic precision.

| File | Changes now (the calendar's half) | Held for FullGrid (untouched) |
|---|---|---|
| `datelib/duration.ts`, `store/CalendarStore.ts` | `toTimeOfDay` and its two memos | |
| `views/view-props.ts`, `views/view-config.tsx` | the content date profile takes the two bounds as the options give them | |
| `timeline/timeline-date-profile.ts` | split in three; the day axis's slot and table loop; the end's rounding; a snap of part of a day | |
| `timeline/slot-coverage.ts` | gains `computeDateSlotCoverage`, including the calendar calculation in step 6a. `computeDateSnapCoverage` and `computeMsSlotCoverage` are not edited. | |
| `timeline/timeline-time-axis.ts` | nothing | |
| `timeline/timeline-positioning.ts` | `computeSnapRange` becomes `slotToSnap`. `dateToCoord`'s day half calls `computeDateSlotCoverage`. `dateToSlot` is added. `computeTimelineHitData` takes the snap's cell. `msToCoord` and `computeSegHorizontals` are not edited. | `computeSlotWidth`, `timeToCoord`, `timeToScrollX`, `computeTimelineScrollX`, `clampScrollX` |
| `timeline/TimelineLaneSlicer.ts` | the day path's guard and flags, and the framing's end on an extended day axis. `sliceMoments` is not edited. | |
| `timeline/slot-meta.ts`, `components/TimelineHeaderCell.tsx` | the day `isDisabled` and the nav link read | the rest: widths, sticky labels, measuring |
| `timeline/slot-estimate.ts`, `timegrid/slat-estimate.ts`, `TimelineSlats.tsx`, `TimelineSlatCell.tsx`, `virtual/` | | all |
| the Timeline and ResourceTimeline layouts | their hit handlers pass the date profile and its generator | the rest |
| `timegrid/time-slat-meta.ts` | gains `TimeSlatAxis`, `timeToShare`, `slatToSnap` | |
| `store/reducers/event-sources.ts`, `event-store.ts`, premium's `resource-source.ts` | step 8: no dates, so nothing expanded, and a source that needs dates voided and not asked | |
| `timegrid/components/time-geometry.ts` | `computeDateTopFrac` and `computeTimeTopFrac` go | `computeSlatHeight`. `computeNowIndicatorDayDate` stays too: it's a date question. |
| `timegrid/components/TimeGridCols.tsx` | the hit's dates come from `slatToSnap`; `processSlotOptions` goes | the column lookup and pixel division |
| `timegrid/components/TimeGridCol.tsx`, the two now-indicator components | take the axis in place of `slatCnt` and the profile | the rest |
| `timegrid/seg-placement-adapter.ts` | `computeFgSegVerticals` takes the axis for its two projections. No other line changes. | `eventMinHeight`, `isShort` |
| `timegrid/components/TimeGridLayout.tsx` | builds the axis; the scroll projection calls `timeToShare` | the rest |
| `TimeGridLayoutNormal.tsx`, `TimeGridLayoutPannable.tsx` | pass the axis down in place of `slatCnt` | the rest |

## What stays

For v7 with automatic precision, apart from the listed bug fixes and new day grouping, preserve

- Every existing public option and its value, `CalendarApi` and the view object's types, and the rendered DOM
  and class names, except in the calendars the bugs above describe.
- Every event coordinate, to the bit, and everything placement makes of it, on every axis today gets
  right.
- Timeline's timed axis, whole: `buildTimeAxis`, its projection, its slicer, and everything the DST
  specs pin.
- `computeDateSnapCoverage`, `snapDiffToIndex`, `snapCnt`, `slotCnt` and every other field of the
  profile.
- `normalizeRange`, and so how an event is rounded on week, month and year slots.
- The automatic choice of `slotDuration`, `slotHeaderInterval` and header formats, and its warnings.
- Slot and header keys on unchanged axes. Regrouped columns follow their actual first dates.
- `DateProfileGenerator`, its steps and its memo key.

## Alternatives considered

- **Slots made of units, and one projection for both kinds of axis** (the last version). It reads
  better and deletes the table. It also redoes arithmetic that is right, and twice a review found an
  axis where the last bit moved and placement changed. Proving it safe means proving it for every
  slot, snap and hidden-day shape. Keeping the table proves it by not touching it.
- **One formula for every day slot.** `index + before / held` is off by a bit from today on slots as
  ordinary as 3 days, a week and a quarter.
- **Share a month or year slot by its shown days.** It moves month boundaries inside a quarter, which
  are right today.
- **Leave a hidden day's share of a day slot empty,** and only fix the count and the hit. It is the
  smallest change to B1's drawing, and it is what #6925 complains about: "the visible number of days
  to be 5 per slot, but this is calculated as 7".
- **Share a slot that sticks out of the view by its days in the view** (the last version, for B4 and
  B5). Then January's last 7-day slot is three wide days. It changes the first week slot of every
  month that starts midweek, which is drawn consistently today. The days outside keep their place
  instead, and only the hit is cut.
- **Replace the shared snap arithmetic for B6.** This moved correct edges elsewhere. Step 6a isolates the calendar calculation.
- **Rules for snaps that don't hold equal units.** The second review sketched them. The shapes are
  rough today and nobody is known to use them.
- **A second floor rule for TimeGrid axes that don't divide.** See finding 2.
- **Return pixels from the model.** It's what the functions do today, and it's the part FullGrid
  replaces.
- **Return slats from TimeGrid's projection.** It reads better and reorders the arithmetic.
- **Convert a slot bound in the option's refiner.** It changes what `view.getOption` returns.
- **Stop the event framing at the render range's end on every day axis,** not only an extended one.
  One line shorter. On mixed-unit slots it loses an event that today draws.
- **Stop it at the start too.** That would end B10's second form, and it changes what today draws.
  It waits for question 1.
- **Place every cut snap by its own days,** not only one of months or years. For a snap of days the
  drawing is exact already, and it is the number the rect has to match.
- **Void a source in phase 4's catch-up.** A reply queued in the same drain gets there first.
- **Fix a bound's reading in each reader.** Three readers today, and the next one would have to know.
- **Judge a rounded event's ends by the framing's flags alone** (for B8). It would give the February
  event in a quarter slot an end. It is right, and it changes flags where nothing is hidden. Not
  needed for B8.
- **An empty range in place of `null`** for B7. Most readers would work unchanged, but MultiMonth's
  months already use `null`, titles would read "May 1 – April 30", and sources would be asked for a
  range with nothing in it.
- **Handle "no valid date" coming back, in this phase.** See part 8.

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes, one after the other;
the React packages' tests, after regenerating their source; the DOM snapshots against the step before;
and min+gzip size of the standard and scheduler bundles. A spec that changes from `it.fails` to `it`
is first shown to fail with its fix taken out.

Every comparison named in a step is exact, on every number, and runs through the real adapters.

0. **Specs and a baseline. No source change.**
   - Each bug as `it.fails`, in a browser where it shows:
     - B1: the canvas as wide as its slats; a click reporting a shown day; #6925's calendar, with
       five days to a slot; quarter slots with month snaps and weekends hidden.
     - B1/B3: two weeks from January 5, weekends hidden. Check all five pairs, including
       Friday + Monday, the missing Monday event, a Saturday-only event and the next header
       on Tuesday. Repeat with default and daily snaps, comparing the actual grid lines and bars.
       Pin v7 seven- and fourteen-day groups from a Wednesday, contrasted with aligned week slots.
     - B2: an event's top on its line; `scrollTime` and the now indicator on theirs; a selection
       ending at `slotMaxTime`; no hit below the maximum line. Geometry added to
       `time-slots/slot-duration.ts`'s odd counts.
     - B3: week slots drawn with `weekends: false`; an event in a month that starts on a hidden day.
       Each on a complete interior week or month, so B4 isn't in it.
     - B4: an event in the last days of a month of week slots; one after the unit's start in a view
       that ends inside a quarter.
     - B5: a click in the last slot of a month of 7-day slots; and with `validRange` cutting a slot.
     - B6: the now indicator in a month slot, with `nowIndicator: true, nowIndicatorSnap: false`;
       initial scroll with `validRange.start` on January 31, and the missing March 30, 2028 event
       in B6. Start as `it.fails` and promote to passing specs in step 6a.
     - B7: its three calendars. (c) asserts the error's message.
     - B8: an event on week slots with Saturdays hidden has an end, and its end can be dragged.
     - B9: TimeGrid with `slotMinTime: { days: 0.5 }`: labels from 12:00, no 09:00 event, a 13:00
       event on its line. Timeline with the same: 12 slots. TimeGrid day with
       `slotMaxTime: { days: 1, hours: 2 }`: a 09:00 event is drawn.
     - B10: `slotMaxTime: '26:00'` with `validRange.end` the next day: no event at 01:00 past it.
       And April in week slots with `slotMinTime: '-02:00'`: no bar for an event at noon on March 31.
       **Both stay `it.fails`** unless question 1 says otherwise.
   - A bug that doesn't show in a browser is taken off the list, and the plan says so.
   - Passing specs, in Node and in a browser, of what must not change and has no spec:
     - day-axis positions and hits with slots of several days, months and years, and smaller snaps:
       at boundaries and both sides, thirds and sevenths, right-to-left;
     - the second review's pair: nine days from January 5, 3-day slots, Thursday to Saturday hidden,
       `eventMinWidth: 20`, `eventMaxStack: 1`, events on January 12 and 13: one bar, one more link;
     - `isStart` and `isEnd` on day slots next to hidden days, and a hidden-only event on week slots;
     - how an event is rounded on a quarter slot: February 1 ends on May 1, is cut at April 1 and has
       no end; and one that does run past the view;
     - a mixed-unit slot's hits, the same in a 61-day and a 120-day view;
     - a slot of 2.5 days with Thursday hidden, five days from January 5: the January 9 event at
       160 to 200 of 200 px;
     - March in week slots with `slotMaxTime: '26:00'`: no bar for an event at noon on April 1;
     - header spans with hidden days; hours past midnight (`slotMaxTime: '26:00'`);
     - slot and header hook dates, `isPast` and `isFuture` and header text in New York, with the last
       local evening, on a day axis and a timed one;
     - a timed event in the last evening of a New York timeline;
     - a click in a timed slot longer than `slotDuration` (fall back, 2-hour slots);
     - disabled slots outside `validRange` (premium's `visible-range/scheduler-views.ts:97`, already
       there);
     - TimeGrid positions, `scrollTime`, the now indicator and hits where the slot divides the hours;
     - `view.getOption('slotMinTime')` and `view.getOption('slotMaxTime')` for a bound with a `days`
       part, and what a custom view's `content(info)` reads at `info.dateProfile.slotMinTime` and
       `.slotMaxTime`: for `{ days: -1 }`, a Duration with `days: -1`, in all four.
   - Snapshot fixtures for: a timeline of week slots, one of month slots, one of quarter slots with
     month snaps, one with `weekends: false` and 2-day slots, and a TimeGrid with
     `slotMinTime: '07:30'` and hour slots. Record the baseline and the sizes.
1. **A slot bound has one reading** (part 1). Fixes B9. A Node spec that the profile's bounds are
   milliseconds only for `{ days: 0.5 }`, `{ days: 1, hours: 2 }` and `'1.02:00'`, the same object for
   `'09:00'`, `'26:00'` and `'-02:00'`, and that the generator is not rebuilt when an unrelated option
   changes. Both ends, in both views, with an event array, a recurring event and a fetched one. The
   content date profile is built with the two bounds as the options give them, and step 0's four pins
   (both getters, both callback values) pass unchanged, with the custom view's content not built
   again when an unrelated option changes. No DOM change in any snapshot: none uses a bound with a
   `days` part.
2. **TimeGrid's axis** (part 7). Fixes B2. Before the old functions go, both run on random options,
   as in "Checked with a prototype", through the real `computeFgSegVerticals` and
   `buildTimeGridSegPlacements`. Where the slot divides the hours: verticals, admission, hidden groups
   and `isShort` equal, with the height measured and assumed, and hits give the same times and rects.
   Where it doesn't: events are cut to the column at the real maximum, as today, and then the same
   things are equal to the old functions given the last slat's end as the denominator. Every time is
   on its line. Hits are compared against the real maximum, apart from placement: at the maximum line
   and both sides no empty hit and none past it, a pointer exactly on the line gets nothing (the probe:
   `00:00` to `03:05`, 120-minute slats of 24 px, y = 37), and one a pixel above gets a hit. The
   fraction is compared with the rest of the slat over the slot's milliseconds, and the
   whole-millisecond start guard stays. The scroll projection is given `scrollTime.milliseconds`, as
   today, and `scrollTime` lands where it does today on an axis that divides. The new object is
   `TimeSlatAxis`: `TimeGridAxis` is taken. Render-hook counts the same after a change to
   `snapDuration` alone.

   D14 browser check with 100 px half-hours from 09:00 to 10:15. Keep three full rows
   (300 px). Both 10:00–10:15 and 10:00–10:30 bars end at 250 px. An event starting at
   10:15 is absent. Check a short event with a minimum height crossing the cutoff too.
   A click at 10:05 with the default snap gives 10:00–10:15. A selection ending in that
   snap stops at 250 px. At and below 250 px verify no hit with both 30- and 15-minute snaps.

   Expected DOM changes: event tops and heights in B2's calendars only.
3. **Timeline's builder in three parts** (part 6). No behaviour change, bugs included. The old builder
   is kept beside the new one until both give equal profiles for random options (durations, slot and
   header options given and not, invalid ones, hidden days, hours, formats and user formatters, the
   cell cap at other values, time zones, DST days), then deleted. Compared by value: every field,
   rows and their text, and the warnings each printed, not formatter identities. No DOM change.
4. **Timeline's day axis: slots and the table, built by the slot** (parts 2 and 4). Fixes B1's drawing
   and count, B3 and B8. The end still rounds down. Hits still use `computeSnapRange`, so B1's click
   stays `it.fails`. Only a slot of whole days is shared: `slotDuration.days` a whole number above
   zero, no years, no months. The old slot and table loops are kept beside the new one until the
   comparison passes:
   - on random options, slots of part days and mixed units among them, each axis is either
     **equal** or differs. Equal is all of: slots, table, both counts, range, the snap in effect, the
     snaps per slot, and no slot with `shownBefore`. Each difference is put down to B1, B3 or a snap
     of part of a day by a test written independently of the builder. A difference with no reason
     stops the step;
   - on the equal axes: positions, segs, pixel ranges and placement results, as in the table above.
     With today's flag rule the segs are equal. With B8's, only flags on week, month and year slots
     with a hidden day at a rounded edge change, each from false to true;
   - on the others: the order and edge checks above, and losses, compared only for events with a
     shown day in the view: none that the old code draws may be lost. An event only on a hidden day
     is the control: still drawn on week, month and year slots, not drawn in a shared slot;
   - not checked here, because they land in step 6: that the last days of a range that ends inside a
     week, month or year are drawn (B4), and that every shown day can be picked (B5).

   Timed axes are not edited, and the DST specs must pass unchanged. Expected DOM changes: calendars
   regrouped across hidden days, including subsequent headers and keys; the canvas width where slots were miscounted
   (three days in 2-day slots with day snaps: 2 slots wide, was 1.5, and that expectation and its
   snapshot change here); slots that start on a hidden day; event end classes on week, month and year
   slots with hidden days.
5. **Timeline: which date a position means** (part 3, without the cut). `computeSnapRange` becomes
   `slotToSnap`. Fixes B1's click. Through `computeTimelineHitData`, against the old function:
   - timed hits equal, the pinned dead areas included;
   - on unchanged geometry, a hit that is valid today is equal, rect included. The one
     exception: the right-to-left edge hit that reports a hidden day today;
   - on regrouped axes and fixed spans with hidden days, hit each active day at its center.
     Exercise Friday and Monday independently with daily snaps and together with default snaps,
     hidden weekdays, RTL, a partially filled last column and a range cut. Check the date and
     rectangle. No hidden day can be the start of a hit.
6. **The ends of the range** (B4, B5; parts 2, 3, 4 and 5). Four changes, together:
   - the axis's end rounds up;
   - on an axis extended that way, the event framing stops at the render range's end, before events
     are rounded. The active range, the fetch range and the timed framing are not touched;
   - hits are cut to the active and render ranges. A cut snap of months or years is placed in its
     nominal cell by its own days; a cut snap of days, where its dates are drawn;
   - a slot's `isDisabled` and nav link follow its first shown, active day.

   The two `it.fails.each` cases in `visible-range/timeline.ts:44` expect the other fix and are
   replaced: the active range is unchanged, the last days of the range have a slot and an event there
   is drawn, and an event before the active range isn't, with `slotDuration` in weeks and with only
   `slotHeaderInterval` in weeks. Specs:
   - March in week slots with `slotMaxTime: '26:00'`, array events at noon on March 31 and on April
     1: only March 31's is drawn;
   - month slots with `validRange.start` on the last day of January, of August and of December: that
     day can be picked, left-to-right and right-to-left, and a pointer in the first half of the slot
     picks nothing;
   - the nav link's date with `validRange`, and `isPast` and `isFuture` on a slot this enables.

   Then the comparison once more, against step 5's code, for the end change alone:
   - on an axis whose end didn't move, positions, segs through the framing, pixel ranges and
     placement results are equal, and so is every hit that is valid at step 5;
   - on an axis whose end moved, no event from after the view's last day is drawn, and no event with
     a shown day that step 5 draws is lost;
   - a hit that was thrown away is now cut or none, and no pointer over a shown, active day gets
     none;
   - every snap with a day that can be picked is reached by a pointer inside its cell, the cell
     worked out apart from the code. A snap that can be picked and can't be reached fails the step.

   Decided 2026-12-28. Keep the view dates unchanged and draw the full edge slots.

**6a. Calendar positions (B6) and display precision in v7** (after steps 2 and 6).

First fix the existing rendering path in a separate commit, with the public options unchanged.

- In `computeDateSlotCoverage`, locate the date between the actual slot start and exclusive
  end built by the calendar. For mixed units use the same sequence of boundaries as the header.
  Keep a full last slot even when the view clips it. Return exact integer positions at slot edges.
- Within a single month, divide the elapsed civil days, including the fraction of the current
  day, by that month's actual length. In quarters and years preserve equal subdivisions for
  whole months and interpolate within the containing month. For mixed month/day spans use
  elapsed civil days over the actual span. Keep hidden dates in the calendar scale. Derive
  positions independently of `snapDuration`. Reuse this calculation for scrolling, the
  unsnapped indicator and event endpoints after the existing rounding rules.
- Promote the B6 tests from step 0. Check January 31, August 31, both February lengths,
  year rollover, quarter boundaries and calendars with variable month lengths. Check clipped
  hits in both directions. The first instant of September must follow every instant of August.
- Repeat the order, edge and event-loss comparisons above, including the 15,653 mixed-unit
  events. Require zero backwards steps and zero missing eligible events on these axes.
  Compare previously correct event edges, stacking and more links against step 6. Investigate
  any movement outside the corrected positions. Require bit-for-bit parity on unaffected axes.

Then add the precision option using the corrected projection.

- Add the option to the shared public types, refiners and defaults. Resolve the policy once for
  both Timeline views and TimeGrid. Keep alignment separate from event rounding. Feed the same
  display boundaries to screen and print placement, background events and drag mirrors.
  Preserve original data for hooks and edits. Apply rounding before overlap placement and
  minimum pixel sizes. Do not change the step used to select, drag or resize.
- For `'slot'` use actual boundaries, including regrouped columns and DST transitions. For `'day'`
  on a week, bypass whole-week expansion. For `'time'` preserve actual endpoints before the
  day slicer would discard the hours. Round only for display. Resolve the indicator according
  to the v7 precedence table, including on view and option changes.
- Exercise the same month and year fixtures at day and time precision, including hidden dates.
- Check all four modes with each indicator override and with both options omitted. Pin the
  10:35 example, timer wakeups, `isPast` and `isFuture`, weekly Wednesday and 12-hour shift
  examples, a boundary end, overlaps after expansion, DST, RTL and option updates. Confirm
  that changing only `snapDuration` preserves the drawing. Compare v7 defaults to the baseline.

**v8 migration (outside the v7 implementation).** Remove the compatibility branch for day multiples
of seven, the deprecated option and its override logic. Keep the display defaults for events.
Test that January 14 starts the second seven-visible-day slot, that week alignment still honors
`firstDay` and that actual past/future status is independent of rounding the indicator.

7. **MultiMonth's month profiles** (part 9). Both versions run on random profiles (months, hidden days,
   `fixedWeekCount`, `showNonCurrentDates`, `validRange`) and on generators that override
   `skipHiddenDays` and ones that override `trimHiddenDays`, and must be equal. No DOM change.
8. **A view with no valid date** (part 8). B7 a and b. **After phase 4's fix for an option that moves
   the dates.** Specs for each reader in the table, the toolbar's buttons, and the midnight probe
   going to none and back. And for coming back: at creation, through `setOption`, through a reset of
   the options, by navigation, at midnight, with `refetchEvents` and through a time-zone change, each
   with an event array, a recurring event, a function source, and resources with
   `refetchResourcesOnNavigate` on and off. A source that needs dates is voided (not fetching, no
   latest request, no dates asked) at the top of both source reducers, in any reduction with no active
   range, and isn't asked by creation, a reset or an explicit refetch while there is none. A source
   that doesn't need dates is untouched. And the old-answer specs in part 8, the two one-drain orders
   among them: the emptying option with the old reply queued behind it, and A, empty, A, each by
   option and by props, for events and for resources.

Steps 1 and 7 depend on nothing else here. Step 2 depends on nothing else either. Steps 3 to 6 are in
order. Step 6a follows steps 2 and 6. Step 8 depends on phase 4, not on the others.

## Risks

- **A changed formula changes the last bit of a coordinate, and a floor turns that into a layout.**
  This is what the last two versions got wrong. The unchanged day and timed paths keep their formulas.
  TimeGrid changes one operand, equal wherever today's result is right. The comparisons in steps 2, 4, 5 and 6 are exact, include placement results, and
  run against the real code. The DOM snapshots round to 0.1 px, so they would not catch a bit; the
  comparisons do.
- **The builder is where the risk moved.** If the new loop makes a different table on an axis today
  gets right, every edge on it moves. Step 4's first check is that it doesn't, and it names every
  axis where it does.
- **The DST specs are the real protection for the timed axis,** and they only run in a browser. No
  timed function is edited. A hit's timed lines move into `slotToSnap` unchanged.
- **Hidden days from a custom generator.** The builder and `slotToSnap` must read
  `dateProfileGenerator.isHiddenDay`, not the option, so an override applies as it does today.
- **Render-hook counts.** B1 can regroup columns and B3 and B4 recover missing slots. Expect
  different slot hook counts there. Everywhere else the counts must not rise.
- **Walking a slot's days.** The builder now looks at every day of every slot, once, where today it
  looks at one. A year of month slots is 365 checks.
- **B1's fix changes what some calendars look like,** more than the count: a slot with a hidden day
  inside is drawn differently, with snaps or without. See question 3.
- **B8 changes event classes and resizers** on week, month and year slots with hidden days. Anyone who
  styled around the missing end will see it.
- **B9 changes what a bound with a `days` part shows.** It becomes what the same bound written in
  hours shows today, B10 included. The two option getters and what a custom view reads are pinned.
- **Recovered slots show B10's second form.** With a negative `slotMinTime`, a first week, month or
  year slot that B3 or B4 brings back draws the day before's event, as every first slot that exists
  does today. Question 1 settles both.
- **B7 touches the store and fetching.** Each reader's change is a guard of a line or two, but there are
  about fifteen, and TypeScript runs without `strictNullChecks` here, so it won't find one that's
  missed. The first review found three that a search for `activeRange` missed, because they read it
  through `computeActiveRange` and `buildFraming`. Step 8's specs cover each row, in each view.
- **Step 8 depends on another plan's fix,** for when the dates come back. What it does when they go
  doesn't: the voiding is in this plan's reducers and needs no signal.
- **The fixes change what some calendars look like.** Anyone who worked around B1 or B2 (a CSS nudge, an
  adjusted `slotMaxTime`) will see the workaround show. The changelog says which options are affected.

## Success

- B1 to B6, B8 and B9 fixed as far as the answers below allow, each with a spec that failed before.
  B7 fixed in step 8. D01 supersedes the original B10 deferral.
- With default options, no other DOM change in the snapshots, and no render-hook count higher outside the fixed calendars.
- Every event coordinate and placement result equal to the bit on unchanged axes with default precision,
  in the comparisons against the real code.
- No pointer over a shown, active day without a hit, no snap that can be picked and can't be
  reached, and no event with a shown day in the view left undrawn, except for the existing
  fractional-day slot limitations.
- No event from after the view's last day drawn in a slot that sticks out past it.
- No file in the "held" column changes beyond the lines listed. Step 6a passes the precision and
  compatibility matrix. No new option changes the dates stored on an event.
- min+gzip measured at every step against step 0. Expect a small rise in the scheduler bundle, and in
  the standard one by step 1's function and step 8's guards.

## Docs owed

For `fullcalendar-evals/queues/docs-changes-big-refactor.md`, once built:

- **The release's changelog:** B1 (#6925), B2, B3, B4, B5, B6, B8, B9 and #7930 as fixes, naming the
  options that show them.
- **`date-display/slotDuration.md`:** document visible-day grouping, the v7 exception for
  multiples of seven and the v8 migration to `{ weeks: 1 }` with `slotPrecision: 'day'` for
  weekly columns. In TimeGrid, the final slot can be partly unused.
- **`slotPrecision` and `nowIndicatorSnap`:** document the four modes, v7 defaults and precedence,
  deprecation, and the v8 hourly indicator change. Include the #6925 configuration above.
- **`date-display/slotMaxTime.md`, `slotMinTime.md`:** the same note for the time grid, that a
  selection never ends past `slotMaxTime`, and that a bound is a time of day however the Duration is
  written (half a day is noon; a month counts as 30 days).
- **`date-display/hiddenDays.md`, `weekends.md`:** Friday + Monday, seven days versus a week.
- **`event-dragging-resizing/snapDuration.md`:** on a timeline, a snap starts on its first shown day
  and stops at the valid range; a snap of part of a day is not used.
- **The event render hooks' `isStart` and `isEnd`:** on week, month and year slots, a hidden day at
  the slot's edge no longer turns them off. Nothing more is promised.
- **`date-navigation/validRange.md`:** what a view shows when none of its days is valid.
- **`date-display/datesSet.md`, `view-api/view-object.md`:** what `start`, `end`, `activeStart` and
  `activeEnd` are then.

## Decisions

### D01 implementation step after the empty-range work

The first Opus review identified four edge cases. The following rules supersede B10's
original deferral and the historical tables above.

- Intersect civil days with validRange before extending. With no day left, skip adjustment.
  Civil days control day columns, titles, all-day events and hits. Timed windows run from the
  first eligible day plus slotMinTime to the last plus slotMaxTime, including inward bounds.
  Fetch, expansion, activeStart, activeEnd and datesSet cover their union. This can extend a
  fetch beyond validRange by the extra hours of its first or last eligible day.
- Disabled TimeGrid columns stay inert even where their hours overlap another day. Timeline's
  continuous axis admits shared hours when a visible eligible window owns them. Filter by
  the owning day's hidden state. Use wall-clock offsets at transitions. Preserve slot steps.
- Timed validation extends the non-null edges of validRange itself, independently of the
  displayed page. Never restrict an otherwise valid edit to the visible page.
- On date axes, including single days, check timed event eligibility before applying the
  threshold. An event only in an extended edge belongs to the first or last civil day.
  Project that day before automatic unit rounding, day or full-slot rounding. At time
  precision draw the first and last days on their extended scales, with the same projection
  for events and the now indicator. Keep actual event times for hooks and more links.
  With April displayed and -02:00 to 26:00, March 31 at 23:00 and May 1 at 01:00 are in,
  noon and all-day events on those dates are out. This also applies to a week starting
  at the view edge. All-day events keep civil bounds regardless of slot precision.

### Decided 2026-12-28

2. **B4 and B5: a slot that sticks out of the view is cut, and the view's dates don't change.** The
   slot is drawn whole, as the first week slot of a month is today, and only its days inside the view
   can be picked. So March's last week slot is March 29 to April 4 with three days that work, and
   `datesSet`, the fetch range, the title and navigation don't move. The existing `it.fails` specs
   expect the other fix, where the active range grows to the slots (March 1 to April 5). That
   changes all four and makes neighboring pages overlap, and those two specs are replaced.
3. **Visible-day grouping and `slotPrecision`.** [Decision and release rules](#slot-precision-and-day-grouping).
   Friday and Monday share a two-day column. In v7 only, day multiples of seven retain their
   calendar span. Preserve the hourly indicator when both options are automatic in v7.

### Decided 2026-12-29

4. **B6.** Fix month, year and mixed calendar slot positioning in step 6a.

5. **TimeGrid (D14).** Keep a full final row. Stop event rendering and selections at
   `slotMaxTime`. The unused area accepts no hits.

6. **No valid dates (D15).** Keep the visible dates disabled. Report the current range's start
   for both `view.activeStart` and `view.activeEnd` and for both endpoints of `datesSet`, including
   their string forms. The exclusive end makes this a zero-length range. Public types stay unchanged.
   Test a Monday-first week of January 5–11, 2026 with only the weekend valid and weekends hidden.
   Expect five disabled weekdays and both endpoints at midnight on January 5.

7. **All dates in `visibleRange` hidden (D16).** Keep throwing. Name the conflicting
   `visibleRange`, `weekends` and `hiddenDays` options in the message.

9. **[D17](decisions/5-phases-1-to-4.html#D17).** Build Phase 4 before Phase 2. Step 8 here
   depends on Phase 4 steps 7 and 9. Verify that restoring valid dates through `setOption`
   fetches events and expands recurrences without navigation.

### Remaining recommendations from the review

8. **B9: a bound with a `days` part is a time of day,** so `slotMinTime: { days: 0.5 }` is noon. The
   option getters and a custom view's `info.dateProfile` still return the bound as written. Phase 1's
   plan asks the same (its question 2).

## End-of-plan ticket triage

- **D14.** Phase 2 leaves the unused portion of the final row blank. Optional shading
  is filed in the [end-of-plan ticket checklist](refactor-phasing.md#end-of-plan-ticket-checklist).

## Implementation review

The implementation review covered the v7 compatibility rules, month interpolation, grouping,
slot boundaries, clipping, indicator timing and overnight hours. The D01 rules above replace
the earlier proposal to leave B10 unchanged. Opus 5.6 on high reasoning accepted both
the final corrections and the builder split at 92cedfd7d with no remaining conditions.
