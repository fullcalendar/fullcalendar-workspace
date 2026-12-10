# Grid-layout plan: unattended run log (2026-12-10)

The remaining steps of `grid-layout-pattern-plan.md`, run without the owner. Decisions and open
questions first; then what each step did.

## For your review

- **Decided (owner): keep both timeline behavior changes.** An unscrolled timeline re-projects
  `scrollTime` when the slot width changes (what the owner wanted originally); `scrollToTime()` during
  print updates the saved target, applied after print (print mode only lasts while the print dialog is
  up, so it hardly matters, and the code is cleaner).
- **Open, pre-existing: a resource (vertical) scroll still in progress when print starts is lost**
  (Sol, on `9d5547c5b`). The anchor is cleared at scroll start and rebuilt at scroll end, which never
  comes. Fix: capture the anchor from the body's position at teardown. Not done.

- **Decided, not fixed: a view outside the package that renders `TimeGridLayout` with now-indicator segs
  while printing now shows the indicator** (Sol, Low, on `06d6f1079`). Only reachable through the
  protected API, which is internal between our packages; both built-in TimeGrid views pass empty segs
  while printing. The guard in `TimeGridLayout` measured +19 B (standard), so it was dropped.
- **Decided (owner): step 7 is option 2,** only the pure arithmetic out of
  `ResourceTimelineLayoutNormal` (`computePaneFill`, `a3e3bbb83`, +26 B scheduler). Splitting the layout
  further is left to `timeline-grid-plan.md`, where the view defines the grid and the layouts become
  frames.

## Steps

| Step | Commit | Standard | Scheduler | Sol review |
|---|---|---|---|---|
| Timelines' base props; `timeClientWidth` once, in the view | `dff128207` | 0 | −18 | P2: the layout's own `timeClientWidth` is needed (below) |
| Fix: the layout's own `timeClientWidth` back | `0e9c5c8a5` | 0 | +12 | nothing significant |
| TimeGrid's columns take `isStack`, not `forPrint` (step 5) | `06d6f1079` | +2 (min −49) | 0 | Low, not fixed (below) |
| DayGrid's layouts share `DayGridContentProps` / `DayGridScreenLayoutProps` (step 6) | `c12775673` | 0 | 0 | nothing significant |
| ResourceTimeline's pane fill as a pure, tested function (step 7, option 2) | `a3e3bbb83` | 0 | +26 | no regression; stronger tests (follow-up) |

### Sol on `dff128207`: the layout's own `timeClientWidth` isn't redundant

A new screen layout (after print) renders on its first time-width measurement only through its own
state; the view's copy dedupes against the pre-print width, so the new layout's virtualizers could
keep blank slot headers and slats until an unrelated render, and `endScrollbarWidth` would use the old
layout's width. Restored, with a comment saying why. The plan's "measure `timeClientWidth` once, in the
shell" was wrong for this reason: the view's copy and the layout's serve different purposes (the view
sizes the slots and caps the scroll; the layout triggers its own first render).
