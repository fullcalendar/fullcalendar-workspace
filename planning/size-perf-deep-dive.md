# Component restructuring deep dive (Gemini Neon, 2026-12-07)

Verbatim report from a Gemini 4 Neon (high) design review, kept for reference. Corrections found when
checking it are in size-perf-plan.md, notably: origin/main's bundle does include preact/compat's
prop normalization (it tree-shakes the rest), so dropping compat is a behavior change against main.

---


# Architecture & Bundle-Size Design Deep Dive

Baseline measured on `t3/component-data-architecture-review` (`standard/packages/vanilla/dist/all/global.js`): **334,447 B minified / 99,083 B min+gzip** (+6,471 B vs `origin/main`'s 92,612 B). All byte numbers below come from inspecting the checked-out source and in-memory terser/esbuild measurements against the current build; gzip effects are not strictly additive (~15–20% overlap when combined).

---

## 1. Universal Render-Hook Entity

### Current state
- 29 call sites of `useRenderHookEl` (19 in `standard/packages/preact/src`, 10 in `premium/packages/preact-scheduler/src`), 33 files referencing `CustomContent`, and 86 `generateClassName(` calls in `global.js`.
- Every entity manually reads 3–5 long unmangleable option properties (`options.weekNumberHeaderClass`, `options.weekNumberHeaderInnerClass`, `options.weekNumberHeaderContent`, `options.weekNumberHeaderDidMount`, `options.weekNumberHeaderWillUnmount`) plus a string literal `generatorName="weekNumberHeaderContent"`. In `standard/packages/preact/src` alone (excluding themes), render-hook option identifiers appear **415 times (7,297 chars)**.
- Nine tiny wrapper components exist solely to isolate conditional `useRenderHookEl` calls or wrap `<CustomContent>`:
  - `DayGridCellEl` in [DayGridCell.tsx:358](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/daygrid/components/DayGridCell.tsx:358)
  - `InlineWeekNumber` in [DayGridRow.tsx:804](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/daygrid/components/DayGridRow.tsx:804)
  - `TimeGridColLane` in [TimeGridCol.tsx:456](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/timegrid/components/TimeGridCol.tsx:456)
  - `TimeGridSlatHeaderLabel` in [TimeGridSlatHeader.tsx:102](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/timegrid/components/TimeGridSlatHeader.tsx:102)
  - `ListNoEvents` in [ListView.tsx:187](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/list/components/ListView.tsx:187)
  - [NowIndicatorLineContainer.tsx:18](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/now-indicator/NowIndicatorLineContainer.tsx:18) and [NowIndicatorHeaderContainer.tsx:18](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/now-indicator/NowIndicatorHeaderContainer.tsx:18) (literally identical except prefix)
  - `ResourceLaneCell` in [ResourceLane.tsx:248](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/premium/packages/preact-scheduler/src/resource-timeline/components/lane/ResourceLane.tsx:248) and `ResourcePrintLaneCell` in [ResourcePrintRow.tsx:222](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/premium/packages/preact-scheduler/src/resource-timeline/components/ResourcePrintRow.tsx:222)
- Six identical `renderText` duplicates exist (`renderInnerContent`, `renderAllDayInner`, `renderNoEventsInner`, `renderMoreLinkText`, `renderText` in `MorePopover`, `renderInnerContent` in `TimelineHeaderCell`), plus three identical `fieldValue || <>&nbsp;</>` duplicates in `ResourceCell`, `ResourceGroupCell`, `ResourceGroupHeaderCell`.

### Design: `<Entity>` + `<EntityContent>` + `useEntityEl`
Use **one base component `<Entity>`** backed by a tiny **`useEntityEl`** hook, paired with **`<EntityContent>`** for entities whose `<CustomContent>` sits inside an intermediate measurement/sticky wrapper.

#### Template-literal option lookup & type safety
Every public entity option follows `<name>Class`, `<name>InnerClass`, `<name>Content`, `<name>DidMount`, `<name>WillUnmount` (plus Vue/Angular `generatorName = name + 'Content'`). Because `premium/packages/preact-scheduler/src/ambient.ts` augments `ViewOptionsRefined`, a single template-literal type covers both standard and premium automatically:

```ts
// standard/packages/preact/src/render-hook/Entity.tsx
import { createElement, type CSSProperties, type ReactNode } from 'react'
import { useViewOptions } from '../context/useGranularContexts'
import { ViewOptionsRefined } from '../options/options'
import { ClassNameGenerator, ContentGenerator, DidMountHandler, WillUnmountHandler, generateClassName } from './render-hook-types'
import { ElAttrs, ElRef } from './el-props'
import { useRenderHookEl } from './useRenderHookEl'
import { CustomContent } from './CustomContent'
import { joinClassNames } from '../util/html'

export type EntityName = {
  [K in keyof ViewOptionsRefined & string]: K extends `${infer Name}Class` ? Name : never
}[keyof ViewOptionsRefined & string]

export type EntityRenderProps<Name extends EntityName> =
  ViewOptionsRefined[`${Name}Class`] extends ClassNameGenerator<infer P> | undefined ? P : Record<string, any>

// Optional override bag for per-column/per-button merged hooks (ColSpec, GroupSpec, ToolbarWidget)
export interface EntityHooks<RenderProps> {
  class?: ClassNameGenerator<RenderProps>
  innerClass?: ClassNameGenerator<RenderProps>
  content?: ContentGenerator<RenderProps>
  didMount?: DidMountHandler<RenderProps>
  willUnmount?: WillUnmountHandler<RenderProps>
}

export function resolveEntityHooks<P>(
  options: ViewOptionsRefined,
  name: string | undefined,
  overrides?: EntityHooks<P>,
  disableClass?: boolean,
  disableMount?: boolean,
): EntityHooks<P> {
  const o = options as any
  return {
    class: disableClass ? undefined : (overrides?.class ?? (name && o[name + 'Class'])),
    innerClass: overrides?.innerClass ?? (name && o[name + 'InnerClass']),
    content: overrides?.content ?? (name && o[name + 'Content']),
    didMount: disableMount ? undefined : (overrides?.didMount ?? (name && o[name + 'DidMount'])),
    willUnmount: disableMount ? undefined : (overrides?.willUnmount ?? (name && o[name + 'WillUnmount'])),
  }
}
```

#### How outer + inner elements fit (3 shapes, 1 component)
Across all 29 entities there are exactly three DOM shapes:

1. **Container-only** (outer element has `*Class`/`*DidMount`/`*WillUnmount`, custom JSX `children` inside — e.g. `dayCell`, `dayLane`, `slotLane`, `singleMonth`, `listDayHeader`, `resourceLane`):
   ```tsx
   <Entity name="dayLane" renderProps={renderProps} className={baseClassName} style={baseStyle} attrs={cellAttrs}>
     {children}
   </Entity>
   ```
2. **Self-content** (outer element *is* the `<CustomContent>` slot — e.g. `nowIndicatorLine`, `nowIndicatorHeader`, `inlineWeekNumber`, `resourceLaneTop`, `resourceLaneBottom`, `popoverClose`):
   ```tsx
   <Entity name="nowIndicatorLine" selfContent renderProps={renderProps} className={...} style={...} />
   ```
3. **Outer + direct inner** (no intermediate wrapper — e.g. `noEvents`, `moreLink`, `backgroundEvent`, `resourceGroupLane`):
   ```tsx
   <Entity name="noEvents" renderProps={renderProps} attrs={{ role: 'status' }} className={classNames.grow} fallback={renderText} />
   ```
   When `children === undefined` and `!selfContent`, `<Entity>` automatically renders `<CustomContent tag={innerTag || 'div'} className={joinClassNames(innerClassName, generateClassName(hooks.innerClass, renderProps))} ... />` inside the outer element!
4. **Outer + wrapped inner** (measurement/sticky wrapper or sibling like `<ResourceIndent>` sits between outer and inner — e.g. `weekNumberHeader`, `allDayHeader`, `slotHeader`, `dayHeader`, `resourceDayHeader`, `resourceCell`, `resourceGroupHeader`, `resourceColumnHeader`):
   ```tsx
   <Entity name="allDayHeader" renderProps={renderProps} attrs={{ role: 'rowheader' }} className={...} style={{ width: props.width }}>
     <div ref={innerElRef} className={...}>
       <EntityContent name="allDayHeader" renderProps={renderProps} fallback={renderText} />
     </div>
   </Entity>
   ```
   `<EntityContent>` reads `options[name + 'InnerClass']` (or `options[name + 'Class']` when `useOuterClass` is set, e.g. `dayCellTop` has `dayCellTopInnerClass` + `dayCellTopContent`), `options[name + 'Content']`, and sets `generatorName={name + 'Content'}`.

```tsx
export interface EntityProps<Name extends EntityName, P = EntityRenderProps<Name>> {
  name?: Name
  hooks?: EntityHooks<P>
  tag?: string
  renderProps: P
  elRef?: ElRef
  attrs?: ElAttrs
  className?: string
  style?: CSSProperties & Record<string, any>
  disableClass?: boolean
  disableMount?: boolean
  // Content mode (when children is omitted):
  selfContent?: boolean // outer element IS <CustomContent>
  innerTag?: string
  innerAttrs?: ElAttrs
  innerClassName?: string
  innerRef?: ElRef
  fallback?: (renderProps: P) => ReactNode
  children?: ReactNode
}

export function Entity<Name extends EntityName, P = EntityRenderProps<Name>>(props: EntityProps<Name, P>) {
  const options = useViewOptions()
  const hooks = resolveEntityHooks(options, props.name, props.hooks, props.disableClass, props.disableMount)
  const renderHookEl = useRenderHookEl({
    classGenerator: hooks.class,
    didMount: hooks.didMount,
    willUnmount: hooks.willUnmount,
    renderProps: props.renderProps,
    elRef: props.elRef,
  })
  const tag = props.tag || 'div'
  const outerClass = joinClassNames(renderHookEl.className, props.className, props.attrs?.className)
  const generatorName = props.name ? props.name + 'Content' : undefined

  if (props.selfContent) {
    return (
      <CustomContent
        tag={tag}
        attrs={props.attrs}
        className={outerClass}
        style={props.style}
        elRef={renderHookEl.ref}
        renderProps={props.renderProps}
        generatorName={generatorName}
        generator={hooks.content}
        fallback={props.fallback}
      />
    )
  }

  return createElement(
    tag,
    { ...props.attrs, ref: renderHookEl.ref, className: outerClass || undefined, style: props.style },
    props.children !== undefined
      ? props.children
      : (
        <CustomContent
          tag={props.innerTag || 'div'}
          attrs={props.innerAttrs}
          className={joinClassNames(generateClassName(hooks.innerClass, props.renderProps), props.innerClassName)}
          elRef={props.innerRef}
          renderProps={props.renderProps}
          generatorName={generatorName}
          generator={hooks.content}
          fallback={props.fallback}
        />
      ),
  )
}
```

### Relationship to `parts.ts` ([parts.ts](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/vanilla-tests/src/lib/parts.ts))
- `STANDARD_PART_NAMES` (86 entries) and `SCHEDULER_PART_NAMES` (21 entries) in `parts.ts` are **already** the exact `EntityName` values (option names without `Class`).
- Currently those names live in three disconnected places: `BASE_OPTION_REFINERS` / `OPTION_REFINERS` (139 + 41 manual properties), every component's `options.<entity>*` lookups, and `parts.ts`'s hand-maintained arrays.
- With `<Entity name="...">`, components use the exact same part names as `parts.ts`. Moreover, `options.ts` can generate its 139 render-hook refiners from compact space-separated name lists (see Section 5), and `parts.ts` can either derive its arrays from `Object.keys(BASE_OPTION_REFINERS)` matching `/Class$/` or assert parity in a unit test so new parts never go unmarked.

### Entity fit matrix

| Category | Entities | Notes |
|---|---|---|
| **Fits `<Entity name="...">` directly (19 sites)** | `dayCell` + `dayCellTop`, `dayLane`, `slotLane` (TimeGrid & Timeline), `slotHeader` (TimeGrid & Timeline), `weekNumberHeader`, `allDayHeader`, `inlineWeekNumber`, `noEvents`, `nowIndicatorLine`, `nowIndicatorHeader`, `singleMonth`, `listDayHeader` (+ `ListDayHeaderInner` via `<EntityContent>`), `backgroundEvent`, `popoverClose`, `resourceLane` (+ `resourceLaneTop`/`resourceLaneBottom`), `resourceExpander` | Eliminates `DayGridCellEl`, `TimeGridColLane`, `TimeGridSlatHeaderLabel`, `InlineWeekNumber`, `ListNoEvents`, `NowIndicatorLineContainer`, `NowIndicatorHeaderContainer`, `ResourceLaneCell`, `ResourcePrintLaneCell`. Disabled/unlabeled early returns simply render plain `<div>` before `<Entity>`, preserving exact mount-hook behavior. |
| **Fits via `name` in config (2 tiers)** | `dayHeader`, `resourceDayHeader` (`DayGridHeaderCell`) | `CellRenderConfig` drops 6 copied fields (`generatorName`, `customGenerator`, `classNameGenerator`, `innerClassNameGenerator`, `didMount`, `willUnmount`) in favor of `entity: 'dayHeader' \| 'resourceDayHeader'`, passing `disableClass={isDisabled}`. |
| **Fits via `hooks` override prop (6 sites)** | `ResourceCell`, `ResourceGroupCell`, `HeaderCell`, `SuperHeaderCell`, `ResourceGroupHeaderCell`, `GroupLane`, `ToolbarButton` | `processColOptions` already merges per-column overrides with global `options.resource*`; storing canonical `{ class, innerClass, content, didMount, willUnmount }` objects lets all 6 use `<Entity name="..." hooks={...} />`. |
| **Partial fit / quirky (3 sites)** | `MoreLinkTrigger`, `MorePopover` (`dayHeader`), `ForegroundEvent` | `MoreLinkTrigger`: passes extra `rowMoreLink*`/`columnMoreLink*` classes via `className`/`innerClassName` and sets `disableMount={!props.didMount}` for offscreen probes. `MorePopover`: `dayHeaderDidMount`/`WillUnmount` currently attach to the **inner** element ([MorePopover.tsx:92-97](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/more-link/MorePopover.tsx:92-97)) — keep `selfContent` on the inner node so `el` stays identical. `ForegroundEvent`: uses `useEntityEl` directly (see Section 2) to stay 1 component instance. |
| **Does not fit (keep custom, 3 sites)** | `ViewContainer` + `createViewHookComponent`, `ButtonIcon`, `ToolbarSection` `customElement` | `ViewContainer` has legacy `didMount \|\| viewDidMount` and `viewSpec.optionDefaults/Overrides.class/className` workarounds (still merge the two view wrappers; see Section 5). `ButtonIcon` and `customElement` are anonymous `<CustomContent>` slots with no entity options. |

### Estimated min+gzip effect
- Replacing 29 call sites + deleting 9 wrapper components + deduplicating 6 `renderText` helpers + slimming `CellRenderConfig`: **~−0.8 to −1.2 KB min+gzip** in standard (`~−3.2 KB` min), **~−0.5 to −0.8 KB min+gzip** in scheduler (`~−2.3 KB` min).
- Paired with data-driven render-hook refiners in `options.ts` (empirically measured **−271 B min+gzip** in standard, `~−100 B` in scheduler): **total ~−1.1 to −1.5 KB min+gzip in standard, ~−0.6 to −0.9 KB in scheduler**.

### Risks & recommendation
- **Risks:** Low. Watch `MorePopover`'s inner-attached `dayHeaderDidMount`, `DayGridHeaderCell`'s `isDisabled` (skips class, still runs mount hooks), and `MoreLinkTrigger`'s offscreen probe (must not fire `moreLinkDidMount`). Also ensure `Entity` doesn't add an extra component layer on hot paths (`DayGridCell` and `TimeGridCol` already have a subcomponent `DayGridCellEl`/`TimeGridColLane`, so replacing them with `<Entity>` is instance-count neutral; `BgEvent`/`ForegroundEvent` should use `useEntityEl` inline to avoid adding a layer).
- **Recommendation:** **Adopt.** High readability win, removes ~120 repeated option-property accesses, aligns directly with `parts.ts`, and cleanly kills 9 boilerplate components.

---

## 2. Events (`ForegroundEvent`, `BgEvent`, and View Wrappers)

### Current state
- Standard event rendering spans 7 files totaling **9,636 B minified / 2,951 B min+gzip** standalone:
  - [ForegroundEvent.tsx](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/events/components/ForegroundEvent.tsx) (79 lines)
  - [event-variants.tsx](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/events/components/event-variants.tsx) (69 lines)
  - [event-parts.tsx](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/events/components/event-parts.tsx) (173 lines)
  - [useEventDisplay.ts](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/events/components/useEventDisplay.ts) (123 lines)
  - [BgEvent.tsx](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/events/components/BgEvent.tsx) (142 lines)
  - Thin `memo()` wrappers: [TimeGridEvent.tsx](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/timegrid/components/TimeGridEvent.tsx) (38 lines), [ListEvent.tsx](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/list/components/ListEvent.tsx) (37 lines), plus [TimelineEvent.tsx](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/premium/packages/preact-scheduler/src/timeline/components/TimelineEvent.tsx) (25 lines).
- Every foreground event mounts **7 component instances** (`memo(ForegroundEvent)` → `ForegroundEvent` → `EventEl` → `*EventBody` → `EventInner` + 2× `EventEdge`), or **9 instances** in TimeGrid/Timeline/List due to the redundant `memo()` wrapper, with **7 separate context subscriptions** per event.
- Looking closely at [event-variants.tsx](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/events/components/event-variants.tsx), all three `Body` components render the **exact same 4-slot tree** (optional hit-expander div, start edge, `<CustomContent>`, end edge). Nothing in `Body` has hooks, state, or structural differences beyond data!

### Design: One component + pure-data variants + plain render helper
1. **Variants become pure data (no `Body` component):**
   ```ts
   export interface EventVariant {
     layers: EventLayer[]
     className: string
     axis: 'x' | 'y'
     hitClass?: string
     stickyTitleOpt?: 'rowEventTitleSticky' | 'columnEventTitleSticky'
     stickyTitleClass?: string
     hasEdgeContent?: boolean // true only for rowEvent (rowEventBeforeContent / rowEventAfterContent)
   }

   export const rowEventVariant: EventVariant = {
     layers: ['blockEvent', 'rowEvent'],
     className: classNames.flexRow,
     axis: 'x',
     hitClass: classNames.hitY,
     stickyTitleOpt: 'rowEventTitleSticky',
     stickyTitleClass: classNames.stickyS,
     hasEdgeContent: true,
   }

   export const columnEventVariant: EventVariant = {
     layers: ['blockEvent', 'columnEvent'],
     className: classNames.flexCol,
     axis: 'y',
     hitClass: classNames.hitX,
     stickyTitleOpt: 'columnEventTitleSticky',
     stickyTitleClass: classNames.stickyT,
   }

   export const listItemEventVariant: EventVariant = {
     layers: ['listItemEvent'],
     className: classNames.flexRow,
     axis: 'x',
   }
   ```
2. **Collapse `ForegroundEvent` + `EventEl` + `EventInner` + `EventEdge` + `useEventDisplay` into one file/component:**
   - Single `useViewContext()` call (1 context subscription instead of 7).
   - Shared `EVENT_OVERLAP_TRUE = { eventOverlap: true }` / `EVENT_OVERLAP_FALSE = { eventOverlap: false }` constants (eliminating `useMemo` per event).
   - `buildLayerClassName` becomes a tight loop (no `['event', ...layers].map(...)` array allocations).
   - `renderEventEdge(...)` is a plain module-level function, not a component.
   - **Mount/unmount stability improvement:** keeping all 4 child positions fixed inside `<Tag>`:
     ```tsx
     return (
       <Tag ...>
         {variant.hitClass && renderProps.isSelected ? <div className={variant.hitClass} /> : null}
         {renderEventEdge('start', variant, props, options, renderProps)}
         <CustomContent
           tag="div"
           className={joinClassNames(
             buildLayerClassName(options, variant.layers, 'Inner', renderProps),
             !props.disableLiquid && classNames.liquid,
             !props.disableZindexes && classNames.z0,
           )}
           renderProps={renderProps}
           generatorName="eventContent"
           generator={options.eventContent}
           fallback={renderInnerContent}
         />
         {renderEventEdge('end', variant, props, options, renderProps)}
       </Tag>
     )
     ```
     Because `<CustomContent>` is always child index 2, switching an event between `listItemEventVariant` and `rowEventVariant` in DayGrid **never remounts `<Tag>` or `<CustomContent>`** — actually fixing a subtle remount that happens today when `RowEventBody` swaps to `ListItemEventBody`!
3. **`BgEvent` shares the event-range plumbing and display-info builder:**
   - Extract a tiny shared helper `useEventElement(elRef, eventRange, didMount, willUnmount, renderProps)` (or use Q1's `useEntityEl` + `setElEventRange` ref wrapper) and `buildBaseEventInfo(context, eventRange, props)` so `BgEvent` (~142 lines) shrinks to ~45 lines while keeping its clean 10-prop `BgEventProps` interface (no need to force `BgEvent` through `ForegroundEvent`'s 30 props).
   - `ForegroundEvent` calls `useEntityEl('event', ...)` (or the shared `useEventElement`) inline rather than wrapping in `<Entity>`, keeping total instances per event at **1 component (+ `memo`)** instead of 7.
4. **Eliminate the 3 redundant `memo()` view wrappers:**
   - `TimeGridEvent`, `TimelineEvent`, and `ListEvent` are pure prop-mappers wrapped in `memo()` directly around `memo(ForegroundEvent)`. Replacing them with plain functions (`renderTimeGridEvent`, `renderTimelineEvent`, `renderListEvent`) — or folding `TimeGridEvent` (2 call sites in `TimeGridCol`) and `ListEvent` (1 call site in `ListDay`) directly into their callers — removes 2 more component instances + duplicate prop comparisons per event and ~75 lines of boilerplate.

### Estimated min+gzip effect
- Merging 4 foreground files → 1 (`ForegroundEvent.tsx`), shrinking `BgEvent.tsx`, and removing `TimeGridEvent`/`ListEvent`/`TimelineEvent` wrappers: **~−0.6 to −0.9 KB min+gzip** in standard (`~−2.5 KB` min) and **~−0.2 KB min+gzip** in scheduler.
- Also delivers the full **A4** performance win from `size-perf-plan.md` (7–9 instances → 1–2, 7 context subs → 1).

### Risks & recommendation
- **Risks:** Very low. `event-parts.tsx` and `useEventDisplay.ts` are internal (not in `protected-api.ts`); only `ForegroundEvent`, `rowEventVariant`, `columnEventVariant`, `listItemEventVariant` are exported (and `columnEventVariant`/`listItemEventVariant` aren't even imported outside `standard`). Preserve the exact `setElEventRange` timing (both in ref callback and `useLayoutEffect([eventRange])`) and `useMountHooks` call order.
- **Recommendation:** **Adopt immediately.** Clearer to read (one linear component instead of bouncing across 4 files), strictly faster, and smaller.

---

## 3. The Layout Variants

### Current state (measured standalone)
| View | Layout files | Minified | Min+gzip | Duplication summary |
|---|---:|---:|---:|---|
| DayGrid | `DayGridLayout` + `Normal` + `Pannable` + `Print` (664 lines) | 9,792 B | 2,478 B | `Normal` (156L) and `Pannable` (193L) are ~85% identical; `SingleMonth` duplicates the non-print DayGrid header/body shell (~95L). |
| TimeGrid | `TimeGridLayout` + `Normal` + `Pannable` (1,347 lines) | 17,960 B | 4,588 B | `Normal` (478L) and `Pannable` (632L) duplicate ~160L of derived math + header/body chrome + 18-prop `TimeGridAllDayLane` + 20-prop `TimeGridCols` + slat rendering + 6× `slotHeaderDividerClass` + 6× `fillerClass`. |
| MultiMonth | `MultiMonthView` + `SingleMonth` (560 lines) | 6,302 B | ~1,900 B | `SingleMonth` embeds `DayGridLayoutPrint` for print, but hand-rolls `tableClass`/`tableHeaderClass`/`dayHeaderDividerClass`/`tableBodyClass` for screen. |
| List | `ListView` (257 lines) | 2,508 B | ~900 B | Already single-layout (`!forPrint && !getIsHeightAuto`). No split needed. |
| Timeline | `TimelineLayoutNormal` + `Print` (644 lines) | 8,595 B | 2,682 B | Normal (463L) hand-rolls a 130L scroll state machine duplicating `useInitialScroll`; Print (181L) duplicates `TimelineSlats`/`TimelineBg` backdrop with ResourceTimeline Print. |
| ResourceTimeline | `ResourceTimelineLayoutNormal` + `Print` (1,648 lines) | 20,029 B | 6,167 B | Both repeat `tableHeaderClass`/`tableBodyClass`/`slotHeaderDividerClass`/header-height `RefMap`s; Print repeats `TimelineLayoutPrint`'s absolute backdrop (`top: headerHeight, bottom: '-5%'`). |

Across **all 9 layouts** (`DayGrid*`, `SingleMonth`, `TimeGrid*`, `Timeline*`, `ResourceTimeline*`), the exact same `tableClass` / `tableHeaderClass` / `tableBodyClass` / `fillerClass` / `dayHeaderDividerClass` / `slotHeaderDividerClass` / `computeViewBorderless` / `endScrollbarWidth` chrome is repeated verbatim.

---

### Alternative A: Unified per-view Screen layout + shared Layout Chrome + polymorphic DayGrid Print (Recommended pragmatic path)

Keep each view's layout self-contained, but **merge Normal + Pannable inside DayGrid and TimeGrid** (pushing mode differences into small conditionals/helpers) and extract a tiny **Layout Chrome** module shared across all views (including `SingleMonth` and scheduler):

1. **Shared Layout Chrome (`scrollgrid/table-chrome.tsx`, ~70 lines):**
   - `useTableChrome(options, forPrint, multiMonthColumns = 0)` returns `{ tableDisplayInfo, tableClassName, tableHeaderClassName, tableBodyClassName, verticalScrolling, tableHeaderSticky, footerScrollbarSticky }`.
   - `<EndScrollbarFiller width={endScrollbarWidth} inTableHeader={...} />` and `<BottomFiller ... />` (replaces 11 duplicated filler `<div>` blocks).
   - `<HeaderDivider kind="day" | "slot" isSticky={...} multiMonthColumns={...} inTableHeader={...} />` (replaces 12 duplicated divider `<div>` blocks).
   - `<MaybeHScroller enabled={isPannable} scrollerRef={...} className={...}>` — renders `<Scroller horizontal hideScrollbars>` when `enabled`, else `<div className={...}>` (exact same DOM in both modes!).
2. **Merge `DayGridLayoutNormal` + `DayGridLayoutPannable` + `DayGridLayoutPrint` → one `DayGridTable` (~150 lines) reused by BOTH `DayGridLayout` and `SingleMonth`:**
   - Look at `DayGridLayoutNormal` vs `DayGridLayoutPannable`: they differ only in `<MaybeHScroller>`, passing `colWidth`/`width`/`viewportWidth` (undefined when not pannable), `horizontal={isPannable}`, and `<FooterScrollbar>`.
   - And `DayGridHeaderRows` / `DayGridRows` *already* accept `tableMode` (`<tr>`/`<th>`/`<tbody>`/`<td>`).
   - One `DayGridTable` handles `'normal' | 'pannable' | 'print'` (with a clean `if (tableMode) return <table>...</table>` vs screen `<><header><Scroller><DayGridRows /></Scroller><FooterScrollbar /></>`) — deleting `DayGridLayoutNormal.tsx`, `DayGridLayoutPannable.tsx`, `DayGridLayoutPrint.tsx`, AND replacing ~95 lines in `SingleMonth.tsx`!
   ```tsx
   // Sketch: shared DayGridRows invocation written ONCE for all 3 modes + SingleMonth
   const rowsNode = (
     <DayGridRows
       dateProfile={props.dateProfile}
       todayRange={props.todayRange}
       cellRows={props.cellRows}
       forPrint={forPrint}
       tableMode={tableMode}
       className={tableMode ? chrome.tableBodyClassName : classNames.grow}
       colWidth={isPannable ? appliedColWidth : undefined}
       width={isPannable ? canvasWidth : undefined}
       visibleWidth={props.visibleWidth}
       {...sharedContentProps}
     />
   )
   ```
3. **Merge `TimeGridLayoutNormal` + `TimeGridLayoutPannable` → one `TimeGridLayoutBody` (~520 lines vs 1,110 lines):**
   - One shared derived-state section (no duplicate `computeSlatHeight`, `nowIndicatorDayDate`, `printStackEnabled`, `computeDayGridColumns`, `useTimeGridAxis`, `useSlatHeightReport`).
   - Build the repeated child elements **once** (`allDayLaneNode`, `timeGridColsNode`, `nowArrowNode`, `renderSlatHeader(meta, i)`, `renderSlatLane(meta, i)`), then branch ONLY at the 3 structural seam points:
     - Header: `isPannable ? renderSplitHeader(...) : renderInlineHeader(...)`
     - All-day row: `isPannable ? <Scroller horizontal hideScrollbars ...>{allDayLaneNode}</Scroller> : allDayLaneNode`
     - Timed body: `isPannable ? renderSplitTimedBody(...) : renderSingleTimedBody(...)`
   - `useScrollerSyncer` takes an `enabled` boolean so it's a zero-cost no-op when `!isPannable`.
4. **Timeline & ResourceTimeline:**
   - Keep `TimelineLayoutPrint` and `ResourceTimelineLayoutPrint` as separate components (their HTML `<table>` + external absolute backdrop + band-paginated rows are genuinely different trees from screen/virtualized layouts), but share `<TimelinePrintBackdrop>` (eliminating ~40 duplicated lines) + `useTableChrome`, and replace `TimelineLayoutNormal`'s 130-line hand-rolled scroll state machine with `useInitialScroll` + `useScrollerSyncer`!

- **Estimated min+gzip effect (Alternative A):**
  - DayGrid + SingleMonth unification: **~−0.9 to −1.2 KB min+gzip** (`~−3.5 KB` min)
  - TimeGrid Normal+Pannable merge: **~−1.3 to −1.6 KB min+gzip** (`~−5.0 KB` min)
  - Shared `table-chrome` across standard: **~−0.3 to −0.5 KB min+gzip**
  - Scheduler (`TimelinePrintBackdrop` + `TimelineLayoutNormal` reusing `useInitialScroll`/`useScrollerSyncer` + `table-chrome`): **~−0.8 to −1.2 KB min+gzip**
  - **Total Alternative A: ~−2.5 to −3.3 KB min+gzip in standard, ~−0.8 to −1.2 KB in scheduler.**
- **Tradeoffs:** Zero DOM changes (exact parity with `dom-snapshot.js`), zero perf overhead, high readability (reading one 520-line TimeGrid layout beats cross-referencing two 500-line near-twins).

---

### Alternative B: Declarative `<ScrollGrid>` (1-Col / 2-Col Section-Driven Layout Engine)

Realizes the maintainer's long-term vision ("higher-level layout grid abstraction handling horizontal scroll and print") by replacing the separate layout shells with one declarative **`<ScrollGrid>`** component (~240 lines) that takes section descriptors:

```tsx
export interface ScrollGridProps {
  // Layout mode
  mode: 'normal' | 'pannable' | 'print-table'
  verticalScroll: boolean
  headerSticky: boolean
  footerScrollbarSticky: boolean
  multiMonthColumns?: number

  // Optional leading frozen column (TimeGrid axis; ResourceTimeline uses its own ResizableTwoCol)
  leadingWidth?: number
  leadingDivider?: ReactNode

  // Declarative sections
  header?: {
    divider: ReactNode
    leading?: ReactNode | ((tierHeights: number[]) => ReactNode)
    main: ReactNode
    endFiller?: boolean
  }
  pinnedBody?: { // TimeGrid all-day row
    role?: string
    ariaRowIndex?: number
    leading?: ReactNode
    main: ReactNode
    divider?: ReactNode
  }
  body: {
    leading?: ReactNode // TimeGrid pannable axis scroller
    main: ReactNode
    canvasWidth?: number
    canvasHeight?: number
    mainCanvasClassName?: string
  }

  // Refs & callbacks
  xScrollerRef?: Ref<ScrollerInterface>
  yScrollerRef?: Ref<ScrollerInterface>
  clientWidthRef?: Ref<number>
  clientHeightRef?: Ref<number>
  totalWidthRef?: Ref<number>
}
```

How each view uses it:
- **DayGrid & SingleMonth:** 1-column `<ScrollGrid mode={...} header={...} body={{ main: <DayGridRows ... /> }} />`.
- **TimeGrid:** 2-column `<ScrollGrid mode={dayMinWidth ? 'pannable' : 'normal'} leadingWidth={axisWidth} header={...} pinnedBody={allDaySlot && ...} body={...} />`. Notice `<ScrollGrid>` owns ALL 5 scroller refs, both `useScrollerSyncer` calls, `<Ruler>`, `endScrollbarWidth`, `bottomScrollbarWidth`, `<FooterScrollbar>`, and all `tableHeaderClass`/`tableBodyClass`/`fillerClass` wrappers!
- **Timeline (normal):** 1-column `<ScrollGrid mode="pannable" header={...} body={...} />` — completely replaces `TimelineLayoutNormal`'s layout + scroller-syncing JSX!
- **ResourceTimeline (normal):** keeps `ResizableTwoCol` + virtualization, but uses `<ScrollGridPane>` (a 1-column header+body+footer synced pane sub-primitive extracted from `<ScrollGrid>`) for *both* its spreadsheet pane and its time-area pane (eliminating the two near-identical header+body+footer `<Scroller>`+`<FooterScrollbar>`+filler stacks in `ResourceTimelineLayoutNormal.tsx:688-1185`!).

- **Estimated min+gzip effect (Alternative B):**
  - Standard: **~−3.0 to −4.0 KB min+gzip** (`~−10 KB` min)
  - Scheduler: **~−1.5 to −2.2 KB min+gzip** (`~−5 KB` min)
- **Tradeoffs:**
  - Largest size payoff and cleanest long-term architecture for adding new views or fixing scrollbar/sticky bugs in one place.
  - **Risks:** Higher complexity and DOM-parity risk. TimeGrid normal's non-pannable timed body interleaves `[SlatHeader | hidden Divider | SlatLane]` *row by row* inside one scroller, whereas pannable puts all `SlatHeader`s in a left column and all `SlatLane`s in a right column — so `<ScrollGrid>` can't hide that difference purely in the shell; TimeGrid still supplies a `renderBody(isSplit)` callback. TimeGrid's Safari/Firefox print hacks (`absPrint`, `forcedBodyHeight`, `simplePrint`) and `dayGrid`'s `endScrollbarWidth < 3` hack ([DayGridLayoutNormal.tsx:62](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/daygrid/components/DayGridLayoutNormal.tsx:62)) must be carefully preserved.

### Recommendation for Q3
Start with **Alternative A** (extract `table-chrome` + unify DayGrid/SingleMonth + merge TimeGrid Normal/Pannable + reuse `useInitialScroll` in Timeline) — it captures **~80% of Alternative B's size win at ~25% of the risk**, with guaranteed 0 DOM diffs. Once `table-chrome` and the unified layouts are settled, promoting the common 1-col/2-col pane shell into Alternative B's `<ScrollGrid>` / `<ScrollGridPane>` becomes a small, low-risk follow-up.

---

## 4. Dropping `preact/compat`

### Current state (exact audit)
Empirically measured on [standard/packages/vanilla/dist/all/global.js](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/vanilla/dist/all/global.js):
- `preact/compat` (`compat.mjs`: 10,300 B raw / 4,123 B gz) + `preact/compat/client` (489 B raw / 232 B gz) are pulled in **100% un-tree-shaken** (including `Suspense`, `SuspenseList`, `lazy`, `Children`, `PureComponent`, `useSyncExternalStore`, `findDOMNode`, `ReactCurrentDispatcher`/`__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED`, `options.event`, and `options.vnode`), for two reasons:
  1. [standard/packages/preact/src/calendar/Calendar.tsx:1](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/calendar/Calendar.tsx:1) does `import React, { ... } from 'react'` (only to check `if (React.useId)` for React 17), which imports compat's giant default export `gn`.
  2. [standard/packages/vanilla/src/all.global.ts:2](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/vanilla/src/all.global.ts:2) does `import * as PreactCompat from 'preact/compat'` and exports `const Preact = { ...PreactCore, ...PreactCompat }`.
- Complete runtime import audit across all 4 packages (`preact`, `vanilla`, `preact-scheduler`, `vanilla-scheduler`):
  - **Already in `preact` core:** `createElement` (13), `createContext` (3), `Fragment` (1), `isValidElement` (1 — `preact.isValidElement` checks `null != v && void 0 === v.constructor`, which works for all Preact vnodes without `$$typeof`!), `render` (vanilla). (`Component` in `view-config.tsx:21` is type-only!)
  - **Already in `preact/hooks`:** `useState` (43), `useRef` (41), `useMemo` (35), `useLayoutEffect` (33), `useContext` (3), `useEffect` (1), `useCallback` (1), `useImperativeHandle` (1), `useId` (1 — in `preact/hooks` since 10.11; peerDep is `^10.29.0`).
  - **ONLY 5 runtime symbols come from `preact/compat` / `preact/compat/client`:**
    1. `memo` (69 files)
    2. `forwardRef` (2 files: `Calendar.tsx`, `Scroller.tsx`)
    3. `createPortal` (1 file: `MorePopover.tsx`)
    4. `flushSync` (3 files: `vanilla/Calendar.tsx`, `preact/Calendar.tsx`, `layout/resize-observer.ts`)
    5. `createRoot` (1 file: `vanilla/Calendar.tsx`)

### What Preact 10.29 core already normalizes vs what breaks without `options.vnode`
Verified directly against `standard/packages/preact/node_modules/preact/dist/preact.mjs`:
- **Works natively in Preact core (ZERO breakage):**
  - `className` on HTML elements (`'className' in el` sets `el.className`) **and** SVG elements (`preact.mjs` runs `.replace(/sName$/, 's')` in SVG namespace!).
  - `htmlFor` (`'htmlFor' in labelEl`).
  - `tabIndex`, `colSpan`, `rowSpan`, `role`, `dangerouslySetInnerHTML`, `style` (camelCase, numeric `px`, `--fc-*` custom props), `ref` (objects, callbacks, React 19 cleanups), `null`/`false` attribute removal.
  - All JSX event handlers FullCalendar uses (`onClick`, `onKeyDown` — full repo audit confirmed **zero** uses of `onDoubleClick`, `onChange`, `onFocus`/`onBlur`, `e.persist()`, `e.nativeEvent`, or `defaultValue`).
- **What BREAKS without `preact/compat`:**
  1. **Built-in themes' SVG camelCase attributes (10 lines across 3 themes):**
     - [themes/breezy/index.tsx:769](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/themes/breezy/index.tsx:769) & `:773`: `fillRule="evenodd"`, `clipRule="evenodd"`
     - [themes/pulse/index.tsx:733](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/themes/pulse/index.tsx:733), `:737`, `:741`: `strokeWidth="2"`, `strokeLinecap="round"`, `strokeLinejoin="round"`
     - [themes/classic/index.tsx:552](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/themes/classic/index.tsx:552), `:556`, `:560`, `:564`, `:568`: `strokeWidth="2"`, `strokeLinecap="round"`, `strokeLinejoin="round"`
     - (`forma` and `monarch` have none — `viewBox` and `preserveAspectRatio` are standard camelCase SVG attributes.)
     - **Dual-target fix (works in BOTH Preact core AND React 17/18/19 with zero warnings and zero build transforms):** Move those 5 presentation attributes into CSS `theme.css` or inline `style={{ strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' }}` / `style={{ fillRule: 'evenodd', clipRule: 'evenodd' }}`! Preact's `setStyle` sets `el.style.strokeWidth` etc. natively, and React accepts them identically. Alternatively, keep kebab-case in `preact/src/themes` and add a 5-attribute `sed` replacement in [standard/packages/react/scripts/src-generate.sh](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/react/scripts/src-generate.sh) (note: React 19 accepts kebab-case SVG attrs natively; only React 18 dev mode warns).
  2. **`@fullcalendar/preact` users' JSX in `*Content` hooks:**
     - Native Preact users already write Preact JSX (`class`/`className`, kebab-case SVG, `onInput`/`onDblClick`).
     - Users whose own app already loads `preact/compat` keep compat normalization automatically because `preact/compat` installs its `options.vnode` hook globally on `preact.options`.
     - **Only affected group:** `@fullcalendar/preact` users who do *not* import `preact/compat` themselves, yet write React-only props (`strokeWidth`, `onDoubleClick`, `onChange` on `<input>`, `defaultValue`, `e.nativeEvent`) inside `*Content` JSX. On `origin/main`, FullCalendar did **not** load `preact/compat` either, so dropping it restores `origin/main`'s behavior!
  3. **React build (`@fullcalendar/react`, `fullcalendar-w-react`):**
     - Completely unaffected!

### Replacement design: tiny internal Preact shim (~55 lines, ~950 B min / ~500 B gz)
Point `importRemaps` in `standard/packages/preact/package.json` (and `vanilla`, `preact-scheduler`, `web-component`) from `preact/compat` to a single small module (e.g. `@fullcalendar/preact/vdom-preact`, exposed internally on `FullCalendar.Preact` for script-tag plugins). **No component source files change their `import { ... } from 'react'` imports**, so `standard/packages/react` keeps importing real `react` and `react-dom` unchanged!

```ts
// standard/packages/preact/src/vdom-preact.ts (~55 lines)
import { Component, createElement, Fragment, isValidElement, options, render, createContext } from 'preact'
export { Component, createElement, Fragment, Fragment as StrictMode, isValidElement, createContext } from 'preact'
export {
  useState, useRef, useMemo, useLayoutEffect, useEffect,
  useContext, useCallback, useImperativeHandle, useId,
} from 'preact/hooks'
import { useId } from 'preact/hooks'

// 1. memo (~12 lines)
function shallowDiffers(a: any, b: any): boolean {
  for (const k in a) {
    if (!(k in b)) {
      return true
    }
  }
  for (const k in b) {
    if (a[k] !== b[k]) {
      return true
    }
  }
  return false
}

export function memo<P>(c: any, comparer?: (prev: P, next: P) => boolean) {
  function shouldUpdate(this: any, nextProps: any) {
    const ref = this.props.ref
    if (ref != nextProps.ref && ref) {
      if (typeof ref === 'function') {
        ref(null)
      } else {
        ref.current = null
      }
    }
    return comparer ? !comparer(this.props, nextProps) || ref != nextProps.ref : shallowDiffers(this.props, nextProps)
  }
  function Memoed(this: any, props: any) {
    this.shouldComponentUpdate = shouldUpdate
    return createElement(c, props)
  }
  Memoed.__f = true
  return Memoed
}

// 2. forwardRef (~8 lines + 3-line options.__b hook)
const oldDiff = (options as any).__b
;(options as any).__b = (vnode: any) => {
  if (vnode.type && vnode.type.__f && vnode.ref) {
    vnode.props.ref = vnode.ref
    vnode.ref = null
  }
  if (oldDiff) {
    oldDiff(vnode)
  }
}

export function forwardRef<T, P>(fn: (props: P, ref: any) => any) {
  function Forwarded(props: any) {
    const clone = { ...props }
    delete clone.ref
    return fn(clone, props.ref || null)
  }
  Forwarded.__f = true
  return Forwarded
}

// 3. flushSync (~8 lines)
export function flushSync<R>(fn: () => R): R {
  const prev = options.debounceRendering
  let flush: (() => void) | undefined
  options.debounceRendering = (f) => { flush = f }
  try {
    const res = fn()
    if (flush) {
      flush()
    }
    return res
  } finally {
    options.debounceRendering = prev
  }
}

// 4. createPortal (~20 lines, extracted verbatim from preact/compat)
function ContextProvider(this: any, props: any) {
  this.getChildContext = () => props.context
  return props.children
}
function Portal(this: any, props: any) {
  const container = props._container
  this.componentWillUnmount = () => {
    render(null, this._temp)
    this._temp = null
    this._container = null
  }
  if (this._container && this._container !== container) {
    this.componentWillUnmount()
  }
  if (!this._temp) {
    let root = this.__v
    while (root !== null && !root.__m && root.__ !== null) {
      root = root.__
    }
    this._container = container
    this._temp = {
      nodeType: 1,
      parentNode: container,
      childNodes: [] as Node[],
      __k: { __m: root.__m },
      contains: () => true,
      namespaceURI: container.namespaceURI,
      insertBefore(child: Node, before: Node | null) {
        this.childNodes.push(child)
        container.insertBefore(child, before)
      },
      removeChild(child: Node) {
        this.childNodes.splice(this.childNodes.indexOf(child) >>> 1, 1)
        container.removeChild(child)
      },
    }
  }
  render(createElement(ContextProvider as any, { context: this.context }, props._vnode), this._temp)
}
export function createPortal(vnode: any, container: Element) {
  return createElement(Portal as any, { _vnode: vnode, _container: container })
}

// 5. createRoot (for vanilla/Calendar.tsx, ~8 lines)
export function createRoot(container: HTMLElement) {
  return {
    render(vnode: any) {
      if ((container as any).__k == null) {
        container.textContent = ''
      }
      render(vnode, container)
    },
    unmount() {
      render(null, container)
    },
  }
}

export default { useId } // only for Calendar.tsx's React 17 guard
```

### Measured size & speed effect
- **Size (empirically measured on `standard/packages/vanilla/dist/all/global.js`):**
  - Baseline: `334,447 B min / 99,083 B gzip`
  - Without `preact/compat` (with the minimal shim above): **`325,435 B min (−9,012 B) / 96,042 B gzip (−3,041 B)`**!
  - That alone closes **47% of the entire +6.5 KB gap vs `origin/main`**.
- **Speed:** Eliminates `compat`'s `options.vnode` hook (which currently allocates a brand-new `props` object, iterates every key with `toLowerCase()` + regexes, and calls `Object.defineProperty` on **every DOM vnode on every render**) and `options.event` hook. Directly attacks both the **+18.9 ms GC** and **+9.2 ms Preact diff** gaps in `size-perf-plan.md` Appendix B.

### Migration path & risks
1. **Step 1:** Update the 3 theme SVG icon helpers (`classic`, `pulse`, `breezy`) to use CSS/style SVG presentation props (or kebab-case + `src-generate.sh` map); verify all 5 themes in both Preact and React.
2. **Step 2:** Add `vdom-preact.ts`, point `importRemaps` in `preact`/`vanilla`/`preact-scheduler`/`web-component` to it, narrow `FullCalendar.Preact` to `{ ...PreactCore, ...PreactHooks, memo, forwardRef, createPortal, flushSync }`, and replace `vanilla/Calendar.tsx`'s `preact/compat` imports.
3. **Step 3:** Run full Playwright suites (both Preact and `FORCE_REACT=1`), DOM snapshots, and `profile.mjs`.
- **Risks:**
  - Any internal or third-party code expecting `preact/compat` to be installed as a global side-effect on `preact.options` (breaking change only for `@fullcalendar/preact` users who wrote React-only props without importing `preact/compat` themselves; document in release notes that compat is opt-in if they want React prop normalization in Preact).
  - Double-check `createPortal` with `preact` `^10.29.x` internal fields (`__v`, `__m`, `__k`, `__`) — identical to `compat.mjs`'s implementation, so pin/verify against `preact` 10.x in tests (or keep `compat`'s `createPortal` check in a unit test).
  - Notice `forwardRef`'s `options.__b` hook is **tiny** (only runs when `vnode.type.__f && vnode.ref` — zero allocations on DOM elements, unlike `compat`'s `options.vnode`!). Even better, if `Scroller` used a normal `scrollerRef` prop, only `<Calendar ref={...} />` would need `forwardRef`.
- **Recommendation:** **Strongly adopt.** Highest single size win in the entire plan (−3.04 KB min+gzip) AND a major Preact GC/CPU win, while restoring `origin/main`'s non-compat runtime semantics.

---

## 5. Additional Structural Opportunities

1. **Prune `protected-api.ts` and unused granular contexts (expands `size-perf-plan.md` B3 + A2):**
   - Full audit of the 218 value exports in [protected-api.ts](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/protected-api.ts) shows **59 exports have zero production consumers** outside `standard/packages/preact`:
     - **29 completely unused anywhere** (not even tests): `holdSettle`, `settleSetTimeout`, `settleClearTimeout`, `settleRequestAnimationFrame`, `memoizeObjArg`, `mergeCalendarOptions`, `mergeViewOptionsMap`, `watchSize`, `DEFAULT_UNMEASURED_EVENT_THICKNESS`, `useMountHooks`, `buildDayTableModel`, `lookUpDayTableCol`, `PLAIN_KEYLESS_RULES`, `isDefInLane`, `isSpanInLane`, `sliceDayTableBusinessHours`, `sliceDayTableDateSelection`, `sliceDayTableInteraction`, `resolveDayTableEventSelection`, `useDayGridModel`, `NowTimer`, `columnEventVariant`, `listItemEventVariant`, `CoordSpan`, `SlicedCoordRange`, `parseMarker`, `organizeSegsByCol`, `splitInteractionByCol`, `createDayHeaderFormatter`.
     - **30 used ONLY in tests** (including 15 `day-table` internals, 5 `@full-ui/headless-calendar` helpers marked `// for the date-profile oracle's frozen copy`, and the 3 unused contexts `useCalendarCore`, `usePluginHooks`, `useViewSpec`).
   - Because `all.global.ts` exports `* as ProtectedApi`, none of these tree-shake out of `fullcalendar`'s script-tag bundle. Removing the 29 unused + importing the 30 test-only symbols directly from source in tests + removing the 3 dead contexts in [CalendarInner.tsx:137-140](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/calendar/CalendarInner.tsx:137-140) saves **~−1.0 to −1.5 KB min+gzip**.
2. **Data-driven render-hook entries in `BASE_OPTION_REFINERS` / `OPTION_REFINERS`:**
   - [options/options.ts](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/options/options.ts) is the #2 largest source file in standard (**8,104 B minified**, `BASE_OPTION_REFINERS` alone is 9,083 B min / 1,854 B gz). **139 of its 298 entries** are repetitive `*Class` / `*InnerClass` / `*Content` / `*DidMount` / `*WillUnmount` refiners (`premium-common/options.ts` has 41 more).
   - Generating those entries at runtime from 4 compact space-separated entity lists (while keeping full TypeScript option types via a type-level map/interface) was empirically measured at **−1,905 B min / −271 B min+gzip** in standard (+ ~−100 B in scheduler), and pairs cleanly with Q1 + `parts.ts`.
3. **Fold `TimeGridAllDayLane` into `DayGridRows` (or share all-day hit target + drop dead probe):**
   - [TimeGridAllDayLane.tsx](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/timegrid/components/TimeGridAllDayLane.tsx) (107 lines) duplicates `DayGridRows`'s `useHitTarget` all-day cell hit computation AND its offscreen `<MoreLinkTrigger>` height probe — and that probe is **dead code** in TimeGrid because [TimeGridLayout.tsx:231](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/timegrid/components/TimeGridLayout.tsx:231) converts `dayMaxEvents/dayMaxEventRows === true` to `5` (`AUTO_ALL_DAY_MAX_EVENT_ROWS`). Sharing `useDayGridHitTarget` and dropping the unused probe saves **~−0.25 to −0.35 KB min+gzip**.
4. **Converge `ViewContainer` and `createViewHookComponent`:**
   - [view-config.tsx:79](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/views/view-config.tsx:79) already has `TODO: converge with ViewContainer`. Both duplicate `computeViewBorderless`, `getIsHeightAuto`, the 5-line `viewSpec.optionDefaults/Overrides.class/className` workaround, and `options.didMount || options.viewDidMount`. Having `createViewHookComponent` delegate to `ViewContainer` (or a shared helper) saves **~−0.2 KB min+gzip**.
5. **Extract `useMaxRefMap` / `useActiveRefMap` (16 duplicated sites):**
   - The `isActiveRef` + `useLayoutEffect` + `new RefMap` + `afterSize` + `Math.max` boilerplate is copy-pasted across 16 sites (`DayGridHeaderRow`, `TimeGridLayoutPannable`, `useTimeGridAxis`, `TimelineHeaderRow`, `TimelineLayoutNormal`, `HeaderCells`, `ResourceSubrow`, `ResourceTimelineLayoutNormal`, `ResourceTimelineLayoutPrint`, etc.). A 20-line helper saves **~−0.3 to −0.5 KB min+gzip** across standard + scheduler.
6. **DRY duplicated cell & utility code flagged by existing `TODO`s:**
   - **Header sticky-alignment helper** (`TODO: DRY with TimelineHeaderCell` in [DayGridHeaderCell.tsx:142](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/daygrid/components/DayGridHeaderCell.tsx:142) and [MorePopover.tsx:173](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/more-link/MorePopover.tsx:173)): **~−0.2 KB min+gzip** across standard + scheduler.
   - **Merge `SuperHeaderCell` + `HeaderCell`** (`TODO: make more DRY with HeaderCell` in [SuperHeaderCell.tsx:24](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/premium/packages/preact-scheduler/src/resource-timeline/components/spreadsheet/SuperHeaderCell.tsx:24)): **~−0.25 KB min+gzip** in scheduler.
   - **DRY `TimeGridNowIndicator*` & `TimelineNowIndicator*`** (`TODO: DRY` in all 4 files): **~−0.2 KB min+gzip** across standard + scheduler.
   - **Deduplicate `Scroller.tsx` RTL scroll math** (`getNormalizedRtlScrollX` and `getNormalizedRtlScrollLeft` in [Scroller.tsx:283-306](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/scrollgrid/Scroller.tsx:283-306) are identical; and if Chromium < 86 support can be dropped as noted on line 267, the whole 80-line detection block goes away): **~−0.05 KB** (dedup) or **~−0.3 KB min+gzip** (if dropping Chromium < 86).
   - Remove dead `.cropNowrap` in [styles.module.css:339](/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f/standard/packages/preact/src/styles.module.css:339).

---

## Ranked Recommendations (by Size Payoff per Unit of Risk)

Target to beat `origin/main` in `fullcalendar` global bundle: **−6,471 B min+gzip** (`99,083 B` → `≤ 92,612 B`).

| Rank | Change | Est. min+gzip (Standard) | Est. min+gzip (Scheduler) | Risk | Perf / Readability Bonus |
|---:|---|---:|---:|---|---|
| **1** | **Drop `preact/compat`** via 55-line `vdom-preact.ts` shim + fix 10 theme SVG lines (Q4) | **−3.04 KB** *(measured)* | ~0 (uses `FullCalendar.Preact`) | **Low–Med** *(compat opt-in for Preact JSX users)* | **Huge GC & diff win** (removes `options.vnode` per-node prop copy) |
| **2** | **Prune 59 unused/test-only `protected-api` exports** + delete 3 dead contexts (Q5 / B3+A2) | **−1.0 to −1.5 KB** | ~0 | **Very Low** | Removes 3 context providers & subscriptions |
| **3** | **Merge DayGrid Normal/Pannable/Print + SingleMonth shell** + shared `table-chrome` (Q3 Alt A) | **−1.2 to −1.7 KB** | **−0.3 to −0.5 KB** | **Low** | Eliminates 3 layout files & ~95L in `SingleMonth` |
| **4** | **Merge TimeGrid Normal + Pannable** into one `TimeGridLayoutBody` (Q3 Alt A) | **−1.3 to −1.6 KB** | — | **Low** | Cuts 1,110L → ~520L; single source of truth for TimeGrid |
| **5** | **Flatten Events** (`ForegroundEvent` 1 component + data variants + slim `BgEvent` + drop `memo` wrappers) (Q2 / A4) | **−0.6 to −0.9 KB** | **−0.2 KB** | **Very Low** | **Major perf win** (7–9 instances → 1–2; 7 context subs → 1) |
| **6** | **Universal `<Entity>` + `<EntityContent>`** across 29 render-hook sites + delete 9 wrapper components (Q1) | **−0.8 to −1.2 KB** | **−0.5 to −0.8 KB** | **Low** | Much cleaner components; aligns directly with `parts.ts` |
| **7** | **Compact data-driven render-hook refiners** in `options.ts` (Q1 / Q5) | **−0.27 KB** *(measured)* | **−0.1 KB** | **Very Low** | Single source of truth for option refiners + `parts.ts` |
| **8** | **Small structural cleanups:** `TimeGridAllDayLane` hit/probe dedup, `ViewContainer` convergence, `useMaxRefMap`, `TimelineLayoutNormal` → `useInitialScroll`, `SuperHeaderCell`+`HeaderCell`, `NowIndicator*` & sticky-align DRY (Q5) | **−0.6 to −0.9 KB** | **−0.9 to −1.3 KB** | **Very Low** | Clears ~10 longstanding `TODO: DRY`s across both packages |
| **9** | **Optional follow-up: Declarative `<ScrollGrid>` / `<ScrollGridPane>`** (Q3 Alt B, incremental beyond #3+#4) | **−0.5 to −0.9 KB** *(additional)* | **−0.7 to −1.0 KB** *(additional)* | **Medium** | Realizes the long-term layout grid abstraction |

**Bottom line:** Items **#1–#8** (plus `B1` `useMemoized` from `size-perf-plan.md`, ~−0.5–0.8 KB) sum to **~8.3–10.7 KB nominal** (**~6.8–8.8 KB after gzip overlap**), bringing `fullcalendar` down to roughly **90–92 KB min+gzip** — beating `origin/main` (92.6 KB) while cutting scheduler by another **~2–3 KB** and resolving the Preact GC/diffing regression at the same time. Even *without* dropping `preact/compat` (#1), items **#2–#8 + B1** save **~4.5–6.0 KB** after gzip overlap, getting close to `origin/main` but likely needing either #1 or #9 to clear 92.6 KB comfortably.