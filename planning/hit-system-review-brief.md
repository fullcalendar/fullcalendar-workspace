# Brief: the hit system (date clicking, selecting, event dragging, resizing, external drops)

An independent architecture review, for the library's owner. Read the code yourself; this brief
points at it and states the goals and constraints, not a proposed design.

## The system

Views register droppable/selectable areas ("hit targets"); interactions query them under the
pointer to turn a point into a `Hit` (a date span, a rect, a layer).

- Registration and the target shape:
  - `standard/packages/preact/src/interactions/useHitTarget.ts` (the hook every view uses)
  - `standard/packages/preact/src/interactions/hit-target.ts` (`HitTarget`, the global
    `hitTargetStore`, `hitTargetToStore`, `isValidSegDownEl`, `isValidDateDownEl`)
  - `standard/packages/preact/src/interactions/HitTargetRegistry.ts` (per calendar; instantiates
    every interaction class per target)
  - `standard/packages/preact/src/interactions/hit.ts` (`Hit`, deltas)
  - `standard/packages/preact/src/interactions/interaction.ts`, `EventClicking.ts`, `EventHovering.ts`
  - wiring: `standard/packages/preact/src/calendar/CalendarInner.tsx` (`HitTargetRegistry`),
    `standard/packages/preact/src/context/ViewContext.ts`
- The interactions (the interaction plugin):
  - `standard/packages/preact/src/interaction-plugin/interactions/HitDragging.ts` (queries targets
    during a drag; `isHitsEqual`)
  - `DateClicking.ts`, `DateSelecting.ts`, `EventDragging.ts`, `EventResizing.ts`, `UnselectAuto.ts`
  - `standard/packages/preact/src/interaction-plugin/interactions-external/ExternalElementDragging.ts`
    (drags from outside any calendar)
  - `standard/packages/preact/src/interaction-plugin/OffsetTracker.ts`, `dnd/FeaturefulElementDragging.ts`
- The registrants (each calls `useHitTarget`):
  - `standard/packages/preact/src/daygrid/components/DayGridRows.tsx` (DayGrid; also one per month
    in MultiMonth, via `multimonth/components/SingleMonth.tsx`)
  - `standard/packages/preact/src/timegrid/components/TimeGridCols.tsx` and `TimeGridAllDayLane.tsx`
  - `standard/packages/preact/src/list/components/ListView.tsx` (`disableHits`)
  - `standard/packages/preact/src/more-link/MorePopover.tsx` (portaled; `layer: 1`)
  - `premium/packages/preact-scheduler/src/timeline/components/TimelineLayoutNormal.tsx`
  - `premium/packages/preact-scheduler/src/resource-timeline/components/ResourceTimelineLayoutNormal.tsx`
- Per-view rules: `isHitComboAllowed`, set by `premium/.../resource-daygrid/components/ResourceDayGridView.tsx`
  and `resource-timegrid/components/ResourceTimeGridView.tsx` (see `resource-day-table/model.ts`,
  `isResourceHitComboAllowed`) and passed down through the DayGrid and TimeGrid layouts. Plugin
  hooks: `premium/.../resource/interactions/date-selecting.ts` and `event-dragging.ts`.
- History: `planning/phase-6-hit-target.md` describes the last refactor of this system (the move from
  "interactions hold the component" to `HitTarget`). The owner isn't satisfied with the result: it
  feels awkward in places.

## Open GitHub issues that touch it (fullcalendar/fullcalendar)

- **#7183 (the main one)**: MultiMonth: dates can't be selected across months. A drag that starts in
  January can't extend into February.
- #8126: dragging an event into another calendar at the same date/time is ignored; the reporter
  points at `isHitsEqual` comparing only date spans. #4740 (dragging between stacked calendars fails
  when dragging quickly) is likely the same.
- #7776 / #4796: external elements can be dropped on a calendar with `droppable: false` (the docs say
  `droppable` gates external drops and drops from other calendars; its default is `false`).
- #6405: `dateClick` fires after dragging a selection to other dates and releasing back on the
  original date.
- #6761: events can drop on the wrong day after the view changes to a month with different row
  heights during a drag.
- Others you may judge relevant: #5630 (dragging while h-scrolling, switching all-day/timed), #6915,
  #5755 / #6598 (external events with a duration on all-day slots), #3140 / #8009 (drops outside the
  calendar), #6907.

## Goals, in priority order

1. **Readability**: a system that reads naturally. What's awkward today, and what shape would read
   better?
2. **Bugs**: fix #7183 for sure; fix others along the way where the new shape makes it natural.
3. **Size** (min+gzip): nice if it shrinks.

## Constraints

- No inlining, nothing made less DRY, no prop drilling (the owner dislikes it).
- Rendered DOM identical; render-hook call counts never up; mount/unmount behavior unchanged.
- `protected-api.ts` (exports `Hit`, `HitTarget`, `HitSource`, `useHitTarget`, `Interaction` via the
  `componentInteractions` plugin hook) can break; the public API (`public-api.ts`, documented options
  and callbacks) can't, unless a change is a bug fix the owner accepts.
- Dragging events between separate calendars, external `Draggable`/`ThirdPartyDraggable`, the
  portaled more-popover, touch (long-press delays), auto-scroll and shadow DOM must keep working.
- `standard/packages/react` is generated from the Preact source; ignore it.

## What to deliver

Write your review to `planning/hit-system-review-neon.md`:

1. How the system works today, briefly, and what's awkward about it (concrete, with file:line).
2. The root cause of #7183, and how the other listed issues relate (or don't) to the architecture.
3. Your proposed architecture: the shape (types, who owns what, where policy lives), and how each
   interaction uses it. Show small code sketches.
4. Which bugs it fixes, which it doesn't, and any behavior changes it implies (flag anything a user
   could notice, e.g. cursor, callbacks firing, `droppable`).
5. Risks (touch, popover, cross-calendar, Strict Mode/`<Activity>` re-registration), and the likely
   size effect.
6. An ordered list of small, separately verifiable steps.

Don't edit any source files.
