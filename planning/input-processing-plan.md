# Input processing: options, sources, events and resources (2026-12-10)

How a calendar takes its inputs (the options a framework or `resetOptions` passes, `setOption`, and
the `events`, `eventSources` and `resources` collections), decides what changed, and refines it. What
is duplicated, what is broken, and a plan. Priorities as for the hit system: readability, then bugs,
then min+gzip size. Signals are the long-term model; nothing here waits for them, and each step leaves
code that maps onto them (see the last section).

## For your review

- **Bug, confirmed, filed: a new `events` value removes every `eventSources` source**
  (`fullcalendar-architecture/planning/bugs/events-change-drops-event-sources.md`, `later`). On `main`
  too, with a `BUG:` comment. Fixed by step 2.
- **Bug, confirmed, already filed: an option removed from the options keeps its value**
  (`bugs/removed-option-stays.md`, no release set). Fixed by step 1, which compares the user's layers
  key by key, removals included.
- **Decided (owner, 2026-12-10): `locales` follows the one rule too**, overruling the 2026-12-01
  decision in `bugs/english-locale-override.md` (made on a misunderstanding of the problem). Fixes
  #7701 for an inline array of stable locale objects, such as `locales={[esLocale]}`: a new array
  holding the same locale objects no longer builds a new date environment and calls `datesSet` again.
  A locale built inline (`[{ ...enLocale, moreLinkText }]`) is still a change on each render. After
  step 1, update or remove that decision, and the docs queue's "stable `locales` array" entry.
- **Not proposed: refining lazily.** See "Lazy or eager" below.
- **Not proposed now: reusing unchanged events and resources item by item.** See step 4.

## How it works today

1. **The drivers pass options in.** React: `store.update(props)` on every render, the whole props
   object. Vanilla: `resetOptions(options)` or `setOption(name, value)` (a `SET_OPTION` action, into
   `dynamicOptionOverrides`). Vue: a deep watcher calls `resetOptions(all)`, plus one deep watcher per
   `OPTION_IS_COMPLEX` name calling `resetOptions({ name }, [name])`. Angular: `ngDoCheck` diffs every
   input against a snapshot (deep-copied and deep-compared for `OPTION_IS_DEEP` names) and calls
   `resetOptions(all, changedNames)`. The web component and LWC call `resetOptions(all)`.
2. **The refiner (`options/refiner.ts`) merges, then diffs.** Unless both override objects are the
   same as last time (never, for React), it merges every layer (base defaults, plugin defaults, locale
   defaults, the user's options and dynamic overrides; about 205 keys for a plain calendar), filters
   unknown keys, and compares each merged key with the previous merged value: by identity, else by a
   comparator (`OPTION_COMPARATORS` plus the plugins' `optionComparators`), else by `.parts` (merging
   builds new combined functions, tagged with the functions they combine, so they can be recognized).
   Changed keys are refined again; the rest keep their refined value, so refined values keep their
   identity. Then the same again for the current view, with the view's layers, a second comparison
   against the calendar's raw values, and a fallback to the calendar's refined value.
3. **Everything downstream keys on whole objects.** `memoize` and `memoizeObjArg` in the store and
   refiner (16 sites) rebuild from `calendarOptions`, the calendar context or the raw override objects:
   any option change rebuilds the toolbar, view specs, business hours, event UI bases and the view
   context (verified for the toolbar and business hours).
4. **Change handlers compare again.** After the data is built, `reduceLate` compares each handled
   option's refined value with the previous one (plus names forced by `resetOptions`), and the time
   zone separately.
5. **Collections reconcile their own way.**
   - `events` and `eventSources`: their handler matches current sources to the new inputs by raw
     identity, removes the rest, adds new ones. A lone array source replaced by an array is re-parsed
     in place (`RESET_RAW_EVENTS`), every event in it, reusing ids by public id.
   - `resources`: a new raw value makes a new source, fetched again, every resource re-parsed.
   - Event sources and the resource source are parsed the same way in two copies
     (`parseEventSource`, `parseResourceSource`: string to URL, array or function to its key, refine,
     find the def), and fetched with the same bookkeeping in two copies (`latestFetchId`,
     `isFetching`, `fetchRange`).
6. **Output callbacks compare too.** `propSetHandlers` (`datesSet`, `eventsSet`, `resourcesSet`) run
   in `CalendarInner`'s commit when their data's identity changed. That's the mirror image of step 4
   and runs at a different time for a reason (callbacks after commit); it stays as is.

So "did this input change" is decided in up to six places for one option, by four different rules
(identity, a named comparator, `.parts`, the wrappers' deep compare), and the list of options that
need more than identity is kept four times: `OPTION_COMPARATORS`, the plugin `optionComparators`,
`merge.ts`'s `customMergeFuncs` ("somewhat tracks"), and the wrappers' `OPTION_IS_COMPLEX` /
`OPTION_IS_DEEP`.

## Lazy or eager

Refinement is eager but incremental: only changed keys, and only the current view's options. Making
it lazy (refine on first read) wouldn't help:

- Refiners are cheap: most are identity, `String`, `Number`; formatters are the costly ones.
- What costs is the work around them. An unchanged reset (a React render that changes nothing)
  takes about 180 µs, measured in Chromium on a timeGrid calendar: two full merges, the refiners maps
  spread twice (about 340 keys each), and 205 comparisons. One changed option takes about 350 µs.
- Refined values must keep their identity: memo keys and render-hook call counts depend on it. Lazy
  getters or proxies would make that harder.

Step 1 makes the unchanged render cheap by comparing the user's own options (tens of keys) first.

## The plan

Each step ships on its own, with specs first (`it.fails` for bugs), full suites in both runtimes,
DOM snapshots and a Sol review, as for the hit system.

### Step 1: one equality rule, applied to the user's options before merging

- **`isInputEqual(a, b)`**: identical; or two `Date`s with the same time; or two arrays whose items
  are identical (or equal `Date`s); or two plain objects whose values are `isInputEqual`. One rule for
  every option and every plugin's: the value's shape decides the depth, not the option's name. Arrays
  don't look inside their items, so a new `events` array of new objects is still a change, as today.
  Plain objects nest at most a few levels (`buttons` is the deepest, at two); a cap guards against a
  cycle.
- **The refiner diffs layers, not merged output.** The changed keys are those whose value in the
  user's options or dynamic overrides isn't `isInputEqual` to last time, including keys added or
  removed (fixes `removed-option-stays.md`), plus names forced by `resetOptions`. No changed key: return
  the previous options data (the common React render). Otherwise merge, and refine only the changed
  keys. When a base layer changes (plugins, locale), every key whose merged value isn't identical is
  refined again, which is what happens today in effect: a locale change re-renders everything anyway.
- **One function for the calendar and view passes.** The view's options are the calendar's refined
  values, plus the keys the view's own layers set, merged and refined. That replaces the second
  comparison against the calendar's raw values.
- **The refiners maps are built once per plugin set**, not on every pass.
- **Gone:** `.parts` on combined functions and `isMergedPropsEqual`, `OPTION_COMPARATORS`, the
  `optionComparators` plugin hook (added on this branch, not on `main`, so no API change), the
  `buttons` comparator, `isMaybeDateRangeInputsEqual`, and the first of the two merges (it only read
  `locale` and `locales`). `resetOptions(options, names)` deletes each named option absent from
  `options` (the other half of `removed-option-stays.md`).
- **Behavior change:** a new but equal plain object or array is no longer a change for any option
  (today only for the listed ones). For example, an inline `eventTimeFormat={{ hour: 'numeric' }}` no
  longer builds a new formatter and re-renders the calendar on each React render. `locales` included
  (decided above).
- **Risk:** medium. This is the core of option handling, so the specs come first: removals, an
  equal-but-new value per kind (object, nested object as in `buttons`, array, date range), forced
  names, view-level overrides of a calendar option, a locale change keeping unrelated options'
  identity. Render-hook counts in the existing suites catch identity regressions.

### Step 2: change handlers read the refiner's changed keys

- The refiner returns the keys it refined (step 1 knows them). `reduceLate` runs the handlers for
  those keys instead of comparing previous and new values, and `takeOptionsForHandling` goes. The time
  zone check reads the same set.
- `events` and `eventSources` share one handler, which reconciles `[events, ...eventSources]`
  against the current sources (fixes `events-change-drops-event-sources.md`). The in-place reparse of
  a lone array source becomes: any array source replaced by an array at the same position.
- **Risk:** low. The handlers today fire only on a refined value's identity change, and the three
  handled options refine by identity, so the set is the same.

### Step 3: event sources and the resource source share parsing and fetching

- One module for what both do: normalizing a source input (a string is a URL; an array or function
  goes under `events` or `resources`), refining it, finding its def (later plugins first), and the
  fetch bookkeeping (start a fetch with a new id, accept only the latest id's response).
- The resource source defs stay a module registry, unlike event source defs (a plugin hook). Making
  them a plugin hook is out of scope.
- **Risk:** low. Scheduler likely gets smaller.

### Step 4 (approved 2026-12-10): reuse unchanged items in collections

Measured first: one event changed with `setProp` calls `eventContent` once, but the same change made
with `events.map(...)` calls it for every visible event (224 in a 300-event month, 343 in a 400-event
resource timeline, where React takes 167 ms to settle instead of 33). The views already re-render
only events whose def or instance object changed; an array swap just never gives them unchanged ones.
Changing one resource with `resources.map(...)` re-renders every event too.

- **Events, on an array swap:** parse as today, then keep the existing def or instance wherever the
  new one is equal (`isInputEqual`, the options' rule), and the existing store if nothing changed.
  Comparing what was parsed, not the raw input, keeps today's semantics: an event changed with the
  API (`setProp`, a drop) differs from its fresh parse, so it's replaced, as today. Recurring
  instances get new ids on each expansion, so only their defs are kept.
- **Resources, on any response:** the same, by resource id. A resource with business hours, or
  without an id, is always new (its parsed business hours and private id are new each time).
- **Not fetched events:** a fetch makes new ids for every event, so nothing would match. Reusing ids
  there is a behavior change (a selected event would stay selected across a refetch); a follow-up.
- `keepEqualInputs`, the refiner's helper for this, moves to `util/object.ts` as `keepEqualValues`.
- **Found while measuring: the options objects.** `events` is an option, so a new array made new
  calendar and view options objects, and everything keyed on them (the context, the event UI
  defaults, business hours, the toolbar) rebuilt, re-rendering every event anyway. So the options
  that give the calendar its data (`initialEvents`, `events`, `eventSources`; the scheduler's
  `initialResources`, `resources`, through a new `dataOptionRefiners` plugin hook) are merged and
  compared like any option, and their change handlers run, but they aren't refined: the refined
  options stay the same objects when only they change. Their readers use the options as given
  (`getOption`).

### Step 5 (approved 2026-12-10): fetched events keep their ids

A fetch's events reuse the internal ids of the source's events with the same public id, as an array
swap already did, and go through the same keep-equal step. So an unchanged event keeps its objects and
element across a refetch, a selection carries over, and an `EventApi` object from before keeps working
(it looked up ids that no longer existed). Each reused id is taken once, so two events sharing a public
id don't collapse into one (which array swaps did, on `main` too).

### Not proposed

- **One abstraction for options and collections.** Options are keyed by name with layered merging;
  collections are lists matched by identity or id, parsed with context. They share a vocabulary
  (raw, refined, reuse what's unchanged) and the equality rule, but one generic reconciler would be
  harder to read than two small ones.
- **Removing the wrappers' deep-watch lists.** Vue and Angular see in-place mutations, which no rule
  in core can (same identity). They stay. Both lists name the same five options; they could share one
  export from `fullcalendar`, but they're in different packages with their own conventions, so it's
  small value.
- **Narrower memo keys downstream** (toolbar, business hours, event UI on just the options they
  read). It's cheap, but it pays off only once the contexts are granular; today any option change
  re-renders every view component through the view context. With signals, it's the default.

## Toward signals

Each step maps onto signals directly: step 1's per-key diff of the user's layers is one signal per
option, its changed-key set is what those signals' subscribers would see, and step 2's handlers become
effects on the three collection options. Nothing here adds a structure that signals would have to
undo.
