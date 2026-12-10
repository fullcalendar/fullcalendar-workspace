# Grid layouts: one shell, several versions (2026-12-10, revised after review)

A proposal. Nothing here is built yet. Revised to address `grid-layout-pattern-review-neon.md`; the
last section maps each of its points to where it's handled.

## Problem

Several views render the same grid in more than one DOM shape:

| View | Shell (stays mounted) | Versions | Where scroll state lives |
|---|---|---|---|
| DayGrid | `DayGridLayout` / `DayGridLayoutBody` | Normal, Pannable, Print (Print also used by MultiMonth's `SingleMonth`) | shell, `useInitialScroll` |
| TimeGrid | `TimeGridLayout` | Normal, Pannable; each also renders print, and stays mounted across it | shell, `useInitialScroll` |
| MultiMonth, List | the view itself | none; `forPrint` branches inside | view, `useInitialScroll` (MultiMonth) |
| Timeline | `TimelineView` picks directly | `TimelineLayoutNormal`, `TimelineLayoutPrint` | inside Normal's own controller (`TimelineLayoutNormal.tsx`); out through a `scrollRef` the view holds, back in through `initialScroll` |
| ResourceTimeline | `ResourceTimelineView` picks directly | `ResourceTimelineLayoutNormal` (1,195 lines), `ResourceTimelineLayoutPrint` | inside Normal, `useResourceTimelineScroll`; same `scrollRef` / `initialScroll` round trip |

Consequences today:

- The two timeline scroll controllers re-implement what `useInitialScroll` does for standard. They
  have drifted: Timeline lets a recorded x win over the time target, which is a bug (once x is
  recorded, a later slot-width change reuses the stale x instead of re-projecting the time).
  ResourceTimeline lets the time win until its 10ms debounced scroll handler clears it.
- Print learns the screen's horizontal scroll by reading, during render, a ref the screen version
  wrote (`timeCanvasClipStart={scrollRef.current?.x ?? 0}`).
- ResourceTimeline's resource (vertical) anchor survives print only by accident: it shares the
  `ctrl.scroll` object that the time scroll reports through `scrollRef`. Nothing reports it itself.
- The versions of a timeline take separate, hand-maintained props interfaces. Their views already
  build a `baseProps` object for both, but nothing names it.

The user switches screen -> print -> screen quickly (the print dialog), and the scroll position must
survive that round trip, as it must a Strict Mode replay or a hidden-then-shown `<Activity>`.

## The rule

A long-term answer would be a declarative grid model (row bands, column groups, cell renderers) with
a scrolling frame renderer and a print frame renderer. This rule is the interim step.

### 1. A shared base props interface per view, extended per version

Each grid view names the props all its versions share, and each version extends it with only what's
its own.

- **Timeline, ResourceTimeline:** name the existing `baseProps` objects (`TimelineView.tsx`,
  `ResourceTimelineView.tsx`) as `TimelineLayoutProps` / `ResourceTimelineLayoutProps`, and move the
  props both versions take into it (`hasResourceBusinessHours`, `indentWidth`).
- **DayGrid:** not one interface for all three. `DayGridLayoutPrint` has a second caller,
  `SingleMonth`, which needs MultiMonth props (`showHeader`, `headerElRef`, `multiMonthColumns`,
  `style`). So: a content-and-sizing base, extended by the screen versions' props (Normal, Pannable)
  and by `DayGridLayoutPrintProps` (shared by `DayGridLayout` and `SingleMonth`).
- **TimeGrid:** already one props object for Normal and Pannable.

The shell clears interactive content for print (selection, drag, resize), as `TimeGridLayout` does,
with module-level empty constants or memoization, so a memoized print version doesn't re-render on
fresh empty arrays while print measurements settle. For ResourceTimeline, where the content is a map
per resource, `ResourcePrintRow` clears it per resource instead of the shell cloning the map.

### 2. Versions differ in the frame

A version owns frame-level DOM: scrollers and syncers, sticky headers, the footer scrollbar, or
print's single flow. Cells, rows and lanes stay shared components.

- **No placement callback for `DayGridRow`.** Its screen and print paths differ in hooks and
  measurement state (screen: three RefMaps, level-capacity ratchets, more-link heights; print: a
  resettable seg-height map and a print plan), not just in one pure function. The mode switch stays
  inside `DayGridRow`; if it's split, it's into two internal hooks.
- **No separate TimeGrid print version.** TimeGrid prints the same flexbox DOM as the screen, and its
  Normal and Pannable layouts stay mounted across print. A separate version would remount the whole
  grid (firing mount/unmount hooks again) and drop the measured axis width and slat height. Instead,
  `TimeGridCols` and `TimeGridCol` take `isStack` instead of `forPrint` (`forPrint` only goes two
  levels below the layout, and the now indicator is already suppressed upstream for print).

### 3. The shell owns what must outlive a version

The shell is the lowest component that stays mounted across a version swap. For the timelines that's
the view itself: no extra `TimelineLayout` wrapper, which would only forward. The shell owns:

- the scroll targets (below)
- measurements a later version reuses: DayGrid's `totalWidth`; ResourceTimeline's resized column
  widths (`colWidthOverrides`) and dragged pane width (`spreadsheetResizedWidthConfigRef`), which
  already live in the view; and ResourceTimeline's `timeClientWidth`, which today the view and the
  Normal layout each measure separately, so after print the new layout starts without it
- slicing (already true everywhere)

Swapping a version still remounts it, exactly as today.

### 4. One direction for refs

Shells own the scroller refs and pass them down to the screen versions, which attach their
`Scroller` or syncer to them, as `DayGridLayout` and `TimeGridLayout` do. Shells call
`handleGeometry()` when measurements they own change (the timelines' views already own slot width,
canvas width and client width). Print versions get plain values computed in the shell, such as
`timeCanvasClipStart: number`, never a scroll handle: both print versions are memoized, and a
handle read during render would hide a dependency from the memo.

## Scroll state

### Why the shell, and why `useInitialScroll`

- The shell survives the print swap; a `Scroller` dies with its version.
- Not the calendar store: it would re-render on every scroll, and a target is per view instance
  (that's what `scrollTimeReset` means).
- `useInitialScroll` stores a target (`{ logical }` or, once the user scrolls, `{ position }`), never
  both; neither records nor applies while printing; re-applies on leaving print until the scroller
  reaches the position; keeps the target per instance across Strict Mode and `<Activity>`.

### What `useInitialScroll` needs first

Before the timelines can use it:

1. **The x reset only on an explicit scroller.** Today a non-geometry apply scrolls
   `(resetXScrollerRef || scrollerRef)` to x 0. On a timeline the main scroller is the horizontal one,
   so this would undo the time target on mount, reset, leaving print and scroller swap. Change it to
   `resetXScrollerRef?.current?.scrollTo({ x: 0 })`; every current caller that scrolls horizontally
   already passes `resetXScrollerRef`.
2. **An optional `clamp(coords)`,** applied to both logical and position targets. Both timelines cap
   x at the max horizontal scroll today, for position targets too (#8093); `useInitialScroll` would
   apply a stored position raw.
3. **Pure reads for render-time callers:** `getTarget()` (the current target) and
   `isResetPending(resetKey)` (whether this render's date profile will reset the target in the next
   layout effect). Render-time callers project with this render's geometry through a shared pure
   function, not through the hook: the hook's `project` goes through `useLatest`, which only updates
   in layout effects, so it would use the previous render's geometry.
4. **`setPosition(coords)`,** for a scroll that must update the target before it ends (below).

DayGrid, TimeGrid and MultiMonth don't change behavior: they already pass `resetXScrollerRef` where it
matters, and use none of the new methods.

One pure function serves both timelines and both callers (the hook's `project`, and render-time
reads):

```ts
// timeline/timeline-positioning.ts
export function computeTimelineScrollX(
  target: ScrollTarget<Duration>,
  dateEnv: DateEnv,
  dateProfile: DateProfile,
  tDateProfile: TimelineDateProfile,
  slotWidth: number | undefined,
  maxHScroll: number | undefined,
): number | undefined
```

### Timeline (not virtualized)

```tsx
// TimelineView (the shell)
const timeScrollerRef = useRef<ScrollerInterface | null>(null)
const timeScroll = useInitialScroll<Duration>({
  scrollerRef: timeScrollerRef,
  isEnabled: !props.forPrint,
  createInitial: () => options.scrollTime,
  resetKey: props.dateProfile,
  isResetOnChange: options.scrollTimeReset,
  project: (time) => toCoords(computeTimelineScrollX({ logical: time }, ...thisRender)),
  clamp: (coords) => clampX(coords, maxHScroll),
  isUserScroll: (isDevice) => isDevice,
  readPosition: (scroller) => ({ x: scroller.x }),
})
useLayoutEffect(timeScroll.handleGeometry, [slotWidth, canvasWidth, clientWidth])
// _timeScrollRequest -> timeScroll.scrollToLogical, as TimeGridLayout does

// print gets a number, from this render's geometry and a reset this render will cause
const target = (options.scrollTimeReset && timeScroll.isResetPending(props.dateProfile))
  ? { logical: options.scrollTime }
  : timeScroll.getTarget()
const timeCanvasClipStart = props.forPrint
  ? (computeTimelineScrollX(target, ...thisRender) ?? 0)
  : 0
```

Normal gets `timeScrollerRef`; Print gets `timeCanvasClipStart`. `TimelineLayoutNormal`'s controller,
and the `scrollRef` / `initialScroll` props, go.

### ResourceTimeline (virtualized)

Both axes move in one step, because the resource anchor survives print only through the object the
time scroll reports today.

**Time axis:** the same `useInitialScroll` in `ResourceTimelineView`, plus:

- The slot and time-header virtualizers read the time scroll during render (`forcedTimeScroll`), and
  `Virtualizer.computePositions` overwrites its scroll with that value on every render. Recording
  only on scroll end (500ms after scrolling stops) would make every mid-scroll render snap the
  virtualizers back to the pre-scroll window. So the Normal layout's 10ms-debounced scroll handler
  calls `timeScroll.setPosition({ x })` before moving the virtualizers, but only when x moved away
  from the last applied x, so the hook's own programmatic scroll doesn't turn a `{ logical }` target
  into a position while the slot width is still estimated.
- Programmatic `scrollLeft` assignments (tested, and used by keyboard scrolling) go through the same
  scroll handler, so they update the target too, as they do today.
- Render-time reads (`forcedTimeScroll`) use `getTarget()` / `isResetPending()` and
  `computeTimelineScrollX` with this render's geometry.

**Resource axis:** a plain shell-owned `entityScrollRef = useRef<EntityScroll>({})`, passed to the
Normal layout, which reads and mutates it in place. Not a second `useInitialScroll`: the anchor has
no initial target (it must not anchor to the first row), doesn't reset with the date profile, stays
logical after a user scroll (`{ entityId, fromBottom }`, because row heights shift as rows are
measured), and is tied to Normal-only state (scroll slack, cut-short anchors, `prepareHits`, window
tracking). Print doesn't read it; it's kept only so the next screen layout restores it.

Then split `ResourceTimelineLayoutNormal` (geometry as a pure function, two pane components).

## Open, decided later

- **`ViewContainer` placement differs.** Standard renders it in the shell, so `viewDidMount` doesn't
  fire again on print and `DayGridLayout` can leave `tableClass` to the print table (locked by
  `event-render/print.ts`). The timelines render it in each version, Normal with grid ARIA attributes
  and Print without. Moving it would change when `viewDidMount` fires around print, a user-visible
  change. Documented here; not changed by this plan.

## Expected effect

- Readability: each view states what survives print and what its versions share; the timelines lose
  two hand-written scroll controllers and the `scrollRef` / `initialScroll` round trip.
- Size: scheduler smaller; standard about neutral (the hook gains a few small methods).
- Speed: neutral.
- Risk: ResourceTimeline's time axis with virtualization, and the resource anchor. The Timeline time
  axis is moderate. The `useInitialScroll` changes are low risk for standard.

## Order

1. `useInitialScroll`: explicit x reset, `clamp`, `getTarget`, `isResetPending`, `setPosition`.
   Standard behavior unchanged.
2. `computeTimelineScrollX`, shared.
3. Timeline: scroll to the shell, base props named.
4. ResourceTimeline: both axes in one step, `timeClientWidth` in the shell, base props named.
5. TimeGrid: `isStack` instead of `forPrint` below the layout.
6. DayGrid: the base-plus-extensions props (with `SingleMonth`).
7. Then the `ResourceTimelineLayoutNormal` split.

## Review points and where they're handled

| Neon's point | Handled |
|---|---|
| Base interface plus per-version extensions; `SingleMonth` is a second caller of `DayGridLayoutPrint` | Rule 1 |
| No wrapper component when the view is the only user | Rule 3 |
| Print gets plain values, not a scroll handle (memo) | Rule 4 |
| `useInitialScroll` resets x on the main scroller | Prerequisite 1 |
| Position targets aren't clamped (#8093) | Prerequisite 2 |
| Render-time reads would use stale geometry and pre-reset targets | Prerequisite 3, `computeTimelineScrollX` |
| Recording only on scroll end breaks virtualization mid-scroll | ResourceTimeline time axis, `setPosition` |
| Programmatic `scrollLeft` | ResourceTimeline time axis |
| Resource anchor survives print only by piggybacking | Both axes in one step; `entityScrollRef` |
| Resource axis: shell-owned ref, not a second hook | ResourceTimeline resource axis |
| Shells call `handleGeometry` for measurements they own | Rule 4, Timeline sketch |
| No separate TimeGrid print version; `forPrint` is two levels deep; `isStack` instead | Rule 2 |
| `DayGridRow` placement callback is leaky | Rule 2 |
| Fresh empty arrays on every print render | Rule 1 |
| `spreadsheetResizedWidthConfigRef` omitted | Rule 3 |
| `timeClientWidth` measured twice | Rule 3, order step 4 |
| `ViewContainer` asymmetry | Open, decided later |
| Drift characterization (Timeline's x-wins is a bug) | Problem section |
