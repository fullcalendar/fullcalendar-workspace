# Input processing plan: run log (2026-12-10)

The steps of `input-processing-plan.md`. Decisions and open questions first; then what each step did.
Sizes are min+gzip of `all/global.js`, against the step before.

## For your review

- **Decided (owner): `locales` follows the one rule.** The 2026-12-01 decision in
  `fullcalendar-architecture/planning/bugs/english-locale-override.md` now reads "Overruled
  (2026-12-10)", and the ticket's title no longer asks for a stable array. The docs queue's "Keep
  `locales` stable" note stays, but only for a release cut from `main` before this branch ships, since
  `main` still compares `locales` by identity.
- **Behavior change (step 1): a `views` object changed in place, without naming it as changed, is no
  longer picked up.** Before, view specs rebuilt on any option change, so mutating `views` in place and
  passing the options again (Vue's deep watcher does) happened to work. Now they rebuild when `views`,
  `duration` or the plugins' views change, compared like every option: the same object is no change.
  Vue and Angular name only `headerToolbar`, `footerToolbar`, `events`, `eventSources` and `resources`
  as deep. In-place changes to any other option were already missed.

- **Kept: an option given as `undefined` isn't refined** (step 1). The old loop never refined one on
  the first pass (it compared equal to the missing previous value), and views fall back to their own
  defaults for some: `resourceOrder: undefined` orders resources by id. Step 1 refined it at first and
  `resource-order.ts` caught it. `bugs/options-explicitly-undefined.md` (v8) is the real fix.
- **Fixed, exposed by step 1's removal fix: removing `resources`, and adding them later.** Once a
  removed option counted as a change, the resources handler got `undefined`: the source became null and
  the old resources stayed. Adding `resources` to a calendar created without them read `_raw` of a null
  source in the handler (by reading the code: not reproduced separately). The handler now skips a
  missing source (the reducer makes one from the options whenever there's none), and resetting to no
  source empties the resources. Specs: premium `resource-data/option-changes.ts`.
- **Decided (owner, 2026-12-10): keep it, with a short changelog note (added, a CHANGE entry).**
  Behavior change (step 1): a new array of the same objects is no change, even if an
  object in it changed in place. `setEvents([...events])` after `events[0].title = 'x'`: `main`
  compares `events` by identity, so it reparsed; the one rule compares an array's items by identity,
  so it doesn't. Same for `resources`, and for any option. Immutable updates (a new object for the
  changed event) work, as do Vue's and Angular's deep watchers, which name the option as changed. This
  follows from the rule you approved; I flag it because the mutate-then-spread pattern is common in
  React code. An option would be to compare only a top-level array's identity for the collection
  options (`events`, `eventSources`, `resources`), at the cost of a second rule.
- **Kept as on `main` (step 2): an array swap doesn't call `eventSourceSuccess` or the source's
  `success`.** The reset reparses the new array directly, with only `eventDataTransform`, as the lone
  `events` swap always did. Fetching it would call them, but drops the id reuse by public id. Step 2
  extends the swap to an array among other sources, where before the source was removed and added
  (and so fetched, calling them).
- **Decided (owner, 2026-12-10): fine as edge cases.** Known limit (step 2), not fixed: sources
  are matched to inputs by identity, and don't record which option they came from. So an array given in two places, or switched from one option to the
  other, can match the wrong source: `events: arr1, eventSources: [arr2]`, then
  `resetOptions({ events: arr2 }, ['events'])` reparses the `eventSources` source of `arr2` (dropping
  changes made there with the API) and pairs the other `arr2` with `arr1`'s source. And an array swap
  can pair the new `events` array with a source added by `addEventSource()` (when it's the only array
  source left unmatched; on `main` too, when it's the only source), so that source's `EventSourceApi`
  then controls `events`. Tracking each source's option would fix both.
- **Kept as on `main`: an extended source object changed in place isn't seen, even named as
  changed** (`{ events: arr, color }`, `{ url, extraParams }`). Only a plain array is reparsed.
- **Decided (owner, 2026-12-10): restored as on `main`; ticketed.** Step 2 had made events added
  with `addEvent()` (no source) always stay when `events` changes. On `main` they're removed when
  `events` is the calendar's only source (an array, given one array), and stay otherwise. The owner
  held the change back as breaking, so the branch keeps `main`'s rule (`replacesAll` on
  `RESET_RAW_EVENTS`), pinned by a spec. Later decided (owner, 2026-12-10): for v8, any change to
  `events` or `eventSources` removes them; not in this branch's release, which isn't breaking.
  `fullcalendar-architecture/planning/bugs/addevent-events-on-events-change.md` (release v8).
- **Fixed, found in step 2 (on `main` too): `refetch()` of the `events` source after `events` changed
  brought back the first array.** An array swap reparsed the events but left the source's `_raw` and
  `meta` (what an array source fetches) on the old array. `refetchEvents()` skips array sources, so
  only `EventSource.refetch()` showed it. In the changelog.
- **Fixed in step 2: an array swap reuses ids only of that source's own events.** It built the
  public-id map from all the events. Now that other sources' events stay, two sources sharing a public
  id would have collided on one def id.

## Steps

| Step | Commit | Standard | Scheduler | Review |
|---|---|---|---|---|
| 0: specs | `0497c35af` | – | – | |
| 1: one equality rule, on the user's layers; one pass function; `.parts` and the comparators gone | `f4c0cbb1e` | −34 | −13 | Neon (high; Sol out of quota): 4 bugs, all confirmed by specs and fixed in the follow-up |
| 2: change handlers run for the options that changed; `events` and `eventSources` reconciled together; an array swap resets only its source | `79cb081cf` | +115 | 0 | Neon (high; Sol out of quota): 4 bugs and a kept quirk; fixed in the follow-up |
| 1, review fixes | `06f640b84` | +39 | +3 | |
| 3: event sources and the resource source share parsing and fetch bookkeeping (`data-sources/source.ts`) | `a39970819` | +120 | −140 | Neon (high; Sol out of quota), with the step 2 fixes: clean; 1 bug next to it, fixed in the follow-up |
| 2, review fixes | `77cdcf459` | +23 | +8 | |
| 3, review fixes | `e8cebfa0b` | 0 | +20 | |
| owner's decisions: `addEvent()` events as on `main`; changelog note on the array rule | `c8229c1b8` | +26 | 0 | |
| 4: unchanged events and resources keep their parsed objects; data options not refined | `8c428cedd` | +152 | +31 | Sol (medium): 5 bugs, fixed in the follow-up |
| 4, review fixes | `e18d26d96` | +63 | +20 | |
| 5: fetched events keep their ids (by public id) and unchanged objects | `94d17d0da` | +7 | 0 | Sol (medium): 4 bugs, fixed in the follow-up |
| 5, review fixes | `46fbf5c81` | +187 | 0 | |

Step 1's review found these, each now covered by a spec that failed before the fix:

- A forced option (`resetOptions(options, names)`) set in two user layers kept its previous merged
  value, so an in-place change in one layer was lost.
- A forced `views` or `duration`, changed in place, left the view specs stale: they're memoized on
  the same objects. The memo now also keys on how often either was forced. Before step 1 any forced
  option rebuilt them; forcing any option can't be the key, since Vue names `events` on every change
  and rebuilt view specs re-parse the toolbar.
- Removing an async `resources` while its fetch was in flight threw when the fetch finished (the
  resource store read the fetch id of a null source).
- Removing `resources` with `initialResources` given brought `initialResources` back on the next
  action: the reducer made a source from `initialResources || resources` whenever there was none.
  Now only the first reduce uses `initialResources`. (That fix, `06f640b84`, told the first reduce
  by a missing action, but the store's first reduce is an `IDLE` action, so `initialResources` stopped
  working; its spec passed only because it expected no resources. Fixed in the step 2 review fixes:
  the first reduce is the one with no previous source, `undefined`, where a removed one is `null`.
  The spec now checks `initialResources` show first. No other test covered `initialResources`.)

Step 3's sizes: the shared helpers are protected exports, whose names the minifier keeps, so standard
pays for them while the scheduler drops its copies; 20 B smaller across both.

Step 2's review (Neon, high; Sol out of quota) found these. Each but the last has a spec that failed
before the fix:

- `events`, `eventSources` or `resources` given as `undefined`, then left out (`events={props.events}`
  in React), or the reverse, counted as a change, so its handler removed `initialEvents`,
  `addEventSource()` sources or `initialResources`. Now `undefined` and left out are the same.
- An `events` array changed in place and named as changed (Vue, Angular) wasn't reparsed when other
  sources were given (on `main` too). And with a lone `events` array, any `eventSources` change
  reparsed it, dropping changes made with the API. Change handlers now get the names named as changed,
  and a kept array source is reparsed only when its option was named; the lone-array case is gone.
- An array swap needed exactly one new input and one unfound source, so replacing a function source
  at the same time (or an input that doesn't parse) removed and re-added the array source, losing its
  id. Now one new array pairs with one unfound array source, whatever else changed.
- A reset of a source already removed by an earlier queued action made a ghost source. Both reducers
  now skip it (by reading the code; no spec).
- Kept: an array swap doesn't call `eventSourceSuccess` (see "For your review").

Step 3's and the step 2 fixes' review (Neon, high; Sol out of quota): step 3 clean. Found:

- Fixed (on `main` too): `resources` (or `initialResources`) that no source type takes, `{}` say,
  threw on the first reduce. Now there's no source, and the reducer no longer makes one from the
  options on every action while there's none: the `resources` change handler resets it. Spec.
- Fixed (on `main` too), along with it: a `resources` array changed in place and named as changed
  (Vue's deep watch) wasn't reparsed: the handler compared the same array. Spec.
- Logged: the identity-matching limit and extended source objects, under "For your review".

The full verify of the step 3 review fixes had 4 failures in the React runs, all passing when rerun
alone: the clock-dependent lifecycle pair (see the hit system run log), a touch `longPressDelay`
test, and a timeline drag between calendars that timed out under load.

Step 4 (approved by the owner after the run): unchanged events and resources keep their parsed
objects, and the data options stay out of the refined options. Measured with
`scripts/bin/perf/bench.spec.ts`'s new "one changed" cases, sync ms before → after:

| Case | Preact | React |
|---|---|---|
| Month, 300 events, one changed | 10.9 → 8.4 | 26.4 → 11.5 |
| Timeline, 400 events, one changed | 18.1 → 12.8 | 161.8 → 21.9 |
| Timeline, one of 60 resources changed | 16.8 → 3.6 | 152.8 → 7.1 |

`eventContent` calls for one changed event went from every visible event (224 in the month, 343 in
the timeline) to 1, as with `setProp`; for one changed resource, from 343 to its own 6.

- Kept: an event changed with the API is still replaced by its input on the next array swap, since
  what's compared is the fresh parse. Spec.
- Not covered: fetched events (each fetch makes new ids, so nothing matches), recurring instances
  (new ids on each expansion; their defs are kept), resources with business hours or without an id.
- Internal change: `getCurrentData().calendarOptions` and `.options` no longer hold the data
  options. `view.getOption('events')` falls back to the options as given, so it's unchanged.

Step 4's review (Sol, medium) found five regressions, each now with a spec that failed before the fix:

- A new `resources` array with the same resources reordered kept the old order: the "nothing changed"
  check ignored key order. It now requires the same order. (Events can't be reordered this way, on
  `main` either: their store keys are numeric ids, ordered by number, and kept by public id.)
- A plain object with symbol keys compared equal to one with other symbol values (`for...in` skips
  them), so a resource kept its old `extendedProps[symbol]`. Such objects are never equal now.
- A kept resource held its own equal copy of an object the app now shared between resources (a
  `department` given to both), splitting an unordered `resourceGroupField` group. Parsed items are
  now compared one level deep (`ui`, `range`), and what's below, the app's own values, by identity.
- My `view.getOption()` fallback also applied to options given as `undefined` for the view. It now
  applies only to the data options. (A view's own data option, `views: { x: { resources } }`, which
  never had an effect, now reads as the calendar's.)
- Change handlers got raw values for every option, so a plugin's `Number` option arrived a string.
  They get the refined value, and the raw one only for data options.

Step 5 (approved by the owner): fetched events keep their internal ids, by public id, and their
objects if unchanged. A refetch with the same events, sync ms before → after: week view, 150 events,
Preact 9.3 → 4.1, React 14.2 → 4.3; resource timeline, 400 events, Preact 14.5 → 7.0, React
27.4 → 6.0. The owner asked for changelog entries on the elements kept and on `EventApi` objects
from before a refetch working (a fix). Also fixed: two events with the same `id` in a new array lost
one (on `main` too), as each reused id is now taken once. Specs: `event-sources/refetch-keeps-events.ts`,
six failing before.

Step 5's review (Sol, medium) found four bugs, each now with a spec that failed before the fix:

- An `EventApi` object from before a refetch computed date changes from its old dates: `setStart()`
  took the delta from them and applied it to the refetched event. On `main` too, with two `EventApi`
  objects for one event (no refetch needed). Its changing methods now take the event as it is first
  (`takeCurrent`).
- Two events sharing a public id swapped internal ids on a refetch, so removing one through its old
  `EventApi` removed the other: the id maps kept one id per public id. They keep all, in order.
- A public id such as `constructor` found `Object.prototype`'s property in the id maps, so two such
  events collapsed into one. The maps have no prototype now.
- A drop or resize after a refetch during the interaction applied the interaction's snapshot, bringing
  back fields the refetch changed (and on `main`, where a fetch made new ids, it duplicated the event:
  #7067). The mutation is now applied again to the events as they are at the drop
  (`rebaseInteractionEvents`), for a drop in the same calendar. Without an `id`, a refetched event
  can't be matched, so that case still duplicates.

The full verify of step 5's review fixes failed the touch `longPressDelay` test once in React; it
passed three of three runs alone (the load flake seen before).
