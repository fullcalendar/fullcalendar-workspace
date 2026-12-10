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

## Timeline grid plan (`timeline-grid-plan.md`, as narrowed after Neon's review)

| Step | Commit | Scheduler | Checks | Sol review |
|---|---|---|---|---|
| 1. A resource lane's setup and content, once | `a93f0bb9a` | −129 | dom-snapshot identical (both runtimes), suites | lane callbacks' order changed (fixed below) |
| Fix: lane callbacks keep their order | `b68fd2315` | +87 | snapshot identical; new order spec | see decisions |
| 2. One row walk for screen and print | `d2ceaa63c` | −174 | snapshot identical, suites | see decisions |
| 3. `getResourceFieldValue`; print's `HeaderCells` once | `fc57b32ba` | +1 (min −102) | snapshot identical, suites | nothing significant |

Decisions from the reviews:

- **Not fixed: in React Strict Mode (development only), the screen lane's class callbacks interleave
  differently** (`top, bottom, lane, top, bottom, lane` instead of `top, bottom, top, bottom, lane,
  lane`), because the lane's render hooks now run in `ResourceLane` instead of a child component.
  Production order and all counts are unchanged, and these callbacks only return class names. Restoring
  it would bring back the per-row component step 1 removed. (Sol, P2, on `b68fd2315`.)
- **Not fixed: print would span a column group's cell across a row group nested inside it.** The
  resource hierarchy builder can't produce a row group inside a column group from calendar options
  (the old print walk said so too). (Sol, P3, on `d2ceaa63c`.)
- **Done:** the order spec asserts the whole sequence entering and leaving print. (Sol, P3.)
