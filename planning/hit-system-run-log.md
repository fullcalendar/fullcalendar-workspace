# Hit system plan: run log (2026-12-10)

The steps of `hit-system-plan.md`. Decisions and open questions first; then what each step did. Sizes
are min+gzip of `all/global.js`, against the step before.

## For your review

- **Decided (owner): #7776 waits for v8.** `droppable` keeps not gating external drops in v7; #4796
  and #7776 stay open. Ticket: `fullcalendar-architecture/planning/bugs/droppable-ignored-for-external-drops.md`.
  The spec is an `it.fails` in `event-drag/external.ts`.
- **Open, pre-existing: dragging between calendars in different time zones keeps the event's instant,
  not the slot it's dropped on** (Sol, on `09b0102dc`). From a UTC calendar's 15:00 onto a New York
  calendar's 15:00, the event lands at 10:00 New York: the mutation is the slot delta (zero) applied
  to the stored instant. Step 1 only makes the same-slot case reachable (before, it was ignored); any
  other slot was already off by the zone difference. Not fixed; no issue filed that I know of.
- **Accepted: an extra `eventAllow` call when a drag moves from the more-popover onto its own day's
  cell** (Sol, on `09b0102dc`). They're different targets now, so a different hit, and the drag
  re-validates the same dates. `eventDrop` still doesn't fire for it (the "back where it started"
  check compares dates). `eventAllow` is already called on every hit change.
- **Noted: step 2 grew the web-component bundle by 867 B gzip, from module order alone.** Its minified
  size shrank (−240 B), but Rollup moved `classNames`, `Emitter` and the settle helpers about 2,400
  lines later (after the Temporal polyfill), which compresses worse. `fullcalendar` and
  `fullcalendar-scheduler` aren't affected. Not chased: that bundle also carries all 81 locales (fixed
  on `main`), and its module order shifts with unrelated changes.
- **Flaky under load, not from this work:** premium's "moves an event onto a resource of the other
  calendar" timed out once (step 2, React; passed 3 reruns). Standard's touch spec "doesn't drag when
  the press is shorter than longPressDelay" failed in step 2 (React) and step 3 (Preact); it's the
  known flake in `follow-ups.md` (real time against a 1 s delay, also on `main`), and passed every
  rerun alone (10 times; it failed again in React after `7cf368c52`'s review fixes, then passed 5
  reruns). Premium's "goes to the day view when a day navLink is clicked" (timeline)
  timed out once (React, after `b69b49eb7`'s review fixes; passed 4 reruns). The React package's
  `tests/lifecycle.tsx` ("clears its long timers on unmount", and #8112's) failed once, expecting 2
  long timers and seeing 1: it counts timers of 1000 ms or more, and the now-indicator's waits for
  the next minute, which is less than that in a minute's last second. A clock-dependent flake in
  the test; it passed 2 reruns.
- **Behavior change (step 3), a fix: the selected event comes from the calendar, not each target.**
  The more-popover and a timeline without resources never passed it, so touch resizing there was
  always cancelled, and touch dragging an already selected event still waited for the long press.
  New spec: touch resizing in `timelineDay`. Also, any event drag or resize being rendered in the
  calendar now blocks pressing another event (before, each target checked only its own, and TimeGrid's
  timed columns, the popover and the timelines checked none).
- **Fixed, pre-existing: a drag whose revert can't animate never ended** (from Sol, on `b69b49eb7`).
  The revert waits for `transitionend`, which never comes when CSS suppresses transitions, as the
  common reduced-motion reset `* { transition: none !important }` does. The mirror stayed, the
  dragged event stayed hidden, and the drag state was never cleared (which step 3 made block every
  event in the calendar). The mirror now finishes a second after the revert should have ended.
- **Behavior change, a fix: `eventMouseLeave` pairs with `eventMouseEnter`** (from Sol, on
  `b69b49eb7`). During a drag or resize, both were suppressed, separately: an event entered before
  the drag reported no leave (a tooltip shown on enter stuck), and one entered during it reported a
  leave without an enter. Now only the enter is suppressed, and the leave follows whichever enter was
  reported. The spec "fires no eventMouseEnter/eventMouseLeave while dragging over other events" now
  expects the grabbed event's leave.
- **Fixed, pre-existing: after a touch press that an interaction cancelled, that interaction ignored
  the mouse for good.** `PointerDragging.isTouchDragging` was only reset on a touch end that wasn't
  cancelled. On a hybrid device, a tap on an event left selecting in that grid dead to the mouse.
  Step 4, with a spec. A cancelled mouse press also kept its document listeners until mouseup.
- **Step 4: geometry is read on every move, not cached at the press.** `OffsetTracker` and the
  scroll caches' listening mode are gone. That ends a leak (every cancelled press left scroll
  listeners for each target, which steps 2 and 3 multiplied: Sol, on both) and reads the grid as it
  is if it changes under a drag. #6761's scenario (navigating mid-drag to a month with taller rows)
  got a spec, but it passes before step 4 too, so step 4 isn't credited with it. The resource timeline's `prepareHits` hack (it clears the
  queued vertical scroll) now runs when a drag starts, as its comment says, not on every press, so a
  press on the more-popover's close button no longer clears it (Sol, on `aeaf3c6fe`).
- **Open, for the owner: what destroying an interaction mid-drag should do.** Destroying the calendar
  (or anything that unregisters the drag's target, like `<Activity>` hiding it) runs
  `FeaturefulElementDragging.destroy()`, which simulates a pointer-up: a held drag over a valid spot
  commits, and the drag ends asynchronously, after `destroy()`, firing `eventDragStop` (with a
  detached element) and possibly dropping into another calendar. This is released behavior, whenever
  the revert animates; `d545ede5b`'s fallback only extends it to reverts CSS can't animate. Two
  attempts went back out (`3e44f0c7f`, `8cdc0525b`, reverted in `2550dfcd6`; Sol, on each): cancelling
  the revert left the drag state (the event hidden on a re-render) and the not-allowed cursor;
  finishing it inside `destroy()` ran app callbacks and dispatches mid-teardown (a held drop
  committed before release, `flushSync` from a React layout cleanup, re-entrancy). A proper fix
  decides whether teardown cancels a drag (revert, no drop, no callbacks, cursor and state reset
  directly) and does that in the interactions, not the mirror.
- **Open, pre-existing: a third-party drag into a calendar inside a shadow root can drop on a day
  its outer scroller has clipped** (Sol, on `7cf368c52`). `getClippingParents` stops at the shadow
  root, and `ThirdPartyDraggable` skips the browser's hit test (`disablePointCheck`). Step 4 only
  exposes it when an outer scroll moves the day out of view mid-drag.
- **Open, pre-existing: removing a hovered event never reports `eventMouseLeave`** (Sol, on
  `d545ede5b`). `EventHovering.handleEventElRemove` exists for it but nothing calls it.

- **Open, pre-existing (on `main` too), not the hit system: multiMonth crashes when a month lies
  entirely outside `validRange` and there's an event or a selection.** That month's date profile
  has `activeRange: null` (`MultiMonthView.tsx`), and slicing events (`sliceEventStore`) or the
  selection (`intersectDateSpan`) intersects with it: `TypeError: Cannot read properties of null
  (reading 'start')`. Repro: `multiMonthYear`, `initialDate: '2023-04-01'`,
  `validRange: { start: '2023-04-01', end: '2023-09-01' }`, one event in April. Not fixed.
- **Not reproduced: Sol's "dragging into a fully disabled month throws in HitDragging"** (on
  `aeaf3c6fe`). That month's cells give no hits, so `HitDragging` never sees its `null` range; the
  crash Sol predicted is the render crash above.

- **Paused before step 6 (interactions per calendar), for the owner.** After steps 2 to 4, an
  interaction uses its target for three things only: its element, as the root it listens on; its
  `context`, the same for every target in the calendar; and `useEventCenter` (`EventDragging`).
  Per calendar, `PointerDragging`, `EventClicking` and `EventHovering` would each listen on several
  roots (added and removed as targets register), the drag's auto-scroll root would be the pressed
  one, and an interaction would learn its target at the press. What it buys: 6 instances instead of
  72 in `multiMonthYear` (each with its own mirror and auto-scroller), a drag that survives its
  target unmounting, and options read at the press (`dragScroll`, `selectMinDistance`; doable without
  it). What it costs: multi-root listening, where today each instance has one root, so likely no
  size saving, and readability is arguable. The `ListView` hack it was to remove went in step 3.

## Steps

| Step | Commit | Standard | Scheduler | Sol review |
|---|---|---|---|---|
| 0: `it.fails` specs for #8126, #4740, #6405, #7776 | `56ea32e9d` | – | – | two specs could pass for the wrong reason; fixed in `59f5f74f8` |
| 1: a hit's identity includes its target (#8126, #4740) | `09b0102dc` | −5 | 0 | the two notes above |
| 2: selecting and resizing query the whole calendar (#7183); `useHitComboRule` | `aeaf3c6fe` | +24 | −16 | a resize begun in the more-popover could leave it (fixed in `6c09e6710`); the rest above |
| 3: targets carry geometry only; calendar state from the context; `hitTargetToStore` gone | `b69b49eb7` | −73 | −3 | two older bugs it widened (above), fixed in `d545ede5b` (+4) |
| 4: live geometry; `layer` on the target; hits built whole; `PointerDragging` cancels cleanly | `7cf368c52` | −236 | −12 | a row lookup past a grown row could throw; a throwing `pointerup` callback left mouse listeners; layer check before reading rects: fixed in `36ddaa284` (+13, −2). Shadow-root clipping, and destroy mid-drag: above |
| 5: a date click only if the pointer never left the first hit (#6405) | `23947d120` | +43 | 0 | too broad: a wobble across a slot edge, or a scroll under a still pointer, lost the click. Narrowed to a dragged selection in `fbc4f7d6b` (+39), which still guessed (Sol): `DateSelecting` now says when its selection leaves the first hit, in `6fd2a28d0` (+10). Its review: only a mouse press held while a finger drags a selection elsewhere in the calendar loses its click (the signal carries no gesture); left as is |
