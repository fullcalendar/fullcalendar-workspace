# ResourceTimeline's rows: a flat row list with group-column spans (2026-12-23)

Status: proposal, for review. Nothing here is built yet.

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

### 1. The tree: sorted once, with no display flags

`resource-hierarchy.ts` keeps `ResourceNode` and `GroupNode`, without `pooledHeight`, and
`buildResourceHierarchy(store, orderSpecs, groupSpecs)` loses `groupRowDepth`.

It sorts once: make a node per resource, sort the whole list with `resourceOrder` (`Array.sort`, which
is stable), then link children to parents and top-level resources into groups by pushing, in that
order. Every sibling list is then a subsequence of one sorted list, which is what the insertion
gives today, including ties (store order). `insertResourceNodeInSiblings` goes. Finding or creating a
group (`ensureGroupNodes`) stays as it is: it scans the groups at one level, which are few, and its
equality rules (`flexibleCompare` when ordered, `===` when not) must not change.

### 2. The rows: `resource-timeline/rows.ts`

Replaces `row-layout.ts` and `row-positioning.ts`.

```ts
// a row of the body: a resource's, or a resource group's header row
export interface Row {
  entity: Resource | Group
  key: string // createEntityId(entity)
  resourceFields?: any // a resource row's
  depth: number // rows it's nested under: the indent and aria-level
  index: number // among all rows, collapsed ones too: the aria row
  isExpanded: boolean
  hasChildren: boolean
}

// a group column's cell, beside the rows of its group
export interface GroupCell {
  group: Group
  key: string
  start: number // its first row, in `rows`
  end: number // after its last
}

export interface RowModel {
  rows: Row[] // shown rows, in visual order
  groupCols: GroupCell[][] // by group column, each in row order
  indexByKey: Map<string, number> // a row's index, or a group cell's first row's
  totalCnt: number // all rows, collapsed ones too
  hasNesting: boolean
}

export function buildRows(
  hierarchy: (GroupNode | ResourceNode)[],
  groupColCnt: number, // a group this many levels deep, or deeper, is a row
  expansions: ResourceEntityExpansions,
  expansionDefault: boolean,
  keepCollapsed?: boolean, // print shows every row
): RowModel
```

One walk, with one branch per node kind only where they differ: a column group adds a cell and no
row; a row (group or resource) adds a row, and descends if expanded. `hasNesting` (today a second walk
in the view, reading `pooledHeight`) falls out of the same walk. A cell's aria row span is
`(rows[end]?.index ?? totalCnt) - rows[start].index`.

The view calls `buildRows` once, with `keepCollapsed: props.forPrint`, and passes the model to
whichever layout is mounted, in place of `resourceHierarchy` and `hasNesting`.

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
3. If `minTotal` is more than the total, the difference is shared equally among all resource rows.
4. `tops[i]` is a running sum, with a border between rows.

These are today's rules (`computeTightHeights`, `expandHeights`, `computeTopsStartingAt`), without
the tree: in the flat order there is exactly one border between any two adjacent rows, which is what
the recursion adds up to.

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
  end, the anchor applied). No change to its rules.
- **`BodySection`, `aria.tsx`:** `visibleIndex` is the position's `index`; `rowIndex` is `row.index`;
  `rowDepth` and `indent` come from `row.depth`. A group cell is the column's last when
  `cell.end === rows.length` (the first "smaller thing" above).
- **`ResourceTimelineLayoutPrint`, `ResourcePrintRow`:** the same `rows`; `buildTableGroupColCells`
  reads `start` and `end`. Printed DOM is unchanged.
- **`processColOptions`:** no `groupRowDepth` in its result.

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
1. **The tree sorts once** (B3). Before the old insertion is deleted, both versions run on random
   stores (parents, groups, ordered and not, ties, mixed field types) and must agree. Unit tests for
   order, ties and groups. Timings recorded.
2. **`rows.ts`,** with unit tests in Node: collapsed and kept-collapsed rows, row groups, nested group
   columns, `index` and `depth`, each height rule, B1's two cases, `findRowAt`. Before the old
   functions are deleted, both versions run on random trees and heights: rows must agree exactly, and a
   group cell must agree wherever today's isn't stale.
3. **Callers switch;** `row-layout.ts` and `row-positioning.ts` go, and `pooledHeight` and
   `groupRowDepth` with them. The `it.fails` specs become `it`. Expected DOM changes: the fixed cells'
   heights and borders, nothing else.
4. **`buildRows` moves to the view,** called once. Kept only if size is neutral or better.

Success: B1, B2, B3 fixed; no other DOM change; no render-hook count higher; min+gzip not larger
than before step 0 (today: scheduler 35,997 B, standard 94,563 B); fewer lines.

## Risks

- **`Array.sort` with an inconsistent `resourceOrder` function.** Today's scan gives some order for any
  comparator; a sort can give a different one when the comparator isn't a consistent ordering. The
  result is the same for every consistent comparator. Stable sort is ES2019; the build targets es2020.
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
