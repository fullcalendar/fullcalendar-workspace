# Architecture Review (Gemini 4 Neon, 2026-12-09)

Read-only review of `standard/packages/preact/src` (excluding `locales/` and `themes/`) and `premium/packages/preact-scheduler/src` on `t3/component-data-architecture-review`, honoring the constraints in `planning/architecture-review-brief.md` and the settled decisions in `planning/size-perf-plan.md`.

---

## Findings (most important first)

### 1. `ResourceTimelineLayoutNormal` and `useResourceTimelineScroll`: god-component, god-hook, and mid-render mutable geometry

1. **System**
   - `premium/packages/preact-scheduler/src/resource-timeline/components/ResourceTimelineLayoutNormal.tsx` (1,195 LOC; key lines: 176–269, 470–640, 912–941)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/useResourceTimelineScroll.ts` (579 LOC; key lines: 37–93, 94–577)
   - `premium/packages/preact-scheduler/src/resource-timeline/virtual/virtualizer.ts` (lines 10–78)

2. **What's wrong**
   - `ResourceTimelineLayoutNormal` owns six loosely related concerns in one 1,195-line function: three `ScrollerSyncer` lifecycles, four `Virtualizer` caches (with `groupCols` and `timeHeaders` arrays mutated in place during render), header/body/filler scrollbar sizing, ARIA proxy-row calculation, hit-target registration, and both the spreadsheet and timeline pane JSX trees.
   - **Fragile four-step mid-render mutation of `geometryRef`**: `geometryRef.current` is shallow-copied and overwritten five times during a single render pass (lines 186, 514, 534, 597, 639) because different render-time helpers (`Virtualizer` callbacks, `computeEntityScroll`, `computeTimeScroll`) read subsets of `geometryRef.current` partway through the render. Worse, line 542 intentionally depends on `prevMaxVScroll` from the *previous* render (captured at line 533 before line 639 writes the new `maxVScroll`). Reordering statements inside render silently breaks virtualization or scroll clamping.
   - **Render-time state mutation and duplicate work**: line 520 calls `scroll.updateEstimatedRowHeight()` during render, mutating `ctrl.estimatedRowHeight` and `ctrl.queuedEntityScroll` (which would leak if a concurrent render is discarded). Lines 915–919 call `timeHeaderVirtualizers[rowIndex].computePositions(...)` twice in a row whenever `shift` is truthy, discarding the second return value.
   - `useResourceTimelineScroll` (579 LOC) packs four distinct state machines into one mutable `ctrl` object: row-height `RefMap` storage + median height estimation, scroll-slack compensation, vertical entity-anchor scroll (with `cutShortEntityScrollY`, `queuedEntityScroll`, and `afterRender`), and horizontal time scroll. It communicates back to the layout through six shared mutable handles (`geometryRef`, `syncers`, `virtualizers`, `windowTracker`, `rerender`, `scrollRef`), making ownership and execution order very hard to trace.

3. **Proposed change**
   - Split `useResourceTimelineScroll` into three focused hooks with clear unidirectional inputs:
     - `useResourceRowHeights({ virtualization, isVerticalScrolling, isScrolling, scrollY, onHeightChange })`: owns `dataGridEntityInnerHeightMap`, `timeEntityInnerHeightMap`, `getRowHeight`, and median `estimatedRowHeight` (updating the median in a layout effect or height-change handler rather than mutating during render).
     - `useTimelineTimeScroll(...)`: shared with `TimelineLayoutNormal` (see Finding 4) for `{ time, x }`, `_timeScrollRequest`, `maxHScroll` clamping, and `scrollRef` handoff.
     - `useResourceEntityScroll(...)`: focused solely on entity anchoring (`entityId`/`fromBottom`), `cutShortEntityScrollY`, and scroll slack.
   - Replace the incremental `geometryRef.current = { ... }` mutations with a single pure `computeResourceTimelineGeometry(...)` pass that returns an immutable `geometry` object passed explicitly to the virtualizers and scroll helpers, syncing `geometryRef.current` once (ideally in `useLayoutEffect` for async handlers, while render-time virtualizer reads use local variables).
   - Remove the redundant second `timeHeaderVirtualizers[rowIndex].computePositions(...)` call at lines 917–919.
   - Extract `<ResourceSpreadsheetPane>` and `<ResourceTimelineTimePane>` subcomponents (or pure render functions if avoiding extra component boundaries in Preact) so the top-level layout reads as a clear composition.

4. **Effect**
   - **Readability & future development**: Major win in the hardest-to-maintain file in the repo; eliminates hidden render-order dependencies and untangles row measurement from scroll slack and time scrolling.
   - **Size & speed**: Scheduler bundle roughly −200 to −400 B min+gzip once time-scroll deduplicates with `TimelineLayoutNormal`. Slightly faster on timeline renders (removes duplicate header `computePositions` calls and 5 object spreads per render).

5. **Effort and risk**
   - **Effort**: L | **Risk**: M–H (scroll slack, median height updates, and `<Activity>` remounts have subtle timing invariants) | **Confidence**: High.

---

### 2. Two-era event splitting and slicing (`Splitter` and `Slicer` OOP base classes vs functional day-table pipeline)

1. **System**
   - `standard/packages/preact/src/event-segs/Splitter.ts` (142 LOC)
   - `standard/packages/preact/src/event-segs/Slicer.ts` (lines 37–140: abstract class `Slicer`)
   - `standard/packages/preact/src/protected-api.ts` (lines 58–59, 171–172)
   - `premium/packages/preact-scheduler/src/resource/ResourceSplitter.ts` (33 LOC)
   - `premium/packages/preact-scheduler/src/resource/validation.ts` (lines 4–29)
   - `premium/packages/preact-scheduler/src/timeline/TimelineLaneSlicer.ts` (185 LOC)
   - `premium/packages/preact-scheduler/src/timeline/components/TimelineView.tsx` (lines 57–67)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/ResourceTimelineView.tsx` (lines 125–138)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/lane/ResourceLane.tsx` (lines 68–78)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/ResourcePrintRow.tsx` (lines 56–81)
   - `premium/packages/preact-scheduler/src/resource-day-table/slicing.ts` (lines 289–314)

2. **What's wrong**
   - After Phase 7b and D1–D3, **zero** views in `standard` use the `Splitter` or `Slicer` abstract classes—every subclass (`ResourceSplitter`, `TimelineLaneSlicer`) lives in `premium`. Yet both abstract classes stay in `standard/packages/preact/src/event-segs/` and are re-exported on `FullCalendar.ProtectedApi`, forcing every standard-only user to ship OOP base-class machinery it never calls.
   - **Duplicated splitting logic**: `resource-day-table/slicing.ts:289–314` (`splitEventStore`) re-implements `Splitter._splitEventStore` (`Splitter.ts:81–106`) with slightly different key-hash handling.
   - **Throwaway memoizer allocation on every drag/select move**: `isPropsValidWithResources` (`resource/validation.ts:5`) executes `new ResourceSplitter()` on every validation call (every pointer hit update during drag/resize/select), allocating five `memoize` closures and an `eventUiBuilders` map, calling `splitProps` once, and discarding them.
   - **Leaky variadic `...extraArgs` tunnel**: `TimelineLaneSlicer` extends `Slicer<TimelineRange, [DateProfile, DateProfileGenerator, TimelineDateProfile, DateEnv]>`, forcing all four callers (`TimelineView:58–67`, `ResourceTimelineView:129–138`, `ResourceLane:69–78`, `ResourcePrintRow:72–81`) to repeat the same 8-argument `sliceProps(...)` call passing `dateProfile` **twice** (explicitly lamented in comments: `// wish we didn't have to pass in the rest of these args...`).
   - Unlike the day-table hooks, `TimelineLaneSlicer` does not reuse `EventRenderRange` objects across reslices (`createEventRangeReuse`), so editing one event in a resource lane invalidates `eventRange` identity for every event in that lane.

3. **Proposed change**
   - Keep only the pure slicing helper functions (`sliceEventRangesToSegs`, `buildBusinessHourRanges`, `sliceMutatedRanges`, `sliceDateSpanToSegs`, `intersectDateSpan`, `computeActiveRange`) in `standard/packages/preact/src/event-segs/`, and delete both abstract classes (`Slicer` and `Splitter`) from `standard` and `protected-api.ts`.
   - In `premium/packages/preact-scheduler/src/resource/`: replace `ResourceSplitter` with a pure `splitPropsByResource(props, resourceStore)` (sharing `splitEventStoreByResource` with `resource-day-table/slicing.ts`) plus a small `useSplitResourceProps` hook for `ResourceTimelineView` that retains per-category memoization and per-resource `eventUiBases` stability. `isPropsValidWithResources` calls the pure function directly.
   - In `premium/packages/preact-scheduler/src/timeline/`: replace `TimelineLaneSlicer` with a `useTimelineLaneSegs(props, dateProfile, tDateProfile, context)` hook (parallel to `useDayTableSegs`), calling standard's pure slicing functions directly with typed parameters and optionally plugging in `createEventRangeReuse`.

4. **Effect**
   - **Readability & future development**: Unifies standard and premium onto one functional splitting/slicing architecture; removes the `...extraArgs` / duplicate-`dateProfile` ceremony at 4 call sites and eliminates duplicated store splitting.
   - **Size & speed**: Standard bundle shrinks by roughly −700 to −1,000 B min+gzip (`Splitter` + `Slicer` classes and their `protected-api` bindings drop out); scheduler bundle neutral to −100 B. Faster during resource drag/select validation (no throwaway `new ResourceSplitter()` + 5 `memoize` closures per hit update) and fewer event re-renders if `createEventRangeReuse` is added.

5. **Effort and risk**
   - **Effort**: M | **Risk**: L–M (self-contained inside `protected-api` and premium; verify `eventUiBases` memo identity in `ResourceTimelineView` so render-hook counts stay unchanged) | **Confidence**: High.

---

### 3. Store pipeline coupling: action-type whitelists for `dateProfile` changes, stage-11 in-place mutation for timezones, and `getCurrentData()` traps

1. **System**
   - `standard/packages/preact/src/store/CalendarStore.ts` (lines 380–452, 503–529, 571–596, 636–648, 702–736)
   - `standard/packages/preact/src/store/reducers/event-sources.ts` (lines 42–50, 75–89)
   - `standard/packages/preact/src/store/reducers/event-store.ts` (lines 64–72, 101–104)
   - `premium/packages/preact-scheduler/src/resource/store/reducers/resource-source.ts` (lines 27–33)
   - `standard/packages/preact/src/event-sources/option-change-handlers.ts` (lines 16–64)
   - `premium/packages/preact-scheduler/src/resource/option-change-handlers.ts` (lines 7–16)

2. **What's wrong**
   *(Respecting that render-time reduction and direct fetching without an effects layer are settled decisions.)*
   - **Fragile cross-package action whitelists**: Three separate reducers (`event-sources.ts:42`, `event-store.ts:64`, `resource-source.ts:27`) all carry the same `// TODO: how do we track all actions that affect dateProfile :(` comment and manually switch on `PREV | NEXT | CHANGE_DATE | CHANGE_VIEW_TYPE | REFRESH_DATE_PROFILE`. Every new action that can change `dateProfile` has to be remembered in 3+ reducers across 2 packages. Worse, when `dateProfile` rebuilds due to a generator/option change (`CalendarStore.ts:509–511`, e.g. `SET_OPTION` on `validRange` or `duration`, or React prop update via `IDLE`), none of those five action types match, so sources and recurring events do not react to the new `activeRange`!
   - **Stage-11 backwards mutation (`// HACK`)**: `reduceLate` (`CalendarStore.ts:720–725`) detects `timeZone` changes *after* stages 7, 8, 9, and 10 have finished, then mutates `newState` and `newData` in place (`newState.eventSources = newData.eventSources = ...`). Because `captureLoading` (stage 9) already ran before `reduceEventSourcesNewTimeZone` sets `isFetching: true`, the loading transition is missed on that reduction; `eventUiBases` (stage 7) ran on pre-refetch sources; and plugin slices (stage 8) never see the timezone change.
   - **Confusing `newData` vs `getCurrentData()` contract in `optionChangeHandlers`**: Stage 11 passes `newData` as `context` (`CalendarStore.ts:732`), while `newData.getCurrentData()` still returns `prevData` (`CalendarStore.ts:705`). Handlers rely on this undocumented split (`context.getCurrentData().eventSources` for old state, `context.calendarApi` for dispatches). In `premium/.../resource/option-change-handlers.ts:8`, `context.getCurrentData().resourceSource._raw` also lacks a null guard and throws if `resources` was initially absent and later provided.
   - **Split stale-fetch gating**: Both `event-sources.ts:248` and `event-store.ts:103` (`// TODO: wish this logic was always in event-sources`), and `resource-source.ts:123` + `resource-store.ts:44`, duplicate `fetchId === source.latestFetchId`, forcing store reducers to depend on the *post-reduced* source slice.

3. **Proposed change**
   - Compute `didDateProfileChange = Boolean(prevState && prevState.dateProfile !== dateProfile)` (or `activeRange` changed, keeping exact existing behavior for `IDLE`/option changes where tested, or intentionally fixing option-driven `dateProfile` changes behind a spec) in stage 4 and pass a single `dateProfileChanged` flag to `reduceEventSources`, `reduceEventStore`, and plugin reducers' `contextAndState` instead of repeating the 5-action switch list.
   - Move the `timeZone` change check (`prevData && prevData.calendarOptions.timeZone !== optionsData.calendarOptions.timeZone`) directly into stage 5/6 (`reduceEvents`), so timezone refetching and rezoning happen in topological order before derived UI bases, plugin slices, and `captureLoading`—deleting the `// HACK` in-place mutation in `reduceLate`.
   - Give `optionChangeHandlers` an explicit signature `(newVal, newData, prevData)` (or pass `prevState` explicitly) instead of relying on `newData.getCurrentData()` returning `prevData`, and guard `resourceSource?._raw` in `handleResources`.

4. **Effect**
   - **Readability & future development**: Makes the 11-stage reduction pipeline genuinely top-down with no backwards mutations; adding new navigation/profile actions no longer requires editing reducers in two packages; eliminates a subtle `getCurrentData()` trap and a null-dereference bug.
   - **Size & speed**: Slightly smaller (~−50 to −150 B min+gzip); runtime speed unchanged.

5. **Effort and risk**
   - **Effort**: M | **Risk**: M (timezone refetch and `loading` callback ordering are tightly tested by `data-layer-order.ts`; verify exact firing order) | **Confidence**: High.

---

### 4. Fragmented scroll management across views (`useInitialScroll` / `useScrollerSyncer` vs bespoke Timeline and ResourceTimeline scroll machines)

1. **System**
   - `standard/packages/preact/src/scrollgrid/useInitialScroll.ts` (168 LOC)
   - `standard/packages/preact/src/scrollgrid/useScrollerSyncer.ts` (42 LOC)
   - `premium/packages/preact-scheduler/src/timeline/components/TimelineLayoutNormal.tsx` (lines 119–255)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/useResourceTimelineScroll.ts` (lines 397–455, 488–574)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/ResourceTimelineLayoutNormal.tsx` (lines 221–249)
   - `standard/packages/preact/src/timegrid/components/TimeGridLayout.tsx` (lines 98–135)

2. **What's wrong**
   - Standard layouts (`DayGridLayout`, `TimeGridLayout`, `MultiMonthView`) use `useInitialScroll` + `useScrollerSyncer`. Both premium timeline layouts (`TimelineLayoutNormal`, `ResourceTimelineLayoutNormal`) bypass **both** hooks: they manually construct and destroy `ScrollerSyncer`s in custom `useLayoutEffect`s and each maintains its own ~120-line horizontal time-scroll state machine (`{ time, x }`, `_timeScrollRequest`, `scrollTimeReset`, `maxHScroll` clamping, print-survival via `initialScroll`/`scrollRef`, `<Activity>` remount handling via `hasMountedRef`).
   - The two timeline time-scroll implementations have already drifted subtly:
     - `TimelineLayoutNormal:136` prefers `x` over `time` (`if (x == null && time != null)`) and gates user scrolls on `isDevice`;
     - `useResourceTimelineScroll:442` prefers `time` over `x`, ignores `isDevice` (`// HACKY`), and clears `time` inside a 10 ms debounce;
     - both carry `// overcome border. TODO: DRY this up` (`TimelineLayoutNormal.tsx:140`, `useResourceTimelineScroll.ts:446`).
   - `useScrollerSyncer` doesn't return its syncer ref (it only writes an optional `outRef` inside a `useLayoutEffect`), which forces callers that also attach scroll listeners in effects (like `ResourceTimelineLayoutNormal`) to bypass it and hand-manage `ScrollerSyncer` lifecycles.

3. **Proposed change**
   - Have `useScrollerSyncer(isHorizontal, scrollerRefs, outRef?)` return `RefObject<ScrollerSyncerInterface | null>` (and construct the syncer synchronously in `useLayoutEffect` before downstream hooks' effects), so `TimelineLayoutNormal` and `ResourceTimelineLayoutNormal` use it instead of hand-managing `new ScrollerSyncer(...)` + `handleChildren` + `destroy`.
   - Extend `useInitialScroll` (or layer a small `usePersistedTimeScroll` in premium on top of `useInitialScroll`) with optional external state handoff (`initialTarget` / `onTargetChange` for the view's `scrollRef` across print unmounts) and `_timeScrollRequest` subscription. Use it in `TimelineLayoutNormal` and for the horizontal axis of `ResourceTimelineLayoutNormal`, leaving `useResourceTimelineScroll` solely for vertical entity anchoring + slack.

4. **Effect**
   - **Readability & future development**: Eliminates two duplicate time-scroll state machines and manual `ScrollerSyncer` lifecycles; scroll fixes (like `#8093` and `#8112`) apply uniformly across views.
   - **Size & speed**: Scheduler bundle shrinks ~−300 to −500 B min+gzip; standard bundle ~+30 to +60 B (net win for scheduler, negligible in standard); runtime speed neutral.

5. **Effort and risk**
   - **Effort**: M | **Risk**: M (careful with `ResourceTimelineLayoutNormal`'s debounced virtualizer scroll callback and print clip-start restoration) | **Confidence**: High.

---

### 5. Duplicated TimeGrid layout geometry and repeated table chrome across all nine layouts

1. **System**
   - `standard/packages/preact/src/timegrid/components/TimeGridLayoutNormal.tsx` (478 LOC; lines 80–158, 163–317, 451–460)
   - `standard/packages/preact/src/timegrid/components/TimeGridLayoutPannable.tsx` (632 LOC; lines 89–215, 218–426, 492–504, 602–611)
   - `standard/packages/preact/src/daygrid/components/DayGridLayoutNormal.tsx` (lines 57–125)
   - `standard/packages/preact/src/daygrid/components/DayGridLayoutPannable.tsx` (lines 77–150)
   - `standard/packages/preact/src/daygrid/components/DayGridLayoutPrint.tsx` (lines 48–105)
   - `standard/packages/preact/src/multimonth/components/SingleMonth.tsx` (lines 225–288)
   - `premium/packages/preact-scheduler/src/timeline/components/TimelineLayoutNormal.tsx` (lines 300–400)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/ResourceTimelineLayoutNormal.tsx` (lines 658–704, 782–827, 853–969, 973–1170)

2. **What's wrong**
   *(Respecting the S4a decision: keep Normal and Pannable as separate layout components rather than merging them behind `isPannable` branches.)*
   - `TimeGridLayoutNormal` (478 LOC) and `TimeGridLayoutPannable` (632 LOC) duplicate ~120 lines of identical derived geometry (`useTimeGridAxis`, `nowIndicatorDayDate`, `borderless*`, `verticalScrolling`, `tableHeaderSticky`, `computeSlatHeight`, `useSlatHeightReport`, `totalSlatHeight`, `rowsNotExpanding`, `printStackEnabled`, `absPrint`, `simplePrint`, `forcedBodyHeight`, `computeDayGridColumns`) plus identical child prop wiring for `TimeGridAllDayLane`, `TimeGridCols`, `TimeGridSlatHeader`, `TimeGridSlatLane`, and `TimeGridNowIndicatorArrow`.
   - Duplication has already caused **live behavioral drift** between the two copies:
     - `TimeGridLayoutNormal:94–106` wraps `setTotalWidth` in `settleRequestAnimationFrame` to prevent a `ResizeObserver loop` warning when all-day event widths change, while `TimeGridLayoutPannable:99` uses raw `useMeasuredState()`.
     - `TimeGridLayoutNormal:122` guards `endScrollbarWidth` with `!forPrint`, while `TimeGridLayoutPannable:169–171` omits `!forPrint` and hardcodes `- (axisWidth + 1) // +1 for hardcoded divider!`.
     - Similarly, `DayGridLayoutNormal:62` clamps `if (endScrollbarWidth < 3) endScrollbarWidth = 0`, whereas `DayGridLayoutPannable:77` does not.
   - Across all nine table layouts (standard + premium), the exact same table-chrome boilerplate—`tableHeaderClass`, `tableBodyClass`, end-scrollbar `<div className={fillerClass} style={{ minWidth: endScrollbarWidth }} />`, bottom filler divs, and `dayHeaderDividerClass`/`slotHeaderDividerClass`—is hand-constructed ~35 times.

3. **Proposed change**
   - Keep `TimeGridLayoutNormal` and `TimeGridLayoutPannable` as separate JSX layouts (preserving S4a's readability lesson), but extract:
     1. `useTimeGridLayoutMetrics(props, options, clientWidth, clientHeight, dayMinWidth?)` (absorbing `useTimeGridAxis` + `useSlatHeightReport` + the ~15 shared derived values) so both TimeGrid layouts share one source of truth for slat/print/column geometry.
     2. Small, focused shared table-chrome helpers/components in `standard/packages/preact/src/scrollgrid/` (or `views/`): `computeEndScrollbarWidth(totalWidth, clientWidth, offset?, forPrint?)`, `buildTableChromeClasses(options, { borderless, isSticky, multiMonthColumns })`, and tiny `<TableEndFiller>` / `<HeaderDivider>` components (or plain render helpers so Preact doesn't pay extra component instances per table—only ~2–4 instances per calendar anyway, so components are virtually free).

4. **Effect**
   - **Readability & future development**: Removes ~350 lines of repetitive chrome and layout-math duplication without introducing branch-heavy merged layouts; eliminates scrollbar/print drift between Normal and Pannable.
   - **Size & speed**: Roughly −200 to −400 B min+gzip across standard + scheduler; speed neutral (tables mount once per view).

5. **Effort and risk**
   - **Effort**: M | **Risk**: L (DOM stays byte-identical; easy to check with DOM snapshots) | **Confidence**: High.

---

### 6. Child-to-parent measurement aggregation boilerplate (`RefMap` + `afterSize` + `isActiveRef` + manual dedup/unmount)

1. **System**
   - `standard/packages/preact/src/daygrid/components/DayGridHeaderRow.tsx` (lines 34–67)
   - `standard/packages/preact/src/timegrid/components/useTimeGridAxis.ts` (lines 20–91)
   - `standard/packages/preact/src/timegrid/components/TimeGridLayoutPannable.tsx` (lines 106–142)
   - `standard/packages/preact/src/daygrid/components/DayGridRows.tsx` (lines 63–68)
   - `standard/packages/preact/src/daygrid/components/DayGridCell.tsx` (lines 271–345: `useBodyHeights`)
   - `standard/packages/preact/src/layout/resize-observer.ts` (lines 138–177)
   - `premium/packages/preact-scheduler/src/timeline/components/TimelineHeaderRow.tsx` (lines 36–98)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/spreadsheet/HeaderCells.tsx` (lines 24–118)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/spreadsheet/ResourceSubrow.tsx` (lines 46–80)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/lane/ResourceLane.tsx` (lines 80–128)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/ResourceTimelineLayoutPrint.tsx` (lines 73–118)

2. **What's wrong**
   *(Note: `size-perf-plan.md` ruled out a standalone `useIsActive()` hook; the real issue here is the missing measurement-aggregation abstraction, not just `isActiveRef`.)*
   - Leaf measurement has a clean abstraction (`useReportedSize`), but **parent aggregation** of child measurements has none. Eight+ components hand-roll the same 30–40 line imperative pattern: `isActiveRef`, `useState(() => new RefMap(...))`, `afterSize(...)`, a manual max-reduction loop, a `reportedRef` deduplicator, and unmount cleanup resetting `reportedRef` and calling `setRef(targetRef, null)`.
   - Because each site re-implements this lifecycle by hand, real inconsistencies and bugs have crept in:
     - **Conflicting `isActiveRef` initialization**: `ResourceLane:84`, `ResourceTimelineLayoutNormal:136`, and `ResourceTimelineLayoutPrint:78` initialize `isActiveRef` to `true` (because child layout effects report before the parent's), while `DayGridHeaderRow:35`, `TimelineHeaderRow:37`, `HeaderCells:24`, `ResourceSubrow:47`, and `useTimeGridAxis:23` initialize it to `false` (relying on `afterSize` deferring past mount, except under `flushSyncWithSizeBatching` or `<Activity>`!).
     - **Missing unmount reset**: `ResourceSubrow:74–80` forgets to reset `currentInnerHeight` and report `null` to `props.innerHeightRef` on unmount (unlike `DayGridHeaderRow:64–65` and `HeaderCells:115–116`), leaving stale values after `<Activity>` hide/show.
     - **Missing deduplication**: `TimelineHeaderRow:54, 67` carries `// TODO: ensure not equal?` and unconditionally calls `setRef` + `setInnerHeight(max)` even when `max` hasn't changed.
     - **Single-listener limitation in `watchSize`**: `resize-observer.ts:139` enforces `PRECONDITION: element can only have one listener attached`, which forces `DayGridCell` (`useBodyHeights`, 75 lines) to duplicate `useReportedSize`'s entire `ResizeObserver` attach/detach lifecycle just to derive both `headerHeight` and `mainHeight` from one element's resize.
     - `DayGridRows:63–67` creates a second `RefMap` purely to proxy values to `props.rowHeightRefMap` (`// HACKy way of syncing RefMap results with prop`).

3. **Proposed change**
   - Add a `useMeasuredMaxRef<K>(targetRef, options?: { ignoreDeletes?, filterKeys?, onMax? })` (or lower-level `useMeasuredRefMap<K, R>(reduce, onResult, options?)`) hook in `standard/packages/preact/src/layout/` that encapsulates:
     - the `RefMap`, `afterSize` scheduling, correct active-mount gating, result deduplication, and cleanup (`setRef(targetRef, null)` + clearing cached result on unmount, re-reporting on `<Activity>` remount).
   - Migrate the ~8 parent-aggregation sites (`DayGridHeaderRow`, `TimelineHeaderRow`, `HeaderCells`, `ResourceSubrow`, `useTimeGridAxis`, `TimeGridLayoutPannable`, `ResourceTimelineLayoutPrint`) onto it.
   - Extend `useReportedSize` with an optional `onMeasure?: (el: HTMLElement, width: number, height: number) => void` (or allow a secondary callback in `watchSize`) so `DayGridCell`'s `useBodyHeights` reuses `useReportedSize` instead of duplicating 75 lines of observer plumbing.

4. **Effect**
   - **Readability & future development**: Replaces ~250 lines of error-prone lifecycle boilerplate with declarative 3–5 line hook calls; fixes `ResourceSubrow` unmount reset and `TimelineHeaderRow` dedup; eliminates the `isActiveRef(true)` vs `isActiveRef(false)` footgun.
   - **Size & speed**: Roughly −250 to −450 B min+gzip combined across standard and scheduler; runtime speed neutral (identical `RefMap` + `afterSize` runtime work, plus skips redundant `setRef` in `TimelineHeaderRow`).

5. **Effort and risk**
   - **Effort**: M | **Risk**: L (verify print-mode immediate acquisition under `flushSyncWithSizeBatching` and `<Activity>` remount specs) | **Confidence**: High.

---

### 7. Plugin system & cross-package extensions: 5x hook repetition, `EventImpl.prototype.setProp` monkey-patching, and `CalendarInner` plugin lifecycle leaks

1. **System**
   - `standard/packages/preact/src/plugins/plugin-types.ts` (lines 27–106)
   - `standard/packages/preact/src/plugins/plugin-system.ts` (lines 5–162)
   - `premium/packages/preact-scheduler/src/resource/api/EventApi.ts` (lines 20–78)
   - `premium/packages/preact-scheduler/src/resource/api/CalendarApi.ts` (lines 28–123)
   - `standard/packages/preact/src/calendar/CalendarInner.tsx` (lines 221–267)
   - `premium/packages/preact-scheduler/src/adaptive/print-listeners.ts` (lines 10–21)

2. **What's wrong**
   - **Import-time prototype monkey-patching**: `resource/api/EventApi.ts:62–78` wraps `EventImpl.prototype.setProp` at module-import time solely because `EventImpl.setProp` (`EventImpl.ts:42–73`) checks only `EVENT_NON_DATE_REFINERS` / `EVENT_UI_REFINERS` and ignores `pluginHooks.eventRefiners`. Meanwhile `resource/api/CalendarApi.ts:28–123` mutates `CalendarApiImpl.prototype` globally on import, leaking resource methods onto non-resource calendars on the same page (forcing defensive `if (currentState.resourceStore)` guards). Any future plugin adding a settable event prop has to chain-wrap `EventImpl.prototype.setProp` too.
   - **Memory leak and stale plugins in `CalendarInner`**:
     - `CalendarInner.didMount` (`CalendarInner.tsx:224, 237`) instantiates `pluginHooks.calendarInteractions` and invokes `pluginHooks.contextInit` **only on mount**; `didUpdate` never reconciles them if `props.plugins` changes dynamically.
     - `contextInit` has no cleanup return convention, forcing `adaptive/print-listeners.ts:15` to call `context.calendarApi.on('_unmount', () => ...)` with an anonymous arrow function that is **never removed with `.off()`**. On every React Strict Mode double-mount or `<Activity>` hide/show cycle, another permanent `_unmount` handler accumulates on `store.emitter`.
     - `contextInit` (function + `_unmount` event) and `calendarInteractions` (class with `.destroy()`) are two incompatible mechanisms for the exact same "attach on calendar mount, clean up on unmount" lifecycle.
   - **32 hooks repeated 5 times**: Every plugin hook is listed in `PluginInput`, `PluginHooks`, `refinePluginDef`, `buildPluginHooks`'s initial object, and `combineHooks` (`plugin-system.ts:5` `// TODO: easier way to add new hooks? need to update a million things`), with inconsistent precedence rules (`hooks1 || hooks0` for `isPropsValid`/`cmdFormatter` vs `hooks0 || hooks1` for `initialView`/`elementDraggingImpl`/`scrollerSyncerClass`).

3. **Proposed change**
   - Teach `EventImpl.setProp` to check `this._context.pluginHooks.eventRefiners[name]` as a fallback before warning, and delete the `EventImpl.prototype.setProp` monkey-patch in `resource/api/EventApi.ts`. (Keep `CalendarApiImpl.prototype` methods in `resource/api/CalendarApi.ts` rather than reviving St3b's rejected `store.actions` forwarder layer.)
   - Let `contextInit` return an optional cleanup `(() => void) | void` (or unify `contextInit` and `calendarInteractions` into one mount-cleanup effect in `CalendarInner` keyed on `[props.pluginHooks]`), so dynamic `plugins` changes clean up and re-initialize properly and `adaptive/print-listeners.ts` simply returns its cleanup function instead of leaking `_unmount` listeners.
   - Replace the three 32-key boilerplate blocks in `plugin-system.ts` with a small declarative merge-kind map (`array` / `object` / `first` / `last` + custom for `views`/`premiumReleaseDate`), preserving exact merge semantics and public/LWC key names (`listenerRefiners`, `optionRefiners`, `deps`).

4. **Effect**
   - **Readability & future development**: Fixes a real Strict Mode / `<Activity>` listener leak, removes fragile prototype wrapping for `EventImpl.setProp`, makes dynamic plugin changes behave correctly, and cuts `plugin-system.ts` boilerplate in half.
   - **Size & speed**: Standard bundle ~−250 to −400 B min+gzip; scheduler ~−50 B; speed neutral (and avoids growing `_unmount` listener arrays on remounts).

5. **Effort and risk**
   - **Effort**: S–M | **Risk**: L (verify LWC's static plugin-key inspection noted at `plugin-types.ts:64–66` is untouched, as `PluginInput` shape doesn't change) | **Confidence**: High.

---

### 8. Interaction system: fragile `ViewContext` identity checks, stale constructor-captured options, and duplicated `TimeGridAllDayLane` hit target / dead probe

1. **System**
   - `standard/packages/preact/src/interaction-plugin/interactions/EventDragging.ts` (lines 63, 170, 211, 261, 386, 416)
   - `standard/packages/preact/src/interaction-plugin/interactions/EventResizing.ts` (line 64)
   - `standard/packages/preact/src/interaction-plugin/interactions/DateSelecting.ts` (lines 31–32)
   - `standard/packages/preact/src/interactions/EventHovering.ts` (lines 40–45)
   - `standard/packages/preact/src/timegrid/components/TimeGridAllDayLane.tsx` (lines 19–107)
   - `standard/packages/preact/src/timegrid/components/TimeGridLayout.tsx` (lines 228–237)
   - `standard/packages/preact/src/daygrid/components/DayGridRows.tsx` (lines 95–155, 211–221)

2. **What's wrong**
   - **Same-calendar check compares ephemeral `ViewContext` object identity**: `EventDragging.ts` checks `initialContext === receivingContext` (lines 170, 211, 261, 386, 416) to distinguish a same-calendar drop from a cross-calendar transfer. `initialContext` is read live from `this.target.context`, while `this.receivingContext` is saved from `hit.context` during `handleHitUpdate`. Because `CalendarInner` builds a new `ViewContext` whenever *any* option or `viewApi` changes, a React prop update or `setOption` during a drag (e.g., inside `eventDragStart` or an async state update) makes `receivingContext !== initialContext` and misclassifies an intra-calendar drop as a cross-calendar `eventLeave` + `REMOVE_EVENTS` + `eventReceive` on the same calendar.
   - **Stale constructor-captured options**: `DateSelecting:31–32` captures `options.selectMinDistance` and `options.dragScroll` once in its constructor, and `EventDragging:63` / `EventResizing:64` capture `options.dragScroll` once. Dynamically toggling `dragScroll` or `selectMinDistance` via `setOption` or React props is silently ignored until the view remounts.
   - **Duplicated hit target and dead "+N more" height probe in `TimeGridAllDayLane`**:
     - `TimeGridAllDayLane` duplicates `DayGridRows`'s `useHitTarget` (`computeColFromPosition`, `isInert`, `dateSpan`, `getDayEl`) and overwrites incoming `rootElRef` / `heightRef` props (`/* BAD: these overwrite the props! */`, lines 85–87).
     - `TimeGridAllDayLane:20–32, 90–100` also duplicates the offscreen `<MoreLinkTrigger>` height probe for `resolveDayGridPlacementMode(...) === 'auto'`, even though `TimeGridLayout.tsx:228–237` (`getAllDayMaxEventProps`) unconditionally converts `dayMaxEvents: true` / `dayMaxEventRows: true` to `dayMaxEventRows: 5`—making the probe completely unreachable in TimeGrid.
   - **Dead code**: `EventHovering.handleEventElRemove` (`EventHovering.ts:40–45`) is never called or wired to anything.

3. **Proposed change**
   - In `EventDragging`, compare calendars by stable `calendarApi` identity (`initialContext.calendarApi === receivingContext.calendarApi`) rather than ephemeral `ViewContext` identity.
   - Refresh `dragging.autoScroller.isEnabled = options.dragScroll` and `dragging.minDistance = options.selectMinDistance || 0` inside `handlePointerDown` (matching how `eventDragMinDistance` and `delay` are already refreshed there).
   - Extract a shared `buildDayGridCellHit` / `useDayGridHitTarget` helper used by both `DayGridRows` and `TimeGridAllDayLane`, remove the unreachable "+N more" probe from `TimeGridAllDayLane`, and delete dead `EventHovering.handleEventElRemove`.

4. **Effect**
   - **Readability & future development**: Fixes two real dynamic-option / mid-drag bugs, removes dead probe/code, and keeps DayGrid and TimeGrid all-day hit logic in one place.
   - **Size & speed**: Standard bundle ~−150 to −250 B min+gzip; speed neutral (slightly less work per `TimeGridAllDayLane` mount without the unused `useReportedSize` hook).

5. **Effort and risk**
   - **Effort**: S | **Risk**: L | **Confidence**: High.

---

### 9. Hybrid class-in-`useState` components (`CalendarInner` and `Scroller`) mutating `instance.props` during render

1. **System**
   - `standard/packages/preact/src/calendar/CalendarInner.tsx` (lines 37–268)
   - `standard/packages/preact/src/scrollgrid/Scroller.tsx` (lines 52–263, 283–306)

2. **What's wrong**
   - When the remaining class components were converted, `CalendarInner` and `Scroller` kept full internal classes (`CalendarInnerState`, `ScrollerState`) stored in `useState(() => new XState())`, assigning `inner.props = props` (`CalendarInner.tsx:42`) and `scroller.props = props; scroller.forwardedRef = ref` (`Scroller.tsx:57–58`) **during render**.
   - **Concurrent / discarded render hazard**: Mutating `instance.props` during render means a discarded React render (Suspense, concurrent transition) overwrites the live instance's `props` with uncommitted values. Any callback ref, `ResizeObserver` ruler callback (`handleHRuler`/`handleVRuler` reading `this.props.clientWidthRef`), or hit-target registration (`this.props.pluginHooks.componentInteractions`) running before the next commit observes uncommitted props.
   - **Manual lifecycle & ref-forwarding emulation**:
     - `CalendarInner` emulates `componentDidMount`/`DidUpdate` via `prevPropsRef` inside an every-commit `useIsomorphicLayoutEffect` (which also caused the missed `pluginHooks` update in Finding 7) and uses class-bound `memoize(...)` instead of `useMemo`.
     - `ScrollerState` hand-implements React 19 callback-ref cleanup (`attachedRefCleanup`, `syncForwardedRef`, `detachForwardedRef`, lines 136–165), duplicates `watchWidth`/`watchHeight` + `_isUnmounting` lifecycle management (`handleHRuler`/`handleVRuler`, lines 167–215), and duplicates identical RTL scroll normalization math (`getNormalizedRtlScrollX` vs `getNormalizedRtlScrollLeft`, lines 283–306).
   - Both `CalendarInnerState` and `ScrollerState` are long-lived classes with ~15 private fields/methods each whose names survive minification (the same pattern addressed in `size-perf-plan.md` St1/St4).

3. **Proposed change**
   - Rewrite `CalendarInner` as an idiomatic function component: `useMemo` for `viewContext` and `viewPropsTransformers`, `useState(() => new HitTargetRegistry(() => props.getCurrentData().pluginHooks.componentInteractions))` (no render-time `this.props` read needed!), and separate `useIsomorphicLayoutEffect`s for plugin lifecycle (`[props.pluginHooks]`) and `syncController` + `propSetHandlers`.
   - Convert `ScrollerState` into a closure (`createScrollerHandle`) so its private fields minify, keep `props`/`forwardedRef` synced cleanly without clobbering on discarded renders (or gate ruler reports on committed refs), and collapse `getNormalizedRtlScrollX`/`getNormalizedRtlScrollLeft` into one shared `normalizeRtlScrollX` helper.

4. **Effect**
   - **Readability & future development**: Removes the last two pseudo-class components in the codebase; eliminates render-time mutation of live instance state; aligns `CalendarInner` and `Scroller` with the rest of the hooks codebase.
   - **Size & speed**: Standard bundle ~−200 to −350 B min+gzip (private field minification + RTL dedup); speed neutral.

5. **Effort and risk**
   - **Effort**: S–M | **Risk**: L–M (preserve `Scroller`'s early ref-attachment timing during `handleEl` before enclosing element ref callbacks, as noted in `refactor-roadmap.md:317`) | **Confidence**: High.

---

### 10. View-root and header-tier abstractions (`ViewContainer` vs `createViewHookComponent`, leaky `CellDataConfig` pipeline, duplicated sticky-header & spreadsheet-header cells)

1. **System**
   - `standard/packages/preact/src/views/ViewContainer.tsx` (91 LOC; lines 40–56)
   - `standard/packages/preact/src/views/view-config.tsx` (lines 78–122)
   - `standard/packages/preact/src/options/options.ts` (lines 2455–2486)
   - `standard/packages/preact/src/day-table/header-tier.ts` (lines 15–59, 83–92, 191, 241)
   - `premium/packages/preact-scheduler/src/resource-day-table/header-tier.ts` (lines 231–232)
   - `standard/packages/preact/src/daygrid/components/DayGridHeaderCell.tsx` (lines 121–185)
   - `standard/packages/preact/src/more-link/MorePopover.tsx` (lines 172–180)
   - `premium/packages/preact-scheduler/src/timeline/components/TimelineHeaderCell.tsx` (lines 81–103)
   - `premium/packages/preact-scheduler/src/resource-timeline/components/spreadsheet/SuperHeaderCell.tsx` (85 LOC) & `HeaderCell.tsx` (106 LOC)

2. **What's wrong**
   - **`ViewContainer` vs `createViewHookComponent` duplication and dropped mount hooks**: Both independently build `ViewDisplayInfo`, duplicate the 5-line `viewClass` + `viewSpec.optionDefaults.class*` + `viewSpec.optionOverrides.class*` workaround (forced because calendar-level `class`/`className` collides with view-level `class`/`className` in `options.ts`), and **both drop a callback** via `didMount: options.didMount || (options as any).viewDidMount // TODO: should call both` (and the same for `willUnmount`). If a theme defines `viewDidMount` and a custom view defines `didMount`, one silently disappears.
   - **Leaky, half-baked `CellDataConfig` pipeline**:
     - `day-table/header-tier.ts` and `resource-day-table/header-tier.ts` build `renderProps` filled with placeholder values (`isSticky: false // HACK. gets overridden`, `isNarrow: false // HACK. gets overridden later`, `level: 0 // HACK. gets overridden later`) and `buildDateRowConfigs` mutates `dataConfig.renderProps.isMajor = true` in place after construction (`header-tier.ts:83–92`).
     - `DayGridHeaderCell.tsx:123–139` then branches on `if (renderConfig.dayHeaderFormat)` as an implicit type tag to decide whether to format dates or pass `renderProps` through, mixing date formatting, sticky geometry, and rendering in one 317-line component.
   - **Duplicated sticky-header alignment math**: Centered sticky-label positioning (`calc(50% - ${innerWidth / 2}px)`) and `align` resolution are copy-pasted across `DayGridHeaderCell.tsx:144–184`, `TimelineHeaderCell.tsx:81–103`, and `MorePopover.tsx:175–180` (all with `TODO: DRY` comments).
   - **Duplicated spreadsheet header cell**: `SuperHeaderCell.tsx` (85 LOC) is a near-exact copy of `HeaderCell.tsx` without the resizer (`TODO: make more DRY with HeaderCell`).

3. **Proposed change**
   - Have `createViewHookComponent` delegate its outer wrapper / class / mount-hook logic to a shared `useViewContainerEl(renderProps, props)` (or render `<ViewContainer>` with `<CustomContent>` inside, checking DOM parity—note `ViewHookComponent` puts `CustomContent` on the root `div`, so a shared hook `useViewContainer` keeps the exact 1-element DOM), and combine `didMount`/`viewDidMount` and `willUnmount`/`viewWillUnmount` with `mergeLifecycleCallbacks`.
   - Extract `resolveHeaderAlign(alignInput, info)` and `computeHeaderStickyCoord(align, stickyInput, innerWidth)` into a shared helper used by `DayGridHeaderCell`, `TimelineHeaderCell`, and `MorePopover`.
   - Make `CellDataConfig` a clean discriminated union (`kind: 'blank' | 'date' | 'resource'`) that carries typed raw data instead of pre-built objects with placeholder fields that get mutated or overwritten downstream.
   - Merge `SuperHeaderCell` into `HeaderCell` (supporting optional `colSpan` and `resizer={false}`).

4. **Effect**
   - **Readability & future development**: Fixes a real `didMount || viewDidMount` drop bug; replaces untyped placeholder/mutation hacks in header tiers with explicit discriminated data; removes duplicated sticky-header and spreadsheet-header code.
   - **Size & speed**: Roughly −200 to −350 B min+gzip across standard and scheduler; speed neutral.

5. **Effort and risk**
   - **Effort**: M | **Risk**: L (keep exact 1-element DOM on `ViewHookComponent`; verify `didMount` + `viewDidMount` combining doesn't break any spec expecting override) | **Confidence**: High.

---

### 11. Option merging, refiner coupling, and toolbar parsing in `options/refiner.ts`

1. **System**
   - `standard/packages/preact/src/options/refiner.ts` (lines 126–127, 152–278, 305–342)
   - `standard/packages/preact/src/options/merge.ts` (lines 8–37, 123–181)
   - `standard/packages/preact/src/toolbar/parse.ts` (lines 7–184; line 60 `/* BAD: querying icons and text here. should be done at render time */`)

2. **What's wrong**
   - **Toolbar parsing coupled into `OptionsRefinerCache`**: `refiner.ts:127` runs `parseToolbarsMemo(refinedOptions, viewSpecs, calendarApi)` inside `computeOptionsData`. That has three architectural costs:
     1. `OptionsRefinerCache` has to accept `calendarApi` solely to pass it to `parseToolbarsMemo`.
     2. Because `parseToolbarsMemo` takes the whole `refinedOptions` object, changing **any** calendar option (e.g. `events`, `editable`, `slotDuration`) busts the memo and rebuilds every `ToolbarWidget` and click closure.
     3. Because it runs on calendar-level options instead of view-level options (or at render time), view-specific overrides of `buttons`, `*Text`, or `*Hint` cannot take effect (flagged at `toolbar/parse.ts:60`).
   - **Premium leak into standard's core refiner**: `COMPLEX_OPTION_COMPARATORS` (`refiner.ts:337`) hardcodes `['resources' as any]: isMaybeArraysEqual` inside `standard` because plugins have no way to declare complex-option comparators.
   - **Global mutable warning table**: `const warnedUnknownOptions = {}` (`refiner.ts:305`) is module-global, so a warning in one calendar instance suppresses warnings in all other calendars (and tests) for the lifetime of the page.
   - **Regex-guessed option merging**: `merge.ts:8–10` infers merge behavior from option-name regexes (`/(^c|C)lass(Name)?$/`, `/Content$/`, `/(DidMount|WillUnmount)$/`) and prematurely validates raw class names during merge (`merge.ts:146–157`) before refinement runs, while `COMPLEX_OPTION_COMPARATORS` separately guesses equality rules.

3. **Proposed change**
   - Move `parseToolbars` out of `options/refiner.ts` (drop the `calendarApi` parameter from `computeOptionsData`) and memoize it in `CalendarStore.buildData` (or inside `Toolbar`) keyed only on the toolbar-relevant option fields (`headerToolbar`, `footerToolbar`, `direction`, `buttons`, `toolbarElements`, `viewSpecs`, text/hint options). *(Check whether switching from `calendarOptions` to `viewOptions` is desired behavior before changing which options it reads; moving it out of `refiner.ts` with narrower memo inputs is completely behavior-preserving.)*
   - Allow plugins to declare `optionComparators` (a tiny hook alongside `optionRefiners`) so the resource plugin registers `resources: isMaybeArraysEqual` and `standard/packages/preact/src/options/refiner.ts` drops the `['resources' as any]` leak.
   - Move `warnedUnknownOptions` inside `createOptionsRefinerCache()` (per calendar instance) instead of module scope.

4. **Effect**
   - **Readability & future development**: Clean separation between option refinement and toolbar building; removes a premium-into-standard leak and global mutable state; stops unrelated option updates from rebuilding toolbar widgets and click handlers.
   - **Size & speed**: Size neutral (~±50 B); slightly faster on `setOption` / prop updates that don't touch toolbar options.

5. **Effort and risk**
   - **Effort**: S–M | **Risk**: L | **Confidence**: High.

---

### 12. `DayGridRow` (844 LOC) dual-mode screen/print monolith and defeated `memo(DayGridCell)`

1. **System**
   - `standard/packages/preact/src/daygrid/components/DayGridRow.tsx` (844 LOC; lines 103–433, 264, 369–387, 703–773)
   - `standard/packages/preact/src/daygrid/components/DayGridRows.tsx` (lines 27–34: `// NOTE: the forPrint prop is a bit muddled in meaning`)
   - `standard/packages/preact/src/daygrid/components/DayGridCell.tsx` (lines 77–265)

2. **What's wrong**
   - `DayGridRow` is an 844-line dual-mode component that interleaves two distinct layout engines (screen pixel/level placement with a monotone `levelCapacityRef` ratchet vs print band-slot placement), four `RefMap`s (`headerHeightRefMap`, `mainHeightRefMap`, `sliceHeightRefMap`, `printSegHeightRefMap`), inline week-number positioning in both flex and table modes, fill rendering, mirror rendering, and cell assembly.
   - **`forPrint` vs `tableMode` ambiguity**: `DayGridRow` branches on `forPrint`, `printPlan`, and `tableMode` in ~15 places with subtle combinations (`forPrint && tableMode` for `DayGridLayoutPrint`, `forPrint && !tableMode` for TimeGrid print all-day row, `!forPrint && !tableMode` for screen).
   - **Defeated `memo(DayGridCell)` on every post-measurement re-render**: As observed in `size-perf-plan.md:519–520`, `DayGridRow` allocates fresh `fillsByCol` (`ReactElement[][]`, line 264) and fresh `fg` (`ReactElement[]`, lines 369–387) every render and passes them into `memo(DayGridCell)`. Because every `DayGridRow` renders at least twice per navigation (initial mount + post-measurement layout), `memo(DayGridCell)` never bails out—re-executing `DayGridCell` (including `buildDateStr`, `DayGridCellEl`, `CustomContent` prop comparisons, and `DayGridMoreLink`) for every cell in the row even when only one event's height settled.

3. **Proposed change**
   - First (low-risk): extract screen vs print row-placement state/hooks (`useDayGridScreenPlacement` and `useDayGridPrintPlacement`)—or split `DayGridPrintRow` cleanly for `forPrint` while sharing `renderEventContent`, `appendFillSegs`, and `computeSpanWidth` helpers—so each mode's `RefMap`s, ratchets, and band math live in one readable 150–200 line unit instead of interleaving across 844 lines.
   - Second (optional follow-up, measure first): make `DayGridCell` data-driven for its column's fill descriptors and render slices (comparing slice/coord inputs by value rather than receiving freshly allocated JSX arrays), allowing `memo(DayGridCell)` to genuinely bail out on cells unaffected by a measurement or drag update.

4. **Effect**
   - **Readability & future development**: Breaks up the largest component in `standard` along a real domain seam (screen vs print placement), clarifying the `forPrint` vs `tableMode` contract.
   - **Size & speed**: Placement-hook split is roughly size-neutral (~±80 B min+gzip) and speed-neutral; the optional data-driven `DayGridCell` follow-up could meaningfully reduce Preact diffing/GC on DayGrid navigation and drag (must verify DOM & render-hook counts stay identical).

5. **Effort and risk**
   - **Effort**: M (split) to L (data-driven `DayGridCell`) | **Risk**: M | **Confidence**: High on splitting screen/print placement; Medium on whether data-driven `DayGridCell` pays for its complexity under gzip.

---

## Looked at, and fine

- **Event rendering (`standard/packages/preact/src/events/components/*`)**: After S6, `ForegroundEvent`, `BgEvent`, `event-variants.ts`, `useEventDisplay.ts`, `useEventElRef.ts`, and the thin per-view wrappers (`DayGridEvent`, `TimeGridEvent`, `TimelineEvent`, `ListEvent`) are clean, readable, and well-factored.
- **Day-table core model & range reuse (`standard/packages/preact/src/day-table/*`)**: After D1–D3, `model.ts`, `day-series.ts`, `slice-ranges.ts`, `range-reuse.ts`, `useDayTableSegs.ts`, and `useDayTableModel.ts` are crisp, pure, and free of premium leakage.
- **Resource day-table (`premium/packages/preact-scheduler/src/resource-day-table/*`)**: After D3, `model.ts`, `projection.ts`, and `slicing.ts` are well-bounded and clear (aside from `splitEventStore` duplicating `Splitter` in Finding 2 and `header-tier.ts` in Finding 10).
- **Seg-placement engine (`standard/packages/preact/src/seg-placement/kernel.ts`, `print.ts`, `span-math.ts`, and the three adapters)**: Large, but pure, well-documented, strongly typed, and cleanly isolated from React/Preact and DOM concerns.
- **Render-hook primitives (`standard/packages/preact/src/render-hook/*`)**: `CustomContent`, `useMountHooks`, `useRenderHookEl`, and `CustomRenderingStore` are concise, well-commented, and correctly handle Strict Mode, `<Activity>`, and Vue/Angular custom rendering (and P1's micro-optimization was rightly skipped for readability).
- **Now timing (`standard/packages/preact/src/now/*`)**: `CalendarNowManager`, `NowTimerRunner`, and `useNow` are clean closures (St4), DST-aware, and properly mount-gated.
- **Date profile (`standard/packages/preact/src/date-profile/*`)**: `DateProfileGenerator` + `steps.ts` cleanly preserve open recursion for custom `dateProfileGeneratorClass` overrides while keeping step logic modular; `WeakMap` anchor tracking for midnight `validRange` refresh is well-contained.
- **Granular contexts (`standard/packages/preact/src/context/*`)**: After S3 pruned unused contexts, keeping just `ViewContextType`, `DateEnvContext`, and `ViewOptionsContext` is minimal and clear.
- **Preact VDOM shim (`standard/packages/preact/src/vdom.ts`)**: Compact and well-documented after S2. *(One small local bug worth fixing in passing: line 140 uses `this.childNodes.indexOf(child) >>> 1` instead of `>>> 0`, which halves the index on `removeChild`.)*
- **Public API wrappers (`standard/packages/preact/src/api/CalendarApiImpl.ts`, `EventImpl.ts`, `ViewImpl.ts`, `EventSourceImpl.ts`)**: Clean and direct after St3b removed the forwarding actions layer (aside from `EventImpl.setProp`'s lack of plugin-refiner support in Finding 7).
- **Resource hierarchy & filtering (`premium/packages/preact-scheduler/src/resource/resource-hierarchy.ts`, `resource-filtering.ts`)**: Pure, readable, and cleanly separated from view components.
- **List view (`standard/packages/preact/src/list/*`)**: Simple, cohesive, and properly isolates `useNow('day')` inside `ListDays`.
- **MultiMonth view (`standard/packages/preact/src/multimonth/MultiMonthView.tsx`)**: Clear and concise *(one small local bug worth fixing in passing: lines 211–212 swap `slotMinTime` and `slotMaxTime` when building `monthDateProfiles`, harmless today because MultiMonth is all-day)*.
