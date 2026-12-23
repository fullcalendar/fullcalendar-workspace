# Event placement: the plan for phase 1 (2026-12-23)

Status: a plan. Nothing here is started. It is to be reviewed, in rounds, before any step begins.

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

Four steps. The first is the one that matters most, and it changes no source.

0. **Tests only.** 9 Node tests and 8 browser tests for what nothing checks. Reading for this plan
   found more than the study listed: six different one-line changes to the algorithm leave all 73
   Node placement tests passing (below).
1. **TimeGrid's adapter** computes the same rectangles with a sweep in place of a collision graph.
   381 lines become 233.
2. **The kernel's more-link groups** are built once, at the end. While placing and pruning it keeps
   only the covered spans, which is all it reads. 1,122 lines become 1,080.
3. **A DayGrid row's placement** becomes one pure function over what the row has measured,
   `placeDayGridRow`, called on every render. The component keeps the refs, the scheduling, the
   capacity and the height reports. No lines saved; about 50 more.
4. **The list view's day grouping: dropped.** It costs 1 ms per 1,000 events in a year-long list.

Expect about 140 fewer lines of source, about 350 B less min+gzip in the standard bundle (an
estimate), and no change a user can see. The gain is the tests, and code that can be read.

## Checked for this plan

In Node 24, 2026-12-23, on copies of the source outside the repo. No source was edited, nothing was
built, and no browser test was run (so the browser tests below, and their mutations, are designs,
not results).

The kernel, `span-math.ts` and the Timeline adapter are byte-identical to 7.1.5. TimeGrid's adapter
differs in 6 lines and DayGrid's in 1. `DayGridRow.tsx` was rewritten on this branch, from a class
to hooks, so step 3 is compared against the branch.

| Claim | Result |
| --- | --- |
| The Node placement tests pass | Yes: standard 7 files, 73 tests; premium 2 files, 19 tests. |
| Constraint 12's example: A and B survive, C's cut is pruned | Yes: tops A 0, B 5. With the queue read from the end, or without the recompute, B is hidden. **Both of those changes pass all 73 standard tests.** |
| TimeGrid: backward depth equals the level | Yes, on 302,207 placements (40,000 random columns). |
| TimeGrid: a sweep finds the same groups, and the nearest deeper collider the same widths | Yes. A full rewrite of the adapter agrees with the old one on 20,000 columns (181,924 placements, 65,724 hidden events), bit for bit, and passes the adapter's 10 tests. |
| The study's five named TimeGrid cases | All as it says. C gets two of four columns. |
| Coverage is enough while placing and pruning | Yes. A kernel that keeps only spans gives identical complete outputs on 30,000 random cases (434,908 hidden slices, 29,295 groups), and passes the 73 standard tests. Premium's tests import the built package, so they were not run against it. |
| "A million sorted entries" is a real cost | Yes, at extreme sizes only. 1,001 identical spans with one shown: 42 ms before, 0.4 ms after. 5,001: 652 ms and 0.8 ms. Nothing measurable at usual sizes. |
| Strict order holds with a link that takes a level, and under pixel limits | Yes, on 6,000 cases each. So the two missing fuzz checks can be plain tests. |
| A row's placement can be a pure function of a snapshot | Yes. A prototype agrees with the component's logic on 20,000 random rows. |
| A re-cut slice keeps its key | Yes: `X:0:slice` goes from two days to one. |

Three things the study didn't have:

- **Six mutations survive the Node tests.** Pruning last-in-first-out; not recomputing after a
  removal; ignoring strict order where a link has reserved space; running placement work
  first-in-first-out; re-levelling admitted slices by first fit; putting a displaced event's flanks
  straight back without firing them again. Each changes results: the three that were counted change
  2, 4 and 17 percent of small random cases. The last four are not in the study's gap list. Step 0
  pins all six.
- **Zero-height TimeGrid events are already outside what the kernel handles.** A level can hold
  `[0,10)` and `[0,0)` together, and the search for colliders then misses `[0,10)`. Old and new
  adapters differ on 21 of 40,000 random columns that contain zero-height events, and in each the
  old one has missed a collider. With positive heights they never differ. See the questions for
  Adam.
- **A zero-height event wrapper lifts a DayGrid row's capacity for good.** `ceil(canvas / 0)` is
  Infinity, and `0 / 0` is NaN, which every comparison lets through. The row then mounts every event
  to measure it. Pixel limits still apply, so nothing shows wrongly. Kept as is.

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

1. **TimeGrid's adapter builds more than it uses.** For each column it collects every deeper
   collider of every event, joins them with a union-find, and runs two longest-chain passes. One
   pass gives a number that always equals the level. The other gives a number read only as yes or no
   (`TimeGridCol.tsx:446`).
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
| U1 | 12 | `event-render/seg-placement-kernel-correctness.unit.ts` | Auto, slicing, capacity 8, canvas 25, link 5. In order A `[1,3)` 5px, B `[0,3)` 5px, C `[0,2)` 25px, C's `[0,1)` cut 35px. Tops are exactly A 0 and B 5. Hidden: C `[0,1)` and C `[1,2)`. C and its cut stay in `renderSlices`. | `sliceHideQueue.pop()` in place of the head index; or delete the `recomputeVisibleCoords` call. Either hides B. Checked. |
| U2 | 8, reserving runs first | same | Two levels, link takes a level, slicing. A `[1,2)`, B `[1,3)`, C `[1,3)`, D `[1,3)`. Level 0 is A `[1,2)`, C `[2,3)`. Level 1 is empty. | `work.pop()` becomes `work.shift()`: D `[2,3)` shows in C's place. Checked. |
| U3 | 8, flanks are fired again | same | Two levels, link takes a level, slicing. A `[0,2)`, B `[1,3)`, C `[1,2)`. B `[2,3)` ends on level 0. | In `fireMoreLink`, insert the flanks back into their level: B `[2,3)` stays on level 1. Checked. |
| U4 | 3, with a link level | `seg-placement-kernel-fuzz.unit.ts` | The first fuzz test draws strict order and the link tax separately (`seed % 2`, `seed % 4 < 2`), so all four pairs run. Same audits. | `computeLevelFence` applies strict order only where no reservation meets the slice. Passes the fuzz as it is now, fails with the change: "strict event order inverted". Checked. |
| U5 | 3 and 4, in pixels | same | The pixel fuzz adds: of two visible slices that overlap, the earlier event's bottom is at or above the later one's top, under strict order. | `computeLateralSpanPlacement` re-levels by first fit. Passes the fuzz as it is now, fails with the change. Checked. |
| U6 | 14, the key | `seg-placement-daygrid-adapter.unit.ts` | One level, slicing. A `[2,7)`, X `[0,3)`: X's cut is `[0,2)`. Add Y `[1,2)` before X: the cut is `[0,1)`, under the same key, and still mounted whatever height the map holds for it. | Add the end to a partial's key. Checked for the scenario. |
| U7 | 21, 5 | `seg-placement-timegrid-adapter.unit.ts` | Exact `levelCoord`, `thickness`, `stackDepth` and `Boolean(stackForward)` for: the skipped level (strict A `[5,6)`, B `[2,6)`, C `[6,7)`, D `[3,7)`, E `[5,6)`: C is `0 + 0.5`); a hidden bridge at `eventMaxStack: 3`, both orders (the pair keeps halves); an event order that isn't start order (`[0,2)`, `[4,6)`, `[1,5)`: one group); a strict chain (`[0,2)`, `[1,3)`, `[2,4)`: thirds); caps 0 and Infinity; a collision made by `eventMinHeight`. | Never widen (`farLevel = level + 1`); count the rejected bridge in the group; group in event order. Each fails one case. Outputs checked. |
| U8 | 26, Timeline | premium `event-render/seg-placement-timeline-print-adapter.unit.ts` | `TimelinePrintHeights`: an event's ref reports 35 and then null (the wrapper leaving its old band). The height is still 35 and the band is 35 thick, not the 20 fallback. A link's null removes its height. | Drop `true` from `new RefMap(onChange, true)`. |
| U9 | 23 | premium `event-render/seg-placement-timeline-adapter.unit.ts` | A lane whose link sits below its events: the content height is the link's top plus its height; the link's top alone while the link is unmeasured; and `isSettled` is true either way. | Leave links out of `calculateTimelineContentHeight`; or make `isSettled` wait for link heights. |

### Browser tests

| # | Pins | File | Scenario and assertion | Mutation that fails it |
| --- | --- | --- | --- | --- |
| B1 | 14 | `more-link/daygrid.ts` | `dayGridWeek`, `dayMaxEvents: 1`, `eventOrder: 'title'`, text that fits two days and wraps in one. Event a over days 3 to 7, c over days 1 to 3: c shows over two days. Add b on day 2. c's element is the same node, one day wide, and taller. Day 1's link is below it (`findOverlappingEls` is null). | The key change of U6: the node is replaced. A `RefMap` that keeps a key's first value: the link overlaps c. |
| B2 | 16 | `more-link/daygrid.ts` | `dayGridWeek`, `dayMaxEvents: true`, in an 800px container, 14 events on one day: all 14 show. At 200px, fewer show and 14 are still mounted in the cell (`getEventEls`). `dayMaxEvents: 3` and back to `true`: still 14 mounted. At 800px, all 14 show. | Take the capacity from the estimate alone, with no `Math.max`: about 7 mounted after the shrink. Reset it outside auto: 8 after the switch. |
| B3 | 18, body heights in every mode | `more-link/daygrid.ts` | Month, `height: 900`, `dayMaxEvents: 2`, 12 events on one day. Switch to `true`. The row's height hasn't changed (asserted, as the test's premise). More than two events show, none past the row's bottom, and the link is in its cell. | Pass `mainHeightRef` to a cell only when the row is liquid: no report follows the switch, the row has no ceiling, and 8 events overflow it. |
| B4 | 18, the root's height | `date-click/daygrid.ts` | Month, `dayMaxEvents: true`, a first row with more events than fit. A click in the last row reports that day. | Report the event budget through `heightRef` in place of the root's height. |
| B5 | 23 | premium `more-link/timeline.ts` | `eventMaxStack: 1`, three overlapping events in resource a. The link's bottom is inside a's row and above b's. Then the link grows (`moreLinkContent` with a CSS variable for its height): the row grows to hold it. | Report a lane's height once only; or leave links out of the content height. |
| B6 | 26, DayGrid | `event-render/print.ts` | `dayGridWeek`, events 40px tall by a CSS variable, stacked three deep. `_beforeprint`, `_afterprint`, set the variable to 15px, `_beforeprint`. The second print's row is shorter than the first, and stacked events have no gaps between them. | Remove the effect that replaces the print map on leaving print. By reading `RefMap`, unmounting empties the map anyway, so this may pass. If it does, that is reported and the effect stays. |
| B7 | 21, as drawn | `event-render/timegrid.ts` | Three overlapping events and one alone. With `slotEventOverlap` on: z-index rises with the level, and only events with an overlapping event in a deeper column have the 20px inline-end margin. Off: no margin, no overlap. The same in RTL, mirrored. | Give every event the margin; or z-index from DOM order. |
| B8 | 17 | `event-render/daygrid.ts` | Month, `showNonCurrentDates: false` (disabled cells), one day's header made taller with `dayCellTopContent`, a three-day event crossing it. Its top is below the tallest header, single-day events beside it line up with it, and with `dayMaxEvents: true` nothing passes the row's bottom. | Count disabled cells in `computeFgDims`; or drop the per-cell offset. |

### What needs a browser, and what stays unpinned

- **Node is enough** for everything the kernel and the adapters decide: U1 to U9.
- **A browser is needed** wherever the constraint is about measuring: 14 (a wrapper reports again at
  its new width), 16 and 18 (refs and scheduling in the component), 23 (the height going up to the
  row), 26 for DayGrid, and 21 as drawn. After step 3, 17's arithmetic gets a Node test too.
- **Not pinned, and said so:** that a row reports its root's height *before* its placement is
  complete (the second half of 18). Every test here looks at a settled calendar, where reporting
  late gives the same result. Step 3 leaves those lines alone (`DayGridRow.tsx:160–166`).
- B2 asserts how many invisible wrappers are mounted. That is the constraint itself, but it is a
  test of DOM that no user sees. See the questions for Adam.

## Step 1. TimeGrid's adapter

### The shape after

`buildTimeGridSegPlacements` keeps its signature and its result, with one field's type changed:

```ts
export interface TimeGridSegPlacement {
  seg: TimeGridEventSeg
  segVertical: TimeGridSegVertical
  levelCoord: number
  thickness: number
  stackDepth: number // the level
  stackForward: boolean // was a count, only ever read as yes or no
}
```

It calls `buildSegLevels` and `groupLaterallyIntersecting` itself, and one function does the rest:

```ts
/**
 * Turns levels into columns, in DOM order (start, then event order).
 *
 * Events connected by overlaps, directly or through others, share equal-width
 * columns: as many as their deepest level needs. Each event then widens through
 * the deeper columns until the first one holding an event it overlaps.
 */
function positionTimeGridSegs(
  levels: readonly (readonly TimeGridSourceSeg[])[],
  segVerticalBySeg: ReadonlyMap<TimeGridEventSeg, TimeGridSegVertical>,
): TimeGridSegPlacement[] {
  const entries: { sourceSeg: TimeGridSourceSeg, start: number, level: number }[] = []

  for (let level = 0; level < levels.length; level += 1) {
    for (const sourceSeg of levels[level]) {
      entries.push({ sourceSeg, start: sourceSeg.start, level })
    }
  }
  entries.sort(compareByAxisOrder)

  const placements: TimeGridSegPlacement[] = []
  let groupStart = 0

  while (groupStart < entries.length) {
    // In start order, a connected group ends at the first event that starts at or after
    // every end before it.
    let groupEnd = groupStart
    let furthestEnd = -Infinity
    let levelCount = 0

    while (
      groupEnd < entries.length &&
      (groupEnd === groupStart || entries[groupEnd].start < furthestEnd)
    ) {
      furthestEnd = Math.max(furthestEnd, entries[groupEnd].sourceSeg.end)
      levelCount = Math.max(levelCount, entries[groupEnd].level + 1)
      groupEnd += 1
    }

    for (let i = groupStart; i < groupEnd; i += 1) {
      const { sourceSeg, level } = entries[i]
      let farLevel = level + 1

      while (
        farLevel < levelCount &&
        !findIntersections(levels[farLevel], sourceSeg).length
      ) {
        farLevel += 1
      }

      placements.push({
        seg: sourceSeg,
        segVertical: segVerticalBySeg.get(sourceSeg)!,
        levelCoord: level / levelCount,
        thickness: (farLevel - level) / levelCount,
        stackDepth: level,
        stackForward: farLevel < levelCount,
      })
    }

    groupStart = groupEnd
  }

  return placements
}
```

This is the code that was compared.

### What is deleted

`layoutTimeGridColumnByMaxLevel`, `positionTimeGridPlacements`, `findPlacementRoot`,
`unionPlacementKeys`, the `TimeGridLayoutOptions`, `TimeGridPlacement` and `TimeGridColumnLayout`
interfaces, the `collidersByKey` map and the two depth passes. `TimeGridCol.tsx` doesn't change: it
already reads `stackForward` as a condition. `TimeGridSegPlacement` isn't exported from the package.

### The comparison

The old adapter stays beside the new one, under another name, until this has run. Both are called
through `buildTimeGridSegPlacements`.

- **Generated:** 20,000 columns of 1 to 24 events. Times are free or snapped to 15, 30 or 60
  minutes, so shared edges and equal starts are common. A third of the columns stretch short events
  to a minimum height. 3 percent of events have no vertical. Event order has nothing to do with
  start. `eventOrderStrict` is false, true or not given. `eventMaxStack` is 0, 1, 2, 3, 5, Infinity
  or not given.
- **Compared, exactly:** the placements in order, and for each its event, `levelCoord`, `thickness`,
  `stackDepth`, `stackForward` as yes or no, and the identity of `segVertical` and `eventRange`. The
  hidden groups: key, start, end and members in order.
- **Also:** U7's named cases, and a count of how many placements had a forward depth over 1, so the
  yes-or-no claim is seen to have been exercised (41,164 in the run for this plan).

### Constraints

| # | How it's kept |
| --- | --- |
| 1 | Levels still come from `buildSegLevels`. The sweep uses `start < furthestEnd`, so events that share an edge don't join. Deeper colliders are found with the same `findIntersections`, on the same level arrays. |
| 3 | Not touched: order is decided in `buildSegLevels`. |
| 5 | Entries are sorted with `compareByAxisOrder`, as the result is today, and placed in that order. |
| 20 | The projection (`computeFgSegVerticals`), the missing-vertical rule and the hidden groups are not touched. |
| 21 | Group, column count, start and the stop at the first deeper collider are the same numbers. The division is the same expression, so the fractions are the same bits. |
| 27 | Stack print and mirrors don't go through this function, as today. |

## Step 2. More-link membership

### The shape after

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

### What is deleted

`RawHiddenGroup`, `addHiddenSliceToGroups`, `finalizeHiddenGroups`, and all grouping work in
placements where a link takes no level (numeric `dayMaxEvents`, unlimited rows, Timeline, print, and
auto without slicing).

### What is not changed

Each newly covered stretch is still found one at a time, pushed in reverse and reserved on its own.
The study's unsafe case stays safe: with `[1,2)` and `[3,4)` covered, hiding `[0,5)` fires
`[0,1)`, `[2,3)` and `[4,5)` separately, in order. `mergeAdjacentSlices` and the key rule are the
same code. DayGrid's per-day popover never used the groups and still doesn't.

### The comparison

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
- **Also:** the count of sorts and the time for 1,001 and 5,001 identical spans, before and after.

### Constraints

| # | How it's kept |
| --- | --- |
| 8 | `subtractCoveredSpans` runs before the span is added, as now. The work stack, its order and `fireMoreLink` are untouched. Pinned by U2 and U3 first. |
| 9 | Groups are the same strict-overlap components, members in event order, same-source runs merged to their hull, key from the first. Touching groups stay apart (`slice.start < group.end`). |
| 11 | `findMoreLinkLevel` gets the same spans and the same levels. |
| 12 | The queue, the recompute and the order of enqueueing are untouched. Only the type of the coverage list changes. Pinned by U1 first. |
| 13, 28 | `hiddenSlices` and `renderSlices` are built by the same lines. |
| 23, 25 | Timeline and Timeline print call the same `groupLaterallyIntersecting`. |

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

/**
 * Places one row's events from what it has measured so far. Pure, and run on
 * every render: the three maps are updated in place as sizes arrive, so a
 * result can't be kept against them.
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
  headerHeights: ReadonlyMap<string, number>, // by cell key
  mainHeights: ReadonlyMap<string, number>, // by cell key
  sliceHeights: ReadonlyMap<string, number>, // by slice key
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
      headerHeightRefMap.current,
      mainHeightRefMap.current,
      measures.sliceHeightRefMap.current,
    )
    screenColumns = screenLayout.columns
    screenSliceCoords = screenLayout.sliceCoords
  }
```

and the cells read `screenColumns[col].mainOffset` and `.fgHeight`. This is the shape `TimelineFg`
already has: a pure adapter call over live maps, on every render.

### What is deleted, and what stays

From `DayGridRow.tsx`: `computeFgDims`, the mode routing, and the two per-column arrays. About 65
lines leave the component and about 115 arrive in the adapter, with the interface and comments.

Stays in the component, untouched: the three `RefMap`s and what schedules from each; the print map
and its replacement; `levelCapacityRef` and `updateAutoPlacementRatchets` (which calls
`computeDayGridFgDims`); `useReportedSize` and `heightRef`; the sort memo and the print-plan memo,
with their separate dependencies; mirrors, widths and every element. Phase 1 of the phasing doc
holds the measuring half for FullGrid, and this keeps to that.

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
  9,083 with disabled cells.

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
- **Keys and mounting:** `getSliceKey` (a partial's end left out), `renderSlices` as the union of the
  frontier wholes and the final placement, invisible donors, the bottom anchor for a wrapper with no
  top.
- **Measuring:** `RefMap`, `useReportedSize`, `useAfterSize`, `MeasuredHeightHarness`,
  `DayGridCell`'s `useBodyHeights`, the capacity and its start at 8, the link probe in
  `DayGridRows`.
- **Whole files:** `seg-placement/print.ts`, `span-math.ts`, both print adapters, Timeline's adapter,
  `TimelineFg.tsx`, `TimeGridCol.tsx`.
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
   in this document. Record the DOM-snapshot baseline. Expected: all 17 pass as plain tests. One that
   fails without a mutation is a bug found, reported before any step that follows.
1. **TimeGrid's adapter.** Comparison first, then the old functions go. Expected DOM change: none.
2. **More-link membership.** Comparison first, timings recorded, then the old accumulator goes.
   Expected DOM change: none.
3. **`placeDayGridRow`.** Comparison first. Node tests for `computeDayGridFgDims` and for the mode
   routing through `placeDayGridRow`. Expected DOM change: none.

The steps don't depend on each other after step 0. Any of 1 to 3 can be dropped or reordered.

A comparison is a `*.unit.ts` file beside the others, run before the commit and not committed. Its
generator, what it compared and its counts go in this document's results. Its named cases stay as
permanent tests.

## Expected gains

| | Lines | min+gzip, standard | Speed |
| --- | --- | --- | --- |
| Step 0 | about 600 of tests | none | none |
| Step 1 | 148 fewer | about 335 B saved | none worth naming |
| Step 2 | 42 fewer | about 25 B saved | 42 ms to 0.4 ms for 1,001 stacked events in one lane; nothing at usual sizes |
| Step 3 | about 50 more | about level | none |

The byte figures are each file minified and gzipped alone, before and after, so the bundle will
differ. Against 94,563 B, this phase is about a third of a percent. Scheduler: no change expected.

## Success

- No DOM-snapshot fixture changes, in either runtime, in any step.
- Every existing test passes unchanged. `stackForward`'s type is the one signature that changes.
- Each of the 17 new tests fails under its mutation, or the document says why not.
- Each comparison agrees on every case, with its counts written down.
- No render-hook count higher.
- min+gzip not larger than before step 0 (standard 94,563 B, scheduler 35,626 B).

## Risks

- **A stale placement in step 3.** The one way to break a row is to keep a result across renders.
  The function has no state and the call has no memo. B1 and the existing height-change test fail if
  one is added.
- **Zero-height events in TimeGrid.** Old and new differ there, and the old result is the faulty one.
  If such events can reach the adapter, step 1 changes what they look like. See below.
- **Equal hidden slices.** If a hidden list ever held two slices of one event with the same span,
  the new grouping would order them differently. Constraint 28 says it can't, and the comparison
  would show it.
- **Browser tests that depend on pixels.** B1 to B3 and B5 depend on text width and row height. Each
  asserts its own premise first (the text did wrap, the row didn't resize), so a theme change fails
  them clearly.
- **Mutations left in the tree.** Step 0 edits source to try each one. Each is undone before the next,
  and the commit is made from a clean tree.
- **The React runtime.** Strict Mode replays refs and effects. Nothing here touches a ref or an
  effect, and both runtimes run for every step.

## Questions for the reviewer

1. Is there an input with positive spans where the sweep in step 1 and the union-find differ? Equal
   starts, shared edges and rejected bridges were tried.
2. Does anything read a link group's members, count or order between a hide and the end of
   placement or pruning? The comparison says no; a reading of `kernel.ts:481–735` should agree.
3. Are the mutations the damage a tidy-up would really do? Which are missing?
4. Is the second half of constraint 18 (the root's height reported before placement is complete)
   testable in a settled calendar after all?
5. `placeDayGridRow` takes 11 arguments in a row, like the builders beside it (7 and 8). Is one
   object for the three maps better?
6. Is step 3 worth doing before FullGrid, given that it saves no lines?
7. Should `stackForward` get a name that says what it is, or keep its name so step 0's tests stay
   untouched through step 1?

## Questions for Adam

1. **Dropping step 4** (the list view): agreed?
2. **Can a TimeGrid event have zero height?** The one route seen is the first paint, before the slat
   height is measured, when `eventMinHeight` is held back. If it can, that is a bug today (an event
   can be drawn over another), and worth its own ticket, not something step 1 should copy.
3. **U2 pins a result that may look wrong.** With two rows and a link row, A `[1,2)`, B `[1,3)`,
   C `[1,3)`, D `[1,3)`: on day 2, C shows and B, which comes before it, is hidden. That is what
   7.1.5 does, and the test keeps it. Say if it should be a ticket.
4. **B2 pins how many hidden wrappers a row keeps mounted.** It is the capacity rule itself, but no
   user sees it. Keep the test, or leave that rule to the code comment?
5. **A zero-height event wrapper removes a row's capacity limit for good.** Harmless as far as I can
   tell. Leave it?
