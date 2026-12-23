# What to rearchitect next, around FullGrid (2026-12-23)

Status: a proposal. Nothing here is started.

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

## Do now, in this order

Each phase is run like the resource rows were: specs for the bugs first, a short proposal, a review,
steps that each pass both suites, a review of the result.

### Phase 0. Pin the bugs, and take the two small wins

The second pass reproduced its bugs by calling functions, not in a browser. Before building on them:

- Write each as a failing spec (`it.fails`), in a browser where it has a visible effect:
  - TimeGrid with a partial last slot (`slotMaxTime: '10:15'`, 30-minute slots): a 10:00 event sits
    below the 10:00 line, and a click there selects past the maximum.
  - Timeline with a hidden day inside a two-day slot: two slots drawn, 1.5 counted.
  - `refetchResourcesOnNavigate`: go to B, go back to A before B answers, and B's resources win.
  - `event.setProp('constraint' | 'allow' | 'class', …)` doesn't change what the event does.
  - The adaptive plugin adds an `_unmount` handler per init and never removes it.
- **Toolbar button model (item 12).** One model for the rendered toolbar and `getButtonState()`. They
  have drifted: `nextYear.text` reads `prevYearText` (`CalendarApiImpl.ts:513`, confirmed by reading).
- **A plugin's init can return its cleanup (part of item 9).** Fixes the handler leak above.

### Phase 1. Event placement (item 1)

`seg-placement/kernel.ts` and its three adapters. All calendar-side: FullGrid only wants a height per
lane, which the adapters already report.

1. TimeGrid's adapter: drop the collision graph, the union-find and the two longest-path passes, if
   the claim holds that one depth is the level already assigned and the other is only used as a
   yes/no. Run old against new on random layouts before deleting, as with the rows.
2. The kernel's more-link groups: stop keeping sorted membership while placing; build the groups once
   at the end.
3. The placement half of `DayGridRow.tsx` (item 6): sorting, screen and print placement and the
   per-column data move to a pure function. The measuring half stays where it is.
4. List view: build each day's group directly, not every event against every day.

Why first: it has unit and fuzz tests, and it should delete code. If Adam's browser check of the
placement rewrite is still owed, it is better done once, after this.

### Phase 2. The time axis, in slot units (item 2, the calendar's half)

One object per axis that answers: which slots exist, where a date falls (slot index plus fraction),
which date a position means, what the snaps are, and how header cells span slots. Timeline and
TimeGrid keep their own, because wall-clock and elapsed time differ across DST.

- It stops at slot units. Pixels stay the multiplication they are today, and become FullGrid's `edge`
  later. That is exactly the contract FullGrid's plan asks of the calendar.
- It fixes the two axis bugs from phase 0.
- `timeline-date-profile.ts` (695 lines) splits into option checks, the choice of intervals and
  formats, and the slots themselves.
- With it, the date-side leftovers: an empty active range (#7930), and MultiMonth's month profiles.

Why second: it is the largest, and FullGrid's `series` and `hit` shapes will have settled more by then.

### Phase 3. Editing events (items 4, 3, then 7)

1. **Event properties (item 4):** one table of how a public field becomes internal fields, used by
   both parsing and `setProp`. Removes premium's patch of `EventImpl.prototype.setProp`.
2. **Validation (item 3):** a function over a proposed change and the events it could touch, with no
   made-up render props. Resource membership becomes its own piece, shared with the resource
   day-table's slicing. Today, selecting in one of 1,000 resources runs 1,001 validations.
3. **Drag and resize orchestration (item 7):** `EventDragging.ts` as explicit states, on top of the new
   validation. Pointer and hit code were just redone and stay. Hit geometry and autoscroll are held.

### Phase 4. Data lifecycle (items 5, 10, 9, 11)

1. **Fetching (item 5):** a source knows what it asked for and what it has. Events and resources
   differ only in cache policy. Fixes the stale resource response. iCalendar feeds fit the same shape.
2. **Options merging (item 10):** theme layers, user layers and view inheritance kept apart. Needs
   Adam's decision on whether `setOption` replaces or adds (`follow-ups.md`).
3. **Plugin extension points (rest of item 9):** each declared once.
4. **Store (item 11):** building state apart from publishing it, and no late rewrite for date and
   time-zone changes. `CalendarInner`'s class-like instance goes with it.

Why last: it touches the most code for the least deletion, and nothing else waits on it.

## Notes

- Phases 1 to 4 don't depend on each other, apart from the order inside phase 3. Any one can be
  dropped or moved.
- Two of the second pass's claims were checked by reading the code (the toolbar text, the `_unmount`
  handler). The rest are its own function-level results, which phase 0 confirms or throws out.
- The group key collision in `follow-ups.md` is in the row projection, so it can be fixed any time.
