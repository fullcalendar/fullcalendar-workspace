# Architecture review (Opus, 2026-12-09)

Read-only review of `standard/packages/preact/src` and `premium/packages/preact-scheduler/src` at
`43bf6b7ad`, per `architecture-review-brief.md`. Each finding was checked against the code; line numbers
are as of that commit. Size guesses are min+gzip of the script-tag bundles and are rough: per the
measurements so far, merging near-duplicates barely moves gzip, while moving code out of standard (D3)
and turning long-lived objects into closures do move it.

Ranked, most important first:

1. Measured-size reporting is hand-rolled about 15 times, with two incompatible liveness rules
2. The timeline's time axis and time scroll are written twice (Timeline and ResourceTimeline)
3. Splitting by resource is implemented twice, and standard ships two abstract classes only premium extends
4. `CalendarData` mixes services and the state snapshot, and the commit protocol has no single owner
5. Every resource view must remember to filter and model its resources itself
6. `ResourceTimelineLayoutNormal` is a 1,200-line function that rewrites its geometry ref five times per render
7. The day-table layouts unpack the sliced-segs bundle into 7 to 15 props at every hop, and TimeGrid's two layouts derive the same geometry twice
8. What an option needs (refine, merge, compare, react to changes) is spread over four tables, and premium's `resources` is hard-coded in standard
9. `DayGridRow` interleaves screen and print placement through about ten mode branches
10. The header-tier model builds render props in two phases, through a 13-parameter positional builder
11. Internal signals travel as public listener options

---

## 1. Measured-size reporting is hand-rolled about 15 times, with two incompatible liveness rules

**System.** The "children report sizes, the parent combines them and re-renders or reports upward"
pattern. The primitives are fine (`layout/useReportedSize.ts`, `util/RefMap.ts`, `afterSize` in
`layout/resize-observer.ts:28`, `layout/useMeasuredState.ts`). The layer above them is copied into each
consumer:

- `isActiveRef` gating in 15 files: `daygrid/components/DayGridRow.tsx:110,160`,
  `daygrid/components/DayGridHeaderRow.tsx:35,60`, `timegrid/components/useTimeGridAxis.ts:23,83`,
  `timegrid/components/TimeGridLayoutNormal.tsx:93,109`, `TimeGridLayoutPannable.tsx:107,137`; premium
  `timeline/components/TimelineFg.tsx:66,145`, `TimelineHeaderRow.tsx:37,91`,
  `TimelineLayoutNormal.tsx:74,94`, `timeline/useTimelinePrintBands.ts:21,29`,
  `resource-timeline/components/ResourceTimelineLayoutNormal.tsx:136,147`, `ResourceTimelineLayoutPrint.tsx:78,112`,
  `useResourceTimelineScroll.ts:97,492`, `lane/ResourceLane.tsx:84,121`, `spreadsheet/HeaderCells.tsx:24,111`,
  `spreadsheet/ResourceSubrow.tsx:47,75`.
- The same "max over a RefMap, report when changed, null on unmount" loop in 7 places:
  `useTimeGridAxis.ts:33,37,51`, `DayGridHeaderRow.tsx:38-58`, `HeaderCells.tsx:31-44`,
  `ResourceSubrow.tsx:56`, `TimelineHeaderRow.tsx:63`.

**What's wrong.** Two liveness rules coexist, with nothing to say which one a component needs:

- "Live after mount": `useRef(false)`, set in the mount effect. This works only when every report is
  deferred through `afterSize`.
- "Live until unmount": `useRef(true)` (`ResourceTimelineLayoutNormal.tsx:135`, `ResourceLane.tsx:82-84`,
  `useResourceTimelineScroll.ts:97`). It's needed where children report synchronously from their own layout
  effects, which run before the parent's.

Getting it wrong drops a report silently. `follow-ups.md:66` records exactly that: during an
`<Activity>` reveal, reports are dropped by handlers that gate synchronously. `ResourceLane` lost a real
height that way and was fixed locally (f72cbd4e1, its re-report at `ResourceLane.tsx:121-123`), but the
other copies weren't.

Each copy also hand-writes three more things, each slightly differently:

- deduplication: `reportedHeightRef` in DayGridHeaderRow, `currentInnerHeight` in HeaderCells, nothing in
  TimelineLayoutNormal's slot-width handler (`TimelineLayoutNormal.tsx:77-85`) against RTL's deduped twin
  (`ResourceTimelineLayoutNormal.tsx:315-325`);
- the null report on unmount;
- the "re-render now" trigger: `setRenderCount(incrementCounter)`, `setXRev(refMap.rev)`, or
  `useMeasuredState`.

Any new measured component has to rediscover all four rules.

**Proposed change.** One hook in `layout/` that owns the aggregation layer:

```ts
// a keyed set of child reports, combined and delivered when settled, while the owner is live
const headerHeights = useSizeReports<string>({
  combine: maxOf,                       // or sumOf, or (map) => map.get(lastKey)
  onSettled: (value) => setRef(props.innerHeightRef, value),  // or a state setter
})
// children: innerHeightRef={headerHeights.createRef(cell.key)}
```

The hook owns the `RefMap`, `afterSize` batching, liveness ("live until unmount", and it re-delivers the
kept value on remount, which is what `ResourceLane` now does by hand), dedup against the last delivered
value, and the null report on unmount. Components that only re-render on any change use
`onSettled: rerender`. Convert the ~15 sites in place. Placement and scroll logic stay where they are;
only the plumbing moves.

**Effect.**

- Readability and future development: one liveness rule, written once, instead of a convention each file
  re-derives. This removes the class of bug in `follow-ups.md:66`.
- Size: likely −150 to −400 B across both bundles, from fewer `useState(() => {...})` closures and
  repeated handler bodies. Gzip already dedupes some of the copies.
- Speed: neutral.

**Effort and risk.** M. Moderate risk: Activity, Strict Mode and print timing are the subtle part, and
the existing `activity-*` and print specs cover them. Confidence it's a problem: **high**.

---

## 2. The timeline's time axis and time scroll are written twice (Timeline and ResourceTimeline)

**System.**

- View half: `timeline/components/TimelineView.tsx:22-56` and
  `resource-timeline/components/ResourceTimelineView.tsx:40-61,111-121`. Both have the same
  `buildTimelineDateProfile` memo, `greatestDurationDenominator` → `useNow`, `computeSlotWidth` memo,
  measured `clientWidth`/`slotInnerWidth`, and the print-surviving `scrollRef`.
- Layout half, the time-scroll controller:
  - `TimelineLayoutNormal.tsx`: `maxHScroll` at 111-116, the `scroll` object at 126-187, the mount effect
    at 195-223, the update effect at 226-245.
  - Its twin in `useResourceTimelineScroll.ts`: `resetTimeScroll`/`handleTimeScrollRequest` at 400-420,
    `applyTimeScroll`/`computeTimeScroll` at 422-455, mount at 490-537, update at 541-561. Plus `maxHScroll`
    in `ResourceTimelineLayoutNormal.tsx:589-597`.
- The slot-label-width handler is also duplicated (`TimelineLayoutNormal.tsx:72-91`,
  `ResourceTimelineLayoutNormal.tsx:315-332`), and so is the time-area header JSX
  (`ResourceTimelineLayoutNormal.tsx:844`, "TODO: try to make this DRY-er with TimelineView???").

**What's wrong.** These are the same feature twice: time→x with the "+1 border" fudge (both say "TODO: DRY
this up"), the #8093 cap, `scrollTimeReset`, remount vs `initialScroll` vs reset, recording x on a user
scroll end, and reporting to the view's `scrollRef` for print. The copies have already drifted:

- `TimelineLayoutNormal.computeTimeScroll` lets a recorded `x` win, and returns nothing until `slotWidth`
  is measured (lines 133-141).
- RTL's lets `time` win and falls back to `ESTIMATED_SLOT_WIDTH` (lines 438-447).

A fix to timeline scrolling (#8093 was one) has to land twice. Neither copy shares anything with standard's
`useInitialScroll`, which solved the same remount problem for DayGrid and TimeGrid.

**Proposed change.** Two premium hooks in `timeline/`:

- `useTimelineAxis(props.dateProfile)` returns `{ tDateProfile, nowDate, nowMs, todayRange, canvasWidth,
  slotWidth, slotLiquid, handleClientWidth, handleSlotInnerWidth, scrollRef }`.
- `useTimelineTimeScroll({ syncer, geometry, initialScroll, scrollRef })` returns
  `{ computeTimeScroll, applyTimeScroll, handleTimeScrollEnd }`. It's used by `TimelineLayoutNormal`
  directly and by `useResourceTimelineScroll` for its time half, which keeps only entity scroll, slack and
  virtualizer feeding.

Decide the x-vs-time precedence once. Keep the existing behavior locks (`print-scroll-timeline.ts`,
`activity-timeline.ts`, #8093's).

**Effect.**

- Readability: TimelineLayoutNormal loses ~120 lines and RTL's scroll hook ~80.
- Future development: one place for timeline scroll semantics.
- Size: scheduler about −150 to −300 B.
- Speed: neutral.

**Effort and risk.** M. Moderate risk: the two precedence rules have to be unified deliberately (a
behavior lock first). Confidence: **high**.

---

## 3. Splitting by resource is implemented twice, and standard ships two abstract classes only premium extends

**System.**

- `event-segs/Splitter.ts` (142 lines, exported at `protected-api.ts:59`) has one subclass in the whole
  repo, premium's `resource/ResourceSplitter.ts:12`. That subclass is used by
  `ResourceTimelineView.tsx:125-127` and, rebuilt per call, by `resource/validation.ts:5`.
- The `Slicer` class (`event-segs/Slicer.ts:37-147`, exported at `protected-api.ts:172`) has one subclass,
  premium's `timeline/TimelineLaneSlicer.ts:32`. Standard's day table uses only the free functions below the
  class (`day-table/slice-ranges.ts:21`).
- After D3, premium splits by resource a second time, independently:
  `resource-day-table/slicing.ts:279-314` (`splitEventStore`, `getDefKeys`, `mapKeys`) against
  `Splitter._splitEventStore` + `ResourceSplitter.getKeysForEventDef`.
- The class API is awkward. `slicer.sliceProps(props, dateProfile, nextDayThreshold, context, dateProfile,
  dateProfileGenerator, tDateProfile, dateEnv)` is called with 8 positional args in four places, two of
  them commented "wish we didn't have to pass in the rest of the args"
  (`TimelineView.tsx:58-67`, `ResourceTimelineView.tsx:128-137`, `ResourceLane.tsx:68-78`,
  `ResourcePrintRow.tsx:56-75`).

**What's wrong.**

- Two definitions of "which resource does this def or selection belong to, and what does '' mean" can
  diverge. `validation.ts` uses one and the day-table views use the other, so drag validity and rendering
  could disagree for multi-resource events.
- Standard carries both classes in its script-tag bundle (protected-api doesn't tree-shake, per S3) for
  premium's benefit only, the situation D3 fixed for the day table.

**Proposed change.**

- Add a premium `resource/resource-partition.ts` with `getDefResourceKeys`, `splitEventStoreByResource`,
  `splitInteractionByResource` and `splitDateSpanByResource`. Use it from `resource-day-table/slicing.ts`,
  `validation.ts` and the resource timeline, whose per-key memo moves into a small
  `useResourceLaneProps(props, resourceStore)` hook. Delete `ResourceSplitter` and standard's `Splitter`.
  Keep `SplittableProps`, which standard's validation types use.
- Move the `Slicer` class to premium `timeline/` as a hook in the day table's style:
  `useTimelineLaneSegs(props, tDateProfile)`, memoized per category. Keep `sliceEventRangesToSegs` and the
  other free functions in standard.

**Effect.**

- Readability and future development: one partition rule for resource views and validation. The timeline
  slices the way the day table does.
- Size: standard likely −400 to −800 B, D3's pattern. The scheduler grows by part of that, so scheduler
  users roughly break even.
- Speed: neutral. Validation stops constructing a splitter per check.

**Effort and risk.** M. Low risk: the day table's D1–D3 specs and identity specs
(`day-table-identity.ts`) already lock segment identity, and the timeline equivalents need checking.
Confidence: **high**.

---

## 4. `CalendarData` mixes services and the state snapshot, and the commit protocol has no single owner

**System.** `store/data-types.ts:68-83`, `store/CalendarStore.ts:636-700`, `context/CalendarContext.ts`,
`context/ViewContext.ts:23-65`, `calendar/CalendarInner.tsx:95-110,221-254`, `calendar/Calendar.tsx:52-72`.

**What's wrong.**

- **One bag for everything.** `CalendarData` unions the options data, view data, state slices and derived
  data with per-calendar services: `dispatch`, `emitter`, `calendarApi`, `nowManager`, `getCurrentData`,
  `syncController`. Two of those carry "TODO: try to remove" (`data-types.ts:76,81`). It's rebuilt by four
  spreads per reduction (`CalendarStore.ts:685-699`). Slice order matters: a plugin slice can shadow a
  derived field (comment at 697).
- **Duplicated state.** The late stage has to write into both `newState` and `newData`, because the data
  duplicates the state ("HACK", `CalendarStore.ts:721-724`).
- **The same bag is used as many different things:**
  - CalendarInner's props, ~35 keys spread and shallow-compared (`Calendar.tsx:94`, vanilla `Calendar.tsx:79`);
  - plugin reducers' input (`{ ...calendarContext, ...derived, ...newState }`, `CalendarStore.ts:644`);
  - `propSetHandlers`' trigger, keyed by field name (`CalendarInner.tsx:248-252`);
  - view-prop transformers' input;
  - the API's state.
- **Positional context builder.** `ViewContext` is built from 14 positional arguments
  (`ViewContext.ts:33-48`) and rebuilt on every option change, so the stable services change identity with
  it. Interactions decide "same calendar?" by that identity (`EventDragging.ts:170,211,261`, as on main).
  `useViewContext()` is documented as "the facade over the narrow contexts" (`useViewContext.ts:4-6`), but
  it's a separate provider that duplicates them (`CalendarInner.tsx:112-116`).
- **Controller binding has four call sites**, and one is described as "a no-op unless something rebound
  the controller" (`Calendar.tsx:68-70`). The other three are the store's `mount()` (`CalendarStore.ts:205`),
  its drain when not mount-gated (`:327`), and CalendarInner's `didMount`/`didUpdate`
  (`CalendarInner.tsx:229,246`). The commit-time publications (`datesSet`, `eventsSet`, `resourcesSet`,
  `contextInit`) live in CalendarInner, a presentation component, and are ordered relative to the binding
  only by comments.

**Proposed change.**

- Split the type in two:
  - `CalendarServices = { calendarApi, dispatch, emitter, nowManager, getCurrentData }`, made once in
    `createCalendarStore` and never changing identity;
  - `CalendarData`, the snapshot only.
- `buildData` returns the previous data object when every part is identical (the shallow check
  CalendarInner's memo does today, done once in the store). CalendarInner then takes
  `{ data, services, forPrint, baseId }` and memoizes on `data`.
- `CalendarContext` becomes `services` plus `{ dateEnv, options, pluginHooks }`. `ViewContext` is built from
  named parts, and interactions compare `context.calendarApi`.
- Give the commit one entry point, `store.commit(data)`, called first in CalendarInner's layout effect for
  both drivers. It records the committed data and binds the controller, then CalendarInner runs the prop-set
  handlers. `Calendar.tsx` keeps `mount`/`unmount` and `flushEffects`, and drops its own sync.
- Plugin reducers and prop-set handlers get `(data, services)`. This is a protected-api change: update the
  resource plugin and the ambient augmentation (premium `ambient.ts:57-61`).

**Effect.**

- Readability and future development: much better. What is state and what is a service becomes visible
  in types, the late-stage double write goes, and controller binding has one owner. It's also the
  groundwork the tabled phase 12 (stable API wrappers that read context lazily) needs.
- Size: about neutral to −200 B (fewer spreads and props).
- Speed: CalendarInner's memo compares 4 props instead of ~35, and the services stop changing identity
  with options.

**Effort and risk.** L. Moderate risk: protected-api, plugin hook signatures, and commit ordering, which the
controller specs and the `datesSet`-order specs lock. Confidence: **medium-high**. The mixing is clearly
there; the exact commit-ordering design needs a spec first.

---

## 5. Every resource view must remember to filter and model its resources itself

**System.** `resource/view-props.ts:16-37` says it plainly: "CONSEQUENCE: … A new resource view must call
filterResourceStore itself or filterResourcesWithEvents silently does nothing for it." The policy is then
copied per view:

- `resource-daygrid/components/ResourceDayGridView.tsx:32-68,76-96`;
- `resource-timegrid/components/ResourceTimeGridView.tsx:42-70,101-122`;

Each runs the same chain:

1. `filterResourceStore` memo;
2. order specs, then `flattenResources`;
3. `isFilteredByDate`, then `computeHasEventsByDate`;
4. `buildResourceDayTable`;
5. `buildResourceRowConfigs` with the blank render props;
6. `useStableCallback(isResourceHitComboAllowed)`.

The filter alone is repeated a third time in `ResourceTimelineView.tsx:90-98`.

**What's wrong.** A visibility policy lives in three view bodies, and the copies already differ on purpose
(DayGrid passes `nextDayThreshold` and requires `rowCount === 1`, TimeGrid doesn't). Nothing but the two
copies' comments records why. A fix to resource filtering, or a new resource view, has to find all of them.
Missing one is the silent failure the comment describes.

**Proposed change.**

- `resource/useFilteredResourceStore(props)`, used by all three views, so filtering comes with the
  resource view props rather than by convention.
- `resource-day-table/useResourceDayTable(props, plainModel, { dateFilterThreshold, allowDateFilter })`,
  returning `{ model, isHitComboAllowed }`. Each view passes its own threshold rule with a one-line reason,
  and keeps only its lane slicing and header tiers.

**Effect.**

- Readability: the views shrink by ~30 lines each.
- Future development: the trap in `view-props.ts` goes away.
- Size: −50 to −150 B (gzip already dedupes most of it).
- Speed: same memos.

**Effort and risk.** S. Low risk. Confidence: **high**.

---

## 6. `ResourceTimelineLayoutNormal` is a 1,200-line function that rewrites its geometry ref five times per render

**System.** `resource-timeline/components/ResourceTimelineLayoutNormal.tsx`.

- `geometryRef.current` is re-spread at 186, 514, 534, 597 and 639. Handlers, the virtualizers' getters
  (190-192, 489) and `useResourceTimelineScroll` read it between those writes, so what they see depends on
  how far the render has got (for example, `computeEntityScroll` deliberately gets the previous render's
  `maxVScroll`, 540-542).
- Geometry computation (heights, tops, max scrolls, fills, fillers: 505-646) is interleaved with
  virtualizer bookkeeping (472-499) and ~540 lines of JSX for two panes.
- `computeHeights` carries "TODO: memoize? … makes memoization impossible!" (523-526).
- Each header row calls `timeHeaderVirtualizers[rowIndex].computePositions(...)` a second time when
  shifted, and discards the result (915-919). The call is idempotent, so the second one is dead work. It's
  pre-existing; main has it too.

**What's wrong.** Render-time mutation of a ref that other code reads mid-render is state held in the
wrong place. A reordering of statements changes behavior without any visible dependency. The size of the
function makes the time pane's resemblance to `TimelineLayoutNormal` (finding 2) hard to act on.

**Proposed change.**

- A pure `computeResourceTimelineGeometry(input, prevGeometry)` in `resource-timeline/` returns
  `{ bodyLayouts, bodyHeights, bodyTops, totalBodyHeight, maxVScroll, maxHScroll, headerHeight, fills }`.
  The component assigns `geometryRef.current` once, and "previous render's value" becomes the explicit
  `prevGeometry` argument.
- Split the JSX into `ResourceTimelineSpreadsheetPane` and `ResourceTimelineTimePane` (memo components,
  the same DOM). The time pane can then share its header with `TimelineLayoutNormal` after finding 2.
- Drop the duplicate `computePositions` call.

**Effect.**

- Readability: much better.
- Future development: virtualization and row recycling (a stated aim at 546) get a clear seam.
- Size: about neutral.
- Speed: a little better (one less positions pass per header row).

**Effort and risk.** L. Moderate risk: virtualization and scroll slack are delicate, but
`phase-7-resource-timeline-plan.md`'s specs cover them. Confidence: **medium**. It works today; the cost
is future change.

---

## 7. The day-table layouts unpack the sliced-segs bundle into 7 to 15 props at every hop, and TimeGrid's two layouts derive the same geometry twice

**System.**

- The slicing pipeline already returns a bundle: `SlicedProps<R>` (`event-segs/Slicer.ts:23-31`, from
  `day-table/useDayTableSegs.ts:45-57`). TimeGrid unpacks it into 6 named props in the view
  (`TimeGridView.tsx:82-95`, `ResourceTimeGridView.tsx:145-158`).
- Every layer then re-declares and forwards the fields one by one:
  - TimeGrid: `TimeGridLayout.tsx:42-60,144-181`, `TimeGridLayoutNormal.tsx:50-72`,
    `TimeGridLayoutPannable.tsx:54-76`;
  - DayGrid: `DayGridLayout.tsx:43-49,164-187`, `DayGridLayoutNormal.tsx:31-37`, the Pannable and Print
    variants, then `DayGridRows.tsx:37-43`.
  - That's 11 interfaces declaring `fgEventSegs` or `fgEventSegsByCol`, and 22 forwarding sites.
- The timeline, meanwhile, passes the bundle as one `slicedProps` prop (`TimelineLayoutNormal.tsx:53`).
- `TimeGridLayoutNormal` and `TimeGridLayoutPannable` recompute the same derived values:
  - in Normal: `computeSlatHeight`, `useSlatHeightReport`, `rowsNotExpanding`, the print modes,
    `forcedBodyHeight`, `nowIndicatorDayDate` and the borderless/sticky flags (`TimeGridLayoutNormal.tsx:117-158`);
  - in Pannable: the same, at `TimeGridLayoutPannable.tsx:160-210`.
  - Normalized for indentation, the two files share ~360 of Normal's 478 lines.

**What's wrong.**

- Adding a segment category (or renaming one) touches ~11 interfaces and every forwarding hop.
- The `as any` casts in `useDayTableSegs.ts:46-55` show the bundle's types don't line up across hops.
- The layout shells are "layers that only forward" for most of their props.
- A geometry fix in one TimeGrid layout can miss the other. S4a/S5 tried merging the JSX, and S4a was
  dropped for readability. This proposal leaves the JSX trees separate.

**Proposed change.**

- Pass the bundles through:
  - `segs: SlicedProps<DayGridRange>` for DayGrid;
  - `allDay: SlicedProps<DayGridRange>` and `timed: TimedSegsByCol` for TimeGrid (the latter is
    `useTimedSegsByCol`'s output, plus the now-indicator column).
  - Unpack only where segs are consumed (`DayGridRows`, `TimeGridAllDayLane`, `TimeGridCols`).
  - Memoize the bundle in `useDayTableSegs` and `useResourceDayTableSegs`, a `useMemo` over their seven
    cached outputs, so identity is as stable as today's fields.
  - Print's emptied interactions become module-level constants instead of fresh arrays
    (`TimeGridLayout.tsx:137-142`).
- Add `useTimeGridGeometry(...)`, which returns the shared derived values for both layouts. Each layout
  keeps its own JSX.

**Effect.**

- Readability: interfaces shrink by ~60 lines, the shells say what they add, and TimeGrid's geometry has
  one home.
- Size: −100 to −250 B standard.
- Speed: neutral. In print, slightly better (no fresh arrays defeating memos).

**Effort and risk.** M. Low to moderate risk: memo identity must hold; DOM snapshots and render-hook counts
will show it. Confidence: **medium-high**.

---

## 8. What an option needs (refine, merge, compare, react to changes) is spread over four tables, and premium's `resources` is hard-coded in standard

**System.**

- Refiners and defaults: `options/options.ts`.
- Merge rules: regex classification plus `customMergeFuncs`, `options/merge.ts:8-16`.
- Change detection: `COMPLEX_OPTION_COMPARATORS`, `options/refiner.ts:322-342`. It includes
  `['resources' as any]` (line 337), a premium option.
- Change handlers: the `optionChangeHandlers` plugin hook (premium `resource/option-change-handlers.ts`).

Each of the two middle tables says it "Somewhat tracks" the other (`merge.ts:13`, `refiner.ts:324`).

**What's wrong.** Plugins can add refiners, defaults and change handlers, but not a comparator. So premium's
`resources` (an array that React re-creates on every render) needs an edit in standard's refiner. Any new
plugin option with a structural value hits the same wall, and so does an RRule- or Google-style plugin
option. Two hand-synced tables invite drift: an option merged specially but compared by identity, or the
reverse.

**Proposed change.**

- Add an `optionComparators` plugin hook (merged like `optionRefiners`), and move `resources` into the
  resource plugin.
- Co-locate the comparators and `customMergeFuncs` in one `OPTION_SEMANTICS` table in `options/merge.ts`,
  keyed by option name: `{ merge?, isEqual? }`. The "somewhat tracks" comments then go.

**Effect.**

- Readability and future development: plugin options become self-contained.
- Size: about neutral, a few bytes either way.
- Speed: neutral.

**Effort and risk.** S. Low risk (protected-api only). Confidence: **medium-high**.

---

## 9. `DayGridRow` interleaves screen and print placement through about ten mode branches

**System.** `daygrid/components/DayGridRow.tsx` (844 lines).

- Its measurement maps include a print map that's swapped on leaving print (`:114-157`), with
  print-only and screen-only handlers.
- The render branches on `printPlan` at 187-247.
- The cell loop checks `printPlan ? … : …` again for:
  - `segs`, `hiddenSegs`, `fg`;
  - `fgLiquidHeight`, `eventDrag`, `eventResize`, `fgHeight`;
  - and both height refs (359-427).

**What's wrong.** Each mode's logic is split across the measurement setup, a mid-render block and the JSX.
A change to one mode means reading both. Print bugs in the past (#7581's hidden-slice hack, 543-546) show
how easily the modes leak into each other.

**Proposed change.** Two plain functions that return the same per-column shape, chosen once:

- `placeDayGridRowScreen(props, measures, levelCapacity)`;
- `placeDayGridRowPrint(printPlan, printSegHeights)`.

The shape is `{ segs, hiddenSegs, fg, fgHeight, fgLiquidHeight, headerHeightRef, mainHeightRef,
showInteractions }`. The JSX loop becomes mode-free.

The component must stay one instance across print, since splitting it would remount cells and re-fire
`dayCellDidMount`. So keep one component and one measurement hook; only the placement moves.

**Effect.**

- Readability: better. The main win.
- Size: about neutral.
- Speed: neutral.

**Effort and risk.** M. Low risk: the print specs and DOM snapshots cover it. Confidence: **medium**.

---

## 10. The header-tier model builds render props in two phases, through a 13-parameter positional builder

**System.**

- `day-table/header-tier.ts`:
  - `buildDateDataConfigs` takes 13 positional parameters, 6 of them defaulted (161-176).
  - `buildDateRowConfig` calls it with four `undefined`s in a row (115-128).
  - `isMajor` is set after the build ("HACK mutate isMajor", 83-93).
  - Render props get placeholders: `isSticky: false, // HACK. gets overridden` (191, 241).
- Premium does the same: `resource-day-table/header-tier.ts:115-131` passes `1, // rowSpan` into the
  `colSpan` slot, and `isNarrow: false` / `level: 0` placeholders (231-232).
- `DayGridHeaderCell.tsx:121-142` finishes the render props with `as unknown as` casts.

**What's wrong.**

- The data model and the render props are tangled: the tier builders produce half-made render props that
  the cell completes.
- `isSticky` is never overridden. It isn't in `DayHeaderInfo` (`info-types.ts:10-24`), yet `isSticky:
  false` reaches every `dayHeader*` callback through the spread. The same is true on main.
- Positional `undefined` runs and a mislabeled argument make the premium call sites easy to break.

**Proposed change.**

- Tier builders return cell data only: `{ key, dateMarker, dateMeta, colSpan, isMajor, hasNavLink,
  extraRenderProps, attrs, a11yText }`. The options object replaces the trailing positional parameters,
  and `isMajor` is computed in the builder from `majorUnit`.
- `DayGridHeaderCell` builds the final render props in one place.
- Drop the `isSticky` placeholder. It's an undocumented key, so dropping it is a small user-visible change
  for anyone reading `arg.isSticky`; call it out in the changelog, or keep it and document it.

**Effect.**

- Readability: better.
- Size: −50 to −150 B.
- Speed: neutral.

**Effort and risk.** S–M. Low risk (DOM snapshots). Confidence: **medium**.

---

## 11. Internal signals travel as public listener options

**System.**

- The internal listeners are declared in `CALENDAR_LISTENER_REFINERS`, `options/options.ts:2268-2275`:
  `_unmount`, `_beforeprint`, `_afterprint`, `_noDateSelect`, `_noEventDrop`, `_noEventResize`,
  `_timeScrollRequest`. Premium adds `_resourceScrollRequest` (`premium-common/options.ts:482`).
- They're typed into the public `CalendarListeners` (`api/public-types.ts:1`).
- The store's emitter carries them: `CalendarApiImpl.ts:476`, `TimeGridLayout.tsx:130`,
  `TimelineLayoutNormal.tsx:214`, `useResourceTimelineScroll.ts:517-518`, `CalendarInner.tsx:266`.
- The LWC wrapper derives DOM events from listener names (`plugin-types.ts:64-66`).

**What's wrong.** Commands to the current layout ("scroll to this time") and lifecycle notices share a
channel and a type with user callbacks. Any user can set `_timeScrollRequest` as an option, and the names
show up in public typings and in whatever LWC redispatches. Specs observe no-ops through `_noEventDrop` and
the like (for example `vanilla-tests/src/event-render/print.ts`), which ties tests to the public channel.

**Proposed change.**

- A small internal signal emitter on the store (in `CalendarServices` from finding 4), typed
  separately, for `_timeScrollRequest`, `_resourceScrollRequest`, print and unmount.
- Tests that need the `_no*` signals subscribe to it through a test-only export.
- Removing the names from `CalendarListeners` touches the public types, so that part is your call. They're
  underscored and undocumented.

**Effect.**

- Readability: a clear split between internal and public.
- Size: −50 to −100 B (eight refiners go).
- Speed: neutral.

**Effort and risk.** S–M. Low risk in code; the public-typings question is the deciding one.
Confidence: **medium**.

---

## Looked at, and fine

- **The store pipeline** (`CalendarStore.ts` `reduce()` stages, the mount gating, the effect queue): clear
  and well documented, apart from the data shape (finding 4). The options refiner cache
  (`options/refiner.ts`) is sound; St2's copy-paste between the calendar and view loops stays, as already
  decided.
- **The render-hook toolkit** (`render-hook/CustomContent.tsx`, `useRenderHookEl.ts`, `useMountHooks.ts`):
  small, single-purpose. S7 (one entity component) is already on the plan; I have no new argument for or
  against it.
- **Hit targets** (`interactions/useHitTarget.ts`, `HitTargetRegistry.ts`): a clean adapter. The
  live-getter design avoids stale props.
- **`useInitialScroll`, `useScrollerSyncer`, `Scroller`**: good primitives. The timelines should use or
  mirror them (finding 2).
- **The day-table pipeline after D1–D3** (`day-table/`, premium `resource-day-table/projection.ts`): clear,
  apart from the resource split duplication (finding 3).
- **The now timers** (`now/useNow.ts`, `NowTimerRunner.ts`, `CalendarNowManager.ts`): only views call
  `useNow`; the start/stop discipline is right.
- **The API layer after St3b** (`CalendarApiImpl.ts`, premium's prototype patches): main's shape, and fine.
  Stable wrappers are phase 12's, tabled.
- **The plugin-hook surface** (`plugins/plugin-types.ts`): large and flat, and most hooks serve only the
  resource plugin. But it's the public plugin-authoring contract, so I'd leave it.
- **`ViewContainer` vs `createViewHookComponent`** (`views/ViewContainer.tsx`, `views/view-config.tsx:81`):
  duplicated, but already an S8 item and a TODO.
- **Interactions** (`interaction-plugin/`): main's design. The one fragility, "same calendar" decided by
  context identity, is under finding 4.
- **Found in passing, not architecture:** `getButtonState()` gives `nextYear` the text `prevYearText`
  (`api/CalendarApiImpl.ts:523`). The same code is on main.
- **Found in passing:** `views/ViewContainer.tsx:11` and `views/view-config.tsx:13` import `joinClassNames`
  from `../public-api`, and `events/event-crud.ts:5` and `event-sources/option-change-handlers.ts:2` import
  from `../index`. Internal modules importing entry points invites import cycles. These are one-line fixes.
