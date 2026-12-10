# The hit system: the agreed plan (2026-12-10)

Two independent reads: mine (`hit-system-proposal-opus.md`, written before seeing Neon's) and Gemini
Neon's on high reasoning (`hit-system-review-neon.md`, from the neutral brief
`hit-system-review-brief.md`). This is where they agree, where Neon goes further, and the steps.

## Confirmed on this branch

| Issue | How confirmed |
|---|---|
| #7183 selection across MultiMonth months, and the same for resizing | existing `it.fails` specs (`date-select/multimonth.ts`, `event-resize/multimonth.ts`) |
| #8126 / #4740 same date and time in a neighboring calendar | throwaway spec: start the drag, then one move to the other `timeGridDay`'s same time: no `eventReceive` |
| #6405 `dateClick` after a selection drag returns to its first day | throwaway spec |
| #7776 / #4796 external drop on `droppable: false` | throwaway spec |
| A scroll-listener leak on every cancelled press (e.g. no `dateClick` handler) | code: `HitDragging.handlePointerDown` builds `OffsetTracker`s, a cancel skips `pointerup`, so `releaseHits` never runs, and the next press overwrites them |
| Cancelled touch leaves `PointerDragging.isTouchDragging` on, so that instance ignores the mouse afterwards | code (`cancel()` → `cleanup()`, then `handleTouchEnd` skips on `!isDragging`) |
| `MorePopover`, `TimelineLayoutNormal` pass no `eventSelection`; `TimeGridCols`, the timelines pass no `eventDrag`/`eventResize` | code: touch drag of a selected event in a popover or a timeline still waits for the long press |

## Where the two reads agree

1. **The cause of #7183 is scope.** Interactions choose between "the target where the gesture began"
   (`hitTargetToStore`: clicking, selecting, resizing) and "every calendar" (the global
   `hitTargetStore`: dragging, external). Nothing means "this calendar". Selecting and resizing
   should query the calendar's targets, joining hits only when `dateSpan.allDay` matches (so
   TimeGrid's all-day lane and slots stay apart); a mismatch is "no hit", as today, so the cursor
   doesn't change.
2. **A hit's identity includes its target** (#8126, #4740). `EventDragging`'s "back where it
   started, no mutation" check keeps comparing calendar and date span only, so dragging from the
   popover onto the same day's cell doesn't fire a zero-delta `eventDrop`. (Both reads found this
   independently.)
3. **Targets are geometry.** `eventSelection`, `eventDrag`, `eventResize` come from
   `context.getCurrentData()`, not from each registrant (fixing the inconsistencies above, and
   ResourceTimeline's `eventSelection // HACK` prop). `disableHits` goes.
4. **The resource views' combo rule stops being prop-drilled** through about ten DayGrid/TimeGrid
   layout files, and applies across targets. Neon: a `useHitComboRule(rule)` hook that registers it
   on the calendar, like `useHitTarget`. (I had a context provider; Neon's fits better once the
   scope is the calendar, and adds no provider.)
5. **#6405:** `DateClicking` reports a click only if the pointer never left the first hit.
6. **#7776: decided, no change in v7.** Gating external drops on `droppable` (default `false`, as
   documented) would stop drops for apps that have relied on it since v4 (2019). Adam: keep the
   behavior, keep #4796 and #7776 open, and enforce it in v8 (ticket:
   `fullcalendar-architecture/planning/bugs/droppable-ignored-for-external-drops.md`).

## Where Neon goes further (and I agree)

7. **Interactions per calendar, not per target.** Today each registered target gets all six
   interactions: 72 in `multiMonthYear`, each with its own pointer, mirror and auto-scroller. Neon:
   one of each per calendar, listening on the view's existing wrapper element plus any portaled
   target (the popover), via `PointerDragging.addRoot`/`removeRoot`. Then `ListView` registers no
   target (its `disableHits // HACK` goes), the popover's `isValidDateDownEl` hack becomes a flag
   (`allowDateSelect: false`), `componentInteractions` merges into `calendarInteractions`, options
   are read at gesture time (today `dragScroll`, `selectMinDistance`, `unselectAuto`,
   `unselectCancel` are read once at registration), and a drag survives its origin target
   unmounting mid-drag (part of #6761).
   I'd ruled this out because of the portaled popover; the root routing answers that. It's the
   largest and riskiest step, so it goes last, on its own.
8. **Live geometry instead of `OffsetTracker`.** `HitDragging` already calls `elementFromPoint` on
   every move (which needs fresh layout), so caching each target's rect at the press buys nothing,
   goes stale when rows resize or the month changes mid-drag (#6761, part of #5630), and leaks
   listeners (above). Query `getBoundingClientRect()` per target per move instead; `OffsetTracker`
   and the scroll caches' listening mode go. `layer` moves onto the target (the popover's `1`).
   Hits are built whole (`{ ...localHit, target, context, rect }`), not finished by mutation.

## Not in scope

#5755, #6598, #6915 (external events' duration on all-day slots: event creation, not hits), #3140,
#8009, #6907 (feature requests: drops outside the calendar).

## Steps

Each: build, size, full suites in both runtimes, DOM snapshots (identical, render-hook counts not
up), a commit, a Sol review.

0. **Specs.** #8126 (and #4740's fast-move variant), #6405, and #7776, as `it.fails` next to the
   existing MultiMonth ones; each flipped by the step that fixes it (#7776's stays until v8).
1. **Hit identity** (#8126, #4740): `isHitsEqual` compares targets; `EventDragging`'s origin check
   on date spans.
2. **Calendar scope** (#7183, resizing across months): the registry keeps each calendar's targets;
   `DateSelecting` and `EventResizing` query them with the `allDay` rule. `useHitComboRule`
   replaces the `isHitComboAllowed` props. Done before step 6, so the main bug is fixed even if step 6
   is dropped.
3. **Geometry-only targets:** calendar state from `getCurrentData()`; `disableHits` from "no
   `queryHit`"; `hitTargetToStore` deleted.
4. **Live geometry:** `OffsetTracker` out; `layer` on the target; hits built whole. Plus the
   `PointerDragging` cancel fixes (listeners after a cancel, the stuck touch flag).
5. **`DateClicking`** (#6405).
6. **Interactions per calendar** (step 7 above). Kept only if the suites, snapshots and size agree.
7. ~~`droppable` gates external drops~~: deferred to v8 (point 6).

Size: both expect a net saving (Neon guesses 400–700 B across both packages; I'd guess less).
Measured per step.
