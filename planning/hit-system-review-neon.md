# Architecture Review: FullCalendar Hit System

An independent review of the hit system (date clicking, date selecting, event dragging, event resizing, external drops) against the goals in `planning/hit-system-review-brief.md`: **readability first, bugs second (#7183 and siblings), min+gzip size third**.

---

## 1. How the System Works Today — and What Is Awkward About It

### Current flow

1. **Registration**: Leaf grid/popover components call `useHitTarget(elRef, source)` (`standard/packages/preact/src/interactions/useHitTarget.ts:32-67`), which builds a `HitTarget` (`standard/packages/preact/src/interactions/hit-target.ts:11-22`) with `useLatest`-backed getters and calls `ViewContext.registerHitTarget(target)`.
2. **Per-target interaction instantiation**: `CalendarInnerState` owns a `HitTargetRegistry` (`standard/packages/preact/src/calendar/CalendarInner.tsx:69`, `standard/packages/preact/src/interactions/HitTargetRegistry.ts:16-48`). On every `register(target)`, it instantiates **every** interaction class for that target (`EventClicking`, `EventHovering`, plus the interaction plugin's `componentInteractions`: `DateClicking`, `DateSelecting`, `EventDragging`, `EventResizing` unless `target.disableHits`), and inserts `target` into the module-global `hitTargetStore` (`hit-target.ts:33`). Separately, `CalendarInnerState.didMount()` instantiates `calendarInteractions` (`UnselectAuto`, `CalendarInner.tsx:224-225`).
3. **Hit tracking during a gesture**: Each pointer-driven interaction constructs its own `FeaturefulElementDragging` (`PointerDragging` + `ElementMirror` + `AutoScroller`) and wraps it in `HitDragging` (`standard/packages/preact/src/interaction-plugin/interactions/HitDragging.ts:26-219`), passing either `hitTargetToStore(target)` (1-entry map for `DateClicking`, `DateSelecting`, `EventResizing`) or the global `hitTargetStore` (`EventDragging`, `ExternalElementDragging`).
4. **Coordinate lookup**: On `pointerdown`, `HitDragging.prepareHits()` (`HitDragging.ts:139-144`) snapshots every target in its store via `createOffsetTracker(target.el)` (`standard/packages/preact/src/interaction-plugin/OffsetTracker.ts:25-80`), which caches `origRect` and attaches `scroll` listeners to every clipping parent. On `dragmove`, `queryHitForOffset` (`HitDragging.ts:156-218`) translates pointer coords through the `OffsetTracker`, calls `target.queryHit(...)`, verifies `activeRange` and `elementFromPoint`, mutates `componentId`, `context`, and `rect` onto the returned `Hit`, picks the highest `layer`, and emits `hitupdate` whenever `!isHitsEqual(prev, next)`.

### What is awkward (concrete)

1. **Interactions are owned per `HitTarget` instead of per calendar** (`HitTargetRegistry.ts:24-34`, `CalendarInner.tsx:69,224-225`).
   - A `HitTarget` is just a DOM geometry surface, yet registering one spawns 6 `Interaction` objects (4 with full `FeaturefulElementDragging` -> `PointerDragging` + `ElementMirror` + `AutoScroller` + `HitDragging` stacks).
   - In `multiMonthYear` (12 `SingleMonth` -> 12 `DayGridRows`), a single calendar creates **72** `Interaction` objects and **48** drag/mirror/autoscroll stacks, all torn down and recreated on navigation.
   - `DateClicking` constructs an `ElementMirror` and an `AutoScroller` it immediately disables (`DateClicking.ts:29`); `DateSelecting` and `EventResizing` each construct an unused `ElementMirror`.
   - `ListView` has no hits at all, so it calls `useHitTarget(rootElRef, { disableHits: true })` (`standard/packages/preact/src/list/components/ListView.tsx:43-48`, `// HACK to not do date-clicking/selecting`) solely to receive `EventClicking` and `EventHovering`. Worse, `HitTargetRegistry.ts:33` still puts `ListView` into the global `hitTargetStore`, so every drag anywhere on the page builds an `OffsetTracker` for `ListView` and calls its null `queryHit`.
   - `MorePopover` has no date-clicking or date-selecting, yet `HitTargetRegistry` instantiates `DateClicking` and `DateSelecting` on every open popover; only `isValidDateDownEl`'s `!el.closest('.' + classNames.internalPopover) // hack` (`hit-target.ts:50`) stops them from firing.
   - Two separate plugin hook lists exist (`componentInteractions` vs `calendarInteractions`, `standard/packages/preact/src/plugins/plugin-types.ts:55-56`), and `CalendarInnerState.didMount()` passes the initial render's `props` snapshot to `calendarInteractions` (`CalendarInner.tsx:225`), so `UnselectAuto.ts:39,57` reads stale `options.unselectCancel` / `options.unselectAuto` if those options change dynamically. Similarly, `DateSelecting.ts:31-32`, `EventDragging.ts:63`, and `EventResizing.ts:64` read `options.dragScroll` / `options.selectMinDistance` only in their constructors.

2. **False binary target scope: "only this DOM box" vs "every calendar on the page"** (`hit-target.ts:33-37`, `DateClicking.ts:31`, `DateSelecting.ts:34`, `EventResizing.ts:66`).
   - There is no representation of **"this calendar's hit targets"** or **"compatible targets within this calendar"**.
   - Interactions must choose between `hitTargetToStore(target)` (single DOM box) and the global `hitTargetStore` (every calendar on the page). This directly causes #7183 and breaks MultiMonth event resizing.

3. **Calendar store state leaked onto `HitSource` / `HitTarget` — inconsistently** (`useHitTarget.ts:13-15,83-89`, `hit-target.ts:17-18,39-42`).
   - `eventSelection`, `eventDrag`, and `eventResize` (collapsed to `isEventInteracting`) already live in `context.getCurrentData()` (`standard/packages/preact/src/store/data-types.ts:29-31`), which `UnselectAuto.ts:65` already reads directly.
   - Requiring every `useHitTarget` caller to forward them is a carry-over from `DateComponent.props` and is silently broken in 4 of the 7 callers:
     - `MorePopover.tsx:98` omits all three (`eventSelection` is always `undefined`, breaking touch drag-without-delay and touch resize of selected events inside a popover; `isEventInteracting` is always `false`).
     - `TimelineLayoutNormal.tsx:105` omits all three.
     - `TimeGridCols.tsx:54` omits `eventDrag` and `eventResize`.
     - `ResourceTimelineLayoutNormal.tsx:70,355` prop-drills `eventSelection` from `ResourceTimelineView.tsx:263` with `// HACK for EventDragging::handlePointerDown` and still omits `eventDrag` and `eventResize`.

4. **Four-layer prop drilling of view-level `isHitComboAllowed`** (`premium/packages/preact-scheduler/src/resource-daygrid/components/ResourceDayGridView.tsx:94-96,107`, `premium/packages/preact-scheduler/src/resource-timegrid/components/ResourceTimeGridView.tsx:120-122,139`).
   - Only two views set `isHitComboAllowed`, and the rule is view-wide (identical for both lanes of `ResourceTimeGridView`), yet it is drilled through 9 intermediate/leaf files (`DayGridLayout`, `DayGridLayoutNormal`, `DayGridLayoutPannable`, `daygrid-layout-props`, `DayGridRows`, `TimeGridLayout`, `TimeGridLayoutNormal`, `TimeGridLayoutPannable`, `TimeGridCols`, `TimeGridAllDayLane`). Forgetting one leaf (`TimeGridAllDayLane`) already caused a real bug noted in `planning/phase-6-hit-target.md:56-59`.
   - `DateSelecting.ts:71` and `EventResizing.ts:130` guard it with `hit.componentId === initialHit.componentId`, which assumes a single-target view.

5. **`OffsetTracker` caches stale geometry, contradicts `elementFromPoint`, and leaks scroll listeners** (`HitDragging.ts:56-72,139-154,164-199`, `OffsetTracker.ts:25-80`, `PointerDragging.ts:60-64,108-118,143-170`).
   - `OffsetTracker` was written to avoid DOM reads during `mousemove` (`OffsetTracker.ts:9`), yet `HitDragging.ts:193` calls `elementFromPoint()` on every `mousemove` anyway (which already requires an up-to-date layout tree).
   - Because `origRect` is snapshotted once at `pointerdown`, any layout change mid-drag (month/view change, all-day lane expanding/shrinking, new target mounting) makes `offsetTrackers` stale or missing.
   - `getClippingParents` (`standard/packages/preact/src/util/dom-geom.ts:125`) only checks `/(auto|scroll)/`, ignoring `overflow: hidden` and `overflow: clip` despite the comment at `OffsetTracker.ts:29`.
   - **Order-of-operations bug & listener leak**: `HitDragging.handlePointerDown` (`HitDragging.ts:63-71`) calls `prepareHits()` and `processFirstCoord()` *before* emitting `'pointerdown'` so handlers can cancel (noted by the `TODO` at `HitDragging.ts:67`). When a handler cancels via `dragging.cancel()` (e.g. `selectable: false` or no `dateClick` handler), `FeaturefulElementDragging.onPointerUp` (`FeaturefulElementDragging.ts:117`) sees `this.isInteracting === false` and never emits `'pointerup'`, so `HitDragging.releaseHits()` **never runs** — leaking `OffsetTracker`'s scroll listeners on every clipping ancestor until the next `pointerdown` (which overwrites `this.offsetTrackers` without destroying the leaked trackers!).
   - Compounding this, `PointerDragging.handleMouseDown` (`PointerDragging.ts:109-116`) and `handleTouchStart` (`PointerDragging.ts:147-168`) still call `initScrollWatch` and attach `mousemove`/`mouseup`/`touchmove`/`touchend`/`scroll` listeners even after `cancel()` ran during `'pointerdown'`. On touch, `cancel()` (`PointerDragging.ts:60-64,84-90`) also leaves `this.isTouchDragging = true` while setting `this.isDragging = false`, so `handleTouchEnd` (`PointerDragging.ts:181`) skips cleanup and permanently blocks mouse events on that `PointerDragging` instance.

6. **`isHitsEqual` ignores target/calendar identity** (`HitDragging.ts:221-231`).
   - Compares only `isDateSpansEqual(hit0.dateSpan, hit1.dateSpan)`, forcing `EventDragging.ts:210-215` to pair it manually with `initialContext === receivingContext` and directly causing #8126 / #4740.

7. **Miscellaneous friction**:
   - `Hit` (`hit.ts:8-17`) has optional `componentId?: string` and `context?: ViewContext` that registrants omit and `HitDragging.ts:202-209` mutates onto the returned object in-place along with `hit.rect`.
   - `layer` is repeated as `layer: 0` inside every grid's `queryHit` return object (`DayGridRows.tsx:151`, `TimeGridCols.tsx:95`, `TimeGridAllDayLane.tsx:74`, `TimelineLayoutNormal.tsx:130`, `ResourceTimelineLayoutNormal.tsx:396`) even though it is a static property of the target (`0` for grids, `1` for `MorePopover`).
   - `TimeGridAllDayLane.tsx:22,72,87` tracks a redundant `heightRef` (`/* ALSO, BAD */`) solely for `hit.rect.bottom`, ignoring the `elHeight` parameter already passed to `queryHit`.
   - `EventHovering.ts:41-45` (`handleEventElRemove`) is dead code (never called).
   - `ExternalElementDragging.ts:114` queries `document.querySelector` for `.internalEventMirror` instead of the hit target's root node (breaking Shadow DOM, noted at line 115).

---

## 2. Root Cause of #7183 and How the Other Issues Relate

### #7183 (main issue): MultiMonth dates can't be selected across months (and events can't be resized across months)

- **Root cause**: `MultiMonthView.tsx:135-153` renders one `SingleMonth` per month, each mounting its own `DayGridRows` (`SingleMonth.tsx:290`), which calls `useHitTarget` (`DayGridRows.tsx:106`). That registers $N$ distinct `HitTarget`s (one per month). `HitTargetRegistry` instantiates a separate `DateSelecting` (and `EventResizing`) per target, and both pass `hitTargetToStore(target)` (`DateSelecting.ts:34`, `EventResizing.ts:66`) — a 1-target store — to `HitDragging`. As soon as the pointer leaves the starting month's `DayGridRows`, `HitDragging.queryHitForOffset` only queries that one month, gets `null`, and clears the selection/resize.
- **Why the rest of MultiMonth is already ready for the fix**:
  - `MultiMonthView.tsx:202-214` gives every `SingleMonth` the full calendar's `validRange` (used by `isDateSelectionValid` and `isInteractionValid`) and that month's own `activeRange` (used by `HitDragging.ts:185` on each single-day hit).
  - `SELECT_DATES` and `SET_EVENT_RESIZE` dispatch calendar-wide spans, and every `SingleMonth` slices `props.dateSelection` / `props.eventResize` independently (`SingleMonth.tsx:50`).
  - `MultiMonthView.tsx:123` wraps all months in a `Scroller` (`.internalScroller`), so `AutoScroller` already scrolls across months.
  - Both `standard/packages/vanilla-tests/src/date-select/multimonth.ts:39-59` and `standard/packages/vanilla-tests/src/event-resize/multimonth.ts:36-75` already have `it.fails` specs documenting this exact shared root cause.

### Other listed issues

| Issue | Related to hit architecture? | Root cause in code |
|---|---|---|
| **#8126** & **#4740** (drag to same date/time in another calendar; fast drag between stacked calendars) | **Yes — directly** | `isHitsEqual` (`HitDragging.ts:221-231`) only checks `isDateSpansEqual`, ignoring `componentId` / target / calendar. When a pointer moves straight from Calendar A's `10:00` to Calendar B's `10:00` (skipping any `null` gap), `HitDragging.handleMove` (`HitDragging.ts:133`) considers `movingHit` unchanged and suppresses `hitupdate`. |
| **#7776 / #4796** (external drops accepted when `droppable: false`) | **Yes — drop policy** | `EventDragging.ts:171` gates cross-calendar drops on `receivingOptions.editable && receivingOptions.droppable`, but `ExternalElementDragging.ts:86,206-218` (`canDropElOnCalendar`) checks only `dropAccept` and never checks `receivingContext.options.droppable` (which defaults to `false`). Also, when `canDropElOnCalendar` returns `false`, `ExternalElementDragging.ts:84,103` still dispatches an empty `SET_EVENT_DRAG` to that calendar instead of clearing `receivingContext = null`. Note `options.ts:1187-1193` currently documents the buggy behavior. |
| **#6405** (`dateClick` fires after dragging a selection away and back to the starting day) | **Yes — directly** | `DateClicking` (`DateClicking.ts:56-75`) runs independently of `DateSelecting` and checks only `isHitsEqual(initialHit, finalHit)` on `dragend`, never checking whether the pointer left `initialHit` during the gesture. |
| **#6761** (wrong drop day after view changes to a month with different row heights during a drag) | **Yes — directly** | Two causes: (1) `OffsetTracker` snapshots `origRect` once at `pointerdown` (`OffsetTracker.ts:26`, `HitDragging.ts:139-144`), so changing row heights/total height mid-drag leaves `originTop` and `height` stale, and newly mounted targets have no `offsetTrackers[id]` entry at all (`HitDragging.ts:165`); (2) because `EventDragging` is owned by the starting `HitTarget`, any view/month switch that unmounts the starting target destroys `EventDragging` mid-drag (`HitTargetRegistry.ts:41` -> `FeaturefulElementDragging.ts:53`). |
| **#5630** (dragging while h-scrolling, switching all-day/timed) | **Partially — geometry cache** | Switching an event between `TimeGridAllDayLane` and `TimeGridCols` can expand/shrink the all-day lane, shifting `TimeGridCols` vertically while `OffsetTracker.origRect.top` remains frozen at `pointerdown`; and `OffsetTracker` relies on async `scroll` events and misses `overflow: hidden`/`clip` parents (`dom-geom.ts:125`). Live `getBoundingClientRect()` eliminates stale offsets and h-scroll desyncs. (Any remaining event-duration/render-range quirk specific to `allDayMaintainDuration` is outside the hit system.) |
| **#5755 / #6598** (external events with a duration on all-day slots) | **No — event creation logic** | Lives in `ExternalElementDragging.computeEventForDateSpan` (`ExternalElementDragging.ts:224-266`), where `dragMeta.duration` (e.g. `02:00`) is added verbatim to an `allDay: true` start marker (`line 258`) instead of handling sub-day durations on all-day drops. Orthogonal to hit-target registration and querying. |
| **#3140 / #8009** (drops outside the calendar) | **No — public API request** | `EventDragging.ts:259-371` already knows `finalHit === null` (triggers `_noEventDrop`), so the hit system already distinguishes outside drops. Exposing a public callback or `eventDragStop` flag is a public API decision, not a hit-architecture flaw. |
| **#6915** & **#6907** | **Not verifiable locally** | Neither issue number is described in the brief or referenced anywhere in the repo; rather than guessing their symptoms, they should be checked against the tracker once the core architecture is settled. |

---

## 3. Proposed Architecture

### Core principle: Separate **Surfaces**, **Calendar-Owned Interactions**, and **Stateless Live Hit Queries**

Three clean pieces replace the current tangle:

1. **HitTarget = pure geometry surface** (owned by the leaf component via `useHitTarget`). Knows only its DOM element, static surface traits (`layer`, `useEventCenter`, `allowDateSelect`), optional `prepareHits`, and `queryHit(isRtl, left, top, width, height) -> LocalHit | null`. Carries **zero** calendar store state (`eventSelection`, `eventDrag`, `eventResize`) and **zero** view combo rules (`isHitComboAllowed`).
2. **CalendarHitSpace = per-calendar registry + interaction root router** (owned by `CalendarInnerState`, replacing `HitTargetRegistry` + `hitTargetToStore`). Tracks:
   - this calendar's `viewEl` (ref on the existing wrapper `<div>` at `CalendarInner.tsx:125` — zero DOM change),
   - this calendar's `targets: Set<HitTarget>` (and mirrors them into the module-level `allHitTargets: Set<HitTarget>` for cross-calendar / external drops),
   - any **portaled** target elements (`!viewEl.contains(target.el)`, i.e. `MorePopover`),
   - view-level combo rules registered via `useHitComboRule` (zero prop drilling!),
   - a live `getContext(): ViewContext` getter.
   **All interactions** (`EventClicking`, `EventHovering`, `DateClicking`, `DateSelecting`, `EventDragging`, `EventResizing`, `UnselectAuto`) are instantiated **once per calendar** when `CalendarInner` mounts, and receive the `CalendarHitSpace`. `componentInteractions` merges into `calendarInteractions`.
3. **Stateless live hit querying** (`queryHitAtPoint`, replacing `OffsetTracker` and `HitDragging.queryHitForOffset`). Uses live `target.el.getBoundingClientRect()` (fast 4-number viewport bounds reject), `target.layer` early-reject, and `elementFromPoint` (or live ancestor clipping check when `disablePointCheck: true`). Zero `OffsetTracker` cache, zero scroll listeners, always fresh mid-drag.

### Types and ownership

```ts
// standard/packages/preact/src/interactions/hit.ts
export interface LocalHit {
  dateProfile: DateProfile
  dateSpan: DateSpan
  getDayEl: () => HTMLElement
  rect: Rect // relative to target.el top-left
  largeUnit?: string
}

export interface Hit extends LocalHit {
  target: HitTarget       // always present, never mutated on after the fact
  context: ViewContext    // always present
}
```

```ts
// standard/packages/preact/src/interactions/hit-target.ts
export interface HitSource {
  queryHit: (isRtl: boolean, left: number, top: number, width: number, height: number) => LocalHit | null
  prepareHits?: () => void
  layer?: number           // default 0; MorePopover sets 1
  useEventCenter?: boolean // default true; MorePopover sets false
  allowDateSelect?: boolean // default true; MorePopover sets false
}

export interface HitTarget {
  readonly uid: string
  readonly el: HTMLElement
  readonly context: ViewContext // live getter
  readonly layer: number
  readonly useEventCenter: boolean
  readonly allowDateSelect: boolean
  prepareHits(): void
  queryHit(isRtl: boolean, left: number, top: number, width: number, height: number): LocalHit | null
}

export type HitComboRule = (hit0: Hit, hit1: Hit) => boolean

// global set of all mounted HitTargets across calendars (real hit targets only — never ListView)
export const allHitTargets = new Set<HitTarget>()

export function isValidSegDownEl(context: CalendarContext, el: HTMLElement): boolean {
  const { eventDrag, eventResize } = context.getCurrentData()
  return !eventDrag && !eventResize && !el.closest(`.${classNames.internalEventMirror}`)
}

export function isValidDateDownEl(el: HTMLElement): boolean {
  return !el.closest(`.${classNames.internalEvent}:not(.${classNames.internalBgEvent})`) &&
    !el.closest(`.${classNames.internalMoreLink}`) &&
    !el.closest(`.${classNames.internalNavLink}`)
  // no .internalPopover hack needed: MorePopover has allowDateSelect: false
}
```

```ts
// standard/packages/preact/src/interactions/CalendarHitSpace.ts
export class CalendarHitSpace {
  readonly targets = new Set<HitTarget>()
  private viewEl: HTMLElement | null = null
  private portalTargets = new Map<HTMLElement, HitTarget>() // targets whose el is outside viewEl
  private comboRules = new Set<HitComboRule>()
  private rootSubscribers = new Set<{
    includePortals: (target: HitTarget) => boolean
    attach: (el: HTMLElement) => () => void
    cleanups: Map<HTMLElement, () => void>
  }>()

  constructor(readonly getContext: () => ViewContext) {}

  setViewEl = (el: HTMLElement | null) => { /* attaches/detaches subscribers on viewEl */ }

  registerTarget = (target: HitTarget) => {
    this.targets.add(target)
    allHitTargets.add(target)
    if (!this.viewEl?.contains(target.el)) {
      this.portalTargets.set(target.el, target)
      this.attachRoot(target.el, target)
    }
  }

  unregisterTarget = (target: HitTarget) => {
    this.targets.delete(target)
    allHitTargets.delete(target)
    if (this.portalTargets.delete(target.el)) {
      this.detachRoot(target.el)
    }
  }

  addComboRule = (rule: HitComboRule) => { this.comboRules.add(rule) }
  removeComboRule = (rule: HitComboRule) => { this.comboRules.delete(rule) }

  isHitComboAllowed(hit0: Hit, hit1: Hit): boolean {
    for (const rule of this.comboRules) {
      if (!rule(hit0, hit1)) {
        return false
      }
    }
    return true
  }

  onInteractionRoot(
    attach: (el: HTMLElement) => () => void,
    includePortals: (target: HitTarget) => boolean = () => true,
  ): () => void {
    // invokes attach(viewEl) and attach(portalEl) for matching portalTargets, and tracks future ones
  }
}
```

### How registrants simplify

- **`DayGridRows.tsx`**, **`TimeGridCols.tsx`**, **`TimeGridAllDayLane.tsx`**, **`TimelineLayoutNormal.tsx`**:
  ```ts
  useHitTarget(rootElRef, { queryHit(...) { ... } })
  ```
  (`TimeGridAllDayLane` uses `elHeight` directly for `rect.bottom` and drops `heightRef`.)
- **`ResourceTimelineLayoutNormal.tsx`**:
  ```ts
  useHitTarget(bodyElRef, { prepareHits: scroll.prepareHits, queryHit(...) { ... } })
  ```
  (Drops the `eventSelection // HACK` prop and its pass-through from `ResourceTimelineView`.)
- **`MorePopover.tsx`**:
  ```ts
  useHitTarget(rootElRef, {
    layer: 1,
    useEventCenter: false,
    allowDateSelect: false,
    queryHit(...) { ... },
  })
  ```
- **`ListView.tsx`**: **Removes `useHitTarget` completely.** (`EventClicking` and `EventHovering` listen on `viewEl`.)
- **`ResourceDayGridView.tsx`** & **`ResourceTimeGridView.tsx`**:
  ```ts
  useHitComboRule((hit0, hit1) => isResourceHitComboAllowed(hit0, hit1, model.dayCols.length === 1))
  ```
  (`useHitComboRule` wraps `useLatest` + `useLayoutEffect` calling `addComboRule`/`removeComboRule` on `CalendarHitSpace`. Deletes `isHitComboAllowed` prop from all 9 intermediate/leaf files.)

### Stateless live hit querying (`query-hit.ts`, replacing `OffsetTracker.ts`)

```ts
export interface HitQueryOptions {
  filter?: (target: HitTarget) => boolean
  matchHit?: (hit: Hit) => boolean
  disablePointCheck?: boolean
}

export function queryHitAtPoint(
  targets: Iterable<HitTarget>,
  pageX: number,
  pageY: number,
  options: HitQueryOptions = {},
): Hit | null {
  const clientX = pageX - window.scrollX
  const clientY = pageY - window.scrollY
  let bestHit: Hit | null = null

  for (const target of targets) {
    if (options.filter && !options.filter(target)) {
      continue
    }

    const domRect = target.el.getBoundingClientRect()
    const localX = clientX - domRect.left
    const localY = clientY - domRect.top
    const width = domRect.right - domRect.left
    const height = domRect.bottom - domRect.top

    if (localX < 0 || localX >= width || localY < 0 || localY >= height) {
      continue
    }
    if (bestHit && target.layer <= bestHit.layer) {
      continue
    }

    if (options.disablePointCheck) {
      if (!isPointWithinClipping(target.el, clientX, clientY)) {
        continue
      }
    } else if (!isPointOverEl(target.el, clientX, clientY)) {
      continue
    }

    const localHit = target.queryHit(computeElIsRtl(target.el), localX, localY, width, height)
    if (!localHit || !rangeContainsRange(localHit.dateProfile.activeRange, localHit.dateSpan.range)) {
      continue
    }

    const originLeft = domRect.left + window.scrollX
    const originTop = domRect.top + window.scrollY
    const hit: Hit = {
      ...localHit,
      target,
      context: target.context,
      rect: {
        left: localHit.rect.left + originLeft,
        right: localHit.rect.right + originLeft,
        top: localHit.rect.top + originTop,
        bottom: localHit.rect.bottom + originTop,
      },
    }

    if (options.matchHit && !options.matchHit(hit)) {
      continue
    }

    bestHit = hit
  }

  return bestHit
}
```

And `isHitsEqual` becomes target-aware:

```ts
export function isHitsEqual(hit0: Hit | null, hit1: Hit | null): boolean {
  if (!hit0 && !hit1) {
    return true
  }
  if (!hit0 || !hit1) {
    return false
  }
  return hit0.target === hit1.target && isDateSpansEqual(hit0.dateSpan, hit1.dateSpan)
}
```

### Where policy lives and how each interaction uses it

Add a ~10-line `addRoot(el) / removeRoot(el)` to `PointerDragging` so a single calendar-level `FeaturefulElementDragging` can attach start listeners (`mousedown`/`touchstart`) to `viewEl` plus any portaled `MorePopover`, without cancelling an in-flight drag if the popover unmounts. Also add `canStart` to `HitDragging` (checked **before** querying `initialHit`) and guard `PointerDragging`'s listener attachment with `if (this.isDragging)` after `'pointerdown'` (plus `this.isTouchDragging = false` in `cancel()`).

1. **`EventClicking` & `EventHovering`** (1 each per calendar, built-in):
   - Subscribe via `hitSpace.onInteractionRoot(...)` (attaches to `viewEl` + open `MorePopover`).
   - Guard with `isValidSegDownEl(hitSpace.getContext(), ev.target)`.
2. **`DateClicking`** (1 per calendar):
   - Attaches via `hitSpace.onInteractionRoot(..., (t) => t.allowDateSelect)` (skips `MorePopover`).
   - `canStart`: `context.emitter.hasHandlers('dateClick') && isValidDateDownEl(downEl)`.
   - Queries `hitSpace.targets` filtered to `t => t.allowDateSelect`.
   - Sets `didLeaveInitialHit = true` on any `hitupdate` where `!isHitsEqual(initialHit, hit)`. On `dragend` (preserving async `settleSetTimeout(0)` after `UnselectAuto`), fires `dateClick` only if `!pointer.wasTouchScroll && initialHit && !didLeaveInitialHit && isHitsEqual(initialHit, finalHit)`.
3. **`DateSelecting`** (1 per calendar):
   - Attaches via `hitSpace.onInteractionRoot(..., (t) => t.allowDateSelect)`.
   - `canStart`: `options.selectable && isValidDateDownEl(downEl)`. Reads `selectMinDistance`, `dragScroll`, and touch delay live on `pointerdown`.
   - Initial query: `hitSpace.targets` (`filter: t => t.allowDateSelect`).
   - Move query: `hitSpace.targets` (`filter: t => t.allowDateSelect`, `matchHit: h => h.dateSpan.allDay === initialHit.dateSpan.allDay`).
     - **MultiMonth**: all 12 `DayGridRows` match (`allDay: true`) -> **#7183 fixed**.
     - **TimeGrid**: `TimeGridCols` (`allDay: false`) and `TimeGridAllDayLane` (`allDay: true`) never cross; moving from timed to all-day returns `null` at query time, preserving today's cursor and highlight-clearing behavior.
   - Policy check in `handleHitUpdate`: `hitSpace.isHitComboAllowed(initialHit, hit)` (resource columns) + `isDateSelectionValid(...)`.
4. **`EventResizing`** (1 per calendar):
   - Attaches via `hitSpace.onInteractionRoot(...)` (`selector = '.' + internalEventResizer`).
   - `canStart`: `isValidSegDownEl(context, origTarget)` and `!(ev.isTouch && state.eventSelection !== eventInstanceId)`. Reads `eventDragMinDistance` and `dragScroll` live.
   - Initial query: `hitSpace.targets`. Move query: `hitSpace.targets` with `filter: t => t.allowDateSelect` and `matchHit: h => h.dateSpan.allDay === initialHit.dateSpan.allDay`.
   - Policy check: `hitSpace.isHitComboAllowed(initialHit, hit)` + `isInteractionValid(...)`. Fixes MultiMonth cross-month resizing.
5. **`EventDragging`** (1 per calendar):
   - Attaches via `hitSpace.onInteractionRoot(...)` (`selector = EventDragging.SELECTOR`).
   - `canStart`: `isValidSegDownEl(context, origTarget) && !origTarget.closest('.' + internalEventResizer)`. Reads `state.eventSelection`, `dragScroll`, `eventDragMinDistance`, `dragRevertDuration`, `colorScheme` live.
   - Initial query: `hitSpace.targets` (this calendar only — `MorePopover` at `layer: 1` beats `DayGrid` at `layer: 0`). Sets `useSubjectCenter` dynamically from `initialHit.target.useEventCenter`.
   - Move query: `allHitTargets`. Uses target-aware `isHitsEqual` (**fixes #8126 / #4740**).
   - No-op check in `handleHitUpdate`: keeps `initialContext === receivingContext && isDateSpansEqual(initialHit.dateSpan, hit.dateSpan)` (deliberately checking `dateSpan` + calendar, **not** `hit.target`, so dragging from `MorePopover` onto the underlying `DayGrid` cell for the same day remains a no-op).
   - Mirror visibility check uses `(hit.target.el.getRootNode() as ParentNode).querySelector(...)` for Shadow DOM.
6. **`ExternalElementDragging`** (owned by `Draggable` / `ThirdPartyDraggable`):
   - Queries `allHitTargets` with `requireInitial = false` and `filter: (t) => t.context.options.droppable` (**fixes #7776 / #4796**).
   - In `handleHitUpdate`, if `!canDropElOnCalendar(el, receivingContext)` (evaluating `dropAccept`), sets `receivingContext = null` so rejected calendars receive no `SET_EVENT_DRAG` dispatch.
   - Mirror visibility check uses `(hit.target.el.getRootNode() as ParentNode).querySelector(...)` when `hit` is present (fixing Shadow DOM `TODO` at `ExternalElementDragging.ts:115`).
7. **`UnselectAuto`** (1 per calendar):
   - Receives `CalendarHitSpace` (uses `hitSpace.getContext()` live instead of mount-time `CalendarData` snapshot).

---

## 4. Bugs Fixed, Bugs Not Fixed, and User-Visible Behavior Changes

### Fixes

- **#7183**: MultiMonth date selection across months (forward, backward, side-by-side, stacked, auto-scrolled) **and** MultiMonth event resizing across months (start and end edges) — unblocks all 5 `it.fails` cases in `date-select/multimonth.ts` and `event-resize/multimonth.ts`.
- **#8126 & #4740**: Dragging an event directly to the same date/time in another calendar (side-by-side or stacked, fast or slow) now triggers `hitupdate` and transfers the event.
- **#7776 / #4796**: External `Draggable` / `ThirdPartyDraggable` drops are rejected when `droppable: false` (the default), and rejected calendars no longer receive spurious `SET_EVENT_DRAG` dispatches.
- **#6405**: `dateClick` no longer fires after dragging a selection (or pointer) off the initial day and releasing back on it.
- **#6761**: View/month changes, row-height shifts, or target remounts mid-drag no longer drop on stale coordinates or abort the drag.
- **#5630 (geometry part)**: All-day lane growth/shrinkage shifting `TimeGridCols`, h-scroll offset desyncs, and `overflow: hidden`/`clip` clipping are eliminated by live geometry queries.
- **Additional latent bugs fixed naturally**:
  - `OffsetTracker` scroll-listener leak on cancelled `pointerdown` (`HitDragging.ts:63-71`).
  - `PointerDragging` attaching document/window listeners after `cancel()` and leaving `isTouchDragging = true` stuck on cancelled touch (`PointerDragging.ts:60-64,109-116,144-168`).
  - Missing `eventSelection` and `isEventInteracting` in `MorePopover`, `TimelineLayoutNormal`, `TimeGridCols`, and `ResourceTimelineLayoutNormal`.
  - Stale constructor/mount-time reads of `dragScroll`, `selectMinDistance`, `unselectAuto`, `unselectCancel`.
  - Shadow DOM `internalEventMirror` lookup in `ExternalElementDragging.ts:114`.

### Does not fix (out of scope for the hit architecture)

- **#5755 / #6598**: External event `duration` handling on all-day slots (`ExternalElementDragging.computeEventForDateSpan`).
- **#3140 / #8009**: Public callback/info for drops outside the calendar.
- **#6915 / #6907**: Unverified (not described in brief or repo).
- **#4837** (noted at `AutoScroller.ts:185`): RTL `AutoScroller.canScrollLeft`.

### Behavior changes a user could notice (flag for owner)

1. **`droppable: false` now actually gates external drops (#7776 / #4796)** — **potentially breaking for apps relying on the bug**: Any calendar using `new Draggable(...)` or `new ThirdPartyDraggable(...)` that omitted `droppable: true` will stop accepting external drops until `droppable: true` is set. All existing tests in `vanilla-tests` and `vanilla-scheduler-tests` already pass `droppable: true`. The JSDoc in `standard/packages/preact/src/options/options.ts:1187-1193` currently documents the buggy behavior and must be updated to match fullcalendar.io docs.
2. **`dateClick` after drag-and-return (#6405)**: Pressing on day A, dragging to day B (or off-grid), and returning to day A no longer fires `dateClick` (whether `selectable` is `true` or `false`). A normal click/tap with minor pointer jitter inside day A still fires `dateClick` (and `select` when `selectable: true`), preserving `date-click/daygrid.ts:14-32`.
3. **MultiMonth selection & resize (#7183)**: Dragging a selection or resize handle into another month now selects/resizes across months instead of cancelling.
4. **Touch in `MorePopover` and `Timeline`**: Tapping an already-selected event in a popover or timeline now drags immediately without re-waiting `longPressDelay` and allows touch resizing — matching DayGrid and TimeGrid.
5. **Event click/hover while dragging**: Clicking/hovering events in `TimeGridCols`, `Timeline`, `ResourceTimeline`, or `MorePopover` while a drag/resize is active is now consistently suppressed.
6. **Dynamic options**: Updating `dragScroll`, `selectMinDistance`, `unselectAuto`, or `unselectCancel` via `setOption` or per-view overrides takes effect immediately instead of requiring a remount.
7. **Cursor**: Intentionally unchanged. Hovering a `droppable: false` calendar with an external draggable or another calendar's event keeps the default cursor (not `not-allowed`); dragging a TimeGrid selection or resize between timed and all-day lanes clears the preview with the default cursor, matching today.

---

## 5. Risks and Likely Size Effect

### Risks

1. **Strict Mode & React 19 `<Activity>` mount/unmount ordering**:
   - In React, refs commit before any `useLayoutEffect`, child `useLayoutEffect` mounts run before parent `useLayoutEffect`, and parent cleanups run before child cleanups.
   - *Mitigation*: `CalendarInner` sets `hitSpace.setViewEl` via a ref callback (so `viewEl` is populated before child `useHitTarget` layout effects run and determine whether a target is portaled). On hide/unmount, `willUnmount` destroys all calendar interactions (detaching listeners) and each child `useHitTarget` / `useHitComboRule` cleanup removes its entry from `hitSpace` and `allHitTargets`, leaving zero live listeners or targets in a hidden `<Activity>`. On show/remount, refs re-attach and both child and parent layout effects replay cleanly.
2. **Portaled `MorePopover` & Shadow DOM**:
   - `MorePopover` portals outside `viewEl`, so `CalendarHitSpace.registerTarget` must detect `!this.viewEl?.contains(target.el)` and route `onInteractionRoot` subscribers to it.
   - If `MorePopover` closes/unmounts mid-drag, `removeRoot(popoverEl)` must **only** remove start listeners (`mousedown`/`touchstart`), never abort an in-flight drag.
   - For `AutoScroller.start(pageX, pageY, scrollStartEl)`: pass `(ev.subjectEl as HTMLElement) || viewEl` so `getRootNode()` always finds `.internalScroller` inside the right ShadowRoot.
   - For `EventDragging` no-op check: must compare `initialContext === receivingContext && isDateSpansEqual(...)`, not `isHitsEqual(...)`, otherwise dragging from `MorePopover` to the underlying `DayGrid` cell of the same day would fire a 0-delta `eventDrop`.
3. **Touch & long-press coordination**:
   - `DateClicking` (`delay: null`, `touchScrollAllowed: true`) and `DateSelecting` (`delay: selectLongPressDelay`, `touchScrollAllowed: false`) still run separate `FeaturefulElementDragging` instances on `viewEl` so quick taps fire `dateClick`, touch-scrolls scroll natively, and long-presses cancel touch scroll and select.
   - Fixing `PointerDragging.cancel()` to reset `isTouchDragging = false` and skip post-`pointerdown` listener attachment must be verified on touch drag, touch select, and touch scroll tests (especially `touchMouseIgnoreWait` suppression of emulated mouse events).
4. **Cross-calendar & `ThirdPartyDraggable` clipping**:
   - With `OffsetTracker` removed, `ThirdPartyDraggable` (`disablePointCheck: true`) relies on live `isPointWithinClipping(target.el, clientX, clientY)` using `computeInnerRect(parent, false, true)` on ancestor overflow containers (`auto|scroll|hidden|clip`, excluding `HTML`/`BODY`, stopping at `position: fixed`). Verify with scrollable containers and `ThirdPartyDraggable` tests.
5. **Live `getBoundingClientRect()` cost**:
   - Every `mousemove` during a drag already calls `elementFromPoint()`, which forces layout anyway. Calling `getBoundingClientRect()` on candidate targets in the same read phase (before any `dispatch` write) adds negligible cost; the 4-number bounds check skips non-matching months/calendars before `elementFromPoint` or `computeElIsRtl`, and `filter: t => t.context.options.droppable` skips non-droppable calendars before even calling `getBoundingClientRect()`.
6. **Mid-drag `CalendarInner` unmount**:
   - Ensure `DateSelecting`, `EventDragging`, `EventResizing`, and `ExternalElementDragging` call `enableCursor()` in `destroy()` (or `cleanup()`) so unmounting mid-invalid-drag never leaves `cursor: not-allowed` stuck on `document.body`.

### Likely size effect (min+gzip)

**Net reduction (~400–700 B min+gzip across `preact` + `preact-scheduler`, ~150–200 fewer source lines):**

- **Removed**: `OffsetTracker.ts` (~88 lines), `ScrollGeomCache.ts` `doesListening` branch (~25 lines), `isHitComboAllowed` prop drilling across 9 layout/grid files (~45 lines), `eventSelection`/`eventDrag`/`eventResize`/`isEventInteracting`/`disableHits` across `HitSource`, `HitTarget`, `useHitTarget`, `ListView`, `DayGridRows`, `TimeGridCols`, `TimeGridAllDayLane`, `ResourceTimelineLayoutNormal`, `ResourceTimelineView` (~50 lines), `componentInteractions` plugin hook plumbing (~25 lines), `hitTargetToStore`, `TimeGridAllDayLane`'s `heightRef`, `EventHovering.handleEventElRemove`, `.internalPopover` check in `isValidDateDownEl`, and 5 repeated `layer: 0` literals (~30 lines).
- **Added**: `queryHitAtPoint` + `isPointWithinClipping` (net shorter than `HitDragging.queryHitForOffset` + `prepareHits` + `releaseHits` + `OffsetTracker`), `PointerDragging.addRoot`/`removeRoot` (~15 lines), `CalendarHitSpace` (~65 lines, replacing `HitTargetRegistry`'s 48 lines), `useHitComboRule` (~15 lines), `DateClicking` `didLeaveInitialHit` (~5 lines).
- **Runtime win**: In `multiMonthYear`, interaction instances drop from 72 to 6 and `OffsetTracker` scroll listeners drop to 0.

---

## 6. Ordered, Separately Verifiable Implementation Steps

Each step leaves the build green and can be verified with targeted Vitest runs (both Preact and `FORCE_REACT=1`):

1. **Fix `PointerDragging.cancel()` and `HitDragging` `canStart` ordering**
   - Guard listener attachment in `PointerDragging.handleMouseDown` / `handleTouchStart` with `if (this.isDragging)` and reset `isTouchDragging = false` in `cancel()`.
   - Add optional `canStart` (or move guard before `processFirstCoord`) so cancelled `pointerdown`s skip hit querying.
   - *Verify*: `vanilla-tests` `date-click`, `date-select`, `event-drag/touch.ts`.

2. **Replace `OffsetTracker` with stateless live `queryHitAtPoint` + target-aware `isHitsEqual`**
   - Introduce `LocalHit` / `Hit` (`hit.target`, `hit.context`), `queryHitAtPoint`, and `isPointWithinClipping` (reusing `computeInnerRect(parent, false, true)`).
   - Delete `OffsetTracker.ts` and the unused `doesListening` mode of `ScrollGeomCache.ts`.
   - Update `isHitsEqual` to require `hit0.target === hit1.target`; keep `EventDragging`'s same-calendar no-op check comparing `isDateSpansEqual`.
   - Move `layer` onto `HitTarget` (`MorePopover` sets `1`, grids default `0`); replace `TimeGridAllDayLane`'s `heightRef` with `elHeight`.
   - *Verify*: `event-drag/between-calendars.ts` + new spec for **#8126 / #4740**, `event-drag/third-party.ts`, `event-drag/more-link-popover.ts`, `event-drag/timegrid.ts`, and a new mid-drag view/month change spec for **#6761**.

3. **Move `eventSelection` / `isEventInteracting` reads to `context.getCurrentData()` and drop them from `HitSource`/`HitTarget`**
   - Update `isValidSegDownEl`, `EventDragging`, and `EventResizing` to read `context.getCurrentData()`.
   - Remove `eventSelection`, `eventDrag`, `eventResize` from `HitSource`/`HitTarget`/`useHitTarget` and all callers, including `ResourceTimelineLayoutNormal`'s `eventSelection` prop hack and `ResourceTimelineView.tsx:263`.
   - *Verify*: `event-drag/touch.ts`, `event-drag/more-link-popover.ts`, `vanilla-scheduler-tests` timeline/resource-timeline drag & resize specs.

4. **Introduce `CalendarHitSpace` and `useHitComboRule`, removing `isHitComboAllowed` prop drilling**
   - Add `CalendarHitSpace` to `CalendarInner` (with `ref` on the existing view wrapper `<div>`) and `useHitComboRule`.
   - Switch `ResourceDayGridView` and `ResourceTimeGridView` to `useHitComboRule`; remove `isHitComboAllowed` from the 9 DayGrid/TimeGrid layout & leaf files and from `HitSource`/`HitTarget`.
   - *Verify*: `vanilla-scheduler-tests` resource-daygrid and resource-timegrid selection & resize specs (including all-day cross-resource specs from Phase 6).

5. **Move all interactions from per-target (`componentInteractions`) to per-calendar (`CalendarHitSpace`)**
   - Add `addRoot` / `removeRoot` to `PointerDragging`; route `EventClicking`, `EventHovering`, `DateClicking`, `DateSelecting`, `EventDragging`, `EventResizing`, and `UnselectAuto` through `CalendarHitSpace` (once per calendar, live `getContext()`).
   - Remove `useHitTarget` from `ListView`, remove `disableHits` and `hitTargetToStore`, add `allowDateSelect: false` on `MorePopover`, remove `.internalPopover` hack from `isValidDateDownEl`, remove dead `EventHovering.handleEventElRemove`, and unify `componentInteractions` into `calendarInteractions`.
   - Scope `DateSelecting` and `EventResizing` to `hitSpace.targets` with `allowDateSelect` + matching `allDay` -> **fixes #7183** (and MultiMonth resizing).
   - Update `DateSelecting`, `EventDragging`, `EventResizing`, and `UnselectAuto` to read options live on `pointerdown` / event time; fix `ExternalElementDragging`'s Shadow DOM mirror lookup.
   - *Verify*: un-`it.fails` and pass `date-select/multimonth.ts` and `event-resize/multimonth.ts`; run `view-render/use-hit-target.ts`, `date-select/timegrid.ts`, `event-drag/more-link-popover.ts`, list-view click/hover specs, and Strict Mode / `<Activity>` remount checks.

6. **Fix `DateClicking` (#6405) and `ExternalElementDragging` `droppable` gate (#7776 / #4796)**
   - Track `didLeaveInitialHit` in `DateClicking` so drag-and-return suppresses `dateClick` while normal clicks (with `selectable: true` or `false`) still fire it.
   - Gate `ExternalElementDragging` on `receivingContext.options.droppable` (and clear `receivingContext = null` on `dropAccept` rejection); update `options.ts:1187-1193` JSDoc.
   - *Verify*: promote the #8126, #6405, and #7776 specs from `zz-hit-probe.ts` into permanent test files (and delete throwaway `zz-hit-probe.ts`), and run `event-drag/external.ts`, `event-drag/third-party.ts`, `constraints/external-drop.ts`, and `date-click/*`.
