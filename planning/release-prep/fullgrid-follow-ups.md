# FullGrid follow-ups

[Review brief](../fullgrid/README.md) · [Walkthrough](../fullgrid/CONTEXT.md) · [Decision record](../fullgrid/decisions.html#review)

The launch design is settled. These are remaining activities and deliberate deferrals. An unchecked release item means verification or communication is still due. Later topics are outside the current implementation plan.

## Handoff before merging to main

The reviewed integration is `0e9d36fc7`. It combines the [four simplicity passes](../simplicity-pass.md)
through `912569a11` with the [calendar-system changes](../calendar-systems-run-log.md)
through `64f8f4f41`. The simplicity measurements predate that merge. Compare against a fresh
build of the intended main revision for release numbers.

- Review the full branch range against the latest main. It includes the earlier component and
  data architecture work as well as FullGrid and calendar systems. Keep the unreleased notes
  for all three areas together when preparing the release.
- The merge passed both bundle checks and targeted tests on React and Preact. Opus verified
  the combined Standard, Scheduler and calendar-system browser scripts and found no merge
  blockers. Consider keeping that temporary browser check as a permanent integration test.
- Include a non-Gregorian example in the manual print checks below. Try a Hebrew leap year
  with Adar II in Resource Timeline and MultiMonth. The merge review checked the on-screen
  result only. Verify printed labels, alignment and scroll restoration.
- The [demo notes](../calendar-systems-run-log.md) leave one presentation question open.
  Should Default (v7) and explicit Gregorian remain separate choices? Compare Persian labels
  and month boundaries before deciding. This is independent of the [v8 proposal](../calendar-systems-v8-breaking-changes.md).

## Before release

### Product decisions and communication

See the [printing notes](../fullgrid/PRINT.md), [unreleased changelog](../../standard/CHANGELOG.md), [measurements](../fullgrid/integrated-sizes.json) and [verification log](../fullgrid/DECISION-LOG.md).

- [x] **P3 · Omit vertical slot rules in printed Resource Timeline.** Keep background events and business hours in that view.
- [x] **P3 and P5 · Record the two visual differences** in the appropriate changelogs and print documentation.
  - Printed Resource Timeline views no longer show vertical lines between time slots below the header. These lines still appear on screen.
  - Printed TimeGrid and Resource TimeGrid views in grid mode retain hour marks on the time axis. Horizontal hour lines no longer extend across the days. Screen views are unchanged.
- [x] **P2 and P5 · Explain pagination.** Group labels may appear only on the first page of a group. Document that Firefox defaults to stacked TimeGrid events. Forcing `eventPrintLayout: 'grid'` can hide bookings that begin on later pages. Advise developers choosing that override to verify a one-page layout with their intended print settings. There is no page-count detection or automatic retry.
- [x] **C2, H3 and F1 · Review theme migration notes.** Previously suppressed inner margins can now affect spacing, especially group lanes and content above or below bookings. This change is accepted for this refactor. Verify native expander button styling and selectors targeting the old cell wrapper. If fork owners need edits, name the affected themes, hooks and replacements in the forked-theme changelog guidance. The five prebuilt themes inspected earlier had no suppressed margins on the affected hooks.
- [x] **F2 and F3 · Describe actual keyboard support.** Explain that native Tab reaches mounted controls and that virtualization can leave actions outside the tab order until scrolled into view. Avoid announcing a general roving tabindex API or promising the exact prototype key bindings.
- [x] **B2 · Review the shipping numbers.** Record separate DayGrid and TimeGrid deltas against the chosen upstream base, the skeleton CSS change and the import combinations measured. If either exceeds +20,000 gzip bytes, review the tradeoff before rollout. The earlier deletion experiment did not satisfy the gate.

### Verification that needs a person

- [ ] **F1–F3 and H3 · Keyboard and screen readers.** With roving off, check ordinary Tab order, announced expansion state, potential repetition of the button name in row headers, activation exactly once, recovery after collapse, and access to mounted events and more-links before and after manual scrolling. Check visible focus with sticky headers, oversized lanes, merged cells, forced colors and each prebuilt theme. Record browser, assistive technology and observations. Browser automation alone cannot establish announcement quality.
- [ ] **P1–P5 and B1 · Actual print workflows.** Compare browser Print and `window.print()` with and without Adaptive, including Scheduler global. Include Safari’s print dialog, Firefox’s default and override, and Chromium. Inspect a long group, a 100-level room, a cropped timeline, mixed column widths, all-day content and page-two alignment. Verify that printing from a measured view restores the previous scroll position and focus. For an unusually early print, only check that no JavaScript error occurs. Visual accuracy can wait for screen geometry.
- [ ] **M1, C1 and A1 · Real scrolling and resizing.** Check touch and trackpad movement, classic and overlay scrollbars, resizing in RTL, synchronized panes and visible focus on mounted controls. Look at the first visible frame as well as the final layout. Record the frequency and size of corrective shifts without assuming a one-pass guarantee.

## After the refactor

| Topic | Revisit when | Scope held back |
| --- | --- | --- |
| RTL page autoscroll | Before closing [#4837](https://github.com/fullcalendar/fullcalendar/issues/4837) | Scrollable calendar panes now handle RTL offsets. When the entire page overflows horizontally, the window still uses raw negative scroll offsets. Cover both directions and document-relative pointer coordinates together. |
| F3 · Keyboard navigation across virtual windows | Before releasing managed navigation | Decide how to reach unmounted rows, bookings and more-links in both directions, including focus recovery when scrolling. Evaluate navigation cost without assuming the reference branch’s `reportItems` API. |
| F2, F3 · Public keyboard policy | Nested and ordinary views have reliable keyboard and assistive-technology results | Per-view option name and defaults, explicit overrides for nested rows, general navigation inside cells, focus ownership for editors and `info.isFocused`. Keep `eventInteractive` independent. |
| A1 · Timeline width options | Next breaking release | The [existing v8 ticket](/Users/adam/Code/fullcalendar-architecture/planning/features/timeline-slot-width.md) covers clamping natural widths with `slotMinWidth` and `slotMaxWidth`, a fixed `slotWidth`, and unused space after a cap. Preserve v7 behavior now. |
| M1 · Reactive state | FullCalendar undertakes its broader state migration | Consider computed signals. Keep the calculation pure and compatible with React and Preact memoization today. |
| B3 · Svelte and standalone distribution | Work on another host resumes or a second product needs an independent install | Svelte parity, public package boundaries, standalone styling, versioning and external support. No separate publication for this release. |
| H1 and H2 · Richer hierarchy inputs | A concrete view or measured data workload requires it | Mixed group layouts per level, streaming or sparse rows, remote data adapters, incremental indexing and extreme dimensions. Callers can update the hierarchy they own. Keep rolling estimates internal. |
| A2 and P4 · More general rendering options | A real view needs them | A second vertical time axis, general-purpose nonuniform time slots, and a print flag on ordinary cells or headers. Independent header levels and `lane.print` cover the agreed cases. |

## Retired approaches

Do not schedule the old `bare` switch, `mergeBy`, two parallel print renderers, image-generated slot borders, the `-5%` overshoot or a separate lightweight DayGrid implementation as future work. Keep older experiments as evidence. Reconsider a choice if a concrete requirement or regression invalidates the agreed design.
