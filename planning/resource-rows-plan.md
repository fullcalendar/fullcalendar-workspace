# ResourceTimeline's rows: a flat row list with group-column spans (2026-12-23)

Status: built, in three steps. The proposal was reviewed once
([resource-rows-review-1.md](resource-rows-review-1.md)), steps 1 and 2 once
([resource-rows-review-2.md](resource-rows-review-2.md)), and the finished change once
([resource-rows-review-3.md](resource-rows-review-3.md)). What each review changed, and the results, are
at the end. Everything above "What the review changed" is the plan as it was built, in the present
tense of before the change: "today" there means 7.1.5.

Scope: how ResourceTimeline turns resources into rows, and how it sizes and positions them. That is
`resource/resource-hierarchy.ts`, `resource-timeline/row-layout.ts`,
`resource-timeline/row-positioning.ts`, and what reads them. All paths below are under
`premium/packages/preact-scheduler/src/`.

## Summary

Today the rows are a tree of "layout" nodes, and three recursive functions walk it to get each node's
height and top, into `Map`s keyed by an id string. A group column's cell (`resourceColumns` with
`group: true`) is one of those nodes, with its own stored height, next to the rows it spans.

The proposal: **rows are a flat array, in visual order, and they are the only things that have a
height. A group column's cell is a span over a run of rows, `[start, end)`, and its top and height
are read from its rows.** Heights and tops become two number arrays, indexed by row.

That removes the tree of layouts, the three-state `pooledHeight` flag, the id-keyed geometry maps and
the recursion. It also fixes two bugs that the current shape allows, because a group cell can no
longer disagree with its rows.

This part of the code is unchanged since 7.1.5. The refactor so far rewrote its callers (the layout
class became hooks) and left it alone: `row-positioning.ts` is `headless-grid`'s file moved, plus two
commas; `resource-hierarchy.ts` gained 3 lines; `virtual/virtualizer.ts` is identical.

## Bugs found

Measured 2026-12-23. "7.1.5" means the published `fullcalendar@7.1.5` and
`fullcalendar-scheduler@7.1.5` global bundles in Chromium. "Branch" is `ed3916c14`.

### B1. Stretched rows leave their group cells short

When resource rows are stretched, the group-column cells beside them keep their unstretched height.
Rows are stretched in two cases:

- `expandRows: true`, with a view taller than its rows;
- a group cell whose own content is taller than its rows (the rows grow to fit it), when there is a
  second group column inside it.

Four resources, `resourceColumns: [{ field: 'building', group: true }, { field: 'floor', group: true },
{ field: 'title' }]`, `height: 600`, `expandRows: true`, no theme. Same numbers on 7.1.5 and the branch:

| Cell | Its rows span | Its own height |
|---|---|---|
| Building A (rooms 1 to 3) | 438 px | 57 px |
| Floor 1 of A (rooms 1, 2) | 292 px | 38 px |
| Floor 2 of A (room 3) | 146 px | 19 px |

The cell's bottom border is drawn where the cell ends, in the middle of its rows. See
`resource-rows/b1-expand-rows-before.png` (branch, Classic theme).

Cause: `expandHeights` (`row-positioning.ts:104`) grows only resource rows. A group cell's entry in the
height map is written before the rows under it grow, and never again.

### B2. In those layouts, a click lands on the wrong resource, or on none

Same calendar, a click in the middle of each room's lane, `dateClick`'s `info.resource`:

| Clicked | 7.1.5 | Branch | Without group columns |
|---|---|---|---|
| Room 1 | Room 4 | Room 4 | Room 1 |
| Room 2 | Room 4 | Room 4 | Room 2 |
| Room 3 | Room 4 | Room 4 | Room 3 |
| Room 4 | nothing | nothing | Room 4 |

(With the Classic theme's taller rows, Room 1 is right and the rest are wrong.) Selecting, dropping
and resizing use the same lookup, so they pick the wrong resource too.

Cause: `findEntityByCoord` (`row-positioning.ts:155`) skips a group cell when the coordinate is below
the cell's stored bottom. That bottom is B1's stale one, so it skips the whole group and returns the
first row of the next group, or nothing. The scroll position's anchor
(`useResourceTimelineScroll.ts:303`) uses the same function.

### B3. Building the resource tree is quadratic

`buildResourceHierarchy` inserts each resource into its sorted siblings by scanning them from the
start and splicing (`insertResourceNodeInSiblings`, `resource-hierarchy.ts:179`). Node, best of 3,
default `resourceOrder`:

| Resources | Ungrouped | Two group columns, 50 groups |
|---|---|---|
| 1,000 | 55 ms | 2 ms |
| 10,000 | 1,878 ms | 63 ms |
| 50,000 | 86,841 ms | 13,513 ms |

It runs again whenever the resource store changes: one `addResource`, and with
`filterResourcesWithEvents`, every event change and every navigation (`filterResourceStore` returns a
new store). The resource day grid and time grid views pay it too, through `flattenResources`.

For comparison, everything that runs per render is cheap at 10,000 rows: layouts 1.9 ms, heights
1.1 ms, tops 1.1 ms, the row virtualizer 0.6 ms. So render speed is not a reason for this work.

### Smaller things, seen while reading, not reproduced

- **A group column's last mounted cell is treated as the column's last.** `BodySection.tsx:65` compares
  against the virtualized cells, not all of them, so that cell gets no bottom border and is 1 px
  short. It's normally the overscan cell, below the viewport. Rows already compare against the full
  count (`BodySection.tsx:106`).
- **The row-height estimate samples group cells.** `handleSpreadsheetCellHeightChange`
  (`useResourceTimelineScroll.ts:172`) records every newly measured spreadsheet cell as a "row", group
  column cells included, whose height isn't a row's.
- **A resource whose `parentId` matches no resource is never shown** (`resource-hierarchy.ts:88`).
  Maybe intended. Not changed here; a question for Adam.

## What's there

```
resource store
  └─ buildResourceHierarchy(store, orderSpecs, groupSpecs, groupRowDepth)      resource-hierarchy.ts
       GenericNode[]: ResourceNode | GroupNode { pooledHeight }
  └─ buildResourceLayouts(hierarchy, hasNesting, expansions, default, keepCollapsed)   row-layout.ts
       layouts: GenericLayout[]            the tree again, with presentation fields
       flatRowLayouts: RowLayout[]         its rows, flattened
       flatGroupColLayouts: GroupCellLayout[][]   its group cells, by column
  └─ computeHeights(layouts, getKey, getHeight, minHeight)  → Map<key, height>     row-positioning.ts
  └─ computeTopsFromHeights(layouts, getKey, heights, top)  → Map<key, top>
  └─ findEntityByCoord(layouts, tops, heights, y)           → [entity, top, height]
  └─ Virtualizer × (1 for rows + 1 per group column), each asking getTop(key), getHeight(key)
```

What makes it hard to work with:

1. **Whether a group is a row or a column is decided in the data tree.** `buildResourceHierarchy` takes
   `groupRowDepth` and stamps `pooledHeight` on each group node. The file's own TODO says to stop.
2. **`pooledHeight` has three meanings.** `undefined` is a resource row, `false` a group row, `true` a
   group column cell. "Can this stretch?" is written `pooledHeight === undefined`
   (`row-positioning.ts:90`, `:113`).
3. **The same tree is built twice**, as `GenericNode`s and then as `GenericLayout`s, and then flattened
   twice more. `GenericLayout` is declared in two files.
4. **`buildResourceLayouts` has three near-identical branches** (resource row, group cell, group row),
   each tracking `rowIndex`, `visibleIndex`, `depth`, `rowDepth` and `indent`. `indent` is always
   `rowDepth + (hasNesting ? 1 : 0)`, and `depth` is only the group column's index.
5. **Geometry is keyed by strings.** Every lookup builds or reads an entity id, and a group cell's
   height is a separate entry that has to be kept in step with its rows (B1, B2).
6. **The model is more general than the options.** `processColOptions` (`col-options.ts`) yields either
   group columns (every group is a column, `groupRowDepth` 0) or one row group from
   `resourceGroupField` (`groupRowDepth` 1). Never both. The tree code supports any mix.

## The proposed shape

### 1. The tree: each list of siblings sorted once, with no display flags

`resource-hierarchy.ts` keeps `ResourceNode` and `GroupNode`, without `pooledHeight`, and
`buildResourceHierarchy(store, orderSpecs, groupSpecs)` loses `groupRowDepth`.

It links in store order, as today, and sorts afterwards: make a node per resource; push each child
onto its parent, and each top-level resource onto its group (found or made as today), in store order;
then sort each list of sibling resources once with `resourceOrder` (`Array.sort`, which is stable).
`insertResourceNodeInSiblings` goes. Finding or creating a group (`ensureGroupNodes`) stays as it is:
it scans the groups at one level, which are few, and a group's place, value and id come from its first
member in store order, which must not change. Lists of groups are never sorted.

A sort of the whole store before grouping (the first draft) would change which member a group is made
from, so it's out.

**What stays the same, and what can't.** For a `resourceOrder` that is a consistent ordering of the
siblings it compares, the result is identical to today's, ties included (store order). When it isn't
one, today's order is already an accident of store order, and a sort gives a different accident. That
happens with the built-in comparison (`flexibleCompare`) when one field mixes numbers with strings
(`2`, `10`, `"11"`), or has a missing value beside a `0` or `''` and other values (`null`, `0`, `1`:
null ties with 0, 0 is before 1, and 1 is before null), and with a custom function that isn't
consistent. The default order (`id`, then `title`) compares strings only, so it's unaffected. Keeping
the old insertion for those cases would keep the quadratic path for every custom order, so it isn't
kept. This is a behaviour change, called out in the changelog.

### 2. The rows: `resource-timeline/rows.ts`

Replaces `row-layout.ts` and `row-positioning.ts`.

```ts
interface RowBase {
  key: string // createEntityId(entity)
  depth: number // rows it's nested under: the indent and aria-level
  index: number // among all rows, collapsed ones too: the aria row
  isExpanded: boolean
  hasChildren: boolean // collapsed ones too
}

export interface ResourceRow extends RowBase {
  entity: Resource
  resourceFields: any
}

// a resource group's header row
export interface GroupRow extends RowBase {
  entity: Group
  resourceFields?: undefined // so `row.resourceFields` tells the two apart
}

export type Row = ResourceRow | GroupRow

// a group column's cell, beside the rows of its group
export interface GroupCell {
  group: Group
  key: string
  start: number // its first row, in `rows`
  end: number // after its last
  index: number // its first row's `index`
  rowSpan: number // among all rows, collapsed ones too: the aria row span
}

export interface RowModel {
  rows: Row[] // shown rows, in visual order
  groupCols: GroupCell[][] // by group column, each in row order. none when there are no rows
  indexByKey: Map<string, number> // a shown row's place in `rows`, or a group cell's first row's
  totalCnt: number // all rows, collapsed ones too
  hasNesting: boolean // some row has rows under it, shown or not
}

export function buildRows(
  hierarchy: (GroupNode | ResourceNode)[],
  groupColCnt: number, // groups this many levels deep are columns. deeper ones are rows
  expansions: ResourceEntityExpansions,
  expansionDefault: boolean,
  keepCollapsed?: boolean, // print shows every row
): RowModel
```

One walk, with one branch per node kind only where they differ: a column group adds a cell and no
row; a row (group or resource) adds a row. **The walk visits every node, shown or not,** carrying a
"shown" flag: a row under a collapsed one still counts in `index`, `totalCnt`, `rowSpan` and
`hasNesting`, and is only left out of `rows` and `indexByKey`. `hasNesting` (today a second walk in
the view, reading `pooledHeight`) falls out of the same walk.

The view calls `buildRows` once, with `keepCollapsed: props.forPrint`, and passes the model to
whichever layout is mounted, in place of `resourceHierarchy`, `resourceEntityExpansions` and
`hasNesting`. The view still scans the whole tree for per-resource business hours, collapsed rows
included.

### 3. Heights and tops: two arrays

```ts
export function computeRowGeometry(
  model: RowModel,
  getHeight: (key: string) => number, // measured or estimated own height
  minTotal: number | undefined, // expandRows
  top: number, // the scroll slack
): [heights: number[], tops: number[], total: number]
```

1. `heights[i]` is the row's own height.
2. Group columns, innermost first: where a cell's own height is more than its rows have, with their
   borders, the difference is shared equally among its resource rows.
3. If `minTotal` is more than the total, the difference is shared equally among all resource rows, and
   the total is `minTotal` itself, not a sum. With no resource row to grow (no rows, or only collapsed
   group rows), nothing grows and the total is still `minTotal`, as today.
4. `tops[i]` is a running sum, with a border between rows.

These are today's rules (`computeTightHeights`, `expandHeights`, `computeTopsStartingAt`), without
the tree: in the flat order there is exactly one border between any two adjacent rows, which is what
the recursion adds up to.

**The total stays exact.** A shared difference is a fraction (50 px over 3 rows), and adding the rows
back up can give 125.00000000000001 for 125, which would turn on the body's scrollbar at an exact fit
(`totalBodyHeight > timeClientHeight`). So the total isn't the rows' sum. A second array holds what
each row counts for in the total: its own height, until a cell grows its rows, and then that cell's
measured height stands in for all of its rows (at its first row, with zeros for the rest). Those are
sums of measured values only, as today's totals are. Rows' own tops are a running sum of fractions, as
today.

A coordinate on the border under a row belongs to the next row, as today. The comparison allows a
millionth of a pixel, so a row whose bottom is a rounding error past a whole pixel doesn't take the
border's coordinate.

A group cell has no stored geometry. Its top is `tops[start]` and its height is
`tops[end - 1] + heights[end - 1] - tops[start]`. That is the fix for B1.

```ts
// the row at a y coordinate: the first whose bottom is below it
export function findRowAt(heights: number[], tops: number[], y: number): number // -1 if none
```

That is the fix for B2: there is no group cell to skip.

### 4. Callers

- **`ResourceTimelineLayoutNormal`:** the geometry ref holds `rowModel`, `heights`, `tops` in place of
  `bodyLayouts`, `bodyHeights`, `bodyTops`. The row virtualizer's getters read `tops[index]` and
  `heights[index]`; a group column's read its cell's span. `queryHit` uses `findRowAt`.
- **`useResourceTimelineScroll`:** three lookups change from `map.get(key)` to
  `indexByKey.get(key)` and an array read (the slack on a height change, the anchor recorded at scroll
  end, the anchor applied). No change to its rules: a group cell's key still resolves to its first
  row's top, so the slack treats cells as it does today.
- **`BodySection`:** borders compare the position's `index` with `rows.length`; ids and aria rows use
  `row.index`; the indent is `row.depth`, plus one in a tree. A group cell is the column's last when
  `cell.end === rows.length` (the first "smaller thing" above).
- **`aria.tsx`:** a group cell's proxy row is `rows[cell.start]`, mounted or not. Proxy rows are keyed
  and sorted by `row.index`.
- **`ResourceTimelineLayoutPrint`, `ResourcePrintRow`:** the same `rows`; a cell is printed in its first
  row if that row made the cut, spanning `min(end, printed rows) - start`. The row gets its indent as a
  prop. Printed DOM is unchanged.
- **`processColOptions`:** no `groupRowDepth` in its result.
- **A group column's virtualizer** starts with the row virtualizer's viewport and scroll, so a column
  that appears later (resources loaded late, or a column added) doesn't wait for a resize to render.

## What stays

- `Virtualizer` and `virtualizer-lists.ts`: untouched. Slots and time headers use them too.
- `useResourceTimelineScroll`'s rules: the row-height estimate, the scroll slack, the entity anchor,
  the two measured-height `RefMap`s. Rewritten in October and covered by the browser suites.
- The two-pane DOM, the lanes and the cells. A row is as tall as the taller of its spreadsheet cell and
  its lane, in two scrollers, so its height has to be computed in JS on screen.
- Print's `<table>`, where the browser sizes the spanning cells.
- Row groups and column groups can't be mixed, as today. `buildRows` handles either.

## Alternatives considered

- **Patch only.** Update the group cells' heights at the end of `expandHeights`, and replace the
  insertion with a sort. About 15 lines, fixes B1 to B3, and leaves everything in "What makes it hard".
  This is the fallback if the rewrite doesn't come out smaller.
- **Let the browser size it** (a CSS grid, or a table as print does). Not with virtualization: rows not
  mounted have no size, and the two panes scroll separately.
- **Keep the tree, tidy the flag.** A `kind` field in place of `pooledHeight`. Fixes point 2 only.
- **Incremental heights** (a prefix-sum tree updated per measurement). Not worth it: a full pass is
  about 1 ms at 10,000 rows.

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes, the React packages'
tests, the DOM snapshots against the step before, and min+gzip size.

0. **Specs for the bugs,** as `it.fails`: a group cell is as tall as its rows, and a click reports the
   clicked resource, under `expandRows` and under a tall outer group cell. Record the DOM-snapshot
   baseline. Add two snapshot fixtures: nested group columns, and group columns with `expandRows`.
1. **The tree sorts each list of siblings once** (B3). Before the old insertion is deleted, both versions
   run on random stores (parents, groups, ordered and not, ties) and must give the same tree: order,
   group values and group ids. Unit tests for order, ties, groups found in store order, and the
   inconsistent orders that are allowed to differ. Timings recorded.
2. **`rows.ts`,** with unit tests in Node: collapsed and kept-collapsed rows, row groups, nested group
   columns, `index` and `depth`, each height rule, B1's two cases, `findRowAt`. Before the old
   functions are deleted, both versions run on random trees and heights: rows must agree exactly, and a
   group cell must agree wherever today's isn't stale.
3. **Callers switch;** `row-layout.ts` and `row-positioning.ts` go, and `pooledHeight` and
   `groupRowDepth` with them. The `it.fails` specs become `it`. Expected DOM changes: the fixed cells'
   heights and borders, nothing else.
   `buildRows` is called once, in the view (the first draft made this its own step).

Success: B1, B2, B3 fixed; no other DOM change; no render-hook count higher; min+gzip not larger
than before step 0 (today: scheduler 35,997 B, standard 94,563 B); fewer lines.

## Risks

- **`Array.sort` with an order that isn't consistent.** See "What stays the same, and what can't" above.
  Stable sort is ES2019; the build targets es2020.
- **The scroll anchor and slack** read geometry from inside size callbacks, mid-commit. The geometry ref
  is still written during render, before any of them run.
- **Fractional heights.** Sharing a difference equally gives fractions, as today. Unchanged.
- **Memoization.** `Row` objects are rebuilt when expansions change, as layouts are today. Cells receive
  the same primitive props, so render-hook counts shouldn't move. Checked by the count scenarios.

## Questions for the reviewer

1. Is the flat list with spans the right model, or does something need the tree after step 3?
2. Do steps 2 and 3 of "Heights and tops" reproduce today's results in every case that isn't B1? Look
   for a tree shape where the recursion and the flat pass differ.
3. Is sorting once equivalent to the insertion, ties included, for nested resources and for groups?
4. Is anything else wrong in this code that should be fixed in the same pass, or explicitly left out?
5. Is `buildRows` in the view (step 4) worth it, or should each layout keep calling it?

## What the review changed

The review is in [resource-rows-review-1.md](resource-rows-review-1.md). It agreed with the flat rows
and the spans, and confirmed B1, B2 and B3 from the code.

Taken:

- **No sort before grouping** (its finding 1). Groups are found in store order, then each list of
  sibling resources is sorted.
- **A sort can't match the insertion for an inconsistent order** (2). Decided: identical for consistent
  orders, different where today's order is already an accident. Its failing inputs are unit tests.
- **The walk visits collapsed rows** (3).
- **Heights:** no division by zero, `minTotal` as a floor, an exact total (4).
- **Renderers:** a `ResourceRow | GroupRow` union, the owner of a group cell's aria row, print's span
  cut, the border constant's new home (5).
- **Late group columns** start from the row virtualizer's viewport (6). This turned out to be a fourth
  bug, B4 in the results: see "What the third review changed".
- **The extra tests it lists,** where they are about this change.

Not taken:

- **A check that an anchor's key is a row's, not a group cell's** (6). An anchor is only ever recorded
  from a row. The one way to get a cell's key there is to scroll to a group's header row and then turn
  that group into a column; the anchor then lands on the group's first row, which is fine.
- **A guard for `Math.min(undefined, target)`** in the first render's forced scroll (6). It's there
  today, the virtualizer has no viewport yet in that render, and it isn't part of this change.

Left for later, as it asked (7), recorded in `follow-ups.md`: the scroll slack and the row-height
estimate both count group cells; two groups can get the same key (a missing value and `null`, or a
resource id equal to a group's key); a resource whose parent doesn't exist is never shown.

## What the second review changed

The second review is in [resource-rows-review-2.md](resource-rows-review-2.md). It read steps 1 and 2
before the callers switched, and found no blocker.

Taken:

- **A hit on an exact group boundary** (its finding 1). A stretched row can end at 106.00000000000001,
  and a click at 106 then got that row, not the next. `findRowAt` allows a millionth of a pixel.
- **An exact total for any fraction** (2). The first version added a cell's difference to its first row,
  which gave 165.00000000000003 for 165 with 16.02 px rows. Now the cell's measured height replaces its
  rows in the sum.
- **Telling a resource row from a group row** (3): one predicate, `isResourceRow`, used by both layouts
  and the hit lookup, with a test on a header and its child.
- **The random comparison barely had siblings** (4): one list of siblings in 2,000 stores. The generator
  now gives unique ids and real parents, in shuffled store order (more than 3,000 lists), and there is
  an explicit test for children that sit before their parent in the store.
- **Tests that pinned one engine's sort** (5) now assert the comparison's cycle and the members only.
- **Its notes for step 3:** the tree's node types carried through, a late group column seeded from the
  row virtualizer itself, lookups that treat index 0 and a miss (-1) correctly, a group cell's aria row
  found by `rows[cell.start]`.

Not taken:

- **A recursion limit** (6). A chain of 12,000 nested resources overflows the stack in the new sort.
  Flattening already does on the same input, so no view worked there before.


## What the third review changed

The third review is in [resource-rows-review-3.md](resource-rows-review-3.md). It read the finished
change, found no blocker, and would keep the flat model.

Taken:

- **A scroll anchor on a group's header row, when that group becomes a column.** The anchor is a row's
  key and a distance from the row's bottom. A group's key now leads to its first row, so the header's
  distance was applied to a room's row, and the scroll landed above the group (75 px in the test). The
  distance is now dropped unless the key is the row's own, and the scroll goes to the group's first
  row. 7.1.5 measured from the bottom of the group's whole span instead, which was no more meaningful.
- **The tests for late group columns never turned `virtualization` on,** so they passed without the
  code they were for. With it on, they fail without that code. That also showed the first review was
  right about a bug I had dismissed after testing it the same wrong way. It is B4 below.
- **A check of group cells' positions that checked nothing,** because the cells had no text to match
  on. Each rendered room must now have exactly one cell for its building beside it.
- **Lanes in the aria ownership test** (its nit).

The new tests were each run against the code with its fix taken out, and fail there.

Not taken:

- **Reusing subtotals in the height pass.** With 50,000 rows under three nested group columns, a pass
  reads 150,000 sizes where the tree read each once. A pass is still about a millisecond per 10,000
  rows, and it is the simplest correct loop.

## Results

Measured after step 3, against the commit before step 0.

- **B1 and B2:** fixed. The four specs written as `it.fails` in step 0 are plain `it`, and pass in both
  runtimes. A group cell is as tall as its rows under `expandRows` and under a tall outer cell, and a
  click, a selection and a dropped event each report the resource under the pointer.
- **B3:** fixed. Building the tree for 10,000 ungrouped resources takes 12 ms (1,878 ms before), and
  for 50,000, 88 ms (86,841 ms before). With two group columns: 16 ms and 133 ms.
- **B4, found by the reviews:** with `virtualization`, group cells stayed blank when the resources came
  after the first render, or when a group column was added later, until the calendar's height changed.
  Measured on 7.1.5. Fixed: a new group column starts at the rows' viewport and scroll.
- **Also fixed:** with more rows than are rendered, the last rendered group cell had no border under it.
- **Same results as the old code,** run side by side before it was deleted:
  - The tree: 20,000 random stores, identical.
  - Rows, cells, counts and print cells: 20,000 random cases (344,039 shown rows, 81,915 collapsed),
    identical. Row heights and tops equal bit for bit. Totals exactly equal, fractions included. Group
    cells equal wherever the old cell wasn't stale.
- **DOM snapshots:** 187 fixtures, 2 changed, in each runtime. Both are the group-column fixtures added
  in step 0, and the only difference is the group cells' heights, which now match their rows.
- **Render-hook counts:** none higher, none lower.
- **Size, min+gzip:** scheduler 35,626 B, saved 371 B. Standard 94,563 B, unchanged.
- **Lines** in `preact-scheduler/src`: 463 added, 774 removed.
- **Suites,** run again after the third review's fix: standard 2,680 passed in Preact (13 skipped) and
  2,693 in React; scheduler 1,127 passed in Preact (14 skipped) and 1,140 in React (1 skipped); the
  React packages' own 56 and 3.

One behaviour changes on purpose: `resourceOrder` with an order that isn't consistent (numbers and
strings in one field, or a missing value beside `0` or `''`) can come out in a different order than
before. Both orders are accidents of the comparison. It is a CHANGE line in the changelog. Adam,
2026-12-23: fine.
