# Standard and Premium simplicity pass

Reviewed after FullGrid at `340956068`. Implementation is pending.
The audit covered both package trees, including code inherited from upstream.

Prefer code a maintainer can understand locally. Share a decision when two callers must stay
in sync. Keep repetition when sharing would require flags, indirect dispatch, broader dependencies
or harder-to-follow control flow. A change should be worthwhile even at zero gzip savings.
No intentional changes to public behavior, plugin contracts, themes or bundle boundaries.

Paths below are relative to `standard/packages/preact/src` and
`premium/packages/preact-scheduler/src` unless a package is named.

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

Use [check-size.mjs](FullGrid/check-size.mjs) for individual entries and inspect the module graph
for accidental scroll synchronization or virtualization in basic views. The individual entries
are separate checks and do not measure the two combined bundles. Investigate regressions before
keeping a change. Never infer savings from deleted lines.
