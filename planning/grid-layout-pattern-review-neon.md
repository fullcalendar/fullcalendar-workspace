# Review: Grid layouts — one shell, several versions

Review of `planning/grid-layout-pattern-plan.md` against the current codebase.

## 1. Verdict

**Agree with changes.**

The core ownership split—"the shell owns state and measurements that must outlive a version swap, versions own the frame DOM, and versions share a base props interface"—is the right interim rule. It codifies what `DayGridLayout` and `TimeGridLayout` already do, respects the owner's constraints (separate components per mode, identical DOM/mount lifecycles, no prop drilling, no readability regression), and cleans up real drift in the two timeline views.

Two parts of the proposal need rework before implementation:

1. **Adopting `useInitialScroll` for the timelines' time axis has concrete behavioral blockers** that the proposal does not account for: `useInitialScroll` unconditionally resets `x: 0` on non-geometry applies, reads stale committed closures via `useLatest` if called during render, delays target recording until 500ms `scrollEnd` (which breaks `ResourceTimeline` horizontal virtualization mid-scroll), and cannot handle programmatic `.scrollLeft` assignments with `isUserScroll` alone.
2. **Several of the proposed standard-package cleanups fight existing callers or constraints**: `DayGridLayoutPrint` is also called by `SingleMonth`, `DayGridRow`'s screen vs. print paths differ by lifecycle and measurement state rather than a placement callback, and splitting a separate `TimeGridLayoutPrint` would break mount/unmount parity and render-hook counts.

---

## 2. Answers to the five reviewer questions

### Q1. Is "shell owns the target; versions own the frame; one shared props interface" the right interim rule?

Mostly yes, with three adjustments:

- **Base interface + per-mode extensions, not literally one interface everywhere.**
  - For `Timeline` and `ResourceTimeline`, `TimelineView.tsx:69-79` and `ResourceTimelineView.tsx:172-190` already assemble an inline `baseProps` shared by Normal and Print. Naming those `TimelineLayoutProps` and `ResourceTimelineLayoutProps` (and moving duplicated props like `hasResourceBusinessHours` and `indentWidth` at `ResourceTimelineView.tsx:197,200,208,224` into the base) is an obvious win.
  - For `DayGrid`, `DayGridLayoutPrint` has a **second caller**: `SingleMonth` (`standard/packages/preact/src/multimonth/components/SingleMonth.tsx:199-222`). That is why `DayGridLayoutPrintProps` (`DayGridLayoutPrint.tsx:15-44`) takes `showHeader`, `headerElRef`, `dayMaxEventRows`, `borderlessX/Top/Bottom`, `multiMonthColumns`, `visibleWidth`, and `style` rather than screen props (`isHitComboAllowed`, `clientWidth`, `clientWidthRef`, `scrollerRef`, `dateSelectionSegs`, `eventDrag`, `eventResize`). A single `DayGridLayoutProps` for Normal, Pannable, and Print would either pollute screen layouts with MultiMonth props or break `SingleMonth`. Instead, share a content/sizing base (`DayGridContentProps`) extended separately by `DayGridScreenLayoutProps` (Normal/Pannable) and `DayGridLayoutPrintProps` (Print, shared by `DayGridLayout` and `SingleMonth`).
- **Keep the view itself as the shell when there is only one view.** `DayGridLayout` and `TimeGridLayout` exist because each serves two views (`DayGridView` + `ResourceDayGridView`, `TimeGridView` + `ResourceTimeGridView`). `TimelineView` and `ResourceTimelineView` each have one view; don't add pass-through `TimelineLayout` / `ResourceTimelineLayout` wrapper components (extra Preact diffing/hook cost for zero reuse).
- **Pass pure snapshots to Print, not a mutable `scroll` handle.** The sketch (`grid-layout-pattern-plan.md:67,76`) puts `scroll: TimelineScrollHandle` on `TimelineLayoutProps` and has Print call `scroll.currentX()` during render. Both `TimelineLayoutPrint` (`TimelineLayoutPrint.tsx:35`) and `ResourceTimelineLayoutPrint` (`ResourceTimelineLayoutPrint.tsx:71`) are wrapped in `memo()`. Reading a mutable ref through a stable handle inside a `memo` child hides a render dependency from `memo`. Computing `timeCanvasClipStart: number` in the shell and passing the primitive to Print keeps Print pure and memo-safe.

### Q2. Is `useInitialScroll` the right primitive for the timelines' time axis, given virtualization reads the scroll during render? What should its added read method look like?

- **For `Timeline` (non-virtualized):** Yes, once `useInitialScroll`'s horizontal `x: 0` reset bug is fixed and `#8093` clamping is applied to both logical and pixel targets.
- **For `ResourceTimeline` (virtualized):** Only if `useInitialScroll` is extended to support (a) **pure render-time target reads** without going through `useLatest`, and (b) **imperative live-position updates** (`setPosition`) from the Normal layout's debounced `scroll` listener. Without both, `useInitialScroll` breaks horizontal virtualization during scrolling, breaks programmatic `.scrollLeft`, and projects with stale geometry on navigation (details in Section 3, items 1–5).

**What the read API should look like:** Do **not** add `scroll.project(geometry?)` to `useInitialScroll`. The hook should not know about view-specific geometry structs, and calling `latestRef.current.project(...)` during render is a bug because `useLatest` only updates in `useLayoutEffect` (`standard/packages/preact/src/hooks/useLatest.ts:8-15`). Instead, expose two tiny, pure primitives on `InitialScroll<Logical>`:

- `getTarget(): ScrollTarget<Logical>` — returns `targetRef.current` directly (pure read, no projection).
- `isResetPending(resetKey: unknown): boolean` — returns `resetKey !== resetKeyRef.current` (pure comparison, no ref mutation during render, safe under Strict Mode / Suspense).
- `setPosition(position: ScrollCoords): void` — replaces `targetRef.current` with `{ position }` and clears `isPositionPendingRef` (for `ResourceTimeline`'s debounced live scroll listener).

Then both timelines share one pure `computeTimeScroll(target, dateEnv, dateProfile, tDateProfile, slotWidth, maxHScroll)` function in `timeline-positioning.ts` (resolving the `TODO: DRY this up` at `TimelineLayoutNormal.tsx:140` and `useResourceTimelineScroll.ts:446`). Callers project with **the current render's** `dateProfile`, `tDateProfile`, `slotWidth`, and `maxHScroll`, and clamp both `{ logical }` and `{ position }` uniformly. DayGrid, TimeGrid, and MultiMonth pay zero extra cost. (Sketch in Section 4.)

### Q3. Resource axis: second `useInitialScroll`, a shell-owned ref, or leave it in the layout and lift only what print needs?

**A plain shell-owned `entityScrollRef: RefObject<EntityScroll>` passed to `ResourceTimelineLayoutNormal`.** Neither a second `useInitialScroll` nor "lift only what print needs":

- **Print itself does not read `EntityScroll`** (`ResourceTimelineView.tsx:195-201`, `ResourceTimelineLayoutPrint.tsx:156-159` only truncates at `printMaxRows`). Lifting `{ entityId, fromBottom }` is needed so **screen → print → screen** restores the scrolled resource when `ResourceTimelineLayoutNormal` remounts as a new instance.
- **A second `useInitialScroll` is the wrong abstraction** for the resource axis (`useResourceTimelineScroll.ts:238-395`):
  - It has no initial logical target and must *not* anchor to row 0 at the top (comment at `useResourceTimelineScroll.ts:299-301`: *"Anchoring to the first row would hide any rows that are later inserted above it"*).
  - It does not reset on `dateProfile` changes (`scrollTimeReset` is time-only).
  - Its user-scrolled target is **still logical** (`{ entityId, fromBottom }` via `findEntityByCoord`, lines 304-317), never `{ position: { y } }`, because row heights change dynamically as unmeasured rows render and `estimatedRowHeight` shifts.
  - It is tightly coupled to Normal-only state: `scrollSlack` (lines 104, 210-221, 275-281, 322-325), `cutShortEntityScrollY` (lines 109, 254-268, 295-297, 343-351), `prepareHits()` clearing the anchor on drag/resize start (`ResourceTimelineLayoutNormal.tsx:380`, `useResourceTimelineScroll.ts:391-395`), `windowTracker.isTracking` (line 290), and render-time `computeEntityScroll` using `prevMaxVScroll` (`ResourceTimelineLayoutNormal.tsx:542`).
- **A shell-owned `entityScrollRef = useRef<EntityScroll>({})`** passed directly to `ResourceTimelineLayoutNormal` (which reads/mutates `entityScrollRef.current` in place) eliminates the awkward `initialScroll` + `scrollRef` copy-and-report dance, survives print, `<Activity>`, and Strict Mode replays cleanly, keeps all slack/virtualization machinery inside the Normal layout, and fixes a hidden coupling bug in today's code (Section 3, item 6).

### Q4. Should TimeGrid get a separate Print version (like DayGrid) instead of `forPrint` flowing through Normal and Pannable, or is that worse?

**Worse — do not split a separate `TimeGridLayoutPrint`.**

1. **No `<table>` frame switch exists in TimeGrid Print.** Unlike DayGrid (`DayGridLayoutPrint.tsx:56`), Timeline (`TimelineLayoutPrint.tsx:107`), and ResourceTimeline (`ResourceTimelineLayoutPrint.tsx:275`), TimeGrid deliberately does *not* switch to a repeating-header `<table>` for print (`TimeGridLayout.tsx:199-205`). It prints the exact same flexbox DOM as Normal and Pannable.
2. **Splitting a Print component violates the mount/unmount and render-hook constraints.** Today (`TimeGridLayout.tsx:210-218`), `TimeGridLayoutNormal` and `TimeGridLayoutPannable` **stay mounted** across `forPrint: false → true → false`. Swapping to `<TimeGridLayoutPrint>` would unmount and remount the entire TimeGrid subtree (`TimeGridCol` / `dayLaneDidMount`, `eventDidMount`, `TimeGridSlatHeader`, `TimeGridAllDayHeader`), firing extra mount/unmount hooks and discarding `useTimeGridAxis()`'s measured `axisWidth` and `slatInnerHeight` (`TimeGridLayoutNormal.tsx:82-89`, `TimeGridLayoutPannable.tsx:91-98`) on every print round trip.
3. **Pannable (`dayMinWidth`) has its own print DOM.** Comparing `TimeGridLayoutNormal.tsx` and `TimeGridLayoutPannable.tsx` under `forPrint`, Pannable still renders separate axis + horizontal main containers with `canvasWidth`/`appliedColWidth`/`headerTierHeights`. A single `TimeGridLayoutPrint` would either change printed DOM under `dayMinWidth` or re-duplicate the Normal/Pannable split.
4. **The `forPrint` depth is overstated.** `forPrint` only travels **2 levels below the layout** (`TimeGridCols` → `TimeGridCol`, and `TimeGridAllDayLane` → `DayGridRow`), not "about ten levels." In `TimeGridCol.tsx:97,403`, `forPrint` only derives `isStack` and guards `renderNowIndicator` — and `nowIndicatorSegsByCol` is *already* suppressed on print in both `TimeGridView.tsx:50` and `ResourceTimeGridView.tsx:96`. Replacing `forPrint` with `isStack: boolean` on `TimeGridCols`/`TimeGridCol` removes that prop chain with zero DOM, mount, or size regressions.

### Q5. Anything this misses that would make the later declarative grid model harder?

1. **Inconsistent shell-to-version scroll direction between Standard and Premium.** Standard shells (`DayGridLayout`, `TimeGridLayout`) pass `scrollerRef` down to versions (`DayGridLayout.tsx:180`, `TimeGridLayout.tsx:179`). The proposal's Timeline sketch (`grid-layout-pattern-plan.md:67,75`) inverts this, passing a `scroll` handle down for the version to register itself and call `handleGeometry`. A future `<ScrollGrid>` will want one uniform contract (shell owns `scrollerRef` and calls `handleGeometry` on its own measurement changes; frame version attaches `<Scroller>` / `useScrollerSyncer` to `scrollerRef`).
2. **`ViewContainer` ownership asymmetry.** `DayGridLayout.tsx:62` and `TimeGridLayout.tsx:184` render `<ViewContainer>` in the **shell** (so `viewDidMount` does not re-fire on print, and `DayGridLayout` strips `tableClass` on print so `DayGridLayoutPrint`'s `<table>` owns it — locked by `standard/packages/vanilla-tests/src/event-render/print.ts:50-62`). `TimelineLayoutNormal.tsx:299`/`TimelineLayoutPrint.tsx:61` and `ResourceTimelineLayoutNormal.tsx:649`/`ResourceTimelineLayoutPrint.tsx:218` render `<ViewContainer>` in each **version** (with Normal carrying `role="grid"`/`aria-rowcount`/`aria-colcount` and Print omitting them). A future declarative grid model will need to decide whether `<ViewContainer>` belongs in the shell or the frame; changing it on timelines would change `viewDidMount` firing across print, so this boundary should be explicitly documented now.
3. **Rule 2's "pass a placement function to `DayGridRow`" (`grid-layout-pattern-plan.md:83-85`) is a leaky abstraction.** `DayGridRow.tsx:114-430` does not differ between screen and print by a single pure placement function: screen owns 3 `RefMap`s, `levelCapacityRef` ratchets, `moreLinkHeight`, mirror segs, `fgLiquidHeight`, `fgIsList`, `fgHeight`, and `headerHeightRef`/`mainHeightRef`; print owns 1 resettable `printSegHeightRefMap`, `printPlan`, `buildDayGridPopoverSegs`, and static in-flow `breakInsideAvoid` band wrappers. Passing a strategy callback from the shell/version through `DayGridRows` into `memo(DayGridRow)` would either leak all of those hooks back into the caller or risk fresh closures defeating `memo`. `DayGridRow` already delegates its math to `seg-placement-adapter.ts` vs `print-adapter.ts`; leaving the mode switch inside `DayGridRow` (or splitting two internal hooks) is cleaner and won't get in the way of a future `<ScrollGrid>`.
4. **Shell-persisted vs. frame-local measurements are not yet cleanly separated in `ResourceTimeline`.** `ResourceTimelineView.tsx:41` and `ResourceTimelineLayoutNormal.tsx:164` both maintain `timeClientWidth` via `useMeasuredState()` independently. Across print, the shell keeps the pre-print `timeClientWidth` (because `useMeasuredState` ignores `null`, `useMeasuredState.ts:17`), while the newly remounted `ResourceTimelineLayoutNormal` starts with local `timeClientWidth === undefined` (so its `maxHScroll` at line 593 is `undefined` until ResizeObserver fires asynchronously — `_afterprint` in `CalendarMediaRoot.tsx:38-43` does not use `flushSyncWithSizeBatching`). Unifying `timeClientWidth` in the shell avoids shell-vs-layout skew after print and clarifies what a future `<ScrollGrid>` expects from its shell.

---

## 3. Problems and factual errors in the proposal

1. **Blocker: `useInitialScroll` unconditionally resets `x: 0` on non-geometry applies (`standard/packages/preact/src/scrollgrid/useInitialScroll.ts:57-65`).**
   ```ts
   if ('logical' in target) {
     const coords = project(target.logical)
     if (coords) {
       scroller.scrollTo(coords)
     }
     if (!isGeometryOnly) {
       (resetXScrollerRef || scrollerRef).current?.scrollTo({ x: 0 })
     }
   }
   ```
   `useInitialScroll` assumes `scrollerRef` is vertical. On both timelines, `scrollerRef` is the horizontal time syncer, so line 64 immediately overwrites `coords.x` back to `0` on mount, on `dateProfile` reset, on leaving print, and on scroller swap. The proposal does not mention this. Fix: change line 64 to `resetXScrollerRef?.current?.scrollTo({ x: 0 })` (safe for all existing callers: `DayGridLayout.tsx:104` and `TimeGridLayout.tsx:100` already pass `resetXScrollerRef`, and `MultiMonthView.tsx:122` / `DayGridLayoutNormal.tsx:109` / `TimeGridLayoutNormal.tsx:320` have no horizontal scrolling).

2. **Blocker: render-time reads through `useInitialScroll` read stale closures (`useLatest`) and stale pre-reset targets.**
   - `useInitialScroll.ts:42` wraps `input` in `useLatest(input)`, which updates only in `useLayoutEffect` (`standard/packages/preact/src/hooks/useLatest.ts:8-15`), **not during render**.
   - `useInitialScroll.ts:124-135` also resets `targetRef.current` on `resetKey` (`dateProfile`) change only in `useLayoutEffect`, **not during render**.
   - If `ResourceTimelineLayoutNormal` calls a proposed `scroll.project()` / `scroll.currentPosition()` during render (lines 598, 915), then on `calendar.next()` (with `scrollTimeReset: true`) or any `slotWidth` / `clientWidth` change, `latestRef.current.project` projects with the **previous commit's** `dateProfile`, `tDateProfile`, `slotWidth`, and `maxHScroll`, and `targetRef.current` still holds the previous date range's `{ position }` target. Virtualizers would render the wrong slots/headers on the first render pass, then tear down and remount them after `useLayoutEffect` runs (breaking render-hook call counts and causing a flash).

3. **Blocker: `useInitialScroll` only records on 500ms `scrollEnd`, which breaks `ResourceTimeline` horizontal virtualization while scrolling.**
   - `useInitialScroll.ts:95-100` listens only to `scrollEnd`, which fires `config.scrollEndWait` = **500ms** after scroll events stop (`standard/packages/preact/src/scrollgrid/ScrollListener.ts:6,108`).
   - During a horizontal scroll in `ResourceTimeline`, the 10ms debounced `scroll` listener (`useResourceTimelineScroll.ts:469-478`) calls `virtualizers.slot.handleScroll(scrollX)` and `timeHeaderVirtualizers[i].handleScroll(scrollX)`, which calls `rerender()` (`premium/packages/preact-scheduler/src/resource-timeline/virtual/virtualizer.ts:55-75`).
   - On that mid-scroll re-render, `ResourceTimelineLayoutNormal.tsx:598-599,915` passes `forcedTimeScroll` to `computePositions(...)`, which **unconditionally overwrites `this.scroll = forcedScroll`** (`virtualizer.ts:37-39`).
   - If `forcedTimeScroll` reads `useInitialScroll`'s target during an active scroll (before the 500ms `scrollEnd` fires), it returns the pre-scroll target and **snaps the slot and header virtualizers back to the pre-scroll window on every mid-scroll render**, leaving the scrolled area blank until 500ms after scrolling stops.
   - Similarly, triggering print within 500ms of scrolling would clip to the stale pre-scroll `x`.

4. **Blocker: `isUserScroll(isDevice)` cannot preserve `ResourceTimeline`'s programmatic `.scrollLeft` behavior.**
   - `useResourceTimelineScroll.ts:409-416` intentionally ignores `isDevice` so programmatic `scrollerEl.scrollLeft = 50` (tested in `premium/packages/vanilla-scheduler-tests/src/calendar-lifecycle/timeline.ts:55` and `resource-data/timeline.ts:340`, and needed for keyboard scrolling) updates virtualization and persists across refetches/re-renders.
   - With `useInitialScroll`:
     - `isUserScroll: (isDevice) => isDevice` drops programmatic `.scrollLeft`, so the next `handleGeometry()` (e.g., a newly virtualized slot header changing `slotWidth`) snaps back to `{ logical: scrollTime }`.
     - `isUserScroll: () => true` causes `useInitialScroll`'s *own* `scroller.scrollTo(coords)` to trigger an async native `scroll` → `scrollEnd(false)` (`ScrollerSyncer.ts:52-60` notes `isPaused` does not suppress async native scroll events), overwriting `{ logical: scrollTime }` with `{ position: { x } }` and breaking re-projection once real `slotWidth` replaces `ESTIMATED_SLOT_WIDTH` (`useResourceTimelineScroll.ts:439`).

5. **Regression risk on `#8093`: `{ position }` targets are not clamped to `maxHScroll`.**
   - Both `TimelineLayoutNormal.tsx:144-146` and `useResourceTimelineScroll.ts:450-452` clamp **both** logical-projected `x` and stored pixel `x` to `maxHScroll`.
   - `useInitialScroll` only calls `project()` for `{ logical }` targets; `{ position }` targets are used raw (`useInitialScroll.ts:67`). If a user scrolls right, then the viewport widens (reducing `maxHScroll` below `target.position.x`), reading raw `target.position.x` for print's `timeCanvasClipStart` or `forcedTimeScroll` will clip/skip leading slots (`premium/packages/vanilla-scheduler-tests/src/time-slots/timeline.ts:290-350`).

6. **Hidden migration hazard: Step 1 breaks `ResourceTimeline`'s entity scroll across print unless coupled with Step 2.**
   - In `useResourceTimelineScroll.ts`, `setRef(inputRef.current.scrollRef, ctrl.scroll)` is **only** called in `handleTimeScrollEnd` (line 419) and `applyTimeScroll` (line 430) — **never** in `handleEntityScrollEnd` (lines 286-333) or `handleResourceScrollRequest` (lines 238-247).
   - Today, `EntityScroll` survives print only by piggybacking on the shared mutable `ctrl.scroll` object that `applyTimeScroll` wrote to `scrollRef`. Deleting `scrollRef` / `initialScroll` and the time half of `useResourceTimelineScroll` in Step 1 (`grid-layout-pattern-plan.md:125-126`) before Step 2 lifts entity scroll will silently break entity scroll preservation across print.

7. **Redundant `handleGeometry` wiring in the timelines.**
   - Proposal lines 123-124 have the Normal layouts call `scroll.handleGeometry` when `slotWidth`, `canvasWidth`, or `clientWidth` change. Both `TimelineView.tsx:22,44` and `ResourceTimelineView.tsx:41,112` already own all three values in the shell; calling `scroll.handleGeometry()` from a shell `useLayoutEffect([slotWidth, canvasWidth, clientWidth])` (like `MultiMonthView.tsx:76-78`) avoids passing `handleGeometry` down and avoids duplicate change-tracking in Normal.

8. **Factual inaccuracies / omissions in the proposal's description of current code:**
   - *"TimeGrid passes `forPrint` through about ten levels"* (`grid-layout-pattern-plan.md:26-27`): It passes through **2 levels below the layout** (`TimeGridCols` → `TimeGridCol` and `TimeGridAllDayLane` → `DayGridRow`; 4 levels from `TimeGridView`).
   - *"`DayGridLayoutPrint` currently takes a different, hand-built prop set"* (`grid-layout-pattern-plan.md:144`): Omits that `SingleMonth.tsx:199-222` is a second caller requiring `showHeader`, `headerElRef`, `multiMonthColumns`, `style`, and `dayMaxEventRows`.
   - *"ResourceTimeline's resized spreadsheet column widths, `colWidthOverrides`, which already live in the view"* (`grid-layout-pattern-plan.md:92-93`): Omits `spreadsheetResizedWidthConfigRef` (`ResourceTimelineView.tsx:47,78,198,218`), which persists the dragged pane divider width from `ResizableTwoCol.tsx:63` across print. (Also note `ResizableTwoCol` keeps mid-drag `widthOverride` in local state and flushes only on `dragend`.)
   - *Drift characterization (`grid-layout-pattern-plan.md:19-21`):* `TimelineLayoutNormal.tsx:136,157-159` letting `x` win over `time` is actually a subtle bug in `TimelineLayoutNormal` (once `applyTimeScroll` writes `scroll.state.x = x`, later `slotWidth` changes reuse stale `x` instead of re-projecting `time`). `useResourceTimelineScroll.ts:442,470` lets `time` win only until the 10ms debounced `updateTimeVirtualizerScroll` clears `time = undefined`.
   - *Clearing interactive content in the shell (`grid-layout-pattern-plan.md:51-52`):* Note `TimeGridLayout.tsx:137-142` allocates fresh `[]` / `buildEmptySegCols(...)` on every print render — use module-level constants / memoization so `memo(Print)` doesn't re-render unnecessarily while print measurements settle. For `ResourceTimelineView`, `splitProps` is a per-resource map (`ResourceTimelineView.tsx:127`), so nulling `dateSelection`/`eventDrag`/`eventResize` per resource inside `ResourcePrintRow` (`ResourceTimelineLayoutPrint.tsx:387-389`) is cheaper and cleaner than cloning the whole map in the shell.

---

## 4. Better alternative pattern (refinement + sketch)

Keep the proposal's shell-and-versions rule, with four concrete refinements:

1. **Uniform shell-owns-refs direction across Standard and Premium:** shells own `scrollerRef` (passed down to screen versions) and call `handleGeometry()` on shell-owned measurement changes; Print versions take pure snapshot props (`timeCanvasClipStart: number`, `visibleWidth`, etc.), never a mutable `scroll` handle.
2. **Fix and minimally extend `useInitialScroll`:**
   - Gate the `x: 0` reset on explicit `resetXScrollerRef` (`useInitialScroll.ts:64`).
   - Support an optional `clamp?: (coords: ScrollCoords) => ScrollCoords` applied to both `{ logical }` and `{ position }` targets in `applyTarget`.
   - Add three tiny methods to `InitialScroll<Logical>`: `getTarget()`, `isResetPending(resetKey)`, and `setPosition(coords)`.
   - Keep projection as a pure function shared between `project` (effects) and render-time callers (Print's `timeCanvasClipStart`, `ResourceTimeline`'s `forcedTimeScroll`), so render-time callers always use **current-render** geometry and never touch `useLatest`.
3. **For `ResourceTimeline`'s time axis:** `useInitialScroll` in `ResourceTimelineView` owns the target, `isUserScroll: (isDevice) => isDevice` handles device `scrollEnd` (so programmatic `applyTarget` doesn't clobber `{ logical: scrollTime }` while `slotWidth` is still estimated), and `ResourceTimelineLayoutNormal`'s 10ms debounced `handleTimeScroll` calls `timeScroll.setPosition({ x: scrollX })` before `virtualizers.slot.handleScroll(scrollX)` **only when `scrollX` moved away from the last applied `x`** (or after the initial apply settles) — handling both mid-scroll virtualization and programmatic `.scrollLeft` without re-rendering `ResourceTimelineView`.
4. **For `ResourceTimeline`'s resource axis:** pass a plain shell-owned `entityScrollRef = useRef<EntityScroll>({})` from `ResourceTimelineView` into `ResourceTimelineLayoutNormal` (done alongside the time-axis migration so print restoration never breaks).

### Sketch

```ts
// standard/packages/preact/src/scrollgrid/useInitialScroll.ts (diff summary)
export type ScrollTarget<Logical> =
  { logical: Logical } |
  { position: ScrollCoords }

export interface InitialScrollInput<Logical> {
  // ...existing fields...
  clamp?: (coords: ScrollCoords) => ScrollCoords // optional, e.g. maxHScroll for timelines
}

export interface InitialScroll<Logical> {
  handleGeometry: () => void
  scrollToLogical: (logical: Logical) => void
  setPosition: (position: ScrollCoords) => void // for live virtualized/programmatic scroll
  getTarget: () => ScrollTarget<Logical> // pure read of current target
  isResetPending: (resetKey: unknown) => boolean // pure check before layout effect commits reset
}

// Inside applyTarget:
//   1. compute raw coords from project(target.logical) or target.position
//   2. apply input.clamp if provided
//   3. line 64: resetXScrollerRef?.current?.scrollTo({ x: 0 })  // NOT `|| scrollerRef`!
```

```ts
// premium/packages/preact-scheduler/src/timeline/timeline-positioning.ts
export function computeTimelineScrollX(
  target: ScrollTarget<Duration>,
  dateEnv: DateEnv,
  dateProfile: DateProfile,
  tDateProfile: TimelineDateProfile,
  slotWidth: number | undefined,
  maxHScroll: number | undefined,
): number | undefined {
  let x = 'logical' in target
    ? (slotWidth != null ? timeToCoord(target.logical, dateEnv, dateProfile, tDateProfile, slotWidth) : undefined)
    : target.position.x

  if ('logical' in target && x) {
    x += 1 // overcome border
  }
  if (x !== undefined && maxHScroll !== undefined) {
    x = Math.min(maxHScroll, x)
  }
  return x
}
```

```tsx
// premium/packages/preact-scheduler/src/timeline/components/TimelineView.tsx (shell)
const timeScrollerRef = useRef<ScrollerInterface | null>(null)
const maxHScroll = (canvasWidth != null && clientWidth != null)
  ? Math.max(0, canvasWidth - clientWidth)
  : undefined

const timeScroll = useInitialScroll<Duration>({
  scrollerRef: timeScrollerRef,
  isEnabled: !props.forPrint,
  createInitial: () => options.scrollTime,
  resetKey: props.dateProfile,
  isResetOnChange: options.scrollTimeReset,
  project(time) {
    const x = computeTimelineScrollX({ logical: time }, context.dateEnv, props.dateProfile, tDateProfile, slotWidth, maxHScroll)
    return x != null ? { x } : undefined
  },
  clamp: (coords) => (coords.x != null && maxHScroll != null ? { x: Math.min(maxHScroll, coords.x) } : coords),
  isUserScroll: (isDevice) => isDevice,
  readPosition: (scroller) => ({ x: scroller.x }),
})

// Shell owns these measurements, so shell drives handleGeometry (no plumbing down to Normal)
useLayoutEffect(() => {
  timeScroll.handleGeometry()
}, [slotWidth, canvasWidth, clientWidth])

useLayoutEffect(() => {
  context.emitter.on('_timeScrollRequest', timeScroll.scrollToLogical)
  return () => { context.emitter.off('_timeScrollRequest', timeScroll.scrollToLogical) }
}, [context.emitter])

// Pure snapshot for Print — uses current render's geometry and pending reset, keeps memo(Print) pure
const renderTarget = (options.scrollTimeReset && timeScroll.isResetPending(props.dateProfile))
  ? { logical: options.scrollTime }
  : timeScroll.getTarget()
const timeCanvasClipStart = props.forPrint
  ? (computeTimelineScrollX(renderTarget, context.dateEnv, props.dateProfile, tDateProfile, slotWidth, maxHScroll) ?? 0)
  : 0

// Normal receives `timeScrollerRef` (wired to useScrollerSyncer); Print receives `timeCanvasClipStart`.
// ResourceTimelineView follows the same pattern, plus:
//   - passes `timeScroll` (for `getTarget` / `isResetPending` / `setPosition`) and `timeClientWidth` to Normal
//   - passes `entityScrollRef = useRef<EntityScroll>({})` to Normal (mutated in place by `useEntityScroll`)
```
