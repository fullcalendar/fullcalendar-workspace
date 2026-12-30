# Standard and Premium simplicity pass

Reviewed after FullGrid at `340956068`. All four implementation passes are complete.
The audit covered both package trees, including code inherited from upstream.

Prefer code a maintainer can understand locally. Share a decision when two callers must stay
in sync. Keep repetition when sharing would require flags, indirect dispatch, broader dependencies
or harder-to-follow control flow. A change should be worthwhile even at zero gzip savings.
No intentional changes to public behavior, plugin contracts, themes or bundle boundaries.

Paths below are relative to `standard/packages/preact/src` and
`premium/packages/preact-scheduler/src` unless a package is named.

## Results

All sizes are bytes. Each row measures the same two production bundles after rebuilding
in the same checkout with Node 24.22.1 and esbuild 0.15.18. Test counts are targeted runs
for that pass. Some tests run in multiple passes.

| Revision | Standard min | Standard gzip | Premium min | Premium gzip | Preact passed | React passed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline `06785d63b` | 264,421 | 86,981 | 372,774 | 121,423 | — | — |
| 1 · `e5fbbdc83` | 264,131 | 86,884 | 372,484 | 121,359 | 89 | 89 |
| 2 · `b45461f62` | 263,908 | 86,850 | 372,193 | 121,299 | 134 | 134 |
| 3 · `d15c57aad` | 263,773 | 86,777 | 372,059 | 121,269 | 297 | 297 |
| 4 · `84510d12d` | 263,773 | 86,777 | 371,532 | 121,202 | 107 | 119 |
| Saved | 648 | 204 | 1,242 | 221 | | |

No test failures. The 12 React Activity cases in pass 4 skip on Preact. The resource header
hook fit the proposed signature. The exclusions recorded below stayed out of scope.
The FullGrid size checks passed. Neither DayGrid nor TimeGrid alone pulled in the syncer or
virtualizer in either runtime.

The final Opus 5.6 review found no production regressions. Follow-up tests cover filtered
resource columns after navigation in both day-table views and Timeline print navigation
with scroll resets disabled. The collapsed-range test now compares against the local
formatter without weekday justification. All 66 formatter unit tests passed, as did 57
browser tests on each runtime. Both test packages passed TypeScript checks. Remeasuring
after these test changes reproduced the pass 4 sizes.

To reproduce the combined entries, add `standard.join('+'), scheduler.join('+'),` to
`combinations` in a temporary copy of [measure.mjs](fullgrid/measure.mjs). Run
`node /path/to/copy.mjs /tmp/simplicity-sizes . --sizes-only` from the built workspace root.
Read the two corresponding keys in `raw` and `sizes` in the resulting `sizes.json`.

## 1. Delete unused code and redundant declarations

- Check references, entry points, re-exports, tests and build tooling before deleting
  `parseSiblingDimConfig` and `flexifyDimConfigs` in `resource-timeline/col-positioning.ts`.
  Keep the active pixel sizing and CSS serialization paths.
- Apply the same check to `asRoughHours`, `formatIsoMonthStr`, `computeHeightAndMargins`,
  `compareNumbers` and `firstDefined`. Follow deletions through their dependencies, including
  `computeVMargins` after removing its sole caller. Remove orphan comments, imports and private types.
- Make `EventProps` in `events/components/ForegroundEvent.tsx` extend the existing
  `MinimalEventProps` in `event-display-info.ts`. Preserve useful comments and optionality.
- Remove the unreachable more-link measurement probe in `TimeGridAllDayLane`, including
  its state, size observer and offscreen trigger. Both layouts receive limits normalized by
  `getAllDayMaxEventProps`. Either boolean true becomes a five-row limit before placement,
  so the lane never needs automatic pixel measurement. Keep DayGrid's own probe.
  Document this invariant on the lane because its props still accept booleans.
  Start with [TimeGrid more-link tests](../standard/packages/vanilla-tests/src/more-link/timegrid.ts).
  Verify boolean and numeric limits,
  hidden counts and popovers in both layouts, Resource TimeGrid and print as applicable.

Check package types, built declarations and targeted event rendering and column sizing tests.
Expect little effect on production bytes from deleted types or tree-shaken code.

## 2. Simplify shared behavior upstream

- In `datelib/formatting-native.ts`, share comma insertion, trailing literal removal and
  empty-part filtering. Apply weekday justification only to single dates, after processing the
  parts and before inserting commas. Include a range collapsed to three parts and retain range
  source metadata. Test single dates and ranges with whitespace, punctuation and weekdays.
- In `event-sources/json-feed-event-source.ts` and `resource/resource-sources/json-feed-resource-source.ts`,
  simplify parameter defaults with nullish fallback and resolve extra parameters locally.
  Keep both implementations within their packages. Preserve call order, optional resource ranges, parameter names,
  local zone omission and function receivers. Date keys win for events, extra keys win for
  resources. Pin collisions and absent ranges with tests before changing either path. Resource
  `parseMeta` currently drops per-source parameter names. Changing that is a separate API decision.

Keep the separate drag and resize reducers. Inlining would break the pattern used by sibling
reducers, and returning action objects directly changes snapshot ownership. Keep Moment and Luxon
independent. Sharing their parser would require new dependency wiring or shipping optional
formatter logic in core.

## 3. Simplify view logic

- In `timegrid/components/TimeGridLayout{Normal,Pannable}.tsx`, share common prop declarations
  with `dayMinWidth` specific to Pannable. Return optional total height from `computeSlatHeight`
  and use it for expansion and the now indicator. Keep reporting and layout decisions local.
  Avoid a new hook with several inputs and outputs. No two-axis imports in the vertical path.
  Preserve slat expansion in print even when scrolling is off. Unmeasured height counts as zero
  for expansion checks and remains undefined for the now indicator.
- Share resource filtering and flattening between Resource DayGrid and Resource TimeGrid.
  Use the raw event store, active range, zone and resource order. Only TimeGrid passes the
  active day range. Memoize filtering and sorting separately. Return both the filtered store
  for `computeHasEventsByDate` and the flat list for the model. Resource Timeline builds a
  hierarchy and stays separate. Leave per-date filtering local because DayGrid handles
  multi-row months and uses `nextDayThreshold`. Test `filterResourcesWithEvents`
  across midnight, with no matching events, and when navigating to a different range.
- Share the memoized resource header calculation across `ResourceDayGridView` and
  `ResourceTimeGridView` only if one small hook can own the dependency list. Read context,
  `datesAboveResources` and the formatter inside it. Keep `buildResourceRowConfigs` pure.
  Document that each view must memoize its own `blankRenderProps`. Keep class hooks, selection
  and hit rules local. Skip if the hook needs more than the model, distinct-day flag, profile,
  today range, class generator and blank props.
- Use the existing `useDayHeaderFormatter(false, dayTableModel.colCount)` in MultiMonth's
  `SingleMonth`. Compare header formats at different column counts.
- Fold `DayGridScreenLayoutProps` into its sole consumer `DayGridScreenProps`. Pass the fields
  directly from `DayGridLayout`, retaining the shared screen and print content type.

Test vertical and pannable views with expansion, fixed height, sticky headers, RTL, both resource
grouping orders and print. Check resource selection and drag across dates and resources.

## 4. Simplify FullGrid and Timeline locally

- In `timeline/components/TimelinePrintFg.tsx`, drop unused event-band inputs and aliases.
  Simplify repeated forwarding only where the consumed fields remain obvious. Preserve independent
  page breaks, height refs, clipping, event hooks and more-link payloads.
- Share the pending-reset target choice in `TimelineView`, `ResourceTimelineView` and
  `useResourceTimelineScroll`. Pass the current render's `scrollTime`, `scrollTimeReset` and
  date profile to a pure Timeline helper. Reading them from `useInitialScroll` refs before
  layout effects could use the previous commit's options. Leave width estimates and pixel conversion with each
  caller. Print defaults to zero while forced scrolling can remain undefined. Test navigation
  with `scrollTimeReset` on and off, including simultaneous option changes and print before
  the reset takes effect.
- Keep virtualizer setup and list updates in `ResourceTimelineLayoutNormal.tsx`. A factory
  would hide mutations of shared lists and separate geometry reads from the render steps
  that populate them. Leave the order of position calculations intact.
- Keep syncer lifetimes separate. Grid works without view context, TimeGrid injects the class
  through a plugin, and Resource Timeline must attach three groups before applying scroll.
  Check Timeline scrolling in RTL and print bands with Adaptive.

## Review decisions

Gemini Neon and Claude Fable 5.2 independently reviewed draft `95264544a` at high reasoning
and each responded to a follow-up. The scope above reflects those discussions.

- Neon traced the unused all-day probe and identified the shared Timeline reset decision.
  Fable confirmed both. Fable also identified the shared filter-and-flatten step.
- Neon initially favored extracting virtualizers. After checking when the lists change,
  both reviewers favored keeping them local. Resource header sharing remains conditional
  because a long wrapper could cost more clarity than sharing the dependency list saves.
- Keep protected exports intact. A lack of in-repo consumers cannot establish that removing
  a plugin entry point is safe. Skip a shared rerender hook and counter rewrites. A new export
  or renderer-specific dispatch typing adds complexity for a small local idiom.

## Scope and verification

Keep screen and print markup separate. Preserve plugin override points, independent memo caches,
framework mirrors, forkable themes and locale independence. Avoid a store rewrite or placement
algorithm changes. Consult [prior measurements](size-perf-plan.md) before revisiting old tradeoffs.

For each pass, record what was skipped and why. Rebuild affected packages, run targeted Vitest
files per AGENTS.md against fresh output and commit independently. Exercise both rendering
runtimes for shared rendering changes. Record failures against a clean baseline.

Before implementation and after each pass, bundle Calendar with each group of vanilla plugins
as named exports in a single production ESM entry, using the same esbuild version, ES2020 target,
minification and Node gzip defaults. Report raw minified and gzip bytes for each group.

- Standard includes DayGrid, TimeGrid, MultiMonth and List.
- Premium includes Timeline, Resource Timeline, Resource DayGrid and Resource TimeGrid with their dependencies.

Use [check-size.mjs](fullgrid/check-size.mjs) for individual entries and inspect the module graph
for accidental scroll synchronization or virtualization in basic views. The individual entries
are separate checks and do not measure the two combined bundles. Investigate regressions before
keeping a change. Never infer savings from deleted lines.
