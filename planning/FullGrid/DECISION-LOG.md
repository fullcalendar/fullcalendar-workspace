# FullGrid implementation decisions

This log records choices the reviewed plan leaves open, review disagreements and checks that still need a person. The numbered decisions in the [plan](README.md) remain the design contract.

## Step 1 · Reproducibility

Use package builds and the locked esbuild version for the control and all subsequent size checks. A clean watch alone could not resolve the initial declarations. The read-only reference has prebuilt output of uncertain provenance, so its screenshots are diagnostic only. See the [baseline](BASELINE.md).

## Step 2 · Grid host and scrolling

- **B3.** Fable 5.2 (high) recommended selective extraction. The reference couples print, hierarchy, managed navigation and two observers. Reuse upstream's one resize observer, afterSize commit queue and settle tracking. Move the scrolling machinery into FullGrid, leaving logical time and resource requests in the calendar. Keep virtual and synchronized scroll code out of the vertical ESM entry. The script-tag bridge currently exposes the two-axis namespace from the standard global. Revisit its cost and package licensing before release, especially for code moved from Scheduler.
- **Estimate freeze.** Freezing at zero during the initial horizontal scroll failed two React fast-scroll tests. The first measured height remained unavailable. Keep the upstream pinned-top exception. There is no content above zero to move. Both tests passed on rerun.
- **B2 checkpoint.** Run `node planning/FullGrid/check-size.mjs` after package builds. VerticalGrid alone measured 10,652 gzip bytes including dependencies. Calendar measured 53,099 alone and 53,343 with VerticalGrid. The vertical graph included the shared scroller and no syncer, virtualizer, grid navigation, tree or print implementation. Before migrating standard views, DayGrid measured 74,829 and TimeGrid 82,501.
- **Checks.** Standard view probes, scrolling, sticky sizing and Activity passed 49 Preact (6 skipped) and 55 React. Scheduler virtualization, print restoration, resource rows, horizontal scrolling and global builds passed 89 per runtime. The development watcher reported unrelated Angular and Vue missing build outputs. Used production package builds for both runtimes.

### Opus review of step 1

Opus independently reproduced the hook counts and seven original PNGs. Two clean paths gave DayGrid 75,078 and 75,073, TimeGrid 82,747 and 82,742. The original local 74,982 and 82,610 were lower than path hashing alone explains. Adopt the first clean export of 88d016595 as the control, preserve raw sizes, reject watch builds and avoid exact equality on gzip. The step 2 day-view deltas are consequently −249 and −246. The reference is +27,656 and +26,888 and exceeds both gates. Expanded the Timeline controls to include visible events, independent tiers and the indicator. Retained the default license notice. The bottom-left strip is unsuitable for visual assertions.

### Opus review of step 2

The wrapper risk was real. Vue and Web Component Scheduler needed explicit two-axis remaps, and Web Component lacked the protected module exports its Scheduler already referenced. Built both wrappers and verified that their Scheduler output imports the host entry and contains no new ResizeObserver. Pane changes now preserve a scrolling master or finish its scroll on removal. Both unit cases pass. The graph check inspects hashed chunks and rejected a deliberate syncer import. Bounded grids retain their vertical scrollbar. Drag autoscroll now skips header mirrors, the TimeGrid axis and footer rails. The timed and all-day bodies remain eligible.
