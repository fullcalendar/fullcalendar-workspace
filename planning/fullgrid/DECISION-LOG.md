# FullGrid implementation decisions

This log records choices the reviewed plan leaves open, review disagreements and checks that still need a person. The numbered decisions in the [plan](README.md) remain the design contract.

## Step 1 · Reproducibility

Use package builds and the locked esbuild version for the control and all subsequent size checks. A clean watch alone could not resolve the initial declarations. The read-only reference has prebuilt output of uncertain provenance, so its screenshots are diagnostic only. See the [baseline](BASELINE.md).

## Step 2 · Grid host and scrolling

- **B3.** Fable 5.2 (high) recommended selective extraction. The reference couples print, hierarchy, managed navigation and two observers. Reuse upstream's one resize observer, afterSize commit queue and settle tracking. Move the scrolling machinery into FullGrid, leaving logical time and resource requests in the calendar. Keep virtual and synchronized scroll code out of the vertical ESM entry. The script-tag bridge currently exposes the two-axis namespace from the standard global. Revisit its cost and package licensing before release, especially for code moved from Scheduler.
- **Estimate freeze.** Freezing at zero during the initial horizontal scroll failed two React fast-scroll tests. The first measured height remained unavailable. Keep the upstream pinned-top exception. There is no content above zero to move. Both tests passed on rerun.
- **B2 checkpoint.** Run `node planning/fullgrid/check-size.mjs` after package builds. VerticalGrid alone measured 10,652 gzip bytes including dependencies. Calendar measured 53,099 alone and 53,343 with VerticalGrid. The vertical graph included the shared scroller and no syncer, virtualizer, grid navigation, tree or print implementation. Before migrating standard views, DayGrid measured 74,829 and TimeGrid 82,501.
- **Checks.** Standard view probes, scrolling, sticky sizing and Activity passed 49 Preact (6 skipped) and 55 React. Scheduler virtualization, print restoration, resource rows, horizontal scrolling and global builds passed 89 per runtime. The development watcher reported unrelated Angular and Vue missing build outputs. Used production package builds for both runtimes.

### Opus review of step 1

Opus independently reproduced the hook counts and seven original PNGs. Two clean paths gave DayGrid 75,078 and 75,073, TimeGrid 82,747 and 82,742. The original local 74,982 and 82,610 were lower than path hashing alone explains. Adopt the first clean export of 88d016595 as the control, preserve raw sizes, reject watch builds and avoid exact equality on gzip. The step 2 deltas against this control are −249 and −246, or −153 and −109 against the initial checkout. Treat these small changes as inconclusive. The reference is +27,656 and +26,888 and exceeds both gates. Expanded the Timeline controls to include visible events, independent tiers and the indicator. Retained the default license notice. The bottom-left strip is unsuitable for visual assertions.

### Opus review of step 2

The wrapper risk was real. Vue and Web Component Scheduler needed explicit two-axis remaps, and Web Component lacked the protected module exports its Scheduler already referenced. Built both wrappers and verified that their Scheduler output imports the host entry and contains no new ResizeObserver. Pane changes now preserve a scrolling master or finish its scroll on removal. Both unit cases pass. The graph check inspects hashed chunks and rejected a deliberate syncer import. Bounded grids retain their vertical scrollbar. Drag autoscroll now skips header mirrors, the TimeGrid axis and footer rails. The timed and all-day bodies remain eligible.

### Review follow-up

Both reviewers agreed on the approach after a second round. Corrected three ignored option names, asserted the month and week tiers, regenerated the affected control and recorded upstream transition counts before comparing changes. If a detached scroll master has already lost its position, read from the surviving synchronized pane on scroll end. The unit test now simulates a detached element.

## Step 3 · Geometry and measurement

- Reuse the real mounted border in the host measurement batch. This handles theme classes and final edge suppression without mounting a probe or firing duplicate lifecycle hooks. A row may draw the label separator on its wrapper. Each pane contributes its own complete height.
- Keep placement caches only for mounted rows. Retain settled heights independently across virtual unmounts. Compute placement against the horizontal clip and samples once per input change and share the result with paint.
- Axis and sync unit checks passed 8/8. Scheduler checks passed 251 with one skipped under Preact and 252 under React. The initial margin fixture inherited Classic's label margins and lane padding. Isolated those styles before testing the independent 4px borders and shrinkage.
- Compared the seven transitions with 88d016595. Placement and hook counts matched for every action. The measured tall row returned at y=83, height 151 in every sampled mounted frame. First more-link measurement moved the lane from 59 to 82px in both builds. Browser layouts varied, including 4 to 2 for adding a limit and 1 to 2 for scrolling away in this sample. No speed claim from one run.

## Step 4 · Tree and focus

- A separate tree entry projects ordered roots once. Prefix resource and group keys internally. Omit the second tuple element for a missing value, preserving explicit null. Expansion, retained heights, virtual windows and scroll requests use the same namespace. Native spans use the visible range after the print limit.
- The default table exposes disclosure buttons named with the caller's resource title or group value. The native expanded state supplies the localized action semantics. Reserve managed navigation for the internal flag. It only visits mounted targets. No extra placement pass or interception of Tab.
- Chromium gave a passive header its own Tab stop. Exclude passive mirrors from sequential focus. A React Activity replay caused one extra tableClass call. Retaining the measurements of the always-present top and bottom boxes across temporary detaches removed it.
- Scheduler targeted checks passed 197 with 13 skipped under Preact and 210 under React. Standard keyboard checks passed 33 per runtime. Confirmed native pointer, Enter, Space, Tab, virtual remount and managed entry and escape. Screen reader announcement quality still needs human testing.

## Step 5 · Day views and Timeline

- DayGrid's one screen renderer selects VerticalGrid or the ScrollGrid plugin's Grid. MultiMonth continues to use the same DayGrid rows and header cells. Keep the upstream resource-day tier builder, which already gives each group an explicit span and emits inert placeholder data. TimeGrid shares the timed body and syncs the separate all-day and header scrollports. List remains independent.
- The first DayGrid integration measured 74,831 gzip bytes. After sharing the cell and header elements and adding the timed axis, DayGrid measured 75,126 (+48) and TimeGrid 83,058 (+311).
- Standard checks passed 374 with 13 skipped under Preact and 387 under React. Scheduler checks passed 289 with 12 skipped under Preact and 301 under React. The extra real drag test passed in both runtimes, rerunning React in isolation after a Vite dependency optimization stalled during the concurrent snapshot run.
- Replayed all 43 hook scenarios under both runtimes. No content or lifecycle count increased. Only Resource Timeline class hooks changed. Initial layout took one fewer outer pass. Adding an event took one extra outer pass and one extra lane class evaluation, and navigating took two extra lane class evaluations. These reflect the lane sample updates now participating in the parent solver. Keep the tradeoff visible when revisiting measurement cost.
- The hierarchy comparison includes ordered numeric and text equivalents. Preserve upstream comparator semantics there, and keep namespaces internal to expansion and geometry keys. Further review fixes follow separately.

### Opus review of step 4

Agreed on theme ownership. Unlayered skeleton rules defeated Tailwind utilities even at zero specificity. Use the existing button-reset in stock CSS, Bootstrap 5, MUI and simple fork templates, and allow Tailwind Preflight to handle Tailwind forks. Keep the probe inert through its ref for compatibility with older React. Check for a repeated accessible name with a screen reader.

Find structural group matches across all siblings before insertion. Preserve the upstream test for ordered 1 and '1' sharing the first member's identity. Distinguish missing, null, zero and empty string. Clamp trailing header rows without dropping a bookable parent. Use namespaced print keys. Corrected managed popover tab order, passive body stops, spanning-cell movement and return to a surviving lane after deleting a booking. Navigation to unmounted items remains deferred.

Fresh checks passed 100 with one skipped in Preact and 101 in React, including the drag check. Template generation and 197 targeted theme tests passed. Recheck the render fingerprint with final skeleton CSS.

### Opus review of step 3

The review reproduced lane offsets up to 48px after a tier count change. Index header measurements by level, matching the retained component keys. A zero-slot profile can settle without a width. Release the old height once the remaining content is measured. The reviewer reproduced both regressions on clean exports in both runtimes.

Observe the content box of fixed-height lanes with the shared observer. A late stylesheet can change a separator without changing the border box. Keep the outer ref available even to consumers that forward it and treat an explicit div like the default. Delete stale placement samples on detach without scheduling another parent layout for the disappearing item. The reviewer saw an additional layout pass on some jumps even after dropping null invalidations. Track this separately from hook counts.

Targeted checks passed 26 per runtime including changing 1→2→3→2→1 tiers, emptying a packed range, late CSS, virtualization, keyboard and pannable restoration. The nine standard print checks also passed in each runtime.

### Opus review of step 5

Use the same outer lane restriction for enabled and disabled days. Move application spacing to dayLaneInnerClass. The alternative of permitting margins on the outer lane can move column edges. Fix late panes in the shared syncer, including the pre-existing case where turning on headers or the sticky rail jumps to a different date. Use only the synced axis of a surviving pane. Apply the gutter threshold before asking for filler classes. Step 4 recheck agreed on the hierarchy and theme fixes. Clear stale managed focus references and let an application-supplied focus class control the outline.

Real wheel tests in LTR and RTL, classic and overlay configurations passed 28 per runtime. The standard run passed 22 per runtime including single and multiple columns in MultiMonth, filler counts, lane alignment and exactly one scroll end. The first version of the alignment assertion missed disabled headers because they skip the public class hook. It now measures all siblings.

### Review convergence and measurement cost

The step 3 reviewer signed off after comparing live edits against fresh calendars in 12 sequences of 14 edits per runtime. Null sample cleanup did not leave a stale gap. The step 5 reviewer verified the late panes and consistent margins and signed off. Follow-up changes keep the measuring hooks off ordinary day cells, include label border changes in content-box observation, and reset appearance on the inert expander copy. The first theme comparison found a stock button appearance on that span in all five Angular Tailwind cases. Reproduced in Vanilla and verified all five Tailwind comparisons there after the fix.

Run `node planning/fullgrid/bench.mjs /path/to/built-aa9e57d3a` against an isolated production build. Chromium task time in ms, median of nine alternating samples per build after warmup, one event, six mouse movements during a real drag. Each test had a second booking element during the drag. The candidate measured 79.8 mount and 45.1 drag for MultiMonth versus 77.6 and 40.3 at step 4. With 60 resources, Resource TimeGrid measured 20.7 and 7.9 versus 25.7 and 6.6, Resource Timeline 24.7 and 8.9 versus 23.4 and 11.2. These are samples during other verification, not a performance guarantee. An earlier run with measuring hooks in every cell gave MultiMonth 82.6 and 41.4 versus 78.2 and 44.9. Keep the simpler unmeasured path for day cells. Further investigate the extra layout on some jumps before rolling computed lanes into more views.

## Step 6 · Adaptive and distribution

- Register the native table and timed lanes per calendar through Adaptive. Without a renderer keep the screen layout, even for a private print request. The test plugin explicitly opts in. The Scheduler global registers Adaptive synchronously. Preserve the mounted all-day row and match focus by occurrence, resource, date and local position when other elements remount.
- Use one crop origin and slot scale for Resource Timeline headers, booking bands and fills. The lane print flag selects the calendar's shared print bands. Keep the screen slot rules and remove the printed Resource Timeline rules and overshoot. A fixed-height root originally clipped a 100-booking room to 39 visible labels in a Chromium PDF, despite all 100 having nonzero DOM height. Let the print root grow naturally. A fresh global build with Classic produced all 100 once, with the time header on each of three pages. Both timed views printed the evening booking at the 9pm mark on page two. See [printing notes](./PRINT.md).
- Printing replaces the pannable TimeGrid body. The new horizontal test reproduced a return at x=0 instead of x=300 in both runtimes. Keep the horizontal target independent of scrollTime and restore all panes when the body returns.
- Initial step 6 run passed 88 standard and 132 Scheduler checks per runtime. Includes changes to tiers while printing, native cells, early print, stacked and positioned layouts, group span truncation, background hooks, real LTR and RTL clicks with classic and overlay scrollbars, first-column spans, focus, scroll and sticky rails. All eight ordinary and two gutter screenshots and the screen hook sample matched the upstream control byte for byte.
- [Production imports](./integrated-sizes.json) measured DayGrid 75,564 (+486) and TimeGrid 83,648 (+901) gzip bytes. Both clear the provisional +20,000 per-view gate. Skeleton CSS measured 9,445 (+216) bytes and 2,571 (+104) gzip. Run `node planning/fullgrid/check-size.mjs` to check both view budgets and 13 import combinations under each runtime. Check the emitted implementations for optional capabilities and one shared observer. Production builds included Vue and Web Component Scheduler.

### Integrated checks

Replayed 43 count scenarios again after Adaptive and the measured-cell split, 44 checks passed and 187 unrelated checks skipped per runtime. Both runtimes retained exactly the three Resource Timeline class-count differences described in step 5. No content or lifecycle count increased.

Both test package type checks pass. The standard probes now infer the pane type through the syncer and share a typed props object across both component signatures. Lint on the changed test files passed. On changed production files ESLint reported 485 standard and 4 Scheduler violations on untouched lines, zero on added or edited lines. Avoid reformatting the pre-existing theme sources as part of the grid migration.

### Opus review of step 6

- The reviewer reproduced empty and short day lanes in stacked print. Put the public lane on the native td in stack mode, including disabled days. Keep the timed axis label visually hidden. Preserve the normal positioned canvas in grid mode.
- Agreed to suppress timed background events and non-business shading in stacks. With no time scale the positioned fills could run well below the last booking and add a page. Retain all-day shading. The first regression assertion also counted two valid weekend fills in the all-day row. Scope the check to the timed row. The stacked Chromium PDF now fits one page with no visible timed label. Repeated checks confirmed the positioned and tall-room PDFs.
- Capture focus within the calendar's document or shadow root. Keep the first target on a duplicate beforeprint. Track synchronized horizontal scroll before the end notification, including non-wheel changes. Regression tests cover an immediate print at x=275 and repeated print in a shadow tree.
- Used a clean temporary production export to test corrections without rebuilding the packages in use by the fork matrix. Include the format, feed and recurrence packages in the baseline build and build Bootstrap 5 before type-checking the standard tests. Without those packages Vite could not collect browser tests and TypeScript could not resolve Bootstrap 5. With dependencies built, type checks passed. The expanded run passed 134 standard and 136 Scheduler tests under each runtime, including unequal group borders, merged columns and the new print cases.
- The revised [size report](./integrated-sizes.json) measured DayGrid 75,565 (+487), TimeGrid 83,788 (+1,041), and skeleton CSS 9,445 bytes or 2,566 gzipped (+99). The temporary path changes minified CSS class names slightly. As in the control, allow small gzip differences between checkouts. Both per-view budgets still pass.

### Final reviewer agreement

The phase 6 reviewer signed off at 362e12dc8 after checking Chromium, Firefox and WebKit in both directions with and without dayMinWidth. Firefox used its real automatic default. Stack cells filled the row in all 12 cases, duplicate print restored focus and the pre-scroll-end horizontal position returned in both directions. In a separate Chromium PDF the reviewer found every booking of a 60-booking stack on three pages. The automated single-page stacked PDF also passed with Breezy and the Indigo palette.

The full theme check found a Vue integration assertion that counted six button icons instead of four. The two extra controls were the expected group disclosures. Assert four toolbar controls with icons and both disclosure icons separately. The focused forwarding checks passed six across Vanilla, Vue, React and Preact, with 602 unrelated checks skipped. Restarted the render pipeline against the reviewed runtime and revised tests.

### Final worktree verification

- The rebuilt packages passed 134 standard and 136 Scheduler targeted tests each on Preact and React, 540 executions in total. Both test packages and theme-fork passed type checking.
- In `standard/packages/theme-fork`, `pnpm test:render:verify` passed all 933 checks. Angular passed 83, MUI 140, Vue 144, React 181, Preact 142, Vanilla 141, palette 72 and Preact 10 another 30. The generated fingerprint passed `pnpm test:render:check`.
- All ten screen captures matched the control, including both gutter cases. All 43 hook scenarios matched step 5 on both runtimes. The only differences from upstream were the three Resource Timeline class counts already recorded. No content or lifecycle counts increased.
- The transition sample retained settled placement and hook counts, with zero drift on return. Limiting and unlimiting each took eight placement calculations, down from nine. Scrolling away took one extra layout in this sample.
- `node planning/fullgrid/check-size.mjs` passed in this checkout. DayGrid measured 75,570 gzip bytes (+492), TimeGrid 83,793 (+1,046) and skeleton CSS 9,445 bytes (+216) or 2,571 gzipped (+104). The five-byte gzip differences from the [clean export](./integrated-sizes.json) fall within the 32-byte control tolerance.

The remaining release work is the [manual checklist](../release-prep/fullgrid-follow-ups.md#verification-that-needs-a-person). On-page Firefox and WebKit coverage does not establish actual dialog pagination. The real screen-reader and physical input checks remain open.

### Product follow-up · printing and drag autoscroll

- Confirmed P3 and P5. Omit printed slot lines as planned. In 7.2, TimeGrid rendered background events even in stacks. The first implementation omitted only the timed fills in stacks to avoid spill. We briefly suppressed all TimeGrid print backgrounds. After checking DayGrid and both Timeline views, we agreed to preserve the 7.2 behavior wherever there is a matching date or time scale. Both TimeGrid variants retain background events and business-hour shading in the positioned layout and the all-day row. Only the stacked timed section omits them.
- Restore drag autoscroll on scrollable headers, axes and rails. Keep the keyboard exclusion. A real drag from the header to the body and back left the panes 3 pixels apart in Preact and 13 in React when only the scroller class was restored. Refresh cached offsets when changing targets and recognize drag writes as user scrolling even when the pointer went down in a different element.
- Both runtimes passed 53 standard and 19 Scheduler checks each. The four Chromium PDF checks passed, including page-two positioning and one-page stacked output. The local size check measured DayGrid +499 and TimeGrid +1,060 gzip bytes over the upstream control.

### Opus review of the product follow-up

The original print checks counted mounted backgrounds but missed invisible outlines. The standard and MUI theme CSS and Bootstrap 5 now set a border style in print. Chromium with background graphics off showed nonzero boxes and a solid 1px event-colored border in all 20 combinations of five stock themes and DayGrid, TimeGrid, Timeline and Resource Timeline. The PDF check now requires a visible outline in both positioned TimeGrid variants. The stacked timed section still omits fills.

Track mouse release on the owning window during a press so dropping over another pane cannot leave the body in a pressed state. Share RTL scroll conversion between the grid and the drag controller, which measures physical distance from the left edge. The tests cover crossing panes in both directions, resizing after release and all-day business-hour shading. Both runtimes passed 53 standard and 21 Scheduler tests each.

Opus signed off on all three fixes at 2482ea9cb. It verified that RTL drags no longer jump when starting mid-scroll at 1x and 1.5x pixel density, and that releasing outside the calendar preserves subsequent time requests. The separate [RTL page scrolling limitation](../release-prep/fullgrid-follow-ups.md#after-the-refactor) remains open. The 197 targeted theme checks passed. DayGrid and TimeGrid passed the size gate at +519 and +1,064 gzip bytes in this checkout.

After the print CSS changes, all 933 theme render comparisons passed, including the 30 Preact 10 cases. The generated fingerprint passed `pnpm test:render:check`.
