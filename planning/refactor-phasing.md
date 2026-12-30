# What to rearchitect next, around FullGrid (2026-12-23)

Status: Phases 0, 1, 4, 2 and 3 implemented and reviewed locally. The detailed phase plans
and the 32 decisions supersede the original proposals below.

## Final verification

Opus 5.6 on high reasoning reviewed each phase. The last Phase 4 condition was coverage
for firstDay shifts in both directions. Both tests passed on each renderer. The Phase 3
recheck accepted the room-level overlap fix and the stationary-pointer drag case. The
last Phase 2 recheck accepted the threshold, inverse groups and builder split at 92cedfd7d
without conditions.

| Targeted checks at 92cedfd7d | Passed | Skipped | Failed |
| --- | ---: | ---: | ---: |
| Standard, Preact | 637 | 13 | 0 |
| Scheduler, Preact | 471 | 0 | 0 |
| Standard, React | 650 | 0 | 0 |
| Scheduler, React | 471 | 0 | 0 |
| React lifecycle | 24 | 0 | 0 |

The 13 skips are React Activity cases. All ran on React. Standard, Scheduler and React test
packages passed TypeScript checks. These are targeted runs. Earlier runs in each plan overlap
with these and are counted separately.

Against the Phase 0 baseline, 186 of 187 DOM fixtures matched on each renderer.
The overnight TimeGrid now titles January 17 as one day and adds the past class to
its all-day event after midnight. The comparison reports this intentional difference
on both renderers. All 43 render-hook count scenarios were unchanged. The harness
suppressed ResizeObserver loop errors in 24 fixtures in both baseline and final runs.

| Minified and gzipped global build | After Phase 0 | Final | Change |
| --- | ---: | ---: | ---: |
| Standard | 95,859 B | 97,077 B | +1,218 B |
| Scheduler extension | 35,704 B | 37,475 B | +1,771 B |
| Combined | 131,563 B | 134,552 B | +2,989 B |

The shared build still uses official Preact compatibility helpers. Size work is tracked
under D32. The more-link sweep remains on hold because it changes results for empty spans.
The list-view optimization was dropped as decided. The larger layout and interaction
rewrites remain separate.

See [placement](event-placement-plan.md#implementation-results),
[lifecycle](data-lifecycle-plan.md#implementation-results),
[time axes](time-axis-plan.md#implementation-results) and
[event editing](event-editing-plan.md#implementation-results) for the individual results.

## Simplification after the phase reviews

Compared with `cdf6661a3`, this pass removed 780 net production lines across the two
Preact source trees and the vanilla builds. The figures below use the same Terser and
gzip settings as the phase measurements for each `dist/all/global.js`.

| Minified and gzipped JS | After phases | After cleanup | Saved |
| --- | ---: | ---: | ---: |
| Standard | 97,077 B | 95,944 B | 1,133 B |
| Scheduler extension | 37,475 B | 37,116 B | 359 B |
| Combined | 134,552 B | 133,060 B | 1,492 B |

- Twenty sites now use `usePartEl` to select a part's class and lifecycle hooks.
  Built-in and custom views share their display info and element hooks. The now
  indicators share the rendering code while each axis still computes its position.
- `useMaxSize` combines child measurements for TimeGrid labels and the day and
  resource headers. The resource spreadsheet shares one header component across
  single columns and spanning headers.
- Only the bottom Timeline header supplies the slot width. Revisiting a measured
  range now reuses the maximum for that range even if no individual width changed.
  New labels get measured before an incomplete set of widths can shrink the canvas.
- Button merging and connector cleanup now live with their callers. The official
  Preact compatibility layer stays. The vanilla script-tag build omits `jsxAttr`,
  `jsxEscape` and `jsxTemplate` from the internal `FullCalendar.PreactJSXRuntime`
  object. Scheduler uses `Fragment`, `jsx` and `jsxs`. There are no changes to
  calendar options or public methods.

Targeted checks passed on Preact (1,128 passed, 20 skipped) and React (1,148
passed), plus 28 React hook, lifecycle and server-rendering tests. The Timeline
tests cover changing header tiers, navigating back to a measured range and
scrolling to the end across overlapping ranges. Compared with `phase-complete`,
the `size-cleanup` snapshots matched all 187 DOM fixtures and all 43 render-hook
count scenarios on each renderer. The harness suppressed ResizeObserver loop
errors in the same 24 fixtures as before.

## Scope

A second pass over the standard and premium code found twelve subsystems worth rearchitecting, and
some smaller ones. Adam wants to do them, except where they would collide with FullGrid
(`~/Code/fullgrid-planning`), the table abstraction that will take over panes, sizes, scrolling and
windowing. This says which ones to do now, which to hold, and in what order.

## The line FullGrid draws

From its `Architecture.md` ("What belongs above the kernel"):

- **FullGrid will own:** panes and their widths, column widths inside a pane, row heights (cells, lane
  stacks and spanning cells), the window on each axis, scroll ports and their syncing, scrollbar
  gutters, sticky labels, scroll anchors, header tier heights, borders, the print table, the grid's
  aria rows, and the pixel side of positions (`edge` and `hit`).
- **The calendar keeps:** dates and the slot model, the row projection (resources, groups, spans),
  event placement and stacking, what a hit means, validation, drag and drop, and data.

So a refactor is safe now if it stays on the calendar's side and hands FullGrid what it will ask for:
positions as a track index plus a fraction, a height per lane, and rows as a flat projection with
spans. Work on the other side would be written twice.

## Hold until FullGrid

These are FullGrid's job, or will be replaced by an adapter to it. No refactoring, only bug fixes.

| Area | Files | Why |
| --- | --- | --- |
| Grid layout composition (item 8) | `TimeGridLayoutNormal`, `TimeGridLayoutPannable`, the DayGrid and Timeline layouts, `ResourceTimelineLayoutNormal` and `Print` | Panes, headers, axes and scrollbars are what FullGrid is. |
| Virtualizer | `resource-timeline/virtual/` | FullGrid's windows. |
| Resource column sizing | `resource-timeline/col-positioning.ts`, `ResizableTwoCol`, `headless-grid` | FullGrid's width solver. Its adapter keeps today's 50px floor and growth rules. |
| Scrolling | `scrollgrid/Scroller.tsx`, `ScrollerSyncer`, `ScrollListener`, `useResourceTimelineScroll.ts` | FullGrid's ports, syncing and anchors. This is the `Scroller` half of item 11. |
| Row heights and tops | `computeRowGeometry` and `findRowAt` in `resource-timeline/rows.ts`, `header-height.ts` | FullGrid's height solver has the same span rule. `buildRows` stays: it is the projection FullGrid is given. |
| The measuring half of DayGrid rows (item 6) | the measurement maps and capacity in `DayGridRow.tsx` | How late heights arrive is the host's contract. |
| The pixel half of the time axes (item 2) | slot widths and `slotMinWidth`, the pixel functions in `timeline-positioning.ts` and `time-geometry.ts` | `edge(index + fraction)` and `hit`. |
| Sticky header labels, aria proxy rows, print tables | `TimelineHeaderCell`, `aria.tsx`, the print layouts | All in FullGrid's host. |
| Autoscroll while dragging | the interaction plugin's scroll code | Needs FullGrid's ports. |

Two items in `follow-ups.md` wait with them: the scroll slack and the row-height estimate counting
group cells.

## Implementation order

**[D17](decisions/5-phases-1-to-4.html#D17), decided 2026-12-29.** After Phase 0, build
**1 → 4 → 2 → 3**. The numbers stay stable so links and references still identify the same work.

- Start with event placement to establish which layouts must survive the time-axis changes.
- Phase 4 steps 7 and 9 must precede Phase 2 step 8. They track requested dates and refresh
  events when options move the range. This lets Phase 2 test recovery from an empty view
  without making the user navigate away and back.
- Event editing is independent. Schedule it last to keep the two halves of recovery together.

Each phase is run like the resource rows were: specs for the bugs first, a short proposal, a review,
steps that each pass both suites, a review of the result.

### Phase 0. Pin the bugs, and take the two small wins

Chromium reproduced the following bugs. The seven regression tests are now ordinary
passing tests in their respective phases.

- **Phase 4** — [Resource fetching](../premium/packages/vanilla-scheduler-tests/src/resource-data/refetch-on-navigate.ts).
  Navigate A → B → A before B answers. The late response displays B’s resources on A.
- **Phase 2** — [TimeGrid](../standard/packages/vanilla-tests/src/time-slots/slot-min-max-time.ts).
  With half-hour rows ending at 10:15, a 10:00 event sits below its line and a selection ends at 10:30.
  [Timeline](../premium/packages/vanilla-scheduler-tests/src/time-slots/timeline.ts) draws two
  two-day slots but sizes the canvas for 1.5 with Tuesday hidden and daily snaps.
  The test now checks the width, slot dates and event placement.
- **Phase 3** — [Event fields](../standard/packages/vanilla-tests/src/event-api/set-prop.ts).
  Changing `class` leaves the old class in the DOM. Changing `allow` or `constraint` fails to block a drag.

Two fixes from the [data lifecycle plan](data-lifecycle-plan.md) were implemented in Phase 0.
Skip its implementation steps 2 and 3 when starting Phase 4.

- **Toolbar (B5).** The built-in toolbar and `getButtonState()` share text and hint resolution.
  This includes year navigation, custom labels, view buttons and views with no single navigation unit.
- **Adaptive printing (B6).** Each mount releases its own `_unmount` listener. The plugin retains
  only mounted emitters. The plugin initialization contract stays unchanged. Counting window
  listeners alone missed the retained emitter handler in vanilla, so tests check both.

### Phase 1. Event placement (item 1)

`seg-placement/kernel.ts` and its three adapters. All calendar-side: FullGrid only wants a height per
lane, which the adapters already report.

**Adam, 2026-12-23: the algorithm stays as it is.** It was tuned at great cost: events of different
heights packed tight, heights that depend on width, and a layout that settles as measurements arrive.
Code may be improved; behaviour may not change.

The constraints are written down in [event-placement-study.md](event-placement-study.md): 29 of them,
each with where the code keeps it and which test pins it. What it means for this phase:

- **What "monotonic" is, in today's code.** One thing only moves one way across renders: a DayGrid
  row's candidate capacity, the number of levels of whole events mounted so they can be measured. It
  only grows while the row is mounted. Measured heights are live and can go down; no largest or
  smallest height is kept (earlier designs kept them, and stale ones hid events). The rest is one-way
  inside a single solve: hidden coverage only grows, each new stretch of it reserves link space once,
  and pixel pruning only removes.
- **The rule underneath.** A slice's own measured height can never decide whether it is mounted. A
  slice that proves too tall stays mounted and invisible, so the proof isn't lost and the same slice
  isn't tried again. Removing invisible wrappers, or caching a height by key for good, breaks this.

The [implementation results](event-placement-plan.md#implementation-results) cover the twelve
unit and eight browser scenarios, mutation checks, and old-versus-new comparisons.

- TimeGrid still groups events through the same intersection search. It uses the assigned level
  for depth and keeps only the nearest deeper collision for widening and the overlap margin.
- DayGrid computes placement, offsets and heights in a pure function over the row’s current
  measurements. Measurement scheduling, capacity and the separate print path stay in the component.
- Keep the existing more-link grouping. A sweep changed counts for empty spans. The list-view
  optimization was dropped. The zero-height mount limit is tracked separately under D10.

### Phase 4. Data lifecycle (items 5, 10, 9, 11)

1. **Fetching (item 5):** a source knows what it asked for and what it has. Events and resources
   differ only in cache policy. Fixes the stale resource response. iCalendar feeds fit the same shape.
2. **Options merging (item 10).** Explicit setters replace the developer’s value, with per-button
   merging for `buttons`. Preserve plugin defaults and the root-to-view merging rule. See D23 and D29.
3. **Plugin extension points (rest of item 9):** each declared once.
4. **Store (item 11):** building state apart from publishing it, and no late rewrite for date and
   time-zone changes. `CalendarInner`'s class-like instance goes with it.

### Phase 2. The time axis, in slot units (item 2, the calendar's half)

One object per axis that answers: which slots exist, where a date falls (slot index plus fraction),
which date a position means, what the snaps are, and how header cells span slots. Timeline and
TimeGrid keep their own, because wall-clock and elapsed time differ across DST.

- It stops at slot units. Pixels stay the multiplication they are today, and become FullGrid's `edge`
  later. That is exactly the contract FullGrid's plan asks of the calendar.
- It fixes the two axis bugs from phase 0.
- [Decided day grouping and precision](time-axis-plan.md#slot-precision-and-day-grouping).
  In v7 Timeline counts visible days except for day multiples of seven. Add `slotPrecision` to
  Timeline and TimeGrid, preserving legacy automatic indicator behavior. In v8 remove the
  counting exception and `nowIndicatorSnap`.
- `slot-options.ts` resolves durations and validates them. `header-formats.ts` formats the rows.
  `timeline-date-profile.ts` builds the slots from those values.
- With it, the date-side leftovers: an empty active range (#7930), and MultiMonth's month profiles.

### Phase 3. Editing events (items 4, 3, then 7)

1. **Event properties (item 4):** one table of how a public field becomes internal fields, used by
   both parsing and `setProp`. Premium keeps its small assignment warning on `setProp` and points callers to `setResources`.
2. **Validation (item 3):** a function over a proposed change and the events it could touch, with no
   made-up render props. Resource membership becomes its own piece, shared with the resource
   day-table's slicing. Today, selecting in one of 1,000 resources runs 1,001 validations.
3. **Drag and resize (item 7).** Keep the existing classes. Use stable `CalendarApi` references
   in `EventDragging.ts` so option changes during a drag preserve calendar identity.
   [D22](decisions/5-phases-1-to-4.html#D22) defers the broader rewrite.

## Compatibility checks before landing

Decided 2026-12-29. Compare against 7.2.0. Fix clear bugs directly when the change is local.
Preserve working behavior unless a small, well-understood difference avoids disproportionate
complexity. The tickets below are in `fullcalendar-architecture/planning/bugs/`.

- [x] **D27** Fix missing recurring meetings during navigation before landing.
  See `recurring-events-missing-while-loading.md`. Keep D25’s earlier option-driven display.
- [x] **D28** Pin the branch’s correct RTL date at the fractional slot boundary in Phase 2.
- [x] **D29** Test the branch’s `setOption(name, undefined)` behavior for `firstDay`,
  `weekends` and `eventDisplay`. Document the difference. Keep general default restoration
  in the v8 ticket `options-explicitly-undefined.md`.
- [x] **D30** Fix resource store and expansion lookups alongside the Phase 3 splitter work.
  See `resource-id-inherited-properties.md`. Require all three regression tests before landing.

## End-of-plan ticket checklist

All 32 decisions are recorded. The following tickets are filed in the architecture workspace.
Checking a box here means the ticket was filed. Implementation is separate.

- [x] [D14](decisions/5-phases-1-to-4.html#D14) — Consider shading unused time in the final TimeGrid row. Keep the event and interaction cutoff independent of styling. [Ticket](/Users/adam/Code/fullcalendar-architecture/planning/features/timegrid-unused-slot-shading.md)
- [x] [D22](decisions/5-phases-1-to-4.html#D22) — Revisit drag and resize structure when a feature such as keyboard dragging needs it. [Ticket](/Users/adam/Code/fullcalendar-architecture/planning/features/drag-resize-structure.md)
- [x] [D24](decisions/5-phases-1-to-4.html#D24) — Refresh date-dependent resources on time-zone changes. [Ticket](/Users/adam/Code/fullcalendar-architecture/planning/bugs/time-zone-resource-refetch.md)
- [x] [D32](decisions/5-phases-1-to-4.html#D32) — Use official `preact/compat` and `preact/compat/client` in the shared VDOM module. Revisit optimization only if final minified and gzipped vanilla and Scheduler sizes warrant it. [Ticket](/Users/adam/Code/fullcalendar-architecture/planning/features/preact-compat-size.md)

## Notes

- The group key collision in `follow-ups.md` is in the row projection, so it can be fixed any time.
