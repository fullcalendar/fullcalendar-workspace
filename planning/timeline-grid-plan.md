# The timelines' grid: the view defines it, the frames arrange it (2026-12-10)

## Consensus after review (supersedes the shape and steps below)

Neon's review (`timeline-grid-plan-review-neon.md`) disagreed with the `ResourceTimelineGrid` /
`GridCellOuter` / `headerRows` shape, and its evidence holds against the code:

- Six of the seven cell types (`SuperHeaderCell`, `HeaderCell`, `ResourceCell`, `ResourceGroupCell`,
  `ResourceGroupHeaderCell`, `GroupLane`) are already single components both layouts place. Positioning
  lives on the screen's row wrappers and measurement on inner wrappers, not on the cell element, so a
  generic outer-cell component only adds an instance per cell.
- Print includes collapsed rows (`print-row-layout.ts` recurses unconditionally); the screen's model
  filters them. One expansion-filtered model would change printed DOM.
- `splitProps` and `resourceFields` are rebuilt every render; a row model carrying them would defeat
  the cells' `memo` and raise render-hook counts.
- The screen needs the `GenericLayout` tree (`headless-grid`'s heights, tops, `pooledHeight`), so a
  flat-first model would round-trip tree → flat → tree and add unminifiable keys.

So the code is already most of the way to "the frames arrange shared cell definitions": the cells are
shared components. Moving their definitions into the view as render props would add bytes and memo
hazards without removing duplication; that belongs to the real table abstraction, if it's built.

**The steps, as agreed:**

1. **The resource lane, once.** `useResourceLane` (render props, event render props, date span props,
   the lane's render hooks, its slicer) and a plain `renderResourceLaneInner` helper (background, top
   content, an events slot, bottom content; print's `rel` and `fill crop` wrappers kept), used by
   `ResourceLane` and `ResourcePrintRow`. `ResourceLaneCell` and `ResourcePrintLaneCell` go. Both keep
   receiving `splitProps[resource.id]` spread flat; `ResourceLane` keeps its heights and its mount
   effect.
2. **One row walk, tree-first.** `buildResourceLayouts` stays the walker, with a flag to keep collapsed
   rows for print (print's DOM unchanged); its unused flat lists go; print's table rows (`rowSpan`s,
   clamped at `printMaxRows`) derive from it, and `print-row-layout.ts` goes. Kept only if size is
   neutral or better.
3. **Small cleanups:** a shared `getResourceFieldValue`, and the doubled `HeaderCells` JSX in the print
   layout as one value.

Plain Timeline is left as is. Not doing: `grid.ts`, `GridCellOuter`, `headerRows`, a pane split.

---

The original proposal follows, for the record.

A plan, for review. View-specific: everything stays inside premium's `timeline/` and
`resource-timeline/`, with no abstraction shared across views. Names are chosen to match the
eventual "table on crack" (rows, column groups, cells), so that a later shared abstraction can
replace the frames without changing the views.

## Goal

Today each timeline view renders one of two versions, a screen layout (`...LayoutNormal`) and a
print layout (`...LayoutPrint`), and each version decides both *what* the grid contains and *where*
it goes. The goal: the view (the shell) defines what the grid contains (its rows, column groups and
cells), once; each version becomes a frame that only arranges those definitions in its DOM shape
(screen: two panes, scrollers, syncers, virtualization; print: one table that repeats its header).

## What's duplicated today (ResourceTimeline)

1. **Two row models from the same hierarchy.** `row-layout.ts` (`buildResourceLayouts`: a tree of
   `GenericLayout`s, plus flat row and group-column lists, for the screen's heights, tops and
   virtualizers) and `print-row-layout.ts` (`buildPrintLayouts`, `buildPrintTableRows`: flat rows with
   group-column `rowSpan`s, for a table). Both walk `resourceHierarchy` with the expansions, both
   compute each row's indent, `hasChildren`, `isExpanded` and group-column membership.
2. **Two lane cells.** `ResourceLane` (screen) and `ResourcePrintRow`'s lane cell (print) each refine
   the lane's render props (`refineResourceLaneRenderProps`), build the event render props and date
   span props, slice the lane's props with their own `TimelineLaneSlicer`, put the `resourceLane*`
   hooks on the cell element (`ResourceLaneCell` vs `ResourcePrintLaneCell`), and render the same
   sequence: `TimelineBg`, `resourceLaneTopContent`, the events, `resourceLaneBottomContent`. Only the
   events differ (screen: `TimelineFg`, measured and virtualized; print: `TimelinePrintEventBand`s).
3. **Two spreadsheet rows.** `ResourceSubrow` (screen, in `BodySection`) and `ResourcePrintRow`'s
   cells both compute each column's value (`colSpec.field ? fields[field] : title || publicId`) and
   render `ResourceCell`s; group columns are `ResourceGroupCell`s with a `rowSpan` in print and
   positioned group cells in the screen's `BodySection`.
4. **The header.** Both versions render `SuperHeaderCell`, `HeaderCells` and a `TimelineHeaderRow` per
   slot-header level, with the same props apart from frame concerns (measurement refs, virtualized
   slices, sticky).

Plain Timeline has little of this: one lane, and its versions already share the leaf components with
the same props (`TimelineLayoutProps`). It gets the lane-content step only if that falls out of
ResourceTimeline's; otherwise it's left as is.

## The shape

```ts
// resource-timeline/grid.ts: what ResourceTimelineView defines, once
interface ResourceTimelineGrid {
  rows: ResourceTimelineRow[] // logical rows in display order (expansion applied)
  groupColSpans: GroupColSpan[][] // per group column: which rows each group cell spans
  colSpecs: ColSpec[]
  groupColCnt: number
  // header: the super header, the spreadsheet header cells, the time header levels
  headerRows: ...
}

type ResourceTimelineRow =
  | { kind: 'resource', key, resource, fields, indent, hasChildren, isExpanded, splitProps }
  | { kind: 'group', key, group, indent, hasChildren, isExpanded }
```

Cells are defined once each, as an outer definition and inner content:

- **Outer:** what goes on the cell's own element: class names, data attributes, and its render hooks
  (`resourceLane*`, `resourceCell*`...). A shared `GridCellOuter` component runs the render hook and
  renders the element with the tag, position and refs the frame gives it (screen: a `div`, absolutely
  positioned, with size refs; print: a `td`).
- **Inner:** the cell's content, given the row's data and a small frame context
  (`{ isPrint, clipStart, clipEnd }`). Where the frames truly differ (the lane's events), the inner
  content takes the frame's piece as a slot: `<ResourceLaneContent row={row} events={...} />`.

Frames only place: the screen frame virtualizes the rows, splits each logical row across the two
panes (spreadsheet row, time-area lane) and syncs their heights; the print frame renders one `<tr>`
per row with group cells' `rowSpan`s. Measurement, sticky offsets and positioning stay in the frames.

### Rules (from what was measured before)

- **Definitions are stable.** Cell definitions are module-level functions and components, never
  closures made during render: fresh closures or fresh JSX arrays defeat the cells' `memo` and raise
  render-hook call counts (see `size-perf-plan.md`: `memo(DayGridCell)` defeated by fresh JSX arrays;
  the per-view event wrappers as plain functions, measured and dropped).
- **Data, not JSX.** The view builds data (`rows`, `groupColSpans`, `headerRows`), memoized on its
  inputs; frames call the definitions lazily, per rendered item, so the screen frame can virtualize.
- **The time area is an axis, not cells.** Slats, background events and events are positioned on one
  canvas by coordinate. The time column group's content is one lane per row, given the axis geometry.
- **DOM identical, render-hook counts never up, mount/unmount unchanged.** Element types and keys
  stay what they are, so nothing remounts.
- **Size about neutral.** Merging near-duplicates barely moves gzip, and spec objects' property names
  don't minify; prefer positional data where it's internal (as `computePaneFill`'s tuple).

## Steps

Each: build, size, full suites in both runtimes, commit, a review per commit.

1. **Lane content, once.** `useResourceLane(resource, laneProps)` (render props, event render props,
   date span props, sliced props) and `ResourceLaneContent` (`TimelineBg`, top content, an `events`
   slot, bottom content), used by `ResourceLane` and `ResourcePrintRow`. The cell elements
   (`ResourceLaneCell`, `ResourcePrintLaneCell`) become one `GridCellOuter`-style component taking the
   tag. Smallest step, the largest duplicated block.
2. **One row model.** `buildResourceTimelineRows` in the view: logical rows and group-column spans,
   from the hierarchy and expansions. The screen derives its `GenericLayout` tree and flat lists from
   it; print derives its table rows (`rowSpan`s) from it. `print-row-layout.ts` goes; `row-layout.ts`
   keeps only the screen's positioning. Keys and entity ids unchanged (virtualizers and the entity
   scroll anchor key on them).
3. **Spreadsheet cells, once.** The column value and the `ResourceCell` / `ResourceGroupCell` props
   built from a row and a column spec in one place; `ResourceSubrow` and the print row both use it.
4. **The header rows as data.** The view defines the header (super header, spreadsheet header cells,
   time header levels); both frames place it. The screen frame keeps its measurement refs and
   virtualized header slices.
5. **What's left in each layout is its frame.** `ResourceTimelineLayoutNormal` then holds the panes,
   scrollers, syncers, virtualizers and height sync; `ResourceTimelineLayoutPrint` the table. Split
   the screen frame's panes into components only if it reads better then.

## Questions for the reviewer

1. Is "outer definition + inner content with a frame slot" the right split for this code, given the
   render hooks live on the outer element and the frames own positioning and measurement?
2. Is one logical row model realistic, given the screen needs a tree (for tops and group spans) and
   virtualized flat lists, and print needs `rowSpan`s? What would you keep separate?
3. Is the step order right? Is anything here likely to change DOM, keys, mount order or render-hook
   counts (especially Activity/Strict Mode remounts and the print round trip)?
4. Where would size likely grow, and what would you do instead?
5. Should plain Timeline be touched at all?
