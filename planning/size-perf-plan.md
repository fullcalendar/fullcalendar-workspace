# Closing the size and performance gap with main

Status: in progress (2026-12-07): S1, S2 and S3 done; S4a tried and dropped; next, the day-table
pipeline (Adam's pick), see "Where the gap is, measured" below. Revised after a Gemini Neon review, then reordered size-first after a
Neon deep dive (`size-perf-deep-dive.md`). Branch `t3/component-data-architecture-review` against origin/main at faf8beca1.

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
| D3 the resource day table's keying, projection and column index move to premium | | 319,017 | 93,957 | −1,590 |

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

**S4a dropped:** merging `DayGridLayoutNormal` and `DayGridLayoutPannable` saved 1,380 B min but only 76 B
min+gzip, within the ~200 B that module order alone swings, and it cost readability: one component
branching on `isPannable` in five places, and a `useScrollerSyncer` flag that must never change over the
component's life (kept true only by a `key`). It was taken out of the history.

The branch is now 3.5 KB *smaller* than main minified, yet 3.2 KB larger gzipped. Also, gzip depends on
module order: on top of S4a, the review fixes moved no bytes, only the order modules land in the bundle,
and cost 183 B.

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
