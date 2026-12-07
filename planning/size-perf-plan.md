# Closing the size and performance gap with main

Status: plan, not started (2026-12-07), revised after a Gemini Neon review. Branch `t3/component-data-architecture-review` against origin/main at faf8beca1.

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

## Experiments

Revised after a Gemini Neon review (2026-12-07), whose findings were spot-checked against the code.
Performance work comes first: it attacks the largest entries in Appendix B (GC +18.9 ms, diffing +9.2 ms,
context subscription +6.2 ms) and also trims bytes. Then size work.

Two Preact facts drive several items, both checked in `preact/hooks/src/index.js`:
- `useRef(v)` is `useMemo(() => ({ current: v }), [])`: a closure and an array allocated **every render**,
  per `useRef` call.
- `useState(() => x)`, used to hold stable callbacks, goes through `useReducer`, which also installs a
  `shouldComponentUpdate` wrapper on the component.

So per-instance storage is cheapest as one object from `useMemo(createX, NO_DEPS)`, with `createX` at
module level and `NO_DEPS` a shared empty array: nothing is allocated per render. A small helper
(`useInstance(createX)`) names that.

### A1. Slimmer hook plumbing in the per-element hooks (performance)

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

### A2. Fewer contexts and subscriptions (performance and size)

Every `useContext` in Preact subscribes on mount and unsubscribes on unmount; navigation remounts cells
and events. Without passing anything down through props:
- remove `PluginHooksContext` and `ViewSpecContext` (no consumers) and `CalendarCoreContext` (one consumer,
  `useNow`), with their providers in `CalendarInner` and their protected-api exports
- components that subscribe to two contexts that change on the same triggers (`useViewOptions()` together
  with `useDateEnv()` or `useViewContext()`; for example `ForegroundEvent` with `useEventDisplay`,
  `TimeGridCols`, `TimelineBg`, `TimelineFg`, `useTimelinePrintBands`, `useNow`) read one. Per
  `phase-11-contexts-and-store-reads.md`, the view context and the options context change together.
  Check each against the re-render counts before merging two.

### A3. Hot-path allocations and defeated memos (performance)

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

### A4. Fewer component layers per event (performance, was E3, expanded)

One foreground event is about 7 component instances and 7 context subscriptions before its content:
`memo(ForegroundEvent)` (Preact's `memo` is a second wrapper component), `ForegroundEvent`, `EventEl`, a
variant body, `EventInner` and two `EventEdge`. In TimeGrid and Timeline there's also a pass-through
`memo(TimeGridEvent)` / `memo(TimelineEvent)` around it: two more instances and a duplicate props
comparison per event.
- `EventInner`, `EventEdge` and the variant bodies become render functions (no state, refs or effects of
  their own). `EventEl`'s hooks move into `ForegroundEvent`, its only parent. Keep `CustomContent` at a
  stable position (or keyed), so switching an event between list-item and block display doesn't remount
  its content, as on main.
- `TimeGridEvent` and `TimelineEvent` stop wrapping in `memo`, or are folded into their callers.
- `ForegroundEvent` stops reading options twice (it calls `useViewOptions()`, and `useEventDisplay` calls
  `useViewContext()`).
- Same check afterwards for `ResourceLaneCell` and `ResourcePrintLaneCell` (60 instances per resource
  timeline week).

### B1. `useMemoized(fn, ...args)` (size)

As designed (Adam's): `useMemoized(buildX, a, b)` instead of `useMemo(() => buildX(a, b), [a, b])`. A size
win only: it still allocates a closure and the args array per render, as `useMemo` does. About 67 sites
convert directly. Not converted:
- 5 sites that pass a fresh object literal (`DayGridCell`'s 13-field `refineRenderProps({...})`, for
  example): flattening them would hurt readability
- 2 constructor sites (`new EventImpl(...)`)
- 4 conditional ternaries and 3 nested calls, case by case
- the 4 inline bodies get a named function only where that reads better

### B2. Shared code between each view's layouts (size)

Each view's normal, pannable and print layouts stay separate components, as decided, but share more
through hooks and plain functions. `TimeGridLayoutNormal` and `TimeGridLayoutPannable` (1,110 lines
together) repeat their derived layout values (now-indicator date, print modes, slot heights, class names)
and several identical blocks of rendering. `DayGridLayoutNormal`/`Pannable`, `TimelineLayoutNormal`/`Print`
and `ResourceTimelineLayoutNormal`/`Print` overlap similarly. Extract the shared computations
(`useTimeGridDerivedLayout`, for example) and render helpers where blocks are identical. Structural
differences stay in each layout.

### B3. Smaller protected-api surface in the script-tag build (size)

The script-tag build attaches every protected-api export to `FullCalendar.ProtectedApi`, so none of them
can be tree-shaken. Remove exports nothing outside the package uses (the dead contexts from A2, and helpers
exported only for this branch's tests, such as the date-profile oracle's; those tests could import from
source paths like the unit specs do). Narrow `FullCalendar.Preact` to what the script-tag plugins use
(at most the ~0.9 KB measured for the compat export).

## Targets

- Standard bundle min+gzip at or below main's (92.6 KB). The review estimates A1–A4 at ~1–2 KB and B1–B3
  at ~2.5–4.5 KB; not certain to be enough.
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

## Needs a decision (Adam)

- **Dropping `preact/compat` from the vanilla bundle.** compat installs a hook that normalizes the props
  of every DOM element Preact creates (camelCase SVG attributes, `onDoubleClick`, and so on), costing time
  on every render and ~2.5 KB min+gzip. Without it, the built-in themes' SVG attributes need rewriting, and
  Preact users' JSX in content hooks would lose React-style prop names, which is a behavior change for
  them. Only worth considering if A and B fall short.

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
