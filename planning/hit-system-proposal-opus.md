# The hit system: my read and proposal (Opus, before seeing Neon's review)

## Confirmed on this branch

- #7183 (selection across MultiMonth months) and the same bug for resizing across months: already
  pinned as `it.fails` specs (`vanilla-tests/src/date-select/multimonth.ts`,
  `event-resize/multimonth.ts`).
- #8126 / #4740: a throwaway spec reproduces it. Two `timeGridDay` calendars side by side; start the
  drag, then jump to the same time in the other calendar in one move: no `eventReceive`. (Moving in
  small steps passes, because the pointer crosses the second calendar's time axis, where there's no
  hit.)
- #6405: press on Jan 9, move to Jan 11, back to Jan 9, release: `select` and `dateClick` both fire.
- #7776 / #4796: an external `Draggable` drops on a calendar with `droppable: false`.

## What's awkward

1. **The query scope is implicit and inconsistent.** Each interaction picks its own scope by which
   store it hands `HitDragging`: `hitTargetToStore(target)` (only the area where the gesture
   started: `DateClicking`, `DateSelecting`, `EventResizing`) or the global mutable
   `hitTargetStore` (`EventDragging`, `ExternalElementDragging`). One is a snapshot, the other a
   live object. MultiMonth registers one target per month, so a selection or resize can't leave its
   month (#7183).
2. **`isHitComboAllowed` is prop-drilled and half-applied.** `ResourceDayGridView` and
   `ResourceTimeGridView` pass it through `DayGridLayout` → `Normal`/`Pannable` → `DayGridRows`, and
   `TimeGridLayout` → `Normal`/`Pannable` → `TimeGridCols`/`TimeGridAllDayLane` (about 10 files),
   only to be stored on the target. And it's only consulted when both hits come from the same target
   (`hit.componentId === initialHit.componentId && ...`), a workaround for the scope.
3. **Per-target copies of calendar state.** Each registrant passes `eventSelection`, `eventDrag`
   and `eventResize` (`isEventInteracting` exists only for `isValidSegDownEl`). These are calendar
   state, readable from `context.getCurrentData()`. They're already inconsistent: `TimeGridCols`
   doesn't pass `eventDrag`/`eventResize`.
4. **`disableHits: true // HACK`** in `ListView`, to register for event clicking/hovering without
   date interactions. A target without `queryHit` already says that.
5. **A hit's identity ignores its target.** `isHitsEqual` compares date spans only (#8126). And
   `EventDragging` uses the same function for a different question ("is the event back where it
   started?"), so the two can't be fixed separately today.
6. **Hits are finished by mutation.** Targets return a hit with a local rect; `HitDragging` then
   sets `componentId` and `context` ("will be set by HitDragging") and shifts the rect in place
   ("TODO: better way to re-orient rectangle").
7. **Clicking and selecting don't know about each other** (#6405), and **two drop-acceptance
   rules**: `EventDragging` requires `editable && droppable` from another calendar;
   `ExternalElementDragging` checks only `dropAccept` (#7776).

Per-target interaction instances themselves are justified: the more-popover is portaled outside the
calendar root, so listeners must sit on each target's element.

## Proposal

1. **Targets are geometry.** `useHitTarget(elRef, { queryHit, prepareHits?, useEventCenter? })`.
   `eventSelection` and `isEventInteracting` come from the calendar's current data; `disableHits` is
   "no `queryHit`"; `isHitComboAllowed` leaves the source (see 3).
2. **Named scopes.** The registry keeps the calendar's targets; interactions query:
   - the gesture's own target: `DateClicking`;
   - the calendar's targets: `DateSelecting`, `EventResizing` (fixes #7183 and the resize twin);
   - every calendar's: `EventDragging`, `ExternalElementDragging`.

   `hitTargetToStore` goes. Hits from different targets join only when `dateSpan.allDay` matches,
   so TimeGrid's all-day lane and its slots stay separate. Mismatched hits act as "no hit" (as
   today), not as "disallowed" (which would change the cursor).
3. **One join rule, owned by the view, without drilling.** `canJoinHits(hit0, hit1)`: the same
   `allDay`, and the view's combo rule. Resource views provide their rule through a small context
   that `useHitTarget` reads, instead of the 10-file prop chain. It applies across targets too.
4. **A hit's identity includes its target.** `isHitsEqual` compares `componentId` as well (fixes
   #8126 and probably #4740). `EventDragging`'s "back at the origin, no mutation" check compares
   date spans only, so dragging from the popover onto the same day doesn't fire a zero-delta
   `eventDrop`.
5. **#6405:** `DateClicking` reports a click only if the pointer never left the first hit.
6. **#7776, a decision for the owner:** one `canReceiveDrop` rule (another calendar or external:
   `droppable`, plus `editable` for events). This makes external drops require `droppable: true` as
   documented. Its default is `false`, so users who never set it would lose external drops.

## Steps

0. Specs: #8126, #6405 (and #7776 if accepted), on top of the existing `it.fails` ones.
1. Hit identity: `isHitsEqual` with the target; `EventDragging`'s origin check on date spans.
2. Scopes: calendar targets in the registry; `DateSelecting`/`EventResizing` use them, with the
   `allDay` join rule; the combo rule applied across targets. Flip the MultiMonth `it.fails`.
3. Geometry-only targets: calendar state from current data; `disableHits` from `queryHit`;
   `hitTargetToStore` deleted.
4. The combo rule through context instead of props.
5. `DateClicking` and #6405.
6. If accepted: `droppable` for external drops.

Size: probably slightly smaller (props and getters removed outweigh the context and scope code).
