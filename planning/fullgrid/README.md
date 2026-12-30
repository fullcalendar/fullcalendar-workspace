# FullGrid implementation plan

**30 December 2026 · Design approved, implementation plan proposed.** This is the entry point for reviewing the next FullCalendar integration. All 19 choices below are settled. The order of work, internal names and details of the adapters are open to review. No one has implemented this whole design yet.

**Review request.** Assess whether this plan preserves upstream calendar behavior while replacing the layout machinery. For each material concern, give the decision ID, a concrete failing scenario, the smallest correction and a test that would catch it. Distinguish launch blockers from later improvements. A review can proceed from this file alone.

The [walkthrough](./CONTEXT.md) explains the difficult cases and the limits of the experiments. [Follow-ups](../release-prep/fullgrid-follow-ups.md) separates release work from deferred scope. The [visual record](./decisions.html#review) contains the original choices, alternatives and demos. Older alpha and proposal documents describe earlier designs.

## Architectural principles

**FullCalendar decides what the data means. FullGrid decides how the parts fit together.** Use these principles to review the plan and resolve implementation questions the 19 decisions leave open.

1. **Design for real FullCalendar views.** Start with a concrete layout problem. A week can cross a month boundary, so slot headers need independent spans. Wait for a real consumer before adding more ways to describe the same layout.
2. **Keep FullGrid’s vocabulary independent of the application.** FullGrid understands lanes, slots, spans and hierarchies. The caller owns dates, resources, events, data fetching and business rules. For example, FullGrid can locate a pointer halfway through a slot. FullCalendar decides whether that position represents a valid time.
3. **Give FullGrid enough structure to coordinate the layout.** Pass stable keys, ordered children and the choice of group presentation. FullGrid can then derive visible rows, spans and focus recovery together. If a caller has to walk the tree again to find the last visible border or synchronize two panes by hand, check what information the grid is missing.
4. **Let callers contribute to layout calculations.** FullCalendar knows how bookings stack. FullGrid can give it the available width and current measurements through `computeLane`, use the returned height for the current frame and pass the same positions to the renderer. This avoids both duplicate placement work and a separate read of the rendered stack.
5. **FullGrid creates the element. The caller customizes it.** FullGrid instantiates the JSX node for each outer cell, header cell and lane, including its native table counterpart in print. It owns layout, measurement, semantics and focus. FullCalendar supplies classes, attributes, lifecycle callbacks and content through ordinary functions. It creates the elements inside the cell, including the expander button. Customizing appearance must preserve keyboard access and virtualization.
6. **Share machinery and make costly capabilities optional.** Keep one implementation of sections, sizing and focus for `VerticalGrid` and `Grid`. Let consumers import two-axis scrolling, hierarchy and printing where needed. A fix to shared row sizing should apply to every view.
7. **Keep future extraction possible.** Maintain one isolated FullGrid source directory inside FullCalendar. Keep dependencies on shared layout CSS, the generic `usePartEl` hook and host services explicit. A future product should be able to reuse the geometry without importing calendar logic. Independent packaging can wait.

When ownership is unclear, ask two questions. **What does only the caller know? What must stay consistent across panes, renderers and the virtual window?** Keep the first with the caller and give FullGrid the inputs it needs to guarantee the second.

## Handoff

Work on `t3/fullgrid-implementation` in this checkout. Start with the [implementation sequence](#implementation-sequence-and-exit-checks). The files in this folder are the working plan. The original planning repository remains available for historical experiments.

For the reasoning behind individual decisions, see [Calendar grid abstraction API](t3-thread://v2/051be587-4d7f-4f61-b91f-6fbf27b929a7/c3aa8fdb-6c62-4930-9eaf-26cc90779905). Agents can retrieve the history with `t3_thread_read` using thread ID `c3aa8fdb-6c62-4930-9eaf-26cc90779905` and environment ID `051be587-4d7f-4f61-b91f-6fbf27b929a7`. Search by decision ID or topic and favor later clarifications over earlier proposals.

## Start from the right code

| Role | Branch and local checkout |
| --- | --- |
| **Base for new work** | `t3/component-data-architecture-review` · `/Users/adam/.t3/worktrees/fullcalendar-workspace/t3-8fb0493f` |
| Reference implementation | `fullgrid-integration` · `/Users/adam/Code/fullcalendar-fullgrid` · Both passes are committed and pushed. |
| Decisions, experiments and alpha | `/Users/adam/Code/fullgrid-planning` · original planning repository. The alpha is useful for isolating bugs. FullCalendar will own the production source. |
| Released behavior | FullCalendar `v7.2.0` for compatibility comparisons. Upstream already contains intentional fixes beyond that release. |

This branch started from `t3/component-data-architecture-review`. Selectively port reusable pieces from [the reference checkout](/Users/adam/Code/fullcalendar-fullgrid). The trial merge of the second pass into upstream conflicted in 28 files. A cleanly merged TimeGrid layout still imported an indicator upstream had removed.

Upstream already has slot-to-date logic, placement algorithms, measurement and render hooks, data lifecycle and editing fixes. Keep them. **One explicit change to upstream’s plan** concerns resource rows. Its [phasing document](../refactor-phasing.md#the-line-fullgrid-draws) anticipated a flat projection from FullCalendar. H1 and H2 supersede that assumption. Pass the ordered hierarchy through once and let the tree plugin project it.

## Design to review

FullGrid owns pixels, pane synchronization, scrolling, virtualization, row and column geometry, and focus movement. Keep Preact and React together. Pause Svelte.

Three boundaries matter across several decisions.

- **Scrolling.** FullCalendar remembers the requested time across view remounts and handles resize gestures and drag policy. FullGrid maintains keyed anchors, applies scroll slack, exposes scroll containers and distinguishes user movement from geometry corrections. Retain the adapter for logical requests and remounts. Remove its competing height, estimate and anchor machinery as FullGrid takes over.
- **Day views.** FullGrid gives DayGrid one cell per day, aligned overlay edges and a height budget for bounded rows. FullCalendar owns multi-day placement, capacity and more-links. In TimeGrid the all-day section and timed body share day columns. The number of keyboard lanes follows days and resources, independent of slat count.
- **Printing.** FullCalendar chooses expansion, print limits and clipping. FullGrid renders known rows with print-specific geometry, independent of the mounted screen window. Preserve each view’s header repetition policy. Assume the screen has rendered and reuse its measurements. If printing starts before geometry is available, guard against JavaScript errors and accept imperfect alignment. Skip special measurement passes for this edge case.

### How the caller customizes a cell

Rename the content callback from `cell` to `cellContent`. A column can supply `cellClass`, `cellAttrs`, `cellContent`, `cellDidMount` and `cellWillUnmount`. Use the same suffixes for lanes and headers where applicable. FullCalendar adapts grid arguments to its public hook arguments. Callers never have to instantiate a grid cell or reproduce its wrapper.

FullGrid renders a keyed component for each mounted cell. That component calls FullCalendar’s generic `usePartEl` at the top level and applies its class and ref to the element FullGrid creates. Protect grid-owned positioning, IDs, roles and tab stops. Border probes may evaluate the relevant class generators without rendering content or firing lifecycle callbacks. See the [resource cell example](./CONTEXT.md#who-creates-the-resource-cell).

### Geometry and measurement

| ID | Contract and reason |
| --- | --- |
| [A1](./decisions.html#A1) | Timeline slots have equal widths and TimeGrid slats have equal heights, including a partially used last slot. FullGrid’s `axis.hit(pixel)` uses committed edges and returns `{index, fraction}` or `null` outside, including at the far edge. FullCalendar maps that result to snaps, dates and validity. A geometric hit can legitimately produce no date. Preserve upstream rounding, hidden days, DST, overnight rules and v7 sizing semantics. |
| [A2](./decisions.html#A2) | FullCalendar supplies each slot-header level as independent keyed cells with a start and span in slots. A week can cross a month boundary. FullGrid lays out and virtualizes each level against the same slots. Keep this contract independent of axis orientation. |
| [M1](./decisions.html#M1) | Measure space, labels and mounted event heights together. FullGrid solves widths and calls FullCalendar’s pure `computeLane` with horizontal geometry, clip and live samples. The proposed result is `{ minHeight, result, settled }`. FullGrid consumes the minimum during row sizing and passes the same placement to `rowLaneContent`. Paint promptly with tentative heights. Correct when wrapping, content, gutter or newly measured controls change inputs. No second placement call just to render and no observer on the aggregate event stack. |
| [C1](./decisions.html#C1) | Retire `bare`. Natural and computed cells coexist. FullGrid measures resource labels. FullCalendar supplies the border-free event stack requirement plus any separately measured top and bottom content. FullGrid probes each pane’s applicable border and takes `max(content + own border)`. Resolve span deficits inside out, then distribute remaining body space through `expandRows`. |
| [C2](./decisions.html#C2) | Allow padding and margin on every public inner element now. Wrap each in a private div that contains margins and stays at natural size where measured. Reuse existing wrappers. Keep outer cell restrictions. The computed stack needs no extra measurement box. Resource text uses `nowrap` by default or `pre` for explicit lines. Event heights remain width-dependent. |

### Hierarchy and keyboard access

| ID | Contract and reason |
| --- | --- |
| [H1](./decisions.html#H1) | FullCalendar supplies stable keys, ordered children, structural group identity, layout choice and controlled expansion. The optional tree plugin turns the same tree into spanning group columns or group header rows. A bookable parent keeps its own row and lane when collapsed. Distinguish logical order, expanded order and mounted window. Flat rows still work. |
| [H2](./decisions.html#H2) | Retire `mergeBy` for both headers and body columns. A2 supplies header spans. The tree determines resource spans and surviving edges, including offscreen children. Avoid a second walk to find the last visible row. Same-name wings under different buildings stay distinct. |
| [H3](./decisions.html#H3) | FullCalendar places one native button per expandable parent, spreads all of `tree.expanderProps` once, and supplies localized name, icon, indentation and theme hooks. FullGrid owns activation, expanded state, tab behavior and focus recovery. Leaves and spanning group labels get no button. Keep the offscreen width probe inert. |
| [F1](./decisions.html#F1) | FullCalendar’s shared `gridFocusClass`, cell or lane classes and hook refs belong on the actual outer focus target. FullGrid provides a visible fallback. A theme can specialize `:focus-visible` per column. Keep the private measuring div inside. |
| [F2](./decisions.html#F2) | Show one ring on the focused element. When focus enters a booking, its own style takes over. Restore the lane ring on return. The general inner-control API remains deferred. |
| [F3](./decisions.html#F3) | Ship with roving tabindex behind an internal flag, off by default. While off, use table semantics and native Tab access to mounted controls. Virtualization never enables roving. Keep the nested-row treegrid behavior behind the flag. Resolve one mode for roles, key handling and descendant tab stops. |

**Porting exclusion for F3.** Leave out the reference branch’s `reportItems` API, the extra unclipped placement pass for keyboard targets, and any requirement to move focus to unmounted lane items. Do not intercept Tab to advance the virtual window. Preserve accessible mounted events, more-links and native disclosure buttons. Keep the visual virtualization and placement logic.

### Printing and distribution

| ID | Contract and reason |
| --- | --- |
| [P1](./decisions.html#P1) | One native table renderer joins panes on paper. FullGrid supplies shared columns, actual header and data cells, one row per resource and native spans. The browser sizes and paginates rows. FullCalendar supplies cell contents. Keep screen state through print and restore. |
| [P2](./decisions.html#P2) | A group can cross a page without repeating its label. Keep a room together when it fits. For a tall room allow breaks between normal-flow event bands. Clip each band horizontally. Avoid a fixed-height wrapper around the stack. |
| [P3](./decisions.html#P3) | Omit printed Resource Timeline vertical slot rules and the absolute layer’s `bottom: -5%` workaround. Preserve headers, bookings, background events and business hours. Leave screen lines intact. |
| [P4](./decisions.html#P4) | FullCalendar reads `lane.print` in `rowLaneContent` to choose event bands. Calendar-specific band logic stays in the view. Leave ordinary cell arguments alone. |
| [P5](./decisions.html#P5) | TimeGrid and Resource TimeGrid print one real cell per day column. In positioned mode use a normal-flow flex axis with fixed, nonshrinking slats and equal-height day canvases with positioned events. Keep marks on the axis only and skip repeating day headers. Keep background events and business-hour shading everywhere except the timed section of a stacked layout. Preserve `eventPrintLayout` with Firefox defaulting to stack, other browsers to grid, and explicit overrides honored. |
| [B1](./decisions.html#B1) | Adaptive imports and registers the print renderer from day one. It must be ready when printing begins. Ordinary view imports should leave it out. Verify the Scheduler global build that includes Adaptive. |
| [B2](./decisions.html#B2) | Provisional rollout gate of **+20,000 gzip bytes each** for standard DayGrid and TimeGrid against their own comparable pre-integration builds. Remeasure from the new base, record CSS separately and revisit the budget before duplicating shared logic. |
| [B3](./decisions.html#B3) | Maintain the source in FullCalendar’s `standard/packages/preact/src/fullgrid/` and generate React as usual. Provide distinct vertical, two-axis, tree and print imports sharing one runtime context. Standard day views use `VerticalGrid`, ScrollGrid can supply `Grid`, timelines use `Grid` directly. Share sections, geometry, virtualization and focus. Use the shared atomic CSS module and ship structural CSS in `skeleton.css`. |

## Implementation sequence and exit checks

The checks below incorporate both technical reviews. They describe proposed implementation details and tests for the 19 decisions. Keep upstream’s existing print paths working for each view until its Adaptive replacement passes. Run targeted tests on current builds under Preact and React.

### 1. Establish the upstream baseline

Record per-view gzip sizes, skeleton CSS size, representative screenshots and render-hook counts on `t3/component-data-architecture-review`. Preserve upstream’s intentional compatibility changes. Reuse its 43 hook scenarios. Compare the reference branch separately for grid behavior. Never use the old experimental bundle cuts as the new baseline.

### 2. Port shared machinery and separate ownership

- **Host boundary (B3).** Connect measuring and commit scheduling to upstream resize batching and test settling through one adapter. The reference imports `withSizes` and `flushSizes`, which upstream lacks. Verify a resize reaches both grid and calendar in one batch. Retire the copy step once examples and tests consume the shared source.
- **Scrolling.** FullGrid alone corrects for geometry changes within a mounted view. Keep the top pinned at zero, freeze estimate updates during active scrolling and apply slack once. FullCalendar requests times and resources across remounts. On print return, restore the surviving grid once and only reapply a saved calendar target if the grid was recreated. Test bottom anchoring, resize clamping, sticky headers and print restoration. Include scrollable headers, axes and rails in drag autoscroll. Keep them out of the sequential tab order.
- **First size checkpoint (B2).** Measure a minimal working `VerticalGrid` import. Inspect its module graph for accidental two-axis, tree, print or managed keyboard dependencies. Keep shared primitives single-sourced. Use distinct imports where runtime switches would retain unused code. Record the cost before connecting a view.

### 3. Prove geometry and measurement in Resource Timeline

- **Uniform axes (A1).** Use multiplication for uniform edges and division for hit indices. Compare against upstream at exact boundaries and just to either side. Include 14 slots across 500px at x = 250, RTL with a classic gutter, overlay scrollbars, unused final-slot space and an empty range. Never report a date, accessible slot or printed column for a placeholder. Preserve upstream’s rule that the separating row border hits the following row.
- **Headers (A2).** Test a week across two months, a change of tier count and a return to a previously measured range. Derive width from the bottom tier, reusing its measured maximum for that range. Incomplete samples must not shrink the canvas during virtualization.
- **Lane placement (M1).** Follow the [settlement rules](./CONTEXT.md#when-a-lane-height-can-be-trusted). Recompute on relevant clip, width, row data or sample changes. Test automatic widths, event wrapping, gutter appearance, first more-link measurement and remounting a tall row. Count placements, browser layouts, hook calls and first-frame shifts separately. Check every frame of a scroll back to a measured row, targeting at most 1px anchor drift after accounting for intentional scrolling.
- **Cells (C1, C2, F1).** Check hook element identity during virtual mount and unmount. Probe the border styles actually used by resource rows, group rows, merged cells and lanes, including suppressed final edges. Exercise a 4px label border alongside a borderless lane and the reverse. Verify shrinkage, margin containment and zero lifecycle calls from probes.

### 4. Complete the resource view

- **Keys and spans (H1, H2).** Namespace group and resource identities and distinguish missing values from explicit nulls in group paths. Test both collision cases through expansion and reorder. A column group contributes a span and zero row depth. Derive expandable-row status from actual row ancestry even when collapsed. Track logical indices, visible extents, first visible owner and final edges independently of the mounted window.
- **Growth and truncation.** Test both directions of span growth, then body expansion. Upstream’s group columns and group header rows are mutually exclusive. Keep group headers at natural height and defer mixed-level layouts. Apply the calendar’s print expansion and row limit before emitting spans. Clamp a group cut short by the limit and omit empty groups. Test resizing and collapse at the scroll boundary. Remove duplicate traversal and retire `mergeBy` after the last consumer migrates.
- **Controls (H3, F1–F3).** Verify exactly one activation by pointer, Enter or Space and one visible focus ring. Derive `KeyboardGridContext` from the resolved mode. With the flag off, scroll manually and verify mounted interactive events, more-links and buttons participate in native Tab order. Skip drag copies. Keep keyboard traversal of unmounted items deferred.

### 5. Migrate the remaining views

Keep upstream’s date math, shared now indicators and placement algorithms. Check Timeline cropping, TimeGrid all-day sizing, DayGrid capacity, invisible measurement wrappers and multi-day overlays. For resource day views, preserve calendar-defined ancestry and order. Express the resulting day/resource header tiers as explicit spans, including inert placeholders when filtering. Header groups alone never create a treegrid.

**MultiMonth and second size checkpoint.** Keep MultiMonth’s outer layout independent. Its months already import DayGrid rows, headers and print layout. Reuse the migrated day components inside each month and test both single-column and multi-column layouts. Avoid a second row renderer. Keep List independent. Measure the first integrated standard day view immediately, then repeat for the other. Investigate growth over budget before completing rollout.

### 6. Finish Adaptive printing and distribution

- **Registration (B1).** Supply the renderer per calendar through the plugin context before print begins. Without Adaptive, the proposed fallback is to keep the screen layout intact. Test two calendars on one page with different plugins. Standard tests that invoke the private `_beforeprint` event should install a test renderer explicitly to exercise print behavior. Retain separate coverage without a renderer and for the Scheduler global build.
- **Geometry (P1–P5).** Start from a measured screen. Give headers and bands a common slot scale and crop origin. Check liquid and horizontally scrolled layouts with mixed resource widths. Avoid squeezing all slots into the visible width while positioning bands in full-canvas pixels. Verify repeated headers where intended, nonzero bands, tall rooms, preserved backgrounds and page-two TimeGrid alignment. An early print with missing geometry only needs to avoid exceptions.
- **DOM and restore.** In DayGrid the actual printed table receives the table part and `tableClass` exactly once. Test first-column border compensation on multi-day spans, then restore screen element identity where upstream requires it, scroll and focus. Retire each old renderer after parity checks pass.
- **Rollout (B2, B3).** Automate per-view gzip comparisons against step 1. Measure actual imports with and without ScrollGrid, tree and Adaptive, including mixed imports. Confirm one context per runtime, verify sticky-scrollbar lookups after CSS migration and record skeleton size separately. Complete the [release checklist](../release-prep/fullgrid-follow-ups.md#before-release).
