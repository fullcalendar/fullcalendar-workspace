# Why the FullGrid decisions fit together

[Review brief](./README.md) · [Follow-ups](../release-prep/fullgrid-follow-ups.md) · [Interactive examples](./decisions.html#start)

Imagine Resource Timeline with a resource pane on the left and a time pane on the right. Wing A contains two rooms. Room 101 has overlapping bookings, Room 102 has none. The resource pane can scroll horizontally on its own. Scroll vertically and both sides must still agree on exactly where Room 102 begins. That one example exercises almost the entire design.

## From a date to a pixel and back

**A1 and A2** · [Try the final slot example](./decisions.html#boundary)

Give a five-day week three columns of 100px each, with two visible days per slot. Monday and Tuesday share the first column. Friday occupies the first half of the last one. At 225px FullGrid finds slot 2 and fraction 0.25. At 275px it finds slot 2 and fraction 0.75. FullCalendar accepts the first as Friday and rejects the second. At 300px FullGrid itself returns null. With a longer range and hidden weekends that second half might instead represent Monday.

The same distinction matters vertically. A 10:00–10:30 slat still has full height when the calendar closes at 10:15. A snap can end at 10:15 and the lower half is inactive. The calendar has already implemented those rules in [slatToSnap](../../standard/packages/preact/src/timegrid/time-slat-meta.ts#L138) and [slotToSnap](../../premium/packages/preact-scheduler/src/timeline/timeline-positioning.ts#L247). Route hits there. Leave the two axes’ wall-clock and elapsed-time rules in place. Preserve forward arithmetic until adjacent events, RTL boundaries, minimum event sizes and DST cases match. Rounding a shared edge differently can change which events stack.

**Why the arithmetic matters.** With 14 equal slots across 500px, adding seven copies of the width gives 250.00000000000003 in JavaScript. Multiplying by seven gives 250. At x = 250 the cumulative implementation can choose slot 6 instead of 7. Use the same uniform size for edges and hits. Convert pointer coordinates to logical pixels relative to the actual content origin, excluding scrollbar filler, before calling the axis. Retain cumulative edges for variable tracks.

Header geometry follows the slots. The week of March 29, 2027 crosses into April. Two independent levels can describe five weekdays directly.

```text
Slots      0       1       2       3       4
Month    | March                 | April         |
Week     | Week of March 29                      |
Day      | Mon   | Tue   | Wed   | Thu   | Fri   |
```

March starts at 0 and spans 3, April starts at 3 and spans 2. The week's key covers all 5. Expanding each label into repeated keys and merging them again wastes work. Requiring children to nest under a single month would split the week. Use slot units for either orientation. The exact spelling of `slotSpan` is illustrative.

## From measured content to a stable row

**M1, C1 and C2** · [Measurement sequence](./decisions.html#sizing) · [Row shrinkage](./decisions.html#cells)

Suppose Room 101’s two-slot booking first paints at an estimated width of 100px and measures 20px high. Available space and the bottom tier of timeline labels give a final slot width of 31px. The booking will be 62px wide. It might still be 20px high. Reuse the sample immediately. If the title wraps, observe the new height and correct the stack. Waiting for a guaranteed final height before showing anything would delay the common case where it stays the same.

```text
Reference integration
  read sizes → publish geometry → render bookings → report computed height → resize row

Agreed direction
  read space, labels and event heights together
    → solve widths → compute placement and minimum → solve rows → render that placement
    → correct only when inputs change
```

The calculation must be pure. Conceptually the calendar adapter does this per lane.

```tsx
function computeLane({ row, x, clipX, samples, widthSettled }) {
  const placement = placeEvents(row.events, x, clipX, samples)
  return {
    minHeight: placement.contentHeight,
    result: placement,
    settled: widthSettled && placement.isSettled,
  }
}

function rowLaneContent({ result }) {
  return <TimelineEvents placement={result} />
}
```

Here `placeEvents` stands for the existing calendar placement work. A change in the horizontal clip can change which bookings contribute. A classic scrollbar can take space away. Re-solve in memory when possible, using the new edges. A newly visible more-link may need its first measurement. React or Preact memoization may save work, but discarding a cache must preserve correctness. The renderer consumes the result for the same inputs. A lane cannot depend on the final row height while supplying that row’s minimum.

### When a lane height can be trusted

Upstream [TimelineFg](../../premium/packages/preact-scheduler/src/timeline/components/TimelineFg.tsx#L106) permits provisional painting but waits for a real slot width and settled placement before reporting a settled height. Let a tentative minimum size the current frame. Check that an initial zero or stale sample never becomes authoritative for future rows or scroll anchoring. For example, a 66px stack can return with no measured events after leaving the virtual window. The label is 34px. Treating a missing sample as a measured zero would shrink the row by 32px and move it back a frame later.

Proposed implementation rules for M1

- Pass measurements for mounted event and more-link wrappers only. Release those samples and the lane’s slicing and sorting cache on unmount. Preserve the last settled row contribution separately by stable identity for anchoring. Never use it as an individual event measurement.
- While unsettled, allow tentative growth but keep the prior settled contribution as a floor for the same row. Use an estimate for an unknown lane. Keep provisional values out of the rolling median and settled readiness checks. Do not finalize the anchor from a provisional pass or wait for every unmounted row.
- Once settled, allow shrinkage, including a genuinely empty lane. A horizontal window change can expose a taller stack even if no width changed. Invalidate the lane calculation and row sizing together. A changed sample can justify a new calculation. Rendering that result must not repeat it.

Preserve any invisible wrappers the placement algorithm needs to keep measuring. DayGrid in particular can oscillate if a slice’s measured height decides whether the same slice remains mounted.

**Limits of the evidence.** In the earlier fixed 80px trial, Chromium performed two layouts instead of three and six paired screenshots matched. The trial assumed 80px, verified the final width and still repeated placement. It did not prove the gain for fluid widths. The integration already reports a calculated stack height. A separate comparison against measuring a stack container cannot be added to that saving.

### Who creates the resource cell?

For Room 101 the calendar supplies a column definition. The following sketch uses a calendar adapter to translate the grid’s row into the resource hook arguments.

```tsx
const column = {
  cellClass: info => resourceClass(toResourceInfo(info)),
  cellAttrs: info => ({ 'data-resource-id': info.row.id }),
  cellContent: info => <ResourceLabel resource={info.row} />,
  cellDidMount: info => onMount({ ...toResourceInfo(info), el: info.el }),
  cellWillUnmount: info => onUnmount({ ...toResourceInfo(info), el: info.el }),
}
```

FullGrid instantiates the outer JSX element. Here is the screen path with internal ref composition and layout details omitted.

```tsx
function Cell({ column, info, layoutAttrs, layoutClass }) {
  const part = usePartEl(column, 'cell', info)
  return (
    <div
      {...column.cellAttrs?.(info)}
      {...layoutAttrs}
      ref={part.ref}
      className={joinClassNames(layoutClass, part.className)}
    >
      <InnerMeasurement>{column.cellContent?.(info)}</InnerMeasurement>
    </div>
  )
}
```

The cell has its own component instance, so scrolling can change the number of cells without changing hook order in the parent. Keep [usePartEl](../../standard/packages/preact/src/render-hook/useRenderHookEl.ts) in the UI layer. The geometry code needs no knowledge of it. When printing, FullGrid chooses the appropriate table element. A content callback can return a component with its own hooks.

Verify that the mount callback receives the actual focus target and that the matching unmount callback sees the same element. A border probe must reproduce the classes that affect its border without mounting a fictitious resource. Check different styles for ordinary rows, group rows and merged cells.

### Which boxes contribute height?

The resource label has an outer cell that fills the row, a private nonstretching measuring div and a public inner element. A 20px line with 4px padding and 3px margin on each vertical side takes 34px. Observing the public element alone misses its margins. Contain the margins with flex layout. Stretching the measuring div to fill yesterday’s row would prevent it from shrinking. A natural-size label can shrink a row when bookings disappear.

The timeline lane already knows the lowest event bottom. Only additional public parts, such as top or bottom content, need separate natural measurements. A private wrapper around a styled part does not imply observing the entire lane. A theme controls spacing and borders independently of measurement strategy, print selection and keyboard semantics. This is why `bare` goes away.

Consider two **different** row-sizing examples.

1. A 30px resource label has a 4px border. The 40px stack has none. The synchronized row is `max(30 + 4, 40 + 0) = 40px`. The label gets 36px inside its border and the stack gets 40px. Probe each applicable style, including merged cells. Use zero where the final border disappears.
2. Room heights of 41px and 44px include their own borders. Wing A needs 96px plus a 1px bottom border. Distribute the 12px deficit evenly to get 47px and 50px. If the rooms instead require 41px and 64px, Wing A automatically fills their 105px. It has no internal room divider. In the first case, adding a third 30px room makes 127px. With 157px available and all three eligible, `expandRows` adds 10px to each. Wing A now covers 117px.

Only store the resulting room heights. A span takes the distance between its outer edges. Satisfy inner spans first, then enclosing spans. Later growth cannot invalidate an earlier minimum. The reference solver shares a span deficit across covered rows and filters growth eligibility in the final body expansion. Check mixed eligibility if such a span occurs. Native tables handle this on paper.

## One hierarchy, three presentations

**H1–H3 and F1–F3** · [Two layouts side by side](./decisions.html#hierarchy) · [Button API](./decisions.html#expander) · [Keyboard demos](./decisions.html#focus)

| Parent | Presentation | When collapsed |
| --- | --- | --- |
| Wing beside rooms | One cell spanning child rows | No button. Hiding every room would remove the label itself. |
| Wing above rooms | Header row with a button and no booking lane | The header stays. |
| Theatre that itself takes bookings | Resource row with a button and its own lane | The theatre and its bookings stay. |

FullCalendar sorts, filters and groups. It can hand over the same roots and accessors for either wing layout. The plugin needs the full logical order for indices and ancestry, the expanded order for geometry, and the mounted subset for rendering. A visible span may start outside the virtual window. Its end and border depend on the expanded order. Depth and sibling position come from the hierarchy. A building boundary ends a wing span even when both buildings use the same wing name.

For Resource TimeGrid and Resource DayGrid the calendar can order days above resources or resources above days. Group those combinations according to their ancestry. Slot headers remain independent of this choice. Start with one layout rule for structural groups. Flat data needs no tree.

The same button can work with ordinary Tab access and managed focus. FullCalendar’s component can render it wherever the main cell or group header puts the label.

```tsx
{tree?.hasChildren && (
  <button {...tree.expanderProps} aria-label={label} className={expanderClass}>
    <span aria-hidden="true">{icon}</span>
  </button>
)}
```

FullGrid supplies the button type, activation handler, expanded state, control marker for focus recovery and `tabIndex={-1}` only in managed mode. FullCalendar owns `resourceExpanderClass`, `resourceExpanderContent` and localized naming. The handler requests a change through `onExpandedChange`. FullCalendar stores it by stable key. Do not add a second toggle. Render the width probe separately with the same styling inside an inert offscreen wrapper.

Resolve navigation once for the view. In read mode use normal event and more-link tab stops. With the internal feature flag enabled, expandable rows can use a treegrid. With it off, keep the native disclosure button in the normal Tab order. A collapsed branch is still a branch. Avoid switching roles as the user scrolls. Keep `KeyboardGridContext` consistent with the chosen mode. FullGrid can already use `aria-owns` to assemble cells split across panes. That is separate from expressing tree depth. The plain-table disclosure demo illustrates a valid control in isolation. It does not commit the calendar to constructing ancestry labels for every resource.

The outer cell should receive the public classes, mount hooks and actual focus. CSS `:focus-visible` can then distinguish individual cell types. A persistent ring on `[tabindex="0"]` would show where Tab will return even after focus leaves. When focus moves to a booking, only the booking should show a ring. Enter/F2 to enter a lane and Escape to return are prototype behavior. Keep drag copies out of the tab order.

FullCalendar 7.2.0 already virtualizes Resource Timeline rows and clips events horizontally. Native Tab can reach an offscreen link that still exists in the DOM. It skips an event that has no element yet. After manual scrolling mounts the event, its normal keyboard behavior must work. This release accepts that distinction.

The reference branch uses `reportItems` to give FullGrid a list of lane targets beyond the mounted window. It does extra placement work to identify those targets, including more-links. Omit this API and its supporting work from the port. Revisit how to discover, reveal and focus unmounted actions when designing managed navigation.

## Why the two print layouts differ

**P1–P5 and B1** · [100-level example](./decisions.html#levels) · [TimeGrid alignment](./decisions.html#canvases)

Resource Timeline can have a single room taller than a page. Use native cells for shared column alignment. A group’s `rowspan` counts resources. Each resource has one time cell containing normal-flow bands. A positioned, clipped band can contain several events at the same level. The browser can break between bands. A blanket break prohibition on a resource or an imposed stack height defeats that property.

In the Classic Letter-paper study, all 100 levels printed in order across three pages. Page two began at 39 in Chromium and Firefox and 37 in system WebKit. Both clipping experiments worked with the bands kept separate. The test omitted some real lane wrappers and styling. Recheck with actual themes, group borders and top and bottom content. The tall shared slat layer disappeared after page one in a Firefox sample. Increasing its height cannot make a missing layer paint. Synthesizing theme borders into an image would add a second border renderer.

TimeGrid has a different constraint. Every day’s events share the time axis’s vertical scale. Use real table columns to align the headers and one positioned canvas per day. With ordinary block axis rows a sampled WebKit hour drifted by 17px on page two. An explicit-height flex column with nonshrinking slats aligned sampled hourly and half-hour cases in Chromium and system WebKit. Hour marks stay in the axis. In forced Firefox grid mode some events beginning on later pages disappeared. Stacking kept the 24 hourly bookings in each test column. Keep the explicit override and document the risk. The tests used WKWebView. The Safari print dialog still needs a check.

## What the old size study can tell us

**B2 and B3** · [Distribution and imports](./decisions.html#distribution) · [Raw measurements](/Users/adam/Code/fullgrid-planning/experiments/decision-study/bytes.json)

| Calendar plus one plugin | Old control, gzip bytes | Reference integration | With both experimental cuts | Remaining growth over control |
| --- | ---: | ---: | ---: | ---: |
| DayGrid | 61,588 | 90,970 | 85,524 | +23,936 |
| TimeGrid | 69,679 | 97,977 | 92,548 | +22,869 |

The original control was the hooks-refactored calendar immediately before the first FullGrid integration. The [study notes](/Users/adam/Code/fullgrid-planning/experiments/decision-study/README.md#reproduction) identify that historical build. The experiment removed print paths and stubbed tree helpers in memory. Even then the builds exceeded the provisional budget by 3,936 and 2,869 bytes. For the next comparison, measure real import combinations against the tip of `t3/component-data-architecture-review`. The earlier VerticalGrid experiment was on another revision. Its savings cannot be added here. Global script-tag bundles answer a different question from a one-view import.

Keep optional imports separate across the premium package boundary and mirror the exports in React. Layout utilities such as `abs` are safe for a measured top offset. A utility that pins all four sides with `!important` could override it. Keep genuinely grid-specific CSS local and update DOM lookups that use old global class names. The [study notes](/Users/adam/Code/fullgrid-planning/experiments/decision-study/README.md) describe how the earlier experiments were run. Their checkout paths and generated module names refer to the older builds.
