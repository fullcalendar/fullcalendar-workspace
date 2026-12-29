# Event placement: the plan for phase 1 (2026-12-23)

Status: Steps 0, 1 and 3 implemented after review against 7.2.0. Step 2 remains on hold and step 4 was dropped. See [implementation results](#implementation-results).

Scope: `seg-placement/kernel.ts`, its three adapters (`daygrid/`, `timegrid/`,
`premium/…/timeline/seg-placement-adapter.ts`), and the placement half of
`daygrid/components/DayGridRow.tsx`. Paths are under `standard/packages/preact/src/` unless they say
otherwise. Tests are under `standard/packages/vanilla-tests/src/` and
`premium/packages/vanilla-scheduler-tests/src/`.

It builds on [event-placement-study.md](event-placement-study.md) (the 29 constraints, cited here by
number) and on phase 1 of [refactor-phasing.md](refactor-phasing.md).

**The rule (Adam, 2026-12-23): the algorithm stays as it is.** Code may improve. What a calendar
shows, and which wrappers it mounts while measuring, may not change.

## Summary

Three steps go ahead, one is held, one is dropped. The first is the one that matters most, and it
changes no source.

0. **Tests only.** 12 Node tests and 8 browser tests for what nothing checks. Eight different
   one-line changes to the algorithm leave all 73 Node placement tests passing (below).
1. **TimeGrid's adapter** keeps its search for colliders and its grouping, and loses what it builds
   and never uses: two chain passes, three maps and three types. 381 lines become 247. The first
   version of this plan replaced the grouping with a sweep. That changed a result a calendar can
   reach, so the sweep is out.
2. **The kernel's more-link groups: held.** Building them once, at the end, changes link counts when
   an event has zero height. Copying today's result exactly costs more bytes than the step saves.
   It stays held until a grouper that keeps today's result exactly is also smaller.
3. **A DayGrid row's placement** becomes one pure function over what the row has measured,
   `placeDayGridRow`, called on every render. The component keeps the refs, the scheduling, the
   capacity and the height reports. No lines saved; about 55 more.
4. **The list view's day grouping: dropped.** It costs 1 ms per 1,000 events in a year-long list.

Expect about 80 fewer lines of source, about 265 B less min+gzip in the standard bundle (an
estimate), and no change a user can see. The gain is the tests, and code that can be read.

## What the first review changed

Each finding was checked again in Node before it was taken. Six are accepted. One is accepted in
part.

| # | Finding | Verdict | Why, and what changed |
| --- | --- | --- | --- |
| 1 | A zero-height TimeGrid event is reachable (`slotMinTime: { days: 0.5 }`), and step 1's sweep then gives positive-height events other widths. | **Accepted.** | Reproduced through `createDuration`, `DateEnv.add`, `sliceRangeToCoords`, `buildSlatMetas` and `computeFgSegVerticals`: the spans are `[0,0) [0,180) [120,360) [0,60) [240,360) [240,360)`, today B and D get half each, the sweep gave B a third and D two thirds. Both strictnesses, and the first paint. Step 1 is redesigned to keep today's result exactly: it matches on 470,000 columns, 345,600 of them holding a zero height, where the sweep differs on 630. That costs 14 lines and about 70 B of the step's gain. The case goes in U7 and in the comparison. |
| 2 | Step 2's grouper changes link counts with an empty span: `eventMaxStack: 0`, A 12–15 then B 09–10, +1 becomes +2. | **Accepted in part.** | The finding is right: today gives two groups of one, the sweep one group of two. On 400,000 lists the sweep differs wherever an empty span meets or shares a start with another (145,695 lists). **Disputed:** the advice to land the coverage-only half now. Alone it is 4 more lines and 13 B more, for speed that shows only at about 1,000 events on one day. Step 2 is held whole. |
| 3 | B1's fixture has no link on the day it checks. | **Accepted.** | Hidden events per day are none, none, c and then none, c, c: day 1 never has a link. With d over days 1 to 3 added from the start, day 1 has one hidden event both times and c still goes from two days to one. B1 is rewritten. U6 and U1 name the real keys. |
| 4 | U2 survives delaying only the reservations. | **Accepted.** | Queueing the more-link work at the far end of the stack leaves U2 and U3 passing. U2 gains a second scenario that fails under it, and U10 is new: a trace of the reservation calls, which also fails when the fresh runs are pushed in the other order. |
| 5 | Half of constraint 18 can be pinned with one wrapper kept unmeasurable. | **Accepted.** | Read against `useReportedSize.ts:65`, `kernel.ts:356–362`, `util/settle.ts:73–93` and `grid-positions.ts:70–83`: a `display: none` wrapper never reports, the calendar still settles, and a missing row height breaks the click. B4 gains that part. Not run: it needs a browser. |
| 6 | B6 replaces the row and never reaches the reset. | **Accepted.** | `DayGridLayout.tsx:134–156` renders a different tree for print, so the row unmounts. B6 moves to TimeGrid's all-day lane, which keeps its row, and gains a positive control. |
| 7 | Sharper fixtures and mutations for B2, B3, B5, B7, B8. | **Accepted.** | All five are rewritten below. B7's fixture was checked in Node (z-index 1, 2, 3, 1 by title, margin on A and B only, DOM order B, A, C, D). The rest are designs. |

Also taken from the review's answers:

- `placeDayGridRow` takes the three height maps as one named object.
- `stackForward` becomes `hasDeeperCollider`.
- `FORCE_REACT=1` doesn't turn Strict Mode on (`vanilla-w-react/src/vdom-config.ts:3–5`). The first
  version's risk note claimed that coverage and was wrong. Step 3 now has an explicit Strict Mode
  run.
- Two more Node tests: `groupLaterallyIntersecting` leaves its input list as it was (U11), and in a
  settled layout each event's visible and hidden slices cover its span exactly once (U12, which
  holds on 60,000 settled layouts today).
- A zero-height event wrapper lifting a row's capacity is no longer called harmless.

## What the second review changed

Verdict: ready with four changes. The objection on step 2 held. All four changes are accepted as
stated, each checked in Node first.

| # | Finding | What was found here, and what changed |
| --- | --- | --- |
| 1 | Step 1's group lookup dropped path compression, and a tall stack then walks one long chain again and again. | 1,000 one-minute events in a row and 20 events over all of them: 7.1 ms in 7.2.0, 52 ms with the plain loop, 1.6 ms with the path halved at each hop. `findGroup` now halves the path. It gives today's result on the same 470,000 columns and passes the adapter's 10 tests. 245 lines become 247 and 866 B becomes 877 B. The stacked shape is in the comparison. |
| 2 | Rounding alone can make an empty span, with whole-day slot bounds. | With bounds of −90,000,000 days and 24:00, one slat and 50 px, a day-long A projects to `[49.99999944444445, 50)` and both edges of a one-millisecond B to `49.99999944444446`. Today that is two links, the sweep makes one. So "the only route" was wrong, and step 2 no longer goes ahead when the bug below is fixed. It is held until a grouper keeps today's result with empty spans and is smaller. U11 stays for good. |
| 3 | The hand-off to phase 2 was too narrow. | With `{ days: 0.5 }` the 24 slats carry the times 00:00 to 11:30. Only their count uses the rough reading. Their dates, labels and `data-time` come from `dateEnv.add`, and so does a hit's date (`TimeGridCols.tsx:75–80`). This plan said the slats agreed with the canvas. They don't. Phase 2 is asked for one reading across framing, column, slats, projection and hits, and the column-only fix is gone. |
| 4 | U12's claim needs the link's height. | One event measured at 30 px, a 20 px canvas, the link not yet measured: the layout is settled, the event is mounted, has no coordinate and isn't hidden. U12 now runs only where both outside sizes are known and the layout is settled, in the fully measured fuzz loop, through the file's `auditCoverage`. |

Also taken from its answers: B6's control passes an empty height map, which puts both prints on the
20 px fallback. U12's control pushes the pruned slice twice (`kernel.ts:520`): 2,572 of 5,000
settled layouts then fail. The argument for why a level equals the backward depth with empty spans
in play is in Risks. The explicit Strict Mode run in step 3 is enough.

## A bug found: a fractional-day slot bound is read two ways

This is where the zero heights come from. It is not placement's bug, and this plan doesn't fix it.

With `slotMinTime: { days: 0.5 }`:

- **The column's range** is built with `dateEnv.add`, which adds whole days only (`addDays`
  truncates: `day-table/model.ts:106–112`, `datelib/env.ts:107–112`, `datelib/marker.ts:93–95`). The
  half day is dropped, so the column takes events from midnight.
- **Where a time is drawn** uses `asRoughMs`, which counts the half day
  (`timegrid/components/time-geometry.ts:81–89`). The canvas starts at noon, and earlier times
  clamp to its top edge.
- **The slats** are split between the two. Their count is the rough one, 24 half-hour slats. Their
  dates use `dateEnv.add` (`timegrid/time-slat-meta.ts:39–52`), so they are labeled 00:00 to 11:30,
  and a click in the first slat reports midnight (`TimeGridCols.tsx:75–80`).

So an event at 09:00 to 10:00 is kept in the column and drawn at the top edge with no height. Once
the slat height is measured, the default `eventMinHeight` of 15 makes it 15 px tall, at the noon
line. On the first paint, where that floor is held back (`TimeGridCol.tsx:312–322`), and with
`eventMinHeight: 0`, it stays at zero.

The kernel assumes spans have length. Its search looks back one entry from where a span would sort
(`span-math.ts:39–50`), which is right only when the entries of a level don't overlap. With title
order A 09–10, B 12–15, C 14–18, D 12–13, E 16–18, F 16–18, the empty A hides B from the search, C
lands in B's column, and **today B and C are drawn over each other for an hour, with
`slotEventOverlap: false`.** With `eventMaxStack`, an empty span is always a more link of its own.

7.2.0, the latest release, does the same. This was run there, through its own `DateEnv`,
`DayTimeColsSlicer`, `buildSlatMetas`, `computeFgSegVerticals` and adapter: the column takes events
from midnight, the 24 slats are 00:00 to 11:30, the spans and the widths are the ones above, on the
first paint and measured, strict or not.

**The other routes.** Three are closed and one is open:

- A zero-length date range never becomes a seg: `intersectRanges` drops it (`date-range.ts:107`).
- A slat is never 0 px: `computeSlatHeight` gives `undefined` until measured, then at least the
  inner height plus one (`time-geometry.ts:15–19`).
- Timeline drops a seg with no width itself (`timeline-positioning.ts:173`). DayGrid's spans are
  whole columns.
- **Open: rounding.** Inside the slot bounds the projection increases, but its two divisions and
  multiplications can round two times to one pixel. With `slotMinTime: { days: -90000000 }`, the
  default maximum, one slat and 50 px, a one-millisecond event has no height. Whole days, matching
  readings, dates a `Date` can hold. Nobody configures that, but fixing the bug above makes an
  empty span very rare and not impossible.

A bound in months or years is read two ways in the same manner. `weeks: 0.5` is `days: 3.5`.

**Where the fix belongs.** In the time-axis code, which is phase 2. As written,
[time-axis-plan.md](time-axis-plan.md) keeps `asRoughMs` in `timeToSlat` and doesn't touch the
column's range, so it doesn't close the route. What phase 2 is asked for is one reading of a slot
bound everywhere it is used: the framing (`event-segs/slicing.ts:161–164`), the column's range, the
slats, the projection and the hits. Fixing the column alone would leave the labels and the clicks
at midnight. It changes what a calendar shows for that option value, so it is Adam's call
(question 2). If he chooses noon, the test is that a 09:00 event is gone and the first label, its
`data-time`, a click in the first slat and a noon event all agree at 12:00.

**What follows for the order of the phases.** Nothing in phase 1 waits on it. Steps 0, 1 and 3 keep
today's result with or without zero heights. Step 2 is held for its own reason, and the fix doesn't
release it.

## Checked for this plan

In Node 24, 2026-12-23, on copies of the source outside the repo. No source was edited, nothing was
built, and no browser test was run (so the browser tests below, and their mutations, are designs,
not results).

"Today" means 7.2.0, the latest release. The kernel, `span-math.ts`, `print.ts` and the Timeline
adapter on this branch are byte-identical to 7.2.0's. TimeGrid's adapter differs in 6 lines and
DayGrid's in 1: import paths and one type's name. So a result from those files is 7.2.0's result.
`DayGridRow.tsx` was rewritten on this branch, from a class to hooks, so step 3 is compared against
the branch. `RefMap` is the branch's own too.

### Re-baselined on 7.2.0

The plan was first checked against 7.1.5. With 7.2.0 out and main merged in, every claim about what
the release does was run again against 7.2.0's source (the `v7.2.0` tag, extracted outside the
repo). **Nothing differs.**

- **The merge touched no placement source.** On the branch it changed `calendar/Calendar.tsx`, one
  comment line in `options/options.ts`, `vdom.ts`, and the resource timeline's column types. The
  branch's placement tests pass after it: 73 and 19.
- **7.1.5 to 7.2.0 changed none of the kernel, `span-math.ts`, `print.ts`, the three adapters,
  `DayGridRow.tsx` or `TimeGridCol.tsx`.** Six files near them did change:

  | File | What changed | Can it reach a claim here? |
  | --- | --- | --- |
  | `common/slicing-utils.ts` | A view with no active range slices nothing (#8134). | No. The framing still adds `slotMinTime.milliseconds` only. |
  | `util/RefMap.ts` | A key's cached callback is dropped when its ref goes null and restored when it reports again. | Probed. An ignore-deletes map keeps a height after a null, a plain one drops it, and a remounted wrapper's report lands. Same on the branch's version. |
  | `timegrid/components/TimeGridCols.tsx` | A hit's rect is its snap cell, not its whole slot. | No. The hit's date is still `dateEnv.add(cell.date, time)`, so with a half-day bound the first slat is still midnight. Read, not run: hits need a browser. |
  | `daygrid/components/DayGridMoreLink.tsx` | Events in the popover can't be resized. | No. |
  | `common/MorePopover.tsx` | The popover's z-index. | No. |
  | `common/StandardEvent.tsx` | A row event's before and after content can come from a framework's slot. | Not in Node. It can change an event's height, which placement takes as measured. |

- **Run again on 7.2.0's own files:**
  - Its placement tests: 73 standard, 19 premium (premium against its source, where the branch's
    run against a build).
  - The half-day slot bound, through 7.2.0's date library, slicer, slats, projection and adapter;
    the hidden groups with an empty span, both orders and two at one start; the rounding case.
  - Step 1's adapter against 7.2.0's adapter file: the 20,000 and 450,000 columns, the named
    cases, the tall stack, B7's fixture. All agree. The sweep still differs on 630.
  - The eight surviving mutations against 7.2.0's 73 tests: all eight still pass, and the three
    controls that should fail still do.
  - Its DayGrid row has the same capacity rule, and its `TimeGridCol` the same floor hold-back,
    z-index and margin (read).
- **Run again on the kernel's bytes, which are 7.2.0's:** constraint 12's example and its two
  mutations; U2, U3 and U10 with theirs; the re-cut for U6 and B1; U12's coverage and its control;
  strict order under a link level and under pixel limits; how often three mutations change a
  result; the coverage-only kernel and the sweep kernel on 30,000 layouts; the grouper on 400,000
  lists; the 1,001-span timings. The numbers are the ones in the table.
- **Not run again, and why:**
  - Step 3's comparison of 20,000 rows. It is against the branch's row component, which the merge
    didn't touch.
  - The list view's timings. `list/` didn't change between the releases, and the step is dropped.
  - The per-file byte estimates. The files didn't change.
  - **The bundle baseline, 94,563 B and 35,626 B.** It was measured before the merge and needs a
    build. Step 0 measures it afresh.
  - B1 to B8. They have never been run: they need a browser.

| Claim | Result |
| --- | --- |
| The Node placement tests pass | Yes: standard 7 files, 73 tests; premium 2 files, 19 tests. On the branch after the merge, and on 7.2.0's source. |
| Constraint 12's example: A and B survive, C's cut is pruned | Yes: tops A 0, B 5. With the queue read from the end, or without the recompute, B is hidden. **Both of those changes pass all 73 standard tests.** |
| TimeGrid: backward depth equals the level | Yes, on every placement compared: 3,870,162 in 450,000 columns, zero heights included. The second review gave the argument for zero heights (Risks). |
| TimeGrid: a tall stack is no slower | Yes, with the path halved. 1,000 one-minute events and 20 over all of them: 7.1 ms in 7.2.0, 1.6 ms after. Without the halving, 52 ms. |
| TimeGrid: step 1's adapter gives today's result | Yes, against 7.2.0's adapter file. 20,000 columns with positive heights (181,924 placements, 65,724 hidden events) and 450,000 more, 345,600 of them holding at least one zero height, bit for bit. It passes the adapter's 10 tests. |
| TimeGrid: a sweep gives today's result | **No.** It agrees on every column with positive heights and differs on 630 of the 345,600 with a zero height. |
| The study's five named TimeGrid cases | All as it says. C gets two of four columns. |
| Coverage is enough while placing and pruning | Yes. A kernel that keeps only spans there gives identical complete outputs on 30,000 random cases (434,908 hidden slices, 29,295 groups), and passes the 73 standard tests. Zero-length spans never reach that code: TimeGrid calls `buildSegLevels` and the final grouping only. |
| The final grouping can be a sweep | **Only without empty spans.** 100,000 lists of positive spans agree. Of 300,000 lists with empty spans mixed in, 145,695 differ. |
| "A million sorted entries" is a real cost | Yes, at extreme sizes only. 1,001 identical spans with one shown: 8.4 ms placing and 8.1 ms grouping today, 0.1 ms each after step 2. (An earlier, busier run measured 42 ms and 0.4 ms for the pair.) Nothing measurable at usual sizes. |
| Strict order holds with a link that takes a level, and under pixel limits | Yes, on 6,000 cases each. So the two missing fuzz checks can be plain tests. |
| A row's placement can be a pure function of a snapshot | Yes. A prototype agrees with the component's logic on 20,000 random rows. |
| A re-cut slice keeps its key | Yes: the cut goes from two days to one under one key. |

Four things the study didn't have:

- **Eight mutations survive the Node tests.** Pruning last-in-first-out; not recomputing after a
  removal; ignoring strict order where a link has reserved space; running placement work
  first-in-first-out; re-levelling admitted slices by first fit; putting a displaced event's flanks
  straight back without firing them again; queueing link reservations behind older work; pushing a
  hide's fresh runs in the other order. Each changes results: the three that were counted change
  2, 4 and 17 percent of small random cases. Step 0 pins all eight.
- **A zero-height TimeGrid event is reachable, and the kernel mishandles it today.** The section
  above.
- **A zero-height event wrapper lifts a DayGrid row's capacity for good.** `ceil(canvas / 0)` is
  Infinity, and `0 / 0` is NaN, which every comparison lets through. The row then mounts every event
  it has, to measure it. Pixel limits still apply, so nothing shows wrongly, but mounting hundreds of
  events in a busy row is a real cost. Step 3 leaves it exactly as it is. Question 5.
- **Under `FORCE_REACT=1`, Strict Mode is off.** It is a constant in
  `vanilla-w-react/src/vdom-config.ts`, changed by hand.

## What's there

```
sorted segs
  └─ buildSegLevels(segs, strict, maxLevels)                 whole events into levels, first fit or strict
       ├─ TimeGrid:  positionTimeGridPlacements(levels)       levels become columns. no heights
       ├─ numeric:   placeExtraSlicesInLevels → resolveLevelCoords
       └─ auto:      resolveLevelCoords(wholes, canvas) → placeExtraSlicesInLevels
                       → resolveLevelCoords → prunePixelLimitedSliceLevels
  └─ groupLaterallyIntersecting(hiddenSlices)                 one group per more-link (TimeGrid, Timeline)
```

What makes it hard to work with:

1. **TimeGrid's adapter builds more than it uses.** For each column it keeps every deeper collider
   of every event in a map, joins them with a union-find kept in a second map, and runs two
   longest-chain passes. One pass gives a number that always equals the level. The other gives a
   number read only as yes or no (`TimeGridCol.tsx:446`).
2. **The kernel keeps link members it never reads.** Each hidden slice is merged into a group and the
   group's members are sorted again, in two places. The code between only asks which spans are
   covered. Placements where links take no level do the work and use none of it.
3. **A row's rules sit in a component file.** Which mode applies, what the pixel ceiling is with
   uneven headers and disabled cells, and where each cell's events start are in `DayGridRow.tsx`,
   mixed with JSX, where a Node test can't import them.
4. **The tests check properties, not choices.** The fuzz tests check that a layout is legal: in
   budget, no overlaps, nothing lost. Most of what was tuned is which legal layout comes out, and a
   different one passes.

## Step 0. Tests only

No source change. Each test is written, seen to pass, then run against its mutation, where it has to
fail. A mutation is an edit to the source in the working copy, undone before anything is committed
(`git status` clean). A test that passes under its mutation is rewritten, or reported if the code it
was guarding turns out not to matter.

"Checked" below means the scenario and the mutation were run on a copy for this plan.

### Node tests

| # | Pins | File | Scenario and assertion | Mutation that fails it |
| --- | --- | --- | --- | --- |
| U1 | 12 | `event-render/seg-placement-kernel-correctness.unit.ts` | Auto, slicing, capacity 8, canvas 25, link 5. In order A `[1,3)` 5px, B `[0,3)` 5px, C `[0,2)` 25px, C's `[0,1)` cut 35px (key `C:0:0:slice` with the file's helper). Tops are exactly A 0 and B 5. Hidden: C `[0,1)` and C `[1,2)`. C and its cut stay in `renderSlices`. | `sliceHideQueue.pop()` in place of the head index; or delete the `recomputeVisibleCoords` call. Either hides B. Checked. |
| U2 | 8, reserving runs first | same | Two levels, link takes a level, slicing, not strict. **(a)** A `[1,2)`, B `[1,3)`, C `[1,3)`, D `[1,3)`: level 0 is A `[1,2)`, C `[2,3)`, level 1 is empty. **(b)** A `[0,1)`, B `[0,2)`, C `[0,1)`, D `[0,2)`: level 0 is A `[0,1)`, B `[1,2)`, level 1 is D `[1,2)`. | (a) `work.pop()` becomes `work.shift()`: D `[2,3)` shows in C's place. (b) the more-link work is `unshift`ed where it is pushed (`kernel.ts:691–694`): B and D swap. (a) passes under (b)'s mutation, which is why there are two. Both checked. |
| U3 | 8, flanks are fired again | same | Two levels, link takes a level, slicing. A `[0,2)`, B `[1,3)`, C `[1,2)`. B `[2,3)` ends on level 0. | In `fireMoreLink`, insert the flanks back into their level: B `[2,3)` stays on level 1. Checked. |
| U4 | 3, with a link level | `seg-placement-kernel-fuzz.unit.ts` | The first fuzz test draws strict order and the link tax separately (`seed % 2`, `seed % 4 < 2`), so all four pairs run. Same audits. | `computeLevelFence` applies strict order only where no reservation meets the slice. Passes the fuzz as it is now, fails with the change: "strict event order inverted". Checked. |
| U5 | 3 and 4, in pixels | same | The pixel fuzz adds: of two visible slices that overlap, the earlier event's bottom is at or above the later one's top, under strict order. | `computeLateralSpanPlacement` re-levels by first fit. Passes the fuzz as it is now, fails with the change. Checked. |
| U6 | 14, the key | `seg-placement-daygrid-adapter.unit.ts` | One level, slicing. A `[2,7)`, X `[0,3)`: X's cut is `[0,2)`, key `X:0:0:slice`. Add Y `[1,2)` before X: the cut is `[0,1)`, under the same key, and still mounted whatever height the map holds for it. | Add the end to a partial's key. Checked for the scenario. |
| U7 | 21, 5 | `seg-placement-timegrid-adapter.unit.ts` | Exact `levelCoord`, `thickness`, `stackDepth` and `Boolean(stackForward)` for: the skipped level (strict A `[5,6)`, B `[2,6)`, C `[6,7)`, D `[3,7)`, E `[5,6)`: C is `0 + 0.5`); a hidden bridge at `eventMaxStack: 3`, both orders (the pair keeps halves); an event order that isn't start order (`[0,2)`, `[4,6)`, `[1,5)`: one group); a strict chain (`[0,2)`, `[1,3)`, `[2,4)`: thirds); caps 0 and Infinity; a collision made by `eventMinHeight`, with the verticals from `computeFgSegVerticals` and not written by hand. **And today's result with a zero height**, named as that and not as wanted: `[0,0) [0,180) [120,360) [0,60) [240,360) [240,360)` gives A `0 + 1`, B `0 + 1/2`, D `1/2 + 1/2`, C `0 + 1/3`, E `1/3 + 1/3`, F `2/3 + 1/3`, strict or not. | Never widen (`farLevel = level + 1`); count the rejected bridge in the group; group in event order. Each fails one case. For the zero height: group by a sweep over start and furthest end, as this plan's first version did. B becomes a third. Outputs checked. |
| U8 | 26, Timeline | premium `event-render/seg-placement-timeline-print-adapter.unit.ts` | `TimelinePrintHeights`: an event's ref reports 35 and then null (the wrapper leaving its old band). The height is still 35 and the band is 35 thick, not the 20 fallback. A link's null removes its height. | Drop `true` from `new RefMap(onChange, true)`. |
| U9 | 23 | premium `event-render/seg-placement-timeline-adapter.unit.ts` | A lane whose link sits below its events: the content height is the link's top plus its height; the link's top alone while the link is unmeasured; and `isSettled` is true either way. | Leave links out of `calculateTimelineContentHeight`; or make `isSettled` wait for link heights. |
| U10 | 8, the order of reservations | `seg-placement-kernel-correctness.unit.ts` | `placeExtraSlicesInLevels` with one occupied level `[0,5)`, no slicing, extras `[1,2)`, `[3,4)`, `[0,5)` and a `findMoreLinkLevel` that records its span and returns 1. The calls are `[1,2)`, `[3,4)`, `[0,1)`, `[2,3)`, `[4,5)`, in that order. | Push a hide's fresh runs first to last (`kernel.ts:692`): the last three calls reverse. That passes U1 to U3. U2(b)'s mutation fails it too. Checked. |
| U11 | 9, and the caller's list | `seg-placement-kernel-correctness.unit.ts` and the TimeGrid file | `groupLaterallyIntersecting` on a frozen list returns its groups and the list is as it was. **And today's result with an empty span**, named as that: at `eventMaxStack: 0`, `[0,180)` then `[0,0)` gives two groups of one, the empty one first; `[0,0)` then `[0,180)` gives two, the empty one last; two `[0,0)` give two, the later first. | Sort the input in place: the frozen list throws. Group by a sweep (step 2 as designed): the first case is one group of two, and the link reads +2. The second checked. |
| U12 | 13 and 28, nothing lost or doubled | `seg-placement-kernel-fuzz.unit.ts` | In the fully measured fuzz loop, where every slice height, the canvas and the link height are known and the layout is settled: each event's visible slices and hidden slices together cover its span exactly once. It calls the file's `auditCoverage(sources, [visibleSlices(layout)], layout.hiddenSlices, label)`, where today's audit only checks that the event appears somewhere. Not claimed with the link unmeasured: an event over the canvas is then mounted, without a coordinate, and not hidden. Holds on 60,000 such layouts. | Push the pruned slice twice (`kernel.ts:520`): 2,572 of 5,000 settled layouts fail. Checked. Or, in `fireMoreLink`, hide a victim whole and still fire its flanks. |

### Browser tests

Each awaits `waitForSettle()` after every change, counts mounts with `getEventEls` and paint with
`getVisibleEventEls`, and clicks through `DayGridModel.clickDate`.

| # | Pins | File | Scenario and assertion | Mutation that fails it |
| --- | --- | --- | --- | --- |
| B1 | 14 | `more-link/daygrid.ts` | `dayGridWeek`, `dayMaxEvents: 1`, `eventOrder: 'title'`, text that fits two days and wraps in one. Event a over days 3 to 7, c and d over days 1 to 3: c shows over two days, d is hidden, and day 1 has one visible link. Add b on day 2. c's keyed wrapper (its closest list item) is the same node, one day wide, and taller. Day 1 still has exactly one visible link, and its top is at or below c's bottom. | The key change of U6: the node is replaced. A `RefMap` that keeps a key's first value: the link sits over c. |
| B2 | 16 | `more-link/daygrid.ts` | **(a) It grows and stays.** `dayGridWeek`, `height: '100%'` in an 800px container, `dayMaxEvents: true`, 14 events on one day: all 14 show. At 200px, fewer show and 14 are still mounted in the cell. `dayMaxEvents: 3`: 3 mounted. Back to `true`: 14 mounted, with the container still 200px. **(b) It starts at 8.** A fresh calendar, a row whose budget is below eight event heights, 14 equal tall events on one day: exactly 8 mounted. | (a) Take the capacity from the estimate alone, with no `Math.max`: about 7 mounted after the shrink. Reset it outside auto: 8 after the switch back. (b) Start with no limit: 14 mounted. |
| B3 | 18, body heights in every mode | `more-link/daygrid.ts` | Month, `height: 900`, `dayMaxEvents: 2`, 12 events on one day. Switch to `true`. As the test's premise, every cell body in the row (the parent of each `dayCellInner`) has the width and height it had before, so no resize report can stand in for the missing ones. More than two events show, none past the row's bottom, and the link is in its cell. | Pass `mainHeightRef` to a cell only when the row is liquid: no report follows the switch, the row has no ceiling, and 8 events overflow it. |
| B4 | 18, the root's height | `date-click/daygrid.ts` | Month, `dayMaxEvents: true`, a first row with more events than fit. **(a)** A click in the last row reports that day. **(b)** Before mounting, scoped CSS hides one first-row event's list-item wrapper (`display: none`, by a class on the event). The wrapper is mounted and has no client rects, so it never reports a height and the row's placement never completes. The calendar still settles. A click on an empty last-row date reports that day. Remove the CSS, settle, click again: the same day. | (a) Report the event budget through `heightRef` in place of the root's height. (b) Hold the root's report until every mounted wrapper has a height: the first row's height is missing from the sum and the click finds no date. The two are run separately. (b) shows the report doesn't wait for placement, not the frame it is made in. |
| B5 | 23 | premium `more-link/timeline.ts` | `eventMaxStack: 1`, three overlapping events in resource a. The link's bottom is inside a's lane and above b's (`getResourceLane` for both). Then the link grows past the resource cell's minimum height (`moreLinkContent` with a CSS variable): a's lane grows to hold it and b's lane moves down. | Report a lane's height once only; or leave links out of the content height. Without the move, the lane could hold the link by its minimum height alone. |
| B6 | 26, DayGrid's print branch | `event-render/print.ts` | `timeGridWeek` with no `dayMinWidth`, all-day events 40px tall by a CSS variable, stacked three deep. As the premise, the all-day row is the same node before, during and after print (`dayGridWeek` swaps the whole tree for print, so its row would unmount). `_beforeprint`, `_afterprint`, set the variable to 15px, `_beforeprint`. The second print's bands are shorter than the first's, and each is as tall as its wrapper, themed margins allowed. | First a control that has to fail: pass `buildDayGridPrintColumns` an empty height map, so both prints fall back to 20 px bands and the second isn't shorter. Then remove the effect that replaces the print map on leaving print. Wrappers delete their keys on unmount and fresh ones report, so this may pass. If it does, that is reported, the test is named a shrinkage test, and the effect stays. |
| B7 | 21, as drawn | `event-render/timegrid.ts` | Title order A 10–12, B 09–11, C 10–11, D 14–15, so DOM order (B, A, C, D) isn't depth order. With `slotEventOverlap` on: wrapper z-index by title is 1, 2, 3, 1; only A and B have the 20px inline-end margin; the insets are the doubled widths capped at the edge (A 0 to 2/3, B 1/3 to 1, C 2/3 to 1, D 0 to 1). Off: no margin, thirds, D full width. The same in RTL, mirrored. | Give every event the margin; or z-index from DOM order (B and A swap). Fixture checked in Node. |
| B8 | 17 | `event-render/daygrid.ts` | Month, April 2026, Sunday first, `showNonCurrentDates: false` (so March 29 to 31 are disabled cells in the first row), April 2's header made taller with `dayCellTopContent`, a three-day event over April 1 to 3, and on April 4 a stack that is over the row's budget and under eight events, `dayMaxEvents: true`. The three-day event's top is below the tallest header, the first events of April 1 and 4 line up with it, April 4 has a visible link, and nothing passes the row's bottom. | Count disabled cells in `computeFgDims`: the ceiling is lost and the link goes. Or drop the per-cell offset: the tops don't line up. |

### What needs a browser, and what stays unpinned

- **Node is enough** for everything the kernel and the adapters decide: U1 to U12.
- **A browser is needed** wherever the constraint is about measuring: 14 (a wrapper reports again at
  its new width), 16 and 18 (refs and scheduling in the component), 23 (the height going up to the
  row), 26 for DayGrid, and 21 as drawn. After step 3, 17's arithmetic gets a Node test too.
- **Pinned in part:** that a row reports its root's height before its placement is complete (the
  second half of 18). B4(b) shows the report doesn't wait. It can't show which frame it is made in.
  Step 3 leaves those lines alone (`DayGridRow.tsx:160–166`).
- B2 asserts how many invisible wrappers are mounted. That is the constraint itself, but it is a
  test of DOM that no user sees. Kept.
- U7's and U11's zero-height cases pin a result that is wrong today. They are there so that no step
  changes it by accident, and they stay after the bug is fixed: rounding can still make an empty
  span.

## Step 1. TimeGrid's adapter

### The shape after

`buildTimeGridSegPlacements` keeps its signature and its result, with one field renamed and retyped:

```ts
export interface TimeGridSegPlacement {
  seg: TimeGridEventSeg
  segVertical: TimeGridSegVertical
  levelCoord: number
  thickness: number
  stackDepth: number // the level
  hasDeeperCollider: boolean // was stackForward, a count only ever read as yes or no
}
```

It calls `buildSegLevels` and `groupLaterallyIntersecting` itself, and one function does the rest:

```ts
/** An event in its level, with what the walk in positionTimeGridSegs finds for it. */
interface TimeGridEntry {
  sourceSeg: TimeGridSourceSeg
  start: number
  end: number
  level: number
  farLevel: number // the shallowest deeper level holding an event it overlaps
  group: TimeGridGroup
}

/** Events connected by overlaps, directly or through others. */
interface TimeGridGroup {
  levelCount: number
  mergedInto?: TimeGridGroup
}

/**
 * Turns levels into columns, in DOM order (start, then event order).
 *
 * Events connected by overlaps share equal-width columns: as many as their
 * deepest level needs. Each event then widens through the deeper columns until
 * the first one holding an event it overlaps.
 */
function positionTimeGridSegs(
  levels: readonly (readonly TimeGridSourceSeg[])[],
  segVerticalBySeg: ReadonlyMap<TimeGridEventSeg, TimeGridSegVertical>,
): TimeGridSegPlacement[] {
  const entryLevels = levels.map((sourceSegs, level) =>
    sourceSegs.map((sourceSeg): TimeGridEntry => ({
      sourceSeg,
      start: sourceSeg.start,
      end: sourceSeg.end,
      level,
      farLevel: Infinity,
      group: { levelCount: level + 1 },
    })),
  )
  const entries = flatArray(entryLevels)

  for (const entry of entries) {
    for (let level = entry.level + 1; level < levels.length; level += 1) {
      for (const collider of findIntersections(entryLevels[level], entry)) {
        const group = findGroup(entry.group)
        const colliderGroup = findGroup(collider.group)

        entry.farLevel = Math.min(entry.farLevel, level)

        if (colliderGroup !== group) {
          colliderGroup.mergedInto = group
          group.levelCount = Math.max(group.levelCount, colliderGroup.levelCount)
        }
      }
    }
  }

  return entries.sort(compareByAxisOrder).map(({ sourceSeg, level, farLevel, group }) => {
    const { levelCount } = findGroup(group)

    return {
      seg: sourceSeg,
      segVertical: segVerticalBySeg.get(sourceSeg)!,
      levelCoord: level / levelCount,
      thickness: (Math.min(farLevel, levelCount) - level) / levelCount,
      stackDepth: level,
      hasDeeperCollider: farLevel < levelCount,
    }
  })
}

function findGroup(group: TimeGridGroup): TimeGridGroup {
  while (group.mergedInto) {
    // halve the path as it is walked, so a long chain is only long once
    group.mergedInto = group.mergedInto.mergedInto ?? group.mergedInto
    group = group.mergedInto
  }

  return group
}
```

This is the code that was compared.

The halving matters. Each new first-level event can take the last group in under it, so a column of
many short events under a few long ones makes one chain as long as the column. Today's
`findPlacementRoot` shortens it as it goes, and so does this.

### What stays, and why

The search and the grouping are today's, call for call: every event is looked up in every deeper
level with `findIntersections`, in level order, and the groups are whatever those lookups join. A
sweep finds the true overlap groups, which is a different thing when a level holds a zero-height
event and the lookup misses a collider. Keeping the lookups keeps the misses, and so the result.

### What is deleted

`layoutTimeGridColumnByMaxLevel`, `positionTimeGridPlacements`, `findPlacementRoot`,
`unionPlacementKeys`, the `TimeGridLayoutOptions`, `TimeGridPlacement` and `TimeGridColumnLayout`
interfaces, the three maps keyed by instance id (`collidersByKey`, `parentByKey`, `maxLevelByRoot`)
and the two depth passes. In `TimeGridCol.tsx`, line 446 reads the renamed field. Nothing else there
changes. `TimeGridSegPlacement` isn't exported from the package. U7 reads the new name from this
commit on.

### The comparison

The old adapter stays beside the new one, under another name, until this has run. Both are called
through `buildTimeGridSegPlacements`. It needs a longer timeout than Vitest's 5 seconds.

- **Generated, positive heights:** 20,000 columns of 1 to 24 events. Times are free or snapped to
  15, 30 or 60 minutes, so shared edges and equal starts are common. A third of the columns stretch
  short events to a minimum height. 3 percent of events have no vertical. Event order has nothing to
  do with start. `eventOrderStrict` is false, true or not given. `eventMaxStack` is 0, 1, 2, 3, 5,
  Infinity or not given.
- **Generated, zero heights:** 450,000 columns of up to 24 events on a small grid, with none, a
  tenth or a third of the events empty, and a set made the way the bug makes them: times before the
  canvas clamped to its top edge.
- **Compared, exactly:** the placements in order, and for each its event, `levelCoord`, `thickness`,
  `stackDepth`, the old `stackForward` as yes or no, and the identity of `segVertical` and
  `eventRange`. The hidden groups: key, start, end and members in order.
- **A tall stack:** 1,000 one-minute events in a row and 20 events over all of them, compared like
  the rest and timed against the old adapter.
- **Also:** U7's named cases; the six-event case through the real date helpers and
  `computeFgSegVerticals`, measured, with the floor held back, and under both strictnesses; and a
  count of how many placements had a forward depth over 1, so the yes-or-no claim is seen to have
  been exercised (41,164 in the run for this plan).

The run for this plan: every column agrees. 345,600 of the 450,000 held a zero height.

### Constraints

| # | How it's kept |
| --- | --- |
| 1 | Levels still come from `buildSegLevels`. Colliders are found with the same `findIntersections`, on the same levels in the same order, so events that share an edge don't join and a missed collider is missed as before. |
| 3 | Not touched: order is decided in `buildSegLevels`. |
| 5 | The result is sorted with `compareByAxisOrder`, as today. |
| 20 | The projection (`computeFgSegVerticals`), the missing-vertical rule and the hidden groups are not touched. |
| 21 | Group, column count, start and the stop at the shallowest deeper collider are the same numbers. The division is the same expression, so the fractions are the same bits. |
| 27 | Stack print and mirrors don't go through this function, as today. |

## Step 2. More-link membership: held

Not in this phase. The design is kept here as a starting point.

### Why it is held

`groupLaterallyIntersecting` today adds slices one at a time, joins a slice to a group only where
they share length (`intersectSpans`), and puts a new or grown group in front of others with its
start. With positive spans that is the same as one sweep in start order. With an empty span it
isn't: the empty span is always alone, and groups with one start come out in the reverse of the
order they were last added to. TimeGrid hands this function zero-height events (the bug above, and
rounding), and
`TimeGridMoreLink.tsx:44–59` shows a group's members as the link's count and popover.

The choices, with what each costs against the step's 42 lines and 20 B:

| | Lines against today | min+gzip of the kernel alone | Result |
| --- | --- | --- | --- |
| The sweep, as designed below | 42 fewer | 20 B saved | Changes link counts when an event has zero height. Not allowed. |
| The sweep, made to copy today's result | 35 fewer | 39 B more | Exact on 400,000 lists. Two rules that exist only to repeat an accident: an empty span joins nothing, and among groups with one start the one added to last comes first. |
| Coverage only, today's grouping kept | 4 more | 13 B more | Exact (30,000 complete layouts). Placing 1,001 identical events on one day goes from 8.4 ms to 0.1 ms. TimeGrid and Timeline still group the old way afterwards. |
| Hold | none | none | Nothing changes. |

Size comes first, and a speed gain counts only where the code reads better too. The copy is larger
and reads worse. Coverage alone is larger, for speed nobody will see. So it is held, until someone
finds a grouper that keeps today's result with empty spans and is smaller than today's. Fixing the
slot-bound bug doesn't release it: rounding can still make an empty span.

### The shape that was designed

Inside `placeExtraSlicesInLevels` and `prunePixelLimitedSliceLevels`, the list of groups becomes a
list of covered spans, kept the way the groups' spans are kept (strict overlaps merge, spans that
only touch stay apart):

```ts
/** Adds a span to sorted coverage, returning the parts that weren't covered. */
function coverSpan(coverage: LateralSpan[], span: LateralSpan): LateralSpan[] {
  const newSpans = subtractCoveredSpans(span, coverage)
  addToUnion(coverage, span)
  return newSpans
}
```

```ts
  /** Adds hidden membership and fires links only over newly covered spans. */
  function hide(slice: Slice<S>): void {
    hiddenSlices.push(slice)

    if (findMoreLinkLevel) {
      // Only the set difference is fresh more-link territory; it can consist of
      // several disjoint runs.
      const newMoreLinkSpans = coverSpan(moreLinkCoverage, slice)

      for (let i = newMoreLinkSpans.length - 1; i >= 0; i--) {
        work.push({ type: 'moreLink', span: newMoreLinkSpans[i] })
      }
    }
  }
```

Pruning is the same change in three lines: it seeds the coverage with `addToUnion`, grows it with
`coverSpan`, and tests `findIntersections(moreLinkCoverage, slice).length > 0`.

`groupLaterallyIntersecting` keeps its signature and builds the groups in one pass:

```ts
export function groupLaterallyIntersecting<S extends SourceSeg>(
  hiddenSlices: readonly Slice<S>[],
): HiddenSliceGroup<S>[] {
  const groups: HiddenSliceGroup<S>[] = []
  let group: HiddenSliceGroup<S> | undefined

  // on a copy: the caller's list keeps its order
  for (const slice of [...hiddenSlices].sort(compareByStart)) {
    if (group && slice.start < group.end) {
      group.end = Math.max(group.end, slice.end)
      group.hiddenSlices.push(slice)
    } else {
      group = { key: '', start: slice.start, end: slice.end, hiddenSlices: [slice] }
      groups.push(group)
    }
  }

  for (const group of groups) {
    group.hiddenSlices = mergeAdjacentSlices(group.hiddenSlices.sort(compareByEventOrder))
    group.key = getSliceKey(group.hiddenSlices[0])
  }

  return groups
}
```

`RawHiddenGroup`, `addHiddenSliceToGroups` and `finalizeHiddenGroups` go, with all grouping work in
placements where a link takes no level (numeric `dayMaxEvents`, unlimited rows, Timeline, print, and
auto without slicing).

### What it doesn't change

Each newly covered stretch is still found one at a time, pushed in reverse and reserved on its own.
The study's unsafe case stays safe: with `[1,2)` and `[3,4)` covered, hiding `[0,5)` fires
`[0,1)`, `[2,3)` and `[4,5)` separately, in order (U10). `mergeAdjacentSlices` and the key rule are
the same code. DayGrid's per-day popover never used the groups and still doesn't.

### The comparison a replacement has to pass

Old and new kernels, side by side, on 30,000 cases.

- **Generated:** 1 to 22 events. Four in five cases are on 7 whole columns, as DayGrid. One in five
  uses free coordinates and no slicing, as Timeline. Start and end flags are random. Strict order,
  slicing and the link tax are drawn separately. Level limits 0 to 4 and Infinity. Heights with
  none to 60 percent missing, partial slices included. Canvas and link height each missing in a
  tenth of cases. Capacity 1 to 8.
- **Compared, as complete serialized outputs:** from `buildLevelLimitedLayout` and
  `buildPixelLimitedLayout`: `renderSlices` in order, `hiddenSlices` in order, `sliceLevels`,
  `sliceCoords` and `isSettled`. From `groupLaterallyIntersecting` on those hidden slices, and on
  the whole rejected events as TimeGrid passes them: each group's key, start, end, and each member's
  key, span and flags. And that the caller's hidden list is in the order it was.
- **With empty spans:** lists of whole rejected events with none, a tenth and a third of them
  empty, in event order and shuffled, and U11's three named cases. The sweep above fails these.

### Constraints

| # | How it's kept |
| --- | --- |
| 8 | `subtractCoveredSpans` runs before the span is added, as now. The work stack, its order and `fireMoreLink` are untouched. Pinned by U2, U3 and U10 first. |
| 9 | With positive spans: the same strict-overlap components, members in event order, same-source runs merged to their hull, key from the first. Touching groups stay apart (`slice.start < group.end`). With an empty span the sweep differs, which is why it is held. |
| 11 | `findMoreLinkLevel` gets the same spans and the same levels. |
| 12 | The queue, the recompute and the order of enqueueing are untouched. Only the type of the coverage list changes. Pinned by U1 first. |
| 13, 28 | `hiddenSlices` and `renderSlices` are built by the same lines. Pinned by U12. |
| 23, 25 | Timeline and Timeline print call the same `groupLaterallyIntersecting`. Timeline never passes an empty span. |

## Step 3. A row's placement as one function

### The shape after

In `daygrid/seg-placement-adapter.ts`. A column gains the two values the component now keeps in
side arrays:

```ts
export interface DayGridPlacementColumn {
  renderSlices: Slice<DayGridSourceSeg>[]
  contentHeight: number
  /** How far below the cell's own header its events start, so every cell's events share a top. */
  mainOffset?: number
  /** The height the cell reserves for events: the offset plus the content. */
  fgHeight?: number
  segs: DayRowEventRangePart[]
  hiddenSegs: DayRowEventRangePart[]
}

/** What placing a row needs to know of a cell. `DayTableCell` has both. */
export interface DayGridRowCell {
  key: string
  isDisabled?: boolean
}

/** What a row has measured so far. The maps are live: sizes arrive in them in place. */
export interface DayGridRowHeights {
  headers: ReadonlyMap<string, number> // by cell key
  mains: ReadonlyMap<string, number> // by cell key
  slices: ReadonlyMap<string, number> // by slice key
}

/**
 * Places one row's events from what it has measured so far. Pure, and run on
 * every render: the maps are updated in place as sizes arrive, so a result
 * can't be kept against them.
 */
export function placeDayGridRow(
  eventOrderedSegs: readonly DayGridEventSeg[],
  cells: readonly DayGridRowCell[],
  dayMaxEvents: boolean | number | undefined,
  dayMaxEventRows: boolean | number | undefined,
  orderStrict: boolean,
  eventSlicing: boolean,
  moreLinkHeight: number | undefined,
  levelCapacity: number,
  heights: DayGridRowHeights,
): DayGridPlacementLayout

/**
 * Among the enabled cells: the tallest header, and the height every cell has
 * below it for events. The second only once every enabled cell has reported
 * both of its heights.
 */
export function computeDayGridFgDims(
  cells: readonly DayGridRowCell[],
  headerHeights: ReadonlyMap<string, number>,
  mainHeights: ReadonlyMap<string, number>,
): [maxHeaderHeight: number | undefined, canvasHeight: number | undefined]
```

The three maps have one type, so three in a row are easy to swap. One named object removes that.
`computeDayGridFgDims` reads two of them and takes those two.

`placeDayGridRow` is lines 198 to 246 of the component, moved: resolve the mode, get the two
dimensions, call the level or the pixel builder, then fill each column's offset and height.
`computeDayGridFgDims` is `computeFgDims`, moved, taking the two maps. The component's part becomes:

```tsx
  if (printPlan) {
    printColumns = buildDayGridPrintColumns(printPlan, measures.printSegHeightRefMap.current)
  } else {
    // every render: the maps are updated in place, so there is nothing to memoize on
    const screenLayout = placeDayGridRow(
      fgEventSegs,
      cells,
      props.dayMaxEvents,
      props.dayMaxEventRows,
      options.eventOrderStrict,
      options.eventSlicing,
      props.moreLinkHeight,
      levelCapacityRef.current,
      {
        headers: measures.headerHeightRefMap.current,
        mains: measures.mainHeightRefMap.current,
        slices: measures.sliceHeightRefMap.current,
      },
    )
    screenColumns = screenLayout.columns
    screenSliceCoords = screenLayout.sliceCoords
  }
```

and the cells read `screenColumns[col].mainOffset` and `.fgHeight`. This is the shape `TimelineFg`
already has: a pure adapter call over live maps, on every render.

### What is deleted, and what stays

From `DayGridRow.tsx`: `computeFgDims`, the mode routing, and the two per-column arrays. About 65
lines leave the component and about 120 arrive in the adapter, with the interfaces and comments.

Stays in the component, untouched: the three `RefMap`s and what schedules from each; the print map
and its replacement; `levelCapacityRef` and `updateAutoPlacementRatchets` (which calls
`computeDayGridFgDims`), zero-height wrappers and all; `useReportedSize` and `heightRef`; the sort
memo and the print-plan memo, with their separate dependencies; mirrors, widths and every element.
Phase 1 of the phasing doc holds the measuring half for FullGrid, and this keeps to that.

### The comparison

The old logic is in a component, so it is copied into the comparison as it is (the lines above and
`computeFgDims`), taking the maps as arguments.

- **Generated:** 20,000 rows of 1 to 7 cells, 15 percent of them disabled, with 0 to 15 events.
  Header heights with some taller. Body heights. None to half of all heights missing. Both options
  over true, false, not given and numbers. Link height missing in 15 percent. Strict order and
  slicing. Capacity 1, 2, 4, 8, 20 or Infinity. Slice heights for what a first pass mounts, some
  missing, as a later render sees them.
- **Compared, exactly:** each column's render slices, content height, `segs` and `hiddenSegs`; the
  coordinates; each column's offset and height against the old arrays.
- The run for this plan: 20,000 rows agree, 5,678 of them auto, 7,258 with an incomplete snapshot,
  9,083 with disabled cells. It took the three maps as three arguments. The step runs it again with
  the object.

This comparison covers the arithmetic. It can't cover the wiring, which is what can go wrong here.
That is what B1, B2, B3 and B8, the DOM snapshots and the full suites are for.

### Constraints

| # | How it's kept |
| --- | --- |
| 6 | The same four functions decide the mode, in the same order. |
| 10 | Canvas and link height go to the pixel builder unchanged, `undefined` included. |
| 14, 29 | No memo. The function reads the live maps on every render, as the lines it replaces do. Pinned by B1 and by the existing "keeps an event that fits above the more-link". |
| 16 | The ref, its start value and its update are not moved. Pinned by B2. |
| 17 | `computeDayGridFgDims` is the same loop. Pinned by B8, and by Node tests added in this step (uneven headers, disabled cells, a missing height). |
| 18 | Which map schedules what, and the root's report, are not touched. Pinned by B3 and B4. |
| 19 | Mirrors still read the coordinates and the offset, and stay out of the function. |
| 26 | The print branch is untouched. |

## Step 4. The list view: dropped

`ListView.tsx:156` tests each event against each day. Building each day's events directly gives the
same segs (checked on 10,000 random events over a year, zero-length ones included). Timings, best of
7:

| Days | Events | Now | Direct |
| --- | --- | --- | --- |
| 7 | 1,000 | 0.16 ms | 0.22 ms |
| 31 | 1,000 | 0.37 ms | 0.10 ms |
| 365 | 1,000 | 1.09 ms | 0.07 ms |
| 365 | 10,000 | 12.2 ms | 0.71 ms |

It saves a millisecond in the largest ordinary case, it is no easier to read, and it has nothing to
do with placement. A speed-only change of that size isn't worth a step. If the list view is ever
reworked, it can go in then.

## What is left alone

- **Packing:** `buildSegLevels`, `findPackedLevelIndex`, first fit and strict order.
- **Coordinates:** `resolveLevelCoords`, `computeLateralSpanPlacement`, the re-levelling below every
  admitted slice, `GEOMETRY_TOLERANCE`.
- **Slice plans:** `findBestSlicePlan`, `isBetterSlicePlan`, `MAX_SLICES_PER_PLAN` (3),
  `EXTRA_SLICE_PENALTY` (0.15).
- **The two work orders:** the stack in `placeExtraSlicesInLevels` (last in, first out), and the
  queue in `prunePixelLimitedSliceLevels` (first in, first out, recomputing after each removal).
- **Fences and reservations:** `computeLevelFence`, `fireMoreLink`, `findMoreLinkLevel`,
  `findFinalLevel`.
- **Hidden groups:** `groupLaterallyIntersecting` and what it calls, while step 2 is held.
- **Keys and mounting:** `getSliceKey` (a partial's end left out), `renderSlices` as the union of the
  frontier wholes and the final placement, invisible donors, the bottom anchor for a wrapper with no
  top.
- **Measuring:** `RefMap`, `useReportedSize`, `useAfterSize`, `MeasuredHeightHarness`,
  `DayGridCell`'s `useBodyHeights`, the capacity and its start at 8, the link probe in
  `DayGridRows`.
- **The projection:** `computeFgSegVerticals` and the column's range. Phase 2 changes the first.
- **Whole files:** `seg-placement/print.ts`, `span-math.ts`, both print adapters, Timeline's adapter,
  `TimelineFg.tsx`. `TimeGridCol.tsx` but for one renamed field.
- **Three meanings of "settled",** and DayGrid ignoring the kernel's flag.

Considered and left out: memoizing `buildDayGridSegSources` per row (speed only); building print's
popover lists with the print plan (a tidy-up of the print branch, which this phase doesn't touch).

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes (`FORCE_REACT=1` for
the second, after `src:generate` in both React packages), the React packages' own tests, the DOM
snapshots against the step before (`node scripts/bin/dom-snapshot.js record`, then `compare`), and
min+gzip size. Suites run one after the other, never two at once, and nothing is built while one
runs.

0. **Tests.** Node tests in one commit, browser tests in another. Each test's mutation result goes
   in this document. Record the DOM-snapshot baseline. Expected: all 20 pass as plain tests. One that
   fails without a mutation is a bug found, reported before any step that follows.
1. **TimeGrid's adapter.** Comparison first, zero heights included, then the old functions go.
   Expected DOM change: none.
2. **More-link membership.** Held. See its section.
3. **`placeDayGridRow`.** Comparison first. Node tests for `computeDayGridFgDims` and for the mode
   routing through `placeDayGridRow`. One more run for this step only: the DayGrid, more-link and
   print folders under React with Strict Mode on (`strictModeFactor` set to 2 in the working copy,
   rebuilt, and put back before the commit). Expected DOM change: none.

The steps don't depend on each other after step 0. Step 1 or step 3 can be dropped or reordered.

A comparison is a `*.unit.ts` file beside the others, run before the commit and not committed. Its
generator, what it compared and its counts go in this document's results. Its named cases stay as
permanent tests.

## Expected gains

| | Lines | min+gzip, standard | Speed |
| --- | --- | --- | --- |
| Step 0 | about 750 of tests | none | none |
| Step 1 | 134 fewer | about 265 B saved | a tall stack: 7.1 ms to 1.6 ms. Nothing at usual sizes |
| Step 2, held | none (42 fewer if it goes) | none (about 20 B saved if it goes) | none (8 ms to 0.1 ms, twice over, for 1,001 stacked events if it goes) |
| Step 3 | about 55 more | about level | none |

The byte figures are each file minified and gzipped alone, before and after, so the bundle will
differ. TimeGrid's adapter goes from 1,142 B to 877 B. The sweep would have reached 809 B, and 233
lines against 247: that is what keeping today's result exactly costs. Against 94,563 B, this phase
is about 0.3 percent. Scheduler: no change expected.

## Success

- No DOM-snapshot fixture changes, in either runtime, in any step.
- Every existing test passes unchanged. `stackForward` becoming `hasDeeperCollider` is the one
  signature that changes.
- Each of the 20 new tests fails under its mutation, or the document says why not.
- Each comparison agrees on every case, with its counts written down.
- No render-hook count higher.
- min+gzip not larger than before step 0. That is measured at step 0: the last figures (standard
  94,563 B, scheduler 35,626 B) are from before 7.2.0 was merged in.

## Risks

- **A stale placement in step 3.** The one way to break a row is to keep a result across renders.
  The function has no state and the call has no memo. B1 and the existing height-change test fail if
  one is added.
- **Zero heights in step 1.** The step relies on a level being the backward depth even where a
  lookup misses a collider. The second review supplied the argument. An event X above the first
  level was put there by a collider on the level below, which is still there. Take the
  earliest-starting one, P. If P starts no later than X, its forward scan reaches X. Otherwise X has
  length, nothing on X's level can sit between the two starts without one of them having seen the
  other when it arrived, and so P's one-entry look-back lands on X. By induction the depth is the
  level, and an event has a forward chain exactly when a deeper collider was found. The counts agree
  with it: 470,000 columns here and 650,000 in the review. The step's comparison runs them again,
  and U7 holds the named case.
- **One event twice in a column.** The old code indexes by instance id and the new one by object.
  They could differ only if a column held two segs of one event. Slicing gives one seg per column
  per event (`day-table/slice-ranges.ts:208–219`).
- **Tests that pin a wrong result.** U7's and U11's zero-height cases keep today's faulty layout
  from changing by accident. They are named as that, so a fix isn't taken for a regression.
- **Browser tests that depend on pixels.** B1 to B3, B5 and B8 depend on text width and row height.
  Each asserts its own premise first (the text did wrap, the bodies didn't resize, the row is the
  same node), so a theme change fails them clearly.
- **Mutations left in the tree.** Step 0 edits source to try each one. Each is undone before the next,
  and the commit is made from a clean tree. The same goes for the Strict Mode constant in step 3.
- **The React runtime.** Strict Mode renders twice and replays refs and effects. `placeDayGridRow`
  is pure and called in render, so a second render throws one result away, and step 3 moves no ref
  and no effect. That is checked by the explicit Strict Mode run, since the usual React lane has it
  off.
- **Phase 2 edits the same file as step 1.** It changes `computeFgSegVerticals`, step 1 changes the
  functions after it. Whichever lands second rebases a few lines.

## Implementation results

The tests landed in `ca457f81a` and `2342278cf` before any production change. U1–U12 and
B1–B8 below refer to the scenario groups in step 0. Some use several test cases or extend
existing coverage. Temporary mutations were reverted after each run.

| Tests | Mutation result |
| --- | --- |
| U1–U3 | Queue reversal and skipping coordinate recomputation each lost B. FIFO placement, postponing link reservations and reinserting flanks in their old levels each changed the pinned survivors. |
| U4–U5 | Relaxing strict order under reservations inverted event order. Stopping at the first gap inverted strict pixel order. |
| U6–U7 | Adding the end to a partial key broke key expectations. Forcing single-column widths broke the skipped-level case. |
| U8–U9 | Forgetting a removed print event lost its 35px height. Ignoring link height or waiting for it to settle broke the lane assertions. |
| U10–U12 | Reversing fresh reservations reversed the final three calls. Sorting the caller's frozen array threw. Duplicating a pruned slice failed exact coverage. |
| B1 | Adding the end to the key replaced the node. Holding its first height left the link 17px too high. |
| B2–B3 | Dropping the capacity maximum mounted 6 instead of 14 after shrinking. Starting unbounded mounted 14 instead of 8. Skipping fixed-mode body measurements caused overflow. |
| B4–B5 | Suppressing the populated row's root height broke both last-row clicks. Omitting link height overflowed the lane. |
| B6 | An empty height map failed the band check. Removing only the print reset passed. The test covers shrinkage across prints and the reset stays. |
| B7–B8 | Giving every overlapping event a margin failed in both directions. Omitting header offsets misaligned events. Counting disabled cells lost the link. |

### TimeGrid comparison

A temporary Node test compared the previous adapter with `15e297b1e` on 470,000 columns
(LCG seed 731). The first 20,000 used free and snapped times, minimum heights and missing
verticals. The rest used a small integer grid including empties and clamping at zero.
271,073 columns contained an empty span. All placements matched in order, geometry, depth,
forward flag, vertical and event-range identity. All hidden groups matched. The old forward
depth exceeded one 1,434,145 times. The six-event projection with and without a minimum height
also matched in both ordering modes. On the 1,020-event stack the local median of 15 runs
went from 4.47 ms to 1.46 ms. This measures the adapter alone.

### DayGrid comparison

A temporary Node test copied the component’s old placement block and dimension calculation.
It compared 20,000 rows (LCG seed 2718) using the step 3 generator and a second pass with
measured slice heights. All column outputs, offsets, heights and coordinates matched.
5,203 used automatic limits, 8,969 included disabled cells and 13,591 lacked at least one
enabled cell measurement. Missing optional fields were compared as undefined.

### Builds and tests

| Step | Standard min+gzip | Scheduler min+gzip |
| --- | ---: | ---: |
| Before Phase 1 | 95,859 B | 35,704 B |
| TimeGrid | 95,615 B | 35,704 B |
| DayGrid | 95,674 B | 35,704 B |

Measured the two `dist/all/global.js` files with Terser defaults and Node gzip.
The source changes remove 115 production lines overall.

Targeted Vitest runs after both steps passed in Preact and React (237 standard and 93 premium
per run, including the known failures). React Strict Mode passed 117 DayGrid, more-link and
print checks. Restored the normal build, and ran 20 React connector and 2 React Scheduler
tests. Both test packages passed type checking, and the changed TypeScript files passed lint.
The package-wide suites were outside the targeted test scope.

Across the baseline, TimeGrid and DayGrid builds, each runtime had identical DOM in 187
fixtures and identical render-hook counts in 43 scenarios. The same 24 fixtures reported
the same ResizeObserver loop warnings throughout. Opus 5.6 independently compared 450,000
TimeGrid columns and 60,000 DayGrid rows over three measurement passes and found no
reachable differences. Approved without required code changes.

## Questions for the reviewer

None open. The second review answered the last round's six: no difference found in step 1, with an
argument for zero heights (Risks); one more route to a zero height, rounding; hold step 2 whole;
B4(b) is sound if it clicks an empty last-row date, and B6 has a better control; a sharper mutation
for U12; and the Strict Mode run is enough. What it couldn't check is what this plan can't either:
the browser tests and their mutations, the DOM snapshots and the bundle sizes. Step 0 and each
step's verification do those. A run of the release was the fourth; 7.2.0 has since been run in
Node (above).

## Questions for Adam

1. **Dropping step 4** (the list view): agreed? The review agrees.
2. **`slotMinTime: { days: 0.5 }` is read two ways, and that is a bug today.** The labels and clicks
   start at midnight and the canvas at noon. Events before noon are kept and drawn at the noon line,
   and with no height two later events can be drawn over each other. Fix it in phase 2, with one
   reading for framing, column, slats, projection and hits? The review says yes. Step 2 here no
   longer follows from the fix: rounding can still make an empty span, so it stays held until a
   grouper that keeps today's result is also smaller. Steps 0, 1 and 3 go ahead either way.
3. **U2 pins a result that may look wrong.** With two rows and a link row, A `[1,2)`, B `[1,3)`,
   C `[1,3)`, D `[1,3)`: on day 2, C shows and B, which comes before it, is hidden. That is what
   7.2.0 does, order isn't strict there, and the test keeps it. The review sees no ticket in it. Say
   if you do.
4. **B2 pins how many hidden wrappers a row keeps mounted.** It is the capacity rule itself, but no
   user sees it. The plan keeps the test. Say if the rule should rest on the code comment alone.
5. **A zero-height event wrapper removes a row's capacity limit for good,** and the row then mounts
   every event it has. Nothing shows wrongly, but that is slow in a row with hundreds of events.
   Step 3 leaves it alone. Its own ticket?
