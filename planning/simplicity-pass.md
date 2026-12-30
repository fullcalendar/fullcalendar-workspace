# Standard and Premium simplicity pass

Proposed after FullGrid at `340956068`. This is a plan for a separate implementation.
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
  `compareNumbers` and `firstDefined`. Remove newly unused imports and private types.
- Make `EventProps` in `events/components/ForegroundEvent.tsx` extend the existing
  `MinimalEventProps` in `event-display-info.ts`. Preserve useful comments and optionality.

Check package types, built declarations and targeted event rendering and column sizing tests.
Expect little effect on production bytes from deleted types or tree-shaken code.

## 2. Simplify shared behavior upstream

- In `datelib/formatting-native.ts`, share comma insertion, trailing literal removal and
  empty-part filtering. Keep weekday justification specific to single dates and retain range
  source metadata. Test single dates and ranges with whitespace, punctuation and weekdays.
- In `event-sources/json-feed-event-source.ts` and `resource/resource-sources/json-feed-resource-source.ts`,
  simplify parameter defaults with nullish fallback. Share date serialization and extra parameter
  resolution where useful. Preserve call order, optional resource ranges, parameter names,
  local zone omission and function receivers. Date keys win for events, extra keys win for
  resources. Pin collisions and absent ranges with tests before changing either path.
- Compare `store/reducers/event-drag.ts` and `event-resize.ts` at their CalendarStore call site.
  Prefer direct cases if they remove indirection. Preserve snapshot semantics, state identity
  on unrelated actions and clearing behavior. Exercise drag, resize and cancellation.
- Evaluate `format-luxon3` and `format-moment` separately. Share command parsing and range
  formatting only if an existing dependency boundary fits. Preserve different token dialects.
  Skip if this adds a package, build machinery or code to the default calendar.

## 3. Simplify view logic

- In `timegrid/components/TimeGridLayout{Normal,Pannable}.tsx`, share common prop declarations
  and the vertical calculation for slat height, reporting, total height and row expansion.
  Check now indicator and sticky header decisions for simple reuse. Leave axis offsets, gutters,
  sticky footer, pane refs and markup local. No two-axis imports in the vertical path.
- Share the memoized resource header calculation across `ResourceDayGridView` and
  `ResourceTimeGridView`. Keep blank cell vs lane props, class hooks and selection rules local.
  Consider the hit combination rule separately. Preserve dependency lists and stable identities.

Test vertical and pannable views with expansion, fixed height, sticky headers, RTL, both resource
grouping orders and print. Check resource selection and drag across dates and resources.

## 4. Simplify FullGrid and Timeline locally

- In `timeline/components/TimelinePrintFg.tsx`, drop unused event-band inputs and aliases.
  Simplify repeated forwarding only where the consumed fields remain obvious. Preserve independent
  page breaks, height refs, clipping, event hooks and more-link payloads.
- Investigate one cohesive extraction from `ResourceTimelineLayoutNormal.tsx`, starting with
  virtualizer setup and updates. Keep it in Premium. Skip if it just moves a large argument list
  or obscures ref ownership, measurement order or invalidation.
- Compare syncer lifetimes in `fullgrid/Grid.tsx`, `scrollgrid/useScrollerSyncer.ts` and
  Resource Timeline. Unify only if plugin injection, axis ownership, cleanup and layout effect
  ordering remain explicit. Check mount, replacement, unmount, scrolling, resizing, RTL, keyboard
  navigation and drag across panes. Check print bands separately with Adaptive.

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
