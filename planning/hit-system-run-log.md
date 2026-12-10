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
  rerun alone (10 times).
- **Behavior change (step 3), a fix: the selected event comes from the calendar, not each target.**
  The more-popover and a timeline without resources never passed it, so touch resizing there was
  always cancelled, and touch dragging an already selected event still waited for the long press.
  New spec: touch resizing in `timelineDay`. Also, any event drag or resize being rendered in the
  calendar now blocks pressing another event (before, each target checked only its own, and TimeGrid's
  timed columns, the popover and the timelines checked none).

## Steps

| Step | Commit | Standard | Scheduler | Sol review |
|---|---|---|---|---|
| 0: `it.fails` specs for #8126, #4740, #6405, #7776 | `56ea32e9d` | – | – | two specs could pass for the wrong reason; fixed in `59f5f74f8` |
| 1: a hit's identity includes its target (#8126, #4740) | `09b0102dc` | −5 | 0 | the two notes above |
| 2: selecting and resizing query the whole calendar (#7183); `useHitComboRule` | `aeaf3c6fe` | +24 | −16 | pending |
| 3: targets carry geometry only; calendar state from the context; `hitTargetToStore` gone | `b69b49eb7` | −73 | −3 | pending |
