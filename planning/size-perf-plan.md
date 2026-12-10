# Closing the size and performance gap with main

Status: done for now (2026-12-10). Size against 7.1.5: standard 91,516 B (−1,098), scheduler
35,748 B (−28), both together −1,126 B.
Speed: at parity with main or faster in nearly every scenario, both runtimes (Appendix D).
Dropped after measuring: S4a, St2, S9, P2's memo items but one, S6 step 3; P1 skipped (readability).

## Progress

`fullcalendar` all/global.js (main: 327,919 B min, 92,612 B min+gzip):

| Step | Commit | min | min+gzip | Δ min+gzip |
|---|---|---|---|---|
| start | | 334,447 | 99,083 | |
| S1 narrow `FullCalendar.Preact` | aba17f63a | | 98,092 | −991 |
| S2 drop `preact/compat` | 036dab540 | | 96,355 | −1,737 |
| S3 prune protected-api, dead contexts | b6c74c6ef | 324,423 | 95,826 | −529 |
| ~~S4a one DayGrid screen layout~~ (dropped) | | 323,043 | 95,750 | −76 |
| Neon's S1–S2 review fixes (own-entry remaps bundled, vue3 `./preact`) | 48f3919d2 | 324,423 | 95,826 | 0 |
| D1 day-table: event range reuse instead of per-key caches | 48233d1ff | 324,278 | 95,708 | −118 |
| D2 one slicing implementation (`Slicer` and the day table share its functions) | e6a38fa68 | 323,663 | 95,547 | −161 |
| D3 the resource day table's keying, projection and column index move to premium | d044c3f29 | 319,017 | 93,957 | −1,590 |
| St3b the actions layer goes: the API's and wrappers' bodies back where main had them | 4e9e212d8 | 317,850 | 93,489 | −468 |
| St1 the store and the options refiner as closures | 1ae99955d | 313,672 | 93,010 | −479 |
| St4 the now timer and the now manager as closures | 151fe69a1 | 312,376 | 92,868 | −142 |
| ~~St2 shared refiners builder and unchanged-option check~~ (dropped) | | 312,329 | 92,921 | +53 |
| the effects layer goes: reducers fetch, and option change handlers run, directly again | 6fad9452b | 311,689 | 92,571 | −297 |
| ~~S9 `useMemoized(func, ...args)` at the 59 sites whose args are their deps~~ (dropped) | | 310,848 | 92,543 | −28 |
| S6 and DayGridEvent (Appendix D) | 60d97880d | 311,003 | 92,512 | |
| `ScrollListener`, `OffsetTracker`, `DelayedRunner`, `AutoScroller` as closures | 184f8e511 | 308,214 | 92,132 | −380 |
| `Slicer` and `Splitter` move to premium (scheduler +681 B, to 36,328) | 4ba077604 | 305,326 | 91,368 | −764 |
| `useAfterSize` for combined child size reports (scheduler −234 B) | 0acaf54a5 | 305,318 | 91,352 | −16 |
| header-tier date builders take an options object (scheduler +14 B) | 0523d96b9 | 305,269 | 91,368 | +16 |
| `optionComparators` plugin hook (scheduler +20 B) | ed7e7ada7 | 305,467 | 91,470 | +102 |
| `useInitialScroll` ready for the timelines (grid-layout plan step 1) | 3976c5f8a | 305,605 | 91,527 | +57 |
| day header render props lose the always-false `isSticky` | e5a6d4d90 | 305,569 | 91,474 | −53 |
| Timeline's time scroll in the view, on `useInitialScroll` (scheduler −181 B) | 1b6804590 | 305,589 | 91,481 | +7 |
| ResourceTimeline's scroll targets in the view (scheduler −4 B) | 9d5547c5b | 305,688 | 91,514 | +33 |
| the timelines' base props (scheduler −18 B) | dff128207 | 305,688 | 91,514 | 0 |
| TimeGrid's columns take `isStack` | 06d6f1079 | 305,639 | 91,516 | +2 |
| ResourceTimeline's layout keeps its own client width (scheduler +12 B) | 0e9c5c8a5 | 305,639 | 91,516 | 0 |
| DayGrid's layouts share their props types | c12775673 | 305,639 | 91,516 | 0 |
| ResourceTimeline's pane fill as a pure function (scheduler +26 B) | a3e3bbb83 | 305,639 | 91,516 | 0 |
| a resource lane's setup and content, once (scheduler −129 B) | a93f0bb9a | 305,639 | 91,516 | 0 |
| lane callbacks keep their order (scheduler +87 B) | b68fd2315 | 305,639 | 91,516 | 0 |
| one row walk for screen and print (scheduler −174 B) | d2ceaa63c | 305,639 | 91,516 | 0 |
| a resource cell's column value, print's header cells, once (scheduler +1 B) | fc57b32ba | 305,639 | 91,516 | 0 |

**D1:** the per-key, per-category slicing caches (`keyed-cache`, `seg-caches`, `def-keys`) go. Each
category reslices with one `memoize` when any input changes; `range-reuse.ts` gives the events back their
previous `eventRange` objects (same def, instance, UI bases and dates), the date selection is sliced apart
from the model and keying (its fabricated ids survive a rename), and an equal reslice keeps the previous
array. DOM unchanged; render-hook counts 0 up, 264 down (other events no longer re-run their class hooks
after an add or a drag).

**D2:** `slice-ranges` stopped mirroring `Slicer`'s methods; both use the same slicing functions.

**D3:** standard's day table is plain again: a model of date columns, and per-lane slicing in date
coordinates. The resource views' generic keying (`DayTableKeying`, the five-flag `KeylessRules`), the
projection onto view columns and the entity-aware column index move to premium
(`resource-day-table/projection.ts`, `slicing.ts`), where the resource rules are plain code. Premium
splits the store per resource and slices each part with standard's functions. The scheduler bundle grows
by 1,089 B (34,790 → 35,879, main: 35,778), so scheduler users still net −501 B. DOM and counts
unchanged.

**St3b:** `store.actions`, the `calendarActions` plugin hook and premium's resource-actions fallback go;
`CalendarApiImpl`, `EventImpl`, `EventSourceImpl`, premium's API patches and `ResourceApi` hold their
bodies again, as on main. Less than estimated (−550 to −700): the forwarders were repetitive, so gzip
had already compressed most of them. The scheduler drops 187 B to 35,692, 84 B under 7.1.5.

**St1:** `createCalendarStore` and `createOptionsRefinerCache` are closures: their private state, memoizers
and pipeline stages are locals, which minify; the public surface is an interface above each. Same stages
in the same order. Also: one `CalendarNowManager` (the class made two), and no unread return values.

**The effects layer goes (Adam's go-ahead, 2026-12-08):** `effects.ts`, the `effectRunners` plugin hook, the
core and resource runners, the `effects` parameter through the event-source and resource-source reducers
and every plugin reducer, and the four protected-api effect types go. The reducers call the source's
fetch where `effects.run` was, and the late stage calls the option change handlers, so the order is
unchanged; it was main's shape. Built for phase 11 deciding when effects run; phase 11 was dropped.
`fetch-effects.ts` and `resource-fetch-effects.ts` go; their locks move to `data-layer-order.ts`
(one fetch per dirty source, one source at a time, clean sources skipped, the time-zone refetch skipping
static sources) and `refetch-on-navigate.ts` (no refetch for the same range). Standard is now 43 B
under 7.1.5; the scheduler drops 56 B more.

**S9 dropped (Adam, 2026-12-08):** `useMemoized(func, ...args)` at the 59 sites written `useMemo(() =>
func(a, b), [a, b])` saved 28 B in standard (within module-order noise; the protected-api export ate most
of it) and 99 B in the scheduler, with both bundles already under 7.1.5. Against it: some calls became
150–184-character lines, the codebase would mix it with `useMemo` (15 sites don't convert), and the
hooks lint can't check what a passed function reads. Neon found the conversion equivalent. Taken out of
the history.

**St2 dropped:** even narrowed to a shared refiners builder and a named unchanged-option check (the two
loops kept separate, per Neon), it saved 47 B minified and cost 53 B gzipped: the copies were already
compressed against each other.

**S4a dropped:** merging `DayGridLayoutNormal` and `DayGridLayoutPannable` saved 1,380 B min but only 76 B
min+gzip, within the ~200 B that module order alone swings, and it cost readability: one component
branching on `isPannable` in five places, and a `useScrollerSyncer` flag that must never change over the
component's life (kept true only by a `key`). It was taken out of the history.

The branch is now 3.5 KB *smaller* than main minified, yet 3.2 KB larger gzipped. Also, gzip depends on
module order: on top of S4a, the review fixes moved no bytes, only the order modules land in the bundle,
and cost 183 B.

## Next round: the store (planned 2026-12-08)

Against the latest release, 7.1.5 (within 2 B of main), measured the same way: `fullcalendar` 92,614 →
93,957 B (+1,343), `fullcalendar-scheduler` 35,776 → 35,879 B (+103), both together +1,446 B.

Per-module gzip cost (`marginal.mjs`, after D3), the store's modules against their main counterparts:

| | main | branch | Δ |
|---|---|---|---|
| store core: `CalendarDataManager`; `CalendarStore` + `options/refiner` | 3,247 | 5,851 | **+2,604** |
| API: `CalendarApiImpl`; `CalendarApiImpl` + `calendar-actions` | 2,088 | 2,662 | +574 |
| helpers: `calendar-utils`, `title-formatting`, `options-manip`; `derived-data`, `effects`, `run-*`, `title`, `merge` | 921 | 1,493 | +572 |

Everything outside the store, taken together, is at or below main. Part of the store's growth is behavior
main lacks (mount gating, the effect queue, `subscribe`, committed controller binding, the new-day
validRange probe), which stays. The rest is structure, which the steps below target. Each is measured
alone, kept only if it shrinks min+gzip without costing readability, and verified as before (full
suites in both runtimes, DOM snapshots, render-hook counts).

Order, after Neon's review of this plan (2026-12-08): **St3b, then St1, then St4, then St2**. St3b first
because St1 would otherwise convert the actions composition only for St3b to delete it.

### St3b. The actions layer goes: back to main's shape (Adam's pick, 2026-12-08; est. −550 to −700 B)

Phase 9 moved `CalendarApiImpl`'s method bodies into `store.actions`, which a plugin's `calendarActions`
creator can extend or replace (wrapping the one it replaces); the API methods, the event and source
wrappers' mutations and vanilla's `resetOptions` forward to it (`CalendarController` never did: it calls
the API). Today the only plugin that uses it, resources, only adds actions; none replaces one (only
`store-actions.ts` specs do), and the hook was never released (not in 7.1.5). Wrappers already hook in
through the API's overridable methods (`unselect`, `batchRendering`, `getEventSourceById`), as on main.
The layer costs +574 B over main's API, plus the composition in the store. The rejected smaller version,
St3a (keep `store.actions`, drop only the composition), would save ~80–150 B and keep the forwarders.

Moves:
- `CalendarApiImpl` gets its 18 bodies back, with `getUnitViewSpec` and `triggerEventAdd`; `unselect`,
  `batchRendering` and `getEventSourceById` stay virtual calls on `this`. `scrollToTime` keeps triggering
  `_timeScrollRequest` through the emitter.
- `EventImpl.mutate`/`remove` and `EventSourceImpl.remove`/`refetch` get theirs back, through `_context`.
- vanilla's and vanilla-w-react's `Calendar.resetOptions` call `store.resetOptions`.
- premium: `addResource` and `refetchResources` back into the `CalendarApiImpl` patches; `setResourceProp`,
  `setResourceExtendedProp`, `removeResource` (and `syncResource`) back into `ResourceApi`.
  `resource-actions.ts`, `getResourceActions` and its fallback go: the patches run the bodies directly, so
  a calendar without the resource plugin keeps working.
- goes: `calendar-actions.ts`, the store's `coreActions`/`actionsInProgress`/`buildActions`/`actions`, the
  refiner's `currentPluginHooks` (its only reader), `calendarActions` in plugin-types, plugin-system and
  the resource plugin, and the `CalendarActions`/`CalendarActionsCreator` exports.
- specs: `store-actions.ts` and premium's `resource-actions.ts` go, but their behavior locks that nothing
  else covers move to the relevant spec files: `changeView` calls the driver's `batchRendering`; an
  overridden `calendar.unselect` applies to `next()`, `today()` and `changeView()`; `event.setProp`
  updates the wrapper and `eventChange`'s `revert()` works (unless `event-data/` covers it);
  `resource.setProp` updates the `ResourceApi` for `resourceChange`; `addResource`/`refetchResources` work
  without the resource plugin.

### St1. The store and the options refiner as closures (est. −300 to −500 B)

`CalendarStore` and `OptionsRefinerCache` are classes, so their ~60 private members (`isDrainingActionQueue`,
`stableDynamicOptionOverrides`, `reduceUiAndSelection`, ...) survive minification as property names.
Mangling just those names in the built bundle saves 265 B (store) and 346 B (both); as closures,
minifiers can also inline the single-use stages, so the real saving may be higher. The private state and
the stages become locals; an explicit `CalendarStore` interface above `createCalendarStore` keeps the
public surface scannable. Same stages in the same order, the same comments. No behavior change.

Traps (Neon):
- `CalendarStore` becomes a type: `protected-api` exports it with `export type`, and
  `FullCalendar.ProtectedApi.CalendarStore` leaves the script-tag global (nothing reads it).
- memoized locals need their own names (`const buildToolbarProps = memoize(buildToolbarProps)` would hit
  the temporal dead zone).
- the refiner's reassigned public fields (`currentCalendarOptionsRefiners`, `currentCalendarOptionsInput`)
  must stay getters, or `getOption()` and `on()` read a stale snapshot.
- `dispatch`, `syncController` and `getCurrentData` stay one function per store (they're in
  `CalendarData`, which `CalendarInner` compares shallowly).
- while at it: `CalendarNowManager` is constructed twice (field and constructor); `reduce()` returns an
  unread `calendarContext`; `processRaw*Options` return an unread `rawOptions`.

### St4. `NowTimerRunner` and `CalendarNowManager` as closures (est. −100 to −180 B)

Neither is exported; `NowTimerRunner` has 21 private members and two callers (the store, `useNow`),
`CalendarNowManager` five more and one. Same technique and the same traps as St1.

### St2. One refinement helper for calendar and view options (est. −20 to −80 B)

`processRawCalendarOptions` and `processRawViewOptions` repeat the refiners object and the
compare-and-refine loop. Neon expects little (the copies sit within gzip's window, as S4a's did), so this
one is measured and dropped if it's noise. If done: a `buildRefiners(pluginHooks, extraRefiners)` that
spreads the extras *before* the plugins' refiners (plugin refiners win, as now), the layers merged in
today's order, and `anyChanges` set only when an option was actually refined or reused from the calendar
level, as the calendar loop does (the view loop sets it unconditionally). Not one function with an
`isView` flag.

### Then, if a gap remains

- **The effects layer (needs Adam's call; est. −250 to −350 B standard, ~−100 B scheduler).** Reducers
  describe fetches and option-change handlers as effect objects that runners perform, and plugins can
  register runners (`effectRunners`; resources registers its fetch). Like `calendarActions`, it was built
  so the store could later decide when effects run (phase 11, since dropped), was never released, and is
  replaced only by specs (`fetch-effects.ts`, `resource-fetch-effects.ts`). Going back to main's direct
  calls would drop `effects.ts`, `run-option-change.ts`, the runner maps and an allocation per reduction.
- The earlier phases, re-estimated with what S4a taught: S9 `useMemoized` and S7 entity components are
  the likeliest to still pay, each probably 100–300 B; S5 likely pays as little as S4a did. Measure first.

Expected: St3b + St1 + St4 + St2 about −950 to −1,450 B against today's +1,343 B, so at or near the
release; the scheduler about −200 to −300 B from St3b, below 7.1.5.

## Where the gap is, measured (after S3)

`scripts/bin/perf/marginal.mjs` gives each module's marginal gzip cost (the bundle's gzip with and without
it). Summed by concept, branch minus main (standard's own code; the sums overcount, so read them as a
ranking). Corrected 2026-12-07: the first version of this table matched only part of main's slicing and
store code to the branch's, which overstated the day-table row (+3.6 KB) by about 2 KB.

| Concept | main | branch | Δ |
|---|---|---|---|
| store core: main's `CalendarDataManager`; the branch's `CalendarStore` and `options/refiner` (the options refiner cache, extracted from the data manager) | 3,247 | 5,822 | **+2,575** |
| API: main's `CalendarApiImpl`; the branch's `CalendarApiImpl` and `calendar-actions` (each method's body moved to an action the method forwards to, so plugins can replace actions) | 2,088 | 2,658 | +570 |
| store helpers: main's `calendar-utils`; the branch's `derived-data`, `effects`, `run-fetch-event-source`, `run-option-change` | 244 | 588 | +344 |
| options merging (`options-manip` / `options/merge`, which gained per-button merging) | 421 | 593 | +172 |
| day-table slicing: main's `slicing-utils`, `event-splitting`, `DayTableModel`, `DaySeriesModel`, `day-cols`, the seg types and slicers, and the slicing half of `event-rendering` (~750); the branch's `day-table/` slicing modules, `event-segs/` | ~3,550 | 5,038 | **~+1,500** |
| DayGrid components | 8,634 | 8,935 | +301 |
| date profile | 3,067 | 3,063 | −4 |
| `options.ts` | 15,535 | 15,249 | −286 |
| TimeGrid components | 8,771 | 8,200 | −571 |
| events and render hooks | 4,690 | 3,946 | −744 |

Part of the day-table's growth moved over from premium: the resource splitting and joining now live in
standard's generic keying and projection, and the scheduler bundle is 1 KB *smaller* than main's.

So the gap is mostly the phase 9 store (its core: mount gating, change notification, the effect queue,
and the options refiner cache), then the phase 7b day-table pipeline. The layouts and events, which S4–S7
target, are already at or below main's. And merging duplicates barely moves gzip, which already
compresses them (S4a: −1,380 B min, −76 B min+gzip). Neon's estimates for S3–S7 assumed gzip scales with
min; S3 came in at half the low end, S4a at a tenth.

Adam (2026-12-07): start with the day-table pipeline, which he never liked, even in main's form; it's
also the safer place to start than the store.

## The gap

| Measure | origin/main | branch |
|---|---|---|
| `fullcalendar` script-tag bundle, min+gzip | 92,612 B | 99,083 B (+7.0%) |
| `fullcalendar-scheduler` script-tag bundle, min+gzip | 35,778 B | 34,790 B (−2.8%) |
| standard's own code, minified (esbuild, externals excluded) | 271.1 KB | 270.5 KB |
| standard's own code, min+gzip | 75.6 KB | 79.8 KB |
| scheduler's own code, minified | 144.8 KB | 131.7 KB |
| scheduler's own code, min+gzip | 38.3 KB | 38.3 KB |
| dayGridMonth, 300 events, `next()`/`prev()`, CPU per call (Preact, profiler run) | 8.5 ms | 9.9 ms (+17%) |

- **Size:** the hook code isn't bigger once minified, it compresses worse. Class code repeats long property
  paths (`this.props.`, lifecycle names) that gzip exploits; hook code is many small closures whose
  dependency arrays restate their inputs. About 0.9 KB of the bundle growth is today's script-tag fix
  (`FullCalendar.Preact` carries all of `preact/compat`).
- **Performance:** Preact only; React is within noise. In the profile (Appendix B), garbage collection
  grows from 30.7 ms to 49.6 ms over 40 navigations, Preact's context subscription (`getChildContext.sub`,
  6.2 ms) appears, and diffing costs slightly more. The algorithms cost the same.

## Constraints (Adam's)

- **Same mount and unmount behavior as before the refactor**, as an end developer sees it: cells and
  events keep being keyed by date and event, so render hooks (`*DidMount`, `*WillUnmount`) fire exactly as
  on main. This also keeps the comparison with main apples to apples.
- **No prop drilling** to save context reads; readability first.
- **Helpers only where the pieces naturally belong together** and the result reads better.
- Changes should be more readable and more correct, or at least no less.

## How each experiment is measured

The harness is in `scripts/bin/perf/` (`sizes.mjs`, `breakdown.mjs`, `bench.spec.ts`, `profile.mjs`; each
file's header says how to run it). A throwaway worktree of origin/main, built, is the comparison.

For every experiment, in order:

1. typecheck both packages; build after `src:generate` in both React packages (turbo can skip it)
2. **behavior:** `node scripts/bin/dom-snapshot.js record <label>` in both runtimes and `compare` against
   the current baseline: 0 DOM changes, no render-hook count increases
3. **size:** `sizes.mjs` (bundle min+gzip) and `breakdown.mjs` (own code, min and min+gzip)
4. **time:** `profile.mjs daygrid|timegrid|timeline` (CPU per call, GC, top functions), and `bench.spec.ts`
   twice per runtime
5. targeted specs while iterating; the full suites, both runtimes, before committing
6. keep the change only if it improves size or time without costing readability; record the numbers in
   the commit message

Gzip effects aren't additive, so each experiment is measured alone against the previous kept state.

## Phases

Size first: min+gzip of the script-tag bundle is the main measure (Adam, 2026-12-07), performance second.
Ordered by size saved per unit of risk, from the Gemini Neon deep dive (`size-perf-deep-dive.md`, which
has the designs and sketches), checked against the code. Estimates are Neon's and overlap under gzip.

Two Preact facts matter throughout, both checked in `preact/hooks/src/index.js`: `useRef(v)` is
`useMemo(() => ({ current: v }), [])`, allocating a closure and an array every render; and
`useState(() => x)` goes through `useReducer`, which also wraps the component's `shouldComponentUpdate`.
Per-instance storage is cheapest as one object from `useMemo(createX, NO_DEPS)` with `createX` at module
level (`useInstance(createX)`).

### S1. Narrow `FullCalendar.Preact` (~0.9 KB, measured; no behavior change)

The script-tag global exports `{ ...PreactCore, ...PreactCompat }` (9f6aa79a1, fcd955ad9), which keeps all
of `preact/compat` (Suspense, SuspenseList, the React internals stub, ...) from tree-shaking. Export
Preact core, `preact/hooks`, and only the compat functions the script-tag plugins use.

### S2. Replace `preact/compat` with a small internal module (~2 KB more, plus speed; behavior change)

Only five runtime symbols come from compat: `memo`, `forwardRef`, `createPortal`, `flushSync`,
`createRoot`; everything else is Preact core or `preact/hooks`. A ~55-line module (`vdom-preact.ts`, sketch
in the deep dive) provides them, and the Preact packages' `importRemaps` point `react`/`react-dom` at it.
This drops compat's `options.vnode` hook, which copies and normalizes the props of every DOM element on
every render.
- **Behavior change:** origin/main does load compat's normalization, so `@fullcalendar/preact` users who
  write React-only props in content-hook JSX (camelCase SVG attributes, `onDoubleClick`, `onChange`) without
  importing `preact/compat` themselves lose them. Release note: import `preact/compat` to keep them.
- the built-in themes' camelCase SVG attributes (classic, pulse, breezy: 10 lines) move to `style` or CSS,
  which works in both runtimes
- `createPortal` relies on Preact internals (as compat's does): cover it with a spec
- the React build is unaffected

### S3. Prune protected-api and dead contexts (~1.0–1.5 KB)

The script-tag build attaches all of protected-api to `FullCalendar.ProtectedApi`, so nothing in it
tree-shakes. 29 exports have no users at all and 30 are used only by tests; three contexts have no or one
consumer (`PluginHooksContext`, `ViewSpecContext`, `CalendarCoreContext`). Remove the unused ones; tests
import the test-only internals from source, as the unit specs already do.

### S4. One DayGrid table for every mode, shared table chrome (~1.2–1.7 KB)

`DayGridLayoutNormal` and `DayGridLayoutPannable` are ~85% identical, `DayGridLayoutPrint` differs mostly
by `tableMode`, and `SingleMonth` re-implements the screen shell. One `DayGridTable` handles normal,
pannable and print (branching only where the DOM differs) and serves both `DayGridLayout` and
`SingleMonth`. A small shared chrome module (`useTableChrome`, the filler and header-divider pieces, an
`enabled`-switchable horizontal scroller) removes the table/header/body/filler/divider class code repeated
across all nine layouts. Adam opened the door to restructuring the per-mode layouts, as long as they read
at least as well.

### S5. One TimeGrid layout for normal and pannable (~1.3–1.6 KB)

`TimeGridLayoutNormal` (478 lines) and `TimeGridLayoutPannable` (632) share their derived values and most
children. Merge them: compute once, build the repeated children once, and branch only at the three
structural seams (header, all-day row, timed body). `useScrollerSyncer` gets an `enabled` flag.

### S6. Events: one component, data-only variants (~0.6–0.9 KB, plus speed; was A4)

The three variant bodies render the same four-slot tree, so variants become plain data (layers, class,
axis, hit class, sticky title option, edge content). `ForegroundEvent`, `EventEl`, `EventInner`,
`EventEdge` and `useEventDisplay` become one component with plain render helpers, reading one context.
The pass-through `memo` wrappers (`TimeGridEvent`, `TimelineEvent`, `ListEvent`) go. `BgEvent` shares the
event-element and display-info helpers. Keeping the content at a fixed child position also stops it from
remounting when an event switches between list-item and block display, as on main. About 7–9 component
instances and 7 context subscriptions per event become 1–2 and 1.

### S7. One component for every render-hook entity (~0.8–1.5 KB)

Every entity's options are named `<entity>Class`, `<entity>InnerClass`, `<entity>Content`,
`<entity>DidMount`, `<entity>WillUnmount`. One `<Entity name="dayLane" ...>` component (with
`<EntityContent>` for inner content inside a wrapper) looks them up by name, typed with template-literal
types, instead of ~29 components each listing those long option names, which survive minification. Nine
small wrapper components and six copies of the same text fallback go. The same entity names can drive the
option refiners in `options.ts` (generated from name lists, −0.27 KB measured) and the test plugin's part
lists. Per-column and per-button overrides (resource columns, toolbar buttons) pass a `hooks` object.

### S8. Smaller structural cleanups (~0.6–0.9 KB standard, ~0.9–1.3 KB scheduler)

`TimeGridAllDayLane` shares `DayGridRows`' hit target and drops a "+N more" height probe TimeGrid never
uses; `ViewContainer` and `createViewHookComponent` converge (an existing TODO); a measured-maximum helper
for the ~16 header/axis sites that keep a `RefMap` and report its maximum, if it reads better;
`TimelineLayoutNormal` uses `useInitialScroll`/`useScrollerSyncer` instead of its own scroll state machine;
`SuperHeaderCell` merges with `HeaderCell`; the now-indicator components and the sticky-alignment helper
are shared (existing TODOs).

### S9. `useMemoized(fn, ...args)` (~0.5–0.8 KB)

`useMemoized(buildX, a, b)` instead of `useMemo(() => buildX(a, b), [a, b])` at the ~67 sites that convert
directly. Size only: it still allocates a closure and the args array per render. Sites that pass fresh
object literals, construct with `new`, or branch are left alone or handled case by case.

### Then performance

### P1. Slimmer hook plumbing in the per-element hooks

These hooks run for every event, cell and measured element, hundreds of instances per view:

- `render-hook/CustomContent.tsx`: 5 `useRef`s, a `useState`, `useLatest` (an every-commit effect), its own
  every-commit effect, and per render two arrays and a `{ options, generatorMeta, renderProps,
  generatorName }` object; `guid()` even when `handleCustomRendering` isn't set.
- `render-hook/useMountHooks.ts`: two every-commit effects and a `{ didMount, willUnmount, renderProps }`
  object per render, even when neither callback is set.
- `hooks/useForwardedElRef.ts`: an every-commit effect that depends only on the forwarded ref, 3 `useRef`s
  and a `useState`.
- `layout/useReportedSize.ts` (was E2) and `daygrid/components/DayGridCell.tsx`'s `useBodyHeights`, the same
  pattern: every-commit effects, `useLatest`, several refs and a `useState`.

Each gets one instance object (`useInstance`), effects with real dependencies, and fast exits when the
optional feature isn't in use. Same DOM, same mount and unmount behavior, same Strict Mode and `<Activity>`
behavior.

For `useReportedSize` specifically (the old E2), the design stands, plus three points from the review:
- `useLatest(onSize)` is itself an every-commit effect: `onSize` joins the target effect's dependencies.
- **Print drain:** with registration moved to the ref callback, `watchSize` in immediate-acquisition mode
  queues its first read. `flushSyncWithSizeBatching` must then loop: run queued reads, then
  `flushAfterSize()`, then commit, while either queue is non-empty, because a drain commit can mount new
  measured elements. A queued read checks that its watcher is still registered.
- **Re-attach:** a ref detach (`<Activity>` hide, Strict Mode) only disconnects the watcher and keeps the
  last value, so the target effect re-reports it as today.

### P2. Hot-path allocations and defeated memos

Found in the benchmarked paths:
- `DayGridRow` builds new `fillsByCol` and `fg` arrays every render, so `memo(DayGridCell)` never bails
  out when the row re-renders (it renders twice per navigation, the second time after measuring). Reuse a
  shared empty array, and keep a column's array when its contents didn't change.
- `DayGridMoreLink` passes an inline `popoverContent` function and `MoreLinkContainer` a fresh `attrs`
  object, defeating the memos below them. `MoreLinkContainer` also builds its render props for every cell
  even with no "+N more" link.
- `TimelineFg` passes a new closure to `afterSize` per report, which defeats `afterSize`'s
  deduplication: ~400 queued callbacks where 60 would do.
- `joinClassNames(...args)` allocates a rest array and a filtered array per call, and event class
  building calls it with `['event', ...layers].map(...)` about five times per event. A string-building loop
  removes the arrays.
- smaller ones: static `attrs` literals rebuilt per render, `EventEl` allocating its latest-values object
  twice per render, `{ eventOverlap: Boolean(...) }` memoized per event when it has only two possible
  values (two module constants), unmemoized `buildDateStr` in `DayGridCell`, and
  `isPropsEqualWithMap` allocating a closure per memo comparison.

### Later, optional: a declarative layout grid

Once S4 and S5 settle, the shared one- and two-column pane shell can become a `<ScrollGrid>` that owns the
scrollers, syncing, fillers and print table mode (the long-term layout abstraction), for another ~0.5–0.9 KB
in standard and ~0.7–1.0 KB in the scheduler. Higher DOM-parity risk; see the deep dive's Alternative B.

## Targets

- Standard bundle min+gzip at or below main's (92.6 KB). The deep dive estimates S1–S9 at ~7–9 KB after
  gzip overlap, or ~90–92 KB; S3–S9 alone at ~4.5–6 KB.
- Preact time per call within ±5% of main in all benchmark scenarios; GC no higher than main's.
- No DOM changes and no render-hook count increases against the current baseline.

## Not doing (decided)

- **Reusing cell and event instances across navigation** (keying cells by position): changes when render
  hooks fire, which would surprise developers using them, and breaks the comparison with main.
- **Reading contexts higher up and passing them down:** prop drilling.
- **Deferring the scroll reset on navigation:** the ~80 ms attributed to `scrollTo` is the browser's
  layout of the new month, which it must do before paint anyway. Revisit only if a profile shows two
  layouts per navigation.
- **`useIsActive()`:** 11 of its 15 sites start inactive and 4 start active, three combine it with other
  mount work, and it would save under 100 B in standard.
- **Terser settings:** no minified script-tag file ships, so they only affect measurement; `sizes.mjs`
  uses the same settings for both checkouts.

## Appendix A: benchmark (`bench.spec.ts`), ms, average of two runs of 20-call medians

Sync = time inside the call; settle = until rendering finished, rounded to frames (33 ms = two frames).

Preact:

| Scenario | sync main | sync branch | settle main | settle branch |
|---|---|---|---|---|
| dayGridMonth 300ev next/prev | 15.4 | 18.0 | 33.3 | 33.4 |
| dayGridMonth 300ev setProp | 9.5 | 9.6 | 33.3 | 33.3 |
| timeGridWeek 150ev next/prev | 11.9 | 12.9 | 33.3 | 33.3 |
| timeGridWeek 150ev setProp | 7.8 | 8.3 | 33.3 | 33.3 |
| resourceTimelineWeek 60res 400ev next/prev | 24.1 | 27.4 | 58.4 | 66.6 |
| resourceTimelineWeek 60res 400ev setProp | 10.8 | 13.0 | 33.3 | 33.3 |

React: every scenario within noise of main (largest steady-state sync difference: 21.8 vs 20.9 ms).
First renders are about even in both runtimes.

## Appendix B: CPU profile, dayGridMonth 300 events, 40 navigations, Preact (self time, ms)

| | main | branch |
|---|---|---|
| time per call | 8.49 | 9.92 |
| sampled non-idle total | 453 | 524 |
| `scrollTo` (forced layout) | 77.8 | 80.0 |
| garbage collector | 30.7 | 49.6 |
| Preact diff internals (top 5 minified fns) | 68.1 | 77.3 |
| `formatToParts` | 15.4 | 17.0 |
| `getChildContext.sub` (context subscription) | — | 6.2 |
| `isPropsEqualWithFunc` + `shouldComponentUpdate` (class memo checks) | 18.7 | — |

## Appendix C: re-measured 2026-12-08 (at 9b865a4b6: after S1–S3, D1–D3, St3b, St1, St4, the effects layer)

Same harness and scenarios as Appendices A and B, against main at faf8beca1.

`profile.mjs`, Preact, CPU per navigation, average of two runs:

| Scenario | main | branch | Δ |
|---|---|---|---|
| dayGridMonth 300 events | 8.47 | 8.87 | +4.7% (was +17%) |
| timeGridWeek 150 events | 6.68 | 7.29 | +9.1% |
| resourceTimelineWeek 60 resources, 400 events | 17.55 | 19.95 | +13.7% |

Self time of the 30 heaviest functions over 40 navigations, by category (ms, main → branch):

| | dayGrid | timeGrid | timeline |
|---|---|---|---|
| FullCalendar's own code | 181 → 140 | 156 → 148 | 304 → 275 |
| Preact core (diffing) | 78 → 104 | 45 → 53 | 230 → 260 |
| Preact hooks | 0 → 11 | 0 → 6 | 0 → 23 |
| garbage collector | 34 → 46 | 17 → 19 | 66 → 77 |
| browser (layout, DOM) | 35 → 32 | 19 → 17 | 57 → 47 |

So the branch's own code is cheaper than main's everywhere; the gap is Preact's runtime: more component
instances to diff, hook bookkeeping, and the garbage they make.

`bench.spec.ts`, ms, average of two runs of 20-call medians (steady state; the INIT rows are single
samples and noisier):

| Scenario | Preact sync main | branch | Δ | Preact settle main | branch | React sync main | branch | Δ |
|---|---|---|---|---|---|---|---|---|
| dayGridMonth 300ev next/prev | 15.9 | 16.7 | +5% | 33.3 | 33.3 | 23.1 | 24.8 | +8% |
| dayGridMonth 300ev setProp | 9.4 | 6.8 | −28% | 33.3 | 33.3 | 21.0 | 10.4 | −51% |
| timeGridWeek 150ev next/prev | 10.6 | 12.1 | +14% | 33.3 | 33.3 | 17.0 | 18.1 | +7% |
| timeGridWeek 150ev setProp | 7.8 | 8.4 | +7% | 33.3 | 33.3 | 14.9 | 13.4 | −10% |
| resourceTimelineWeek next/prev | 24.6 | 26.2 | +7% | **58.4** | **66.1** | 93.3 | 93.8 | +1% |
| resourceTimelineWeek setProp | 11.0 | 12.2 | +11% | 33.3 | 33.3 | 25.1 | 24.6 | −2% |

React settles in the same frames as main in every steady-state scenario. Preact's timeline navigation
still often takes one more frame to settle than main's (also in Appendix A).

### Follow-up, 2026-12-08: P2 tried, the timeline's extra frame explained

Adam's direction: performance work only where it also improves readability and composability; no
inlining, nothing less DRY. P1 skipped for that reason (the per-element hooks are already clear, and the
instance-object rewrite would trade named refs for a property bag).

P2, item by item:
- `TimelineFg` queued a new closure per reported height, so `afterSize` (which dedups by identity) ran one
  per height: now one named handler per ref map, as every other caller has (5a71a4f26). Kept for
  consistency; no measurable change in the profile; scheduler +12 B.
- `MoreLinkContainer`'s fresh `attrs` object (and unstable click handler) re-rendering `MoreLinkTrigger`:
  tried memoizing it. No render-hook count changed, no DOM change, +25 B, and a five-dependency `useMemo`:
  reverted.
- `DayGridRow`'s per-column `fills` and `fg`: they're arrays of freshly rendered elements, so a stable
  array wouldn't let `memo(DayGridCell)` skip; only a data-driven cell would. Not a memo fix: skipped.
- `DayGridMoreLink`'s inline `popoverContent`: `MoreLinkContainer` re-renders with it only when its other
  props change too, and a stable callback would read stale props during render: skipped.
- `joinClassNames`, static `attrs` literals, the `eventOverlap` constants: not in any profile's top 30
  functions: skipped as micro-optimizations that read worse.

The timeline's extra frame (Appendix C, Preact settle 58 vs 66 ms): `scripts/bin/perf/frames.mjs` records
which DOM mutations land in which animation frame after each navigation. Main and the branch are
identical: both re-render for measurements in the second frame (the same 289 style updates over 10
navigations) and settle after 4 frames (both 3 on the first). So there's no extra render pass; the
benchmark's difference is the branch's ~2 ms more CPU per navigation sometimes crossing a frame boundary.
The remaining lever is that CPU: Preact's per-instance cost (diffing, hooks, garbage), largest for
events (`EventEl` is the branch's heaviest own function in every scenario), which S6 targets.

### S6, 2026-12-08: one foreground event component (Adam's go-ahead after Neon's design review)

Neon judged the event layers false decomposition: `EventEl`, `EventInner`, `EventEdge` (twice) and the
three variant bodies were one component's render tree split into six functions passing `{ props, display }`
along, each reading the options context again. Adam's rule: no inlining, nothing less DRY.

Step 1: the variants are data (`event-variants.ts`: layers, class, axis, hit-area class, sticky title,
edge content); `ForegroundEvent` reads the view context once and renders the element and its four children
in fixed positions, with plain `renderEventEdge` and `renderInnerContent` helpers; `useEventDisplay` and
`CustomContent` stay separate; `event-parts.tsx` goes. The children's fixed positions also stop an event's
content from remounting when it switches between list-item and block display, as on main (spec added in
`event-render/event-mount-hooks.ts`). DOM and render-hook counts unchanged; standard 92,571 → 92,469 B
min+gzip (−102). CPU per navigation vs main, median of 8 interleaved `profile.mjs` runs: dayGrid +4.2%
(was +4.7%), timeGrid +2.9% (was +9.1%), timeline +8.7% (was +13.7%).

Step 2: `events/components/useEventElRef.ts`, an event element's stable ref callback: it sets the element's
event range (in the callback and when the range changes), forwards the element, and runs the mount hooks.
`ForegroundEvent` and `BgEvent` share it. `BgEvent` drops `useRenderHookEl`, whose forwarded-ref machinery
(state and an every-commit effect) it didn't use, and its split class-name code. It also fixes an order:
`backgroundEventDidMount` ran before the element had its event range; now it runs after, as
`eventDidMount` did (spec in `event-mount-hooks.ts`, which fails on the old `BgEvent`). DOM and counts
unchanged; standard −54 B min, +63 B min+gzip (module-order noise; 92,532, 82 B under 7.1.5). Background
events aren't in the benchmark scenarios.

Step 3 dropped: the per-view wrappers (`TimeGridEvent`, `TimelineEvent`, `ListEvent`) stay `memo`
components. As plain functions called from their callers (one fewer instance per event), timeGrid went
from +2.9% to +1.3% against main and the timeline from +8.7% to +10.5% (noise; its runs spanned 19.5–21.2 ms),
for −57 B, while the callers would trade `<TimeGridEvent ... />` for function calls. Not worth the
readability.

## Appendix D: benchmark after S6 (at 7a32789f4)

`bench.spec.ts`, steady state, ms, average of two runs of 20-call medians, against main at faf8beca1:

| Scenario | Preact sync main | branch | Δ | Preact settle main | branch | React sync main | branch | Δ |
|---|---|---|---|---|---|---|---|---|
| dayGridMonth 300ev next/prev | 15.4 | 15.4 | 0% | 33.3 | 33.3 | 23.2 | 22.6 | −3% |
| dayGridMonth 300ev setProp | 8.6 | 6.5 | −25% | 33.3 | 33.3 | 20.9 | 10.0 | −52% |
| timeGridWeek 150ev next/prev | 10.7 | 10.5 | −2% | 33.3 | 33.3 | 16.9 | 16.9 | +1% |
| timeGridWeek 150ev setProp | 7.8 | 8.1 | +4% | 33.3 | 33.3 | 14.8 | 12.6 | −15% |
| resourceTimelineWeek next/prev | 24.8 | 25.4 | +3% | 65.3 | 66.7 | 93.0 | 93.9 | +1% |
| resourceTimelineWeek setProp | 10.9 | 11.1 | +1% | 33.3 | 33.3 | 24.9 | 21.4 | −14% |

Against Appendix C (before S6), Preact navigation went from +5/+14/+7% to 0/−2/+3%, and the timeline settles
in the same frames as main. Both bundles stay under 7.1.5 (standard 92,532 B, scheduler 35,648 B).

DayGrid gets its own wrapper too, like the other views (Adam, 2026-12-08): `daygrid/components/DayGridEvent.tsx`
holds DayGrid's time format and the list-item-or-row choice, which `DayGridRow` and `DayGridMoreLink` each
repeated; `daygrid/event-display.ts` goes. Callers pass `daySpan`, so the wrapper's memo compares primitives.
The "+N more" popover keeps list-item events resizable (`isListItemResizable`), as on main. DOM and counts
unchanged; standard −20 B (92,512); dayGrid CPU unchanged within noise.
