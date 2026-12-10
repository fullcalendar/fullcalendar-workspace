# Review: `planning/timeline-grid-plan.md`

## 1. Verdict

**Disagree** with the proposed `ResourceTimelineGrid` / `GridCellOuter` / `headerRows` architecture; **agree only** with extracting the two concrete pieces of real duplication (resource lane setup/inner rendering, and optionally unifying `print-row-layout.ts` onto `row-layout.ts` tree-first rather than flat-first).

The plan's premise overstates how much content logic lives in the two layouts. `ResourceTimelineLayoutNormal` is *already* almost purely the screen frame, and six of the seven cell types (`SuperHeaderCell`, `HeaderCell`, `ResourceCell`, `ResourceGroupCell`, `ResourceGroupHeaderCell`, `GroupLane`) are *already* single shared components. Building a flat-first `ResourceTimelineGrid` (`rows`, `groupColSpans`, `headerRows`) and a `GridCellOuter` wrapper now would introduce speculative indirection, grow min+gzip size, force a tree → flat → tree round-trip, and introduce serious `memo` and print-DOM regressions (most notably, print currently renders collapsed rows while screen hides them).

---

## 2. Answers to the plan's five questions

### Q1. Is "outer definition + inner content with a frame slot" the right split?

**No.** It describes a problem that does not exist for 6 of the 7 cell types, and gets the DOM/measurement ownership backwards:

- **Six cell types are already shared single components** calling `useRenderHookEl` and `createElement(forPrint ? 'td' | 'th' : 'div', ...)` directly:
  - `SuperHeaderCell.tsx:26-85`
  - `HeaderCell.tsx:28-106`
  - `ResourceCell.tsx:39-128`
  - `ResourceGroupCell.tsx:24-84`
  - `ResourceGroupHeaderCell.tsx:35-124`
  - `GroupLane.tsx:28-78`
- **Neither positioning nor size refs live on the outer cell element.**
  - Absolute positioning (`top`, `classNames.fillX`) lives on the screen *row wrapper* `<div>` (`ResourceSubrow.tsx:67-80`, `ResourceGroupSubrow.tsx:39-55`, `BodySection.tsx:109-119`, `ResourceTimelineLayoutNormal.tsx:1038-1048`, `ResourceLane.tsx:119-130`), not on the cell element.
  - Size measurement refs (`useReportedSize`) live on *inner* wrapper `<div>`s (`ResourceCell.tsx:93`, `ResourceGroupCell.tsx:66`, `ResourceGroupHeaderCell.tsx:89`, `GroupLane.tsx:67`, `SuperHeaderCell.tsx:62`, `HeaderCell.tsx:72`, plus sibling resizer at `HeaderCell.tsx:97`) so measured inner height does not latch onto the forced outer `style={{ height }}`. In `ResourceLane.tsx:81-111,175,208,212`, measurement refs live on the *three inner children* (`CustomContent` top, `TimelineFg`, `CustomContent` bottom).
- **For the one genuinely duplicated cell (`ResourceLane` vs `ResourcePrintRow`'s lane cell), a `GridCellOuter` component + `<ResourceLaneContent events={...}>` component is the wrong shape:**
  - `ResourceLaneCell` (`ResourceLane.tsx:236-253`) and `ResourcePrintLaneCell` (`ResourcePrintRow.tsx:221-237`) only exist to call `useRenderHookEl` and `useViewOptions()`. Replacing them with a generic `<GridCellOuter>` keeps an unnecessary component instance and context read per visible row (and spreading it to the other 6 cell types would *add* a component instance to every cell, directly worsening Preact diff/GC cost — see `planning/size-perf-plan.md` Appendix C and S6). Calling `useRenderHookEl` inside a shared `useResourceLane` hook lets both `ResourceLane` and `ResourcePrintRow` render their `<div>` / `<td>` directly and delete *both* wrapper components.
  - Even the inner lane DOM is not identical: print wraps `<TimelineBg>` in `<div className="fill crop">` and wraps the entire `[TimelineBg, top, bands, bottom]` sequence in `<div className="rel">` (`ResourcePrintRow.tsx:154-207`), while screen renders them flat inside the `<div>` cell (`ResourceLane.tsx:153-222`) and attaches `handleTopEl`/`handleBottomEl` to the top/bottom `<CustomContent>`s. And passing `events={<TimelineFg ... />}` as a JSX slot prop into a `<ResourceLaneContent>` component defeats `memo` on it every render while adding another component instance per row. A plain render helper (like S6's `renderEventEdge` / `renderInnerContent`) avoids both costs.

### Q2. Is one logical row model realistic, and what would you keep separate?

**Not in the flat-first `ResourceTimelineGrid` shape proposed.** It is realistic *only* if you keep `buildResourceLayouts` tree-first and derive print's flat table rows from it — and even then only after settling the collapsed-row behavioral difference below.

- **Screen needs a `GenericLayout` tree, not flat rows + spans.** `headless-grid`'s `computeHeights`, `computeTopsFromHeights`, and `findEntityByCoord` (`premium/packages/headless-grid/src/row-positioning.ts:15-187`) require the nested tree and the three-way `pooledHeight` distinction (`true` = group col whose height pools with descendants and expands descendants if taller; `false` = group row, stacked and non-expandable; `undefined` = resource row, stacked and expandable — see `:63-94,113,145,173-185`). Walking `resourceHierarchy` (tree) → flat `rows` + `groupColSpans` → rebuilding `GenericLayout` (tree) is pure round-trip waste.
- **Screen also needs fields missing from the plan's `ResourceTimelineRow` sketch:** unfiltered `rowIndex` and `totalCnt` (for `aria-rowcount` at `ResourceTimelineLayoutNormal.tsx:599` and `aria-rowindex` at `aria.tsx:96`), `rowDepth` (distinct from `indent`, for `aria-level` at `aria.tsx:103`), and `visibleIndex` (for `aria.tsx:131,154,177` and `isNotLast` at `BodySection.tsx:106,141`).
- **Print diverges in two ways that must stay print-side (or explicit):**
  1. `print-row-layout.ts:71,92` **does not filter collapsed descendants** (see §3.1).
  2. Print truncates at `options.printMaxRows` and emits `warn(...)` *before* computing HTML `<td rowSpan>` so spans never overrun the last `<tr>` (`ResourceTimelineLayoutPrint.tsx:98-103`, `print-row-layout.ts:101-149`), whereas `row-layout.ts:165` sets `GroupCellLayout.rowSpan = subtreeTotalCnt` (unfiltered, for `aria-rowspan` at `ResourceGroupCell.tsx:47`).
- **What to keep separate:** Keep `computeHeights` / `computeTopsFromHeights` / `findEntityByCoord` / virtualizers in the screen layout, and keep `printMaxRows` truncation + warning + `colGroupCells` clamping in print. If unifying the walk, make `buildResourceLayouts` the single tree-walker (with `filterCollapsed: boolean`, dropping its dead `flatResourceRowLayouts` / `flatGroupRowLayouts`) and derive print's `colGroupCells` from `flatRowLayouts.slice(0, printMaxRows)` + `flatGroupColLayouts` in ~15 lines.

### Q3. Is the step order right, and what could break DOM, keys, mount order, or render-hook counts?

**Step 1 is the right first step** (reshaped without `GridCellOuter` or a wrapper component); **Step 2 should be inverted** (tree-first `buildResourceLayouts`, not flat-first `grid.ts`); **Steps 3 and 4 should be pared down or dropped** (see §4).

Concrete breakage risks if the plan is implemented as written — detailed in §3 below:
- **DOM change:** filtering collapsed rows in print (§3.1); missing print's `.rel` / `.fill.crop` lane wrappers or `resourceRowClass` on print `<td>` (§3.4); interleaving screen's group rows and resource rows instead of rendering all group rows first (§3.5); flipping `inTableHeader: false` on screen's time-area header divider (§3.7).
- **Render-hook count increases & `memo` defeats:** putting `splitProps` on `ResourceTimelineRow` (§3.2); passing `row` or `resourceFields` into `memo(ResourceCell)` (§3.3); passing an unmemoized `grid` / `headerRows` object into `memo(ResourceTimelineLayoutNormal)` / `memo(ResourceTimelineLayoutPrint)` (§3.8).
- **Keys & remounts:** unifying `TimelineHeaderRow` keys (`rowIndex` on screen vs `rowLevel` on print, §3.6).
- **Activity / Strict Mode / print round trip:** moving `ResourceLane`'s `scheduleHeight` mount effect (`ResourceLane.tsx:114-116`) or moving `printMaxRows` `warn(...)` into the view (§3.8).

### Q4. Where would size likely grow, and what would you do instead?

Per `planning/size-perf-plan.md` (S4a: −1,380 B min / −76 B gzip; St2: −47 B min / +53 B gzip), deduplicating adjacent modules inside the ~36 KB scheduler bundle barely saves gzip, while **every new intermediate object shape adds unminifiable property names and adapter code that actively grow min+gzip**:

1. **`grid.ts` (`ResourceTimelineGrid` / `ResourceTimelineRow` / `groupColSpans`) + tree reconstruction:** Adds new property names (`kind`, `fields`, `groupColSpans`, `headerRows`) and a flat-to-tree adapter while keeping `row-layout.ts` and print truncation. **Instead:** Keep `row-layout.ts`'s `buildResourceLayouts` as the single walk, delete its unused `flatResourceRowLayouts` / `flatGroupRowLayouts` (`row-layout.ts:70-71,75-76,119,189,217-218`), and derive print's clamped spans directly from `flatGroupColLayouts` — deleting `print-row-layout.ts` cleanly.
2. **`GridCellOuter` + `<ResourceLaneContent>` wrapper components:** Adds prop-forwarding interfaces and component scaffolding. **Instead:** Fold `useRenderHookEl` into `useResourceLane` (deleting both `ResourceLaneCell` and `ResourcePrintLaneCell`) and use a plain render helper `renderResourceLaneInner` with positional or minimal arguments.
3. **Step 3's spreadsheet-cell props builder:** Building `{ colSpec, resource, field, fieldValue, ... }` and spreading `{...props}` adds unminifiable keys and spread overhead to deduplicate 3 lines. **Instead:** A 3-line `getResourceFieldValue(resource, resourceFields, colSpec)` helper (or inline), nothing more.
4. **Step 4's `headerRows` data layer:** `superHeaderRendering`, `colSpecs`, and `tDateProfile.cellRows` are *already* data in `ResourceTimelineView.tsx:55-77`. Wrapping them into `headerRows` and unwrapping in two incompatible DOM trees is pure byte growth. **Instead:** Drop Step 4; optionally deduplicate the two identical `<HeaderCells>` blocks inside `ResourceTimelineLayoutPrint.tsx:257-276` with a local variable.

### Q5. Should plain `Timeline` be touched at all?

**No.** Leave plain `Timeline` completely untouched:

- `TimelineView.tsx:92-113` already slices once and passes `TimelineLayoutProps` to both layouts.
- Plain `Timeline` has no `resourceLane*` hooks — `options.timelineTopClass` and `options.timelineBottomClass` are plain empty `<div>`s (`TimelineLayoutNormal.tsx:272,286`, `TimelineLayoutPrint.tsx:148,160`).
- In `TimelineLayoutPrint.tsx:56-91,144-162`, `TimelineSlats` and `TimelineBg` are positioned *outside* `<table>` behind the whole table, while only `TimelinePrintFg` (which also wraps bands in `<div className={classNames.noShrink}>` at `TimelinePrintFg.tsx:49`, unlike `ResourcePrintRow.tsx:181-195`) lives inside `<td>`. `ResourceTimeline`'s lane hook/helper does not fit plain `Timeline` at all.

---

## 3. Problems and factual errors in the plan

### 3.1 Print does NOT filter collapsed rows (factual error; DOM breakage)
The plan states (`timeline-grid-plan.md:21,46,97`) that both row models apply expansions and that `rows` has "expansion applied". In reality:
- `row-layout.ts:129,199` passes `isVisible && isExpanded` into `processNodes`, excluding collapsed descendants from `layouts`, `flatRowLayouts`, and `flatGroupColLayouts`.
- `print-row-layout.ts:71,92` calls `processNodes(node.children, indent + 1, colGroups)` **unconditionally**, even when `isExpanded === false`. Print renders all collapsed descendants (while still passing `isExpanded` to draw the expander state).

Unifying onto an expansion-filtered row list changes printed DOM whenever any resource or group is collapsed (`resourcesInitiallyExpanded: false` or user-collapsed). Before unifying, confirm whether print including collapsed rows is intentional; to preserve identical DOM, a shared walker needs a `filterCollapsed` flag.

### 3.2 `splitProps` on `ResourceTimelineRow` defeats `memo` across both panes (render-hook & perf regression)
Plan line 55 puts `splitProps` inside `ResourceTimelineRow`:
```ts
{ kind: 'resource', key, resource, fields, indent, hasChildren, isExpanded, splitProps }
```
Look at `ResourceSplitter.ts:37,46-54`: `splitProps()` returns a brand-new outer map *and* a brand-new `splitProps[key]` wrapper object on every render of `ResourceTimelineView` — only the 7 individual fields inside `splitProps[key]` (`eventStore`, `eventUiBases`, `businessHours`, `dateSelection`, `eventDrag`, `eventResize`, `eventSelection`) are memoized.

Today, `ResourceTimelineLayoutNormal.tsx:1069` and `ResourceTimelineLayoutPrint.tsx:310` spread `{...splitProps[resource.id]}` onto `memo(ResourceLane)` / `memo(ResourcePrintRow)`, so untouched resources bail out on `event.setProp`, drag, resize, or selection. Embedding `splitProps` in `rows` would:
1. Rebuild `rows` on every event change / drag mousemove / selection;
2. Hand every `ResourceLane`, `ResourceSubrow`, `BodySection`, and `ResourcePrintRow` a fresh `row` object on every render, defeating their `memo`s and spiking `resourceLaneClass` and `resourceCellClass` hook call counts and `resourceTimelineWeek setProp` CPU time.

Keep `splitProps` completely separate from row hierarchy data, and keep spreading `{...splitProps[resource.id]}` onto `memo(ResourceLane)` / `memo(ResourcePrintRow)`.

### 3.3 Passing `row` or `resourceFields` into `memo(ResourceCell)` defeats cell memoization
In `resource-hierarchy.ts:79-83`, `buildResourceNodeHash` allocates a fresh `resourceFields` object for *every* resource whenever `resourceStore` changes (e.g. renaming or adding one resource), whereas untouched resources keep their `entity` (`Resource`) reference. `ResourceSubrow.tsx:84-85` extracts the primitive `fieldValue` *before* rendering `<ResourceCell>`, allowing `memo(ResourceCell)` to bail out for untouched rows. Any Step 3 refactor that passes `row` or `resourceFields` into `ResourceCell` will break that bailout and increase `resourceCellClass` / `resourceCellContent` calls.

### 3.4 Lane inner DOM and outer classes differ more than the plan claims
Plan line 27 says screen and print "render the same sequence: `TimelineBg`, `resourceLaneTopContent`, the events, `resourceLaneBottomContent`. Only the events differ." Actually:
- Print wraps the whole sequence in `<div className={classNames.rel}>` (`ResourcePrintRow.tsx:154`) and wraps `TimelineBg` in `<div className={joinClassNames(classNames.fill, classNames.crop)}>` (`ResourcePrintRow.tsx:155-169`). Screen has neither wrapper (`ResourceLane.tsx:153-222`).
- Print puts `options.resourceRowClass` on the lane `<td>` (`ResourcePrintRow.tsx:144`). Screen does *not* put `options.resourceRowClass` on `ResourceLaneCell` (`ResourceLane.tsx:137-147`) — it lives on `ResourceSubrow` / `ResourceGroupSubrow`.
- Screen attaches `useReportedSize` refs (`handleTopEl`, `handleBottomEl`) to the top/bottom `<CustomContent>`s (`ResourceLane.tsx:175,212`); print does not.
- Screen wraps `ResourceLaneCell` in a positioning `<div>` with `insetInlineStart: props.insetInlineStart ?? props.clipStart` (`ResourceLane.tsx:125-129`); do not accidentally alter that style.

### 3.5 Screen renders group rows and resource rows in separate DOM passes
`ResourceTimelineLayoutNormal.tsx:523-532` splits `rowPositions` into `groupRowPositions` and `resourceRowPositions`. Both `BodySection.tsx:101-171` and `ResourceTimelineLayoutNormal.tsx:1032-1101` render **all group rows first, then all resource rows** (relying on `top: rowPosition.start` for visual order). Print (`ResourceTimelineLayoutPrint.tsx:302-362`) interleaves them in visual order inside `<tbody>`. Changing screen to iterate one unified `rowPositions` array changes DOM child order in both panes.

### 3.6 `TimelineHeaderRow` keys differ between screen and print
- Screen uses `key={rowIndex}` (`ResourceTimelineLayoutNormal.tsx:869`, `TimelineLayoutNormal.tsx:190`).
- Print uses `key={rowLevel}` (`ResourceTimelineLayoutPrint.tsx:135`, `TimelineLayoutPrint.tsx:122`).

Unifying header rendering with `key={rowLevel}` on screen would change which `TimelineHeaderRow` instances remount (and drop their retained `innerWidthRefMap`, `TimelineHeaderRow.tsx:73`) when `cellRows.length` changes dynamically.

### 3.7 Screen's time-area header divider passes `inTableHeader: false`
- Screen spreadsheet header divider (`ResourceTimelineLayoutNormal.tsx:720`): `inTableHeader: true`.
- Screen time-area header divider (`ResourceTimelineLayoutNormal.tsx:911`): `inTableHeader: false`.
- Print header divider (`ResourceTimelineLayoutPrint.tsx:84`): `inTableHeader: true`.

Any header unification that normalizes both screen dividers to `inTableHeader: true` can change generated classes when `slotHeaderDividerClass` branches on `inTableHeader`.

### 3.8 Step 5 premise is already true; Activity / Strict Mode / print round-trip traps
- `ResourceTimelineLayoutNormal.tsx` (1,141 lines) already delegates all cell and lane rendering to `SuperHeaderCell`, `HeaderCells`, `BodySection`, `ResourceLane`, `GroupLane`, and `TimelineHeaderRow`. Steps 1–4 remove almost **0 lines** from it (Step 2 would actually *add* lines for flat-to-tree re-derivation). As `planning/grid-layout-run-log.md:21-32` already found, its size is the screen frame itself (scrollers, syncers, virtualizers, height slack, `AriaProxyRows`, hit testing).
- **Activity / Strict Mode:** `ResourceLane.tsx:114-116` runs `scheduleHeight()` in a mount `useLayoutEffect` so an `<Activity>` re-show re-reports cached heights; keep height state in `ResourceLane`. Also keep `useRenderHookEl` on an ancestor of the lane's children (`ResourceLane` / `ResourcePrintRow`) so `useMountHooks` (`standard/packages/preact/src/render-hook/useMountHooks.ts:6-10`) continues to fire `resourceLaneDidMount` *after* children's layout effects (including `<CustomContent>` DOM node insertion). Note that in `ResourcePrintRow`, moving `useRenderHookEl` from `<ResourcePrintLaneCell>` up to `ResourcePrintRow` preserves the exact post-order: `<ResourceGroupCell>` and `<ResourceCell>` were already earlier siblings of `<ResourcePrintLaneCell>`, and the lane's inner elements remain descendants.
- **Print round trip:** Both `ResourceTimelineLayoutNormal` and `ResourceTimelineLayoutPrint` are `memo`ed. Passing a freshly constructed `grid` or `headerRows` object from `ResourceTimelineView` defeats both memos on unrelated view updates (e.g. `nowMs` or print header-height/divider settles). Also, `ResourceTimelineLayoutPrint.tsx:98-101` warns during render when `printLayouts.length > options.printMaxRows`; truncation and warning must remain gated on print.

---

## 4. Better step order and shape

Drop `grid.ts`, `GridCellOuter`, `<ResourceLaneContent>`, `headerRows`, and the Step 3 props-builder. Keep only the changes that genuinely remove duplication without adding intermediate objects or component instances:

### Step 1. Share resource lane setup + inner rendering (highest value, ~65 lines saved, −1 component instance/row on screen)
Extract a hook and a plain render helper (e.g. in `resource-timeline/components/lane/resource-lane-shared.tsx` or inside `ResourceLane.tsx`):

```ts
export function useResourceLane(
  resource: Resource,
  laneProps: SplittableProps,
  dateProfile: DateProfile,
  tDateProfile: TimelineDateProfile,
) {
  const context = useViewContext()
  const { options } = context
  const eventOverlap = Boolean(options.eventOverlap)
  const renderProps = useMemo(
    () => refineResourceLaneRenderProps({ resource, context, eventOverlap }),
    [resource, context, eventOverlap],
  )
  const eventRenderProps = useMemo(
    () => buildResourceEventRenderProps(renderProps.resource),
    [renderProps.resource],
  )
  const dateSpanProps = useMemo(() => buildResourceDateSpanProps(resource.id), [resource.id])
  const renderHookEl = useRenderHookEl({
    classGenerator: options.resourceLaneClass,
    didMount: options.resourceLaneDidMount,
    willUnmount: options.resourceLaneWillUnmount,
    renderProps,
  })
  const [slicer] = useState(() => new TimelineLaneSlicer())
  const slicedProps = slicer.sliceProps(
    laneProps,
    tDateProfile.isTimeScale ? null : options.nextDayThreshold,
    context,
    dateProfile,
    context.dateProfileGenerator,
    tDateProfile,
    context.dateEnv,
  )
  return { options, renderProps, eventRenderProps, dateSpanProps, renderHookEl, slicedProps }
}

// Plain function, NOT a component (0 extra instances, 0 extra context reads, no memo defeat).
export function renderResourceLaneInner(
  lane: ReturnType<typeof useResourceLane>,
  props: {
    tDateProfile: TimelineDateProfile
    nowDate: DateMarker
    nowMs: number
    todayRange: DateRange
    slotWidth: number | undefined
    clipStart?: number
    clipEnd?: number
  },
  events: ReactNode,
  forPrint: boolean,
  topElRef?: Ref<HTMLElement>,
  bottomElRef?: Ref<HTMLElement>,
): ReactNode {
  const { options, renderProps, eventRenderProps, slicedProps } = lane
  const bg = (
    <TimelineBg
      tDateProfile={props.tDateProfile}
      nowDate={props.nowDate}
      nowMs={props.nowMs}
      todayRange={props.todayRange}
      bgEventSegs={slicedProps.bgEventSegs}
      businessHourSegs={slicedProps.businessHourSegs}
      dateSelectionSegs={forPrint ? null : slicedProps.dateSelectionSegs}
      eventResizeSegs={forPrint ? null : (slicedProps.eventResize ? slicedProps.eventResize.segs : null)}
      renderProps={eventRenderProps}
      slotWidth={props.slotWidth}
      clipStart={props.clipStart}
      clipEnd={props.clipEnd}
    />
  )
  const content = (
    <>
      {forPrint ? <div className={joinClassNames(classNames.fill, classNames.crop)}>{bg}</div> : bg}
      <CustomContent
        tag="div"
        elRef={topElRef}
        className={joinClassNames(
          classNames.noMargin,
          classNames.noShrink,
          generateClassName(options.resourceLaneTopClass, renderProps),
        )}
        renderProps={renderProps}
        generatorName="resourceLaneTopContent"
        generator={options.resourceLaneTopContent}
      />
      {events}
      <CustomContent
        tag="div"
        elRef={bottomElRef}
        className={joinClassNames(
          classNames.noMargin,
          classNames.noShrink,
          generateClassName(options.resourceLaneBottomClass, renderProps),
        )}
        renderProps={renderProps}
        generatorName="resourceLaneBottomContent"
        generator={options.resourceLaneBottomContent}
      />
    </>
  )
  return forPrint ? <div className={classNames.rel}>{content}</div> : content
}
```
- `ResourceLane` keeps its outer positioning `<div>`, renders its cell `<div>` directly with `ref={lane.renderHookEl.ref}` and `lane.renderHookEl.className`, keeps its `heights` state and `<Activity>` mount `useLayoutEffect`, and passes `<TimelineFg ... />` + `handleTopEl` / `handleBottomEl`. `ResourceLaneCell` goes.
- `ResourcePrintRow` renders its `<td>` directly with `ref={lane.renderHookEl.ref}` and `lane.renderHookEl.className`, runs `useTimelinePrintBands(lane.slicedProps.fgEventSegs, ...)`, and passes the event/more-link bands fragment as `events` with `forPrint = true`. `ResourcePrintLaneCell` goes.
- Both keep receiving `{...splitProps[resource.id]}` spread flat, so both `memo`s stay intact.

### Step 2 (optional, after confirming collapsed-row print behavior). Tree-first row-layout unification
Keep `row-layout.ts`'s `buildResourceLayouts` as the single walk — do **not** move to a flat-first `grid.ts`:
1. Delete the unused `flatResourceRowLayouts` and `flatGroupRowLayouts` (`row-layout.ts:70-71,75-76,119,189,217-218`).
2. Add `filterCollapsed = true` to `buildResourceLayouts` (pass `false` from `ResourceTimelineLayoutPrint` to preserve exact current DOM, or `true` if the owner intentionally wants print to respect collapsed rows).
3. Replace `print-row-layout.ts` with a ~15-line helper in `ResourceTimelineLayoutPrint` (or `row-layout.ts`) that takes `flatRowLayouts.slice(0, printMaxRows)` and `flatGroupColLayouts`, and populates per-row `colGroupCells` by placing each `groupCell` with `groupCell.visibleIndex < maxRows` at `colGroupCells[groupCell.visibleIndex][colIndex]` with `rowSpan = Math.min(groupCell.rowSpan, maxRows - groupCell.visibleIndex)`.
4. Measure min+gzip — only keep if size is neutral or negative.

### Step 3 (tiny local cleanups, fold into Step 1 or 2)
- Extract a 3-line `getResourceFieldValue(resource, resourceFields, colSpec)` helper shared by `ResourceSubrow.tsx:84-85` and `ResourcePrintRow.tsx:113-115` (keeping primitive `fieldValue` passed into `memo(ResourceCell)`).
- Deduplicate the repeated `<HeaderCells>` JSX inside `ResourceTimelineLayoutPrint.tsx:257-276` with a local variable.
- Stop there: do **not** add `headerRows`, `GridCellOuter`, or a `ResourceTimelineLayoutNormal` pane split.
