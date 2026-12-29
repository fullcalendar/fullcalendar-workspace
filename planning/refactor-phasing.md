# What to rearchitect next, around FullGrid (2026-12-23)

Status: Phase 0 complete and reviewed. Next is [Phase 1](event-placement-plan.md). The detailed phase plans supersede the original proposals below.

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

Chromium reproduced the following bugs. Keep these seven specs as `it.fails` until each
owning phase fixes the behavior, then promote them to ordinary tests.

- **Phase 4** — [Resource fetching](../premium/packages/vanilla-scheduler-tests/src/resource-data/refetch-on-navigate.ts).
  Navigate A → B → A before B answers. The late response displays B’s resources on A.
- **Phase 2** — [TimeGrid](../standard/packages/vanilla-tests/src/time-slots/slot-min-max-time.ts).
  With half-hour rows ending at 10:15, a 10:00 event sits below its line and a selection ends at 10:30.
  [Timeline](../premium/packages/vanilla-scheduler-tests/src/time-slots/timeline.ts) draws two
  two-day slots but sizes the canvas for 1.5 with Tuesday hidden and daily snaps.
  When promoting the test, verify all three assertions. The width failure currently stops the
  test before it checks the Monday and Thursday slot dates and Thursday’s event position.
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
- **Six constraints have no test,** and four have a part without one. The untested ones are the
  likeliest to be broken by a tidy-up: which events survive pixel pruning (first in, first out, with
  positions recomputed after each removal), a re-cut slice measuring again under its reused key, how
  long the capacity lives, the two ways a row reports height, late link heights in Timeline, and print's
  measurement maps across mode changes. The fuzz tests never combine strict order with a link that
  takes a level.

So the steps change:

0. **Tests only: pin the untested constraints.** No source change. Worth doing whether or not anything
   below follows.
1. **TimeGrid's adapter.** Shown equal on 56,756 random placements, and by argument: the backward depth
   is the level already assigned, in both ordering modes; the forward depth is only read as a yes/no;
   connected groups can be found by a sweep in time order. What must stay is each event's nearest
   deeper collider, which is where its widening stops. About 40 lines.
2. **The kernel's more-link groups.** While placing and pruning, only the covered spans are read, never
   the members. Members can be built once at the end, by a sweep and one sort per group. Removes a
   million sorted entries for 1,001 stacked events. Fresh stretches must still be charged one by one,
   in order, not as a hull.
3. **The placement half of `DayGridRow.tsx` (item 6):** a pure function over an explicit snapshot of the
   measurements, run on every measured render. It can't be memoized on the height maps, which are
   updated in place. Refs, scheduling, the capacity and the height reports stay in the component.
4. List view: build each day's group directly, not every event against every day.

Steps 1 to 3 change how results are represented, not what they are. Each is run old against new on
random inputs before the old code goes, as with the rows. Left alone: the packing rule, the slice-plan
scoring and its constants, the two work orders (last in first out when reserving, first in first out
when pruning), the key scheme, the mounted donors, the capacity and the link probe.

Expect little code to go: this phase is for readability and for the tests, not for size.

### Phase 4. Data lifecycle (items 5, 10, 9, 11)

1. **Fetching (item 5):** a source knows what it asked for and what it has. Events and resources
   differ only in cache policy. Fixes the stale resource response. iCalendar feeds fit the same shape.
2. **Options merging (item 10):** theme layers, user layers and view inheritance kept apart. Needs
   Adam's decision on whether `setOption` replaces or adds (`follow-ups.md`).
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
- `timeline-date-profile.ts` (695 lines) splits into option checks, the choice of intervals and
  formats, and the slots themselves.
- With it, the date-side leftovers: an empty active range (#7930), and MultiMonth's month profiles.

### Phase 3. Editing events (items 4, 3, then 7)

1. **Event properties (item 4):** one table of how a public field becomes internal fields, used by
   both parsing and `setProp`. Removes premium's patch of `EventImpl.prototype.setProp`.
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

- [ ] **D27** Fix missing recurring meetings during navigation before landing.
  See `recurring-events-missing-while-loading.md`. Keep D25’s earlier option-driven display.
- [ ] **D28** Pin the branch’s correct RTL date at the fractional slot boundary in Phase 2.
- [ ] **D29** Test the branch’s `setOption(name, undefined)` behavior for `firstDay`,
  `weekends` and `eventDisplay`. Document the difference. Keep general default restoration
  in the v8 ticket `options-explicitly-undefined.md`.
- [ ] **D30** Fix resource store and expansion lookups alongside the Phase 3 splitter work.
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
