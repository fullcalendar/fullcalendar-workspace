# Grid-layout plan: unattended run log (2026-12-10)

The remaining steps of `grid-layout-pattern-plan.md`, run without the owner. Decisions and open
questions first; then what each step did.

## For your review

- **Behavior: an unscrolled timeline re-projects `scrollTime` when the slot width changes** (Timeline
  and ResourceTimeline, from `1b6804590` and `9d5547c5b`). Before, the first pixel position stuck.
  Same as TimeGrid.
- **Behavior: `scrollToTime()` during print updates the saved target** (applied after print), in both
  timelines. Before, the screen layout was unmounted and the call was dropped. Same as TimeGrid.
- **Open, pre-existing: a resource (vertical) scroll still in progress when print starts is lost**
  (Sol, on `9d5547c5b`). The anchor is cleared at scroll start and rebuilt at scroll end, which never
  comes. Fix: capture the anchor from the body's position at teardown. Not done.

- **Decided, not fixed: a view outside the package that renders `TimeGridLayout` with now-indicator segs
  while printing now shows the indicator** (Sol, Low, on `06d6f1079`). Only reachable through the
  protected API, which is internal between our packages; both built-in TimeGrid views pass empty segs
  while printing. The guard in `TimeGridLayout` measured +19 B (standard), so it was dropped.

## Steps

| Step | Commit | Standard | Scheduler | Sol review |
|---|---|---|---|---|
| Timelines' base props; `timeClientWidth` once, in the view | `dff128207` | 0 | −18 | P2: the layout's own `timeClientWidth` is needed (below) |
| Fix: the layout's own `timeClientWidth` back | `0e9c5c8a5` | 0 | +12 | nothing significant |
| TimeGrid's columns take `isStack`, not `forPrint` (step 5) | `06d6f1079` | +2 (min −49) | 0 | Low, not fixed (below) |
| DayGrid's layouts share `DayGridContentProps` / `DayGridScreenLayoutProps` (step 6) | `c12775673` | 0 | 0 | nothing significant |

### Sol on `dff128207`: the layout's own `timeClientWidth` isn't redundant

A new screen layout (after print) renders on its first time-width measurement only through its own
state; the view's copy dedupes against the pre-print width, so the new layout's virtualizers could
keep blank slot headers and slats until an unrelated render, and `endScrollbarWidth` would use the old
layout's width. Restored, with a comment saying why. The plan's "measure `timeClientWidth` once, in the
shell" was wrong for this reason: the view's copy and the layout's serve different purposes (the view
sizes the slots and caps the scroll; the layout triggers its own first render).
