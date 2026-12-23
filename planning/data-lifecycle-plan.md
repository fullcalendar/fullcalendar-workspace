# Data lifecycle: options, fetching, plugins, the store's late stage (2026-12-23)

Status: proposal, not built. Phase 4 of [refactor-phasing.md](refactor-phasing.md) (items 5, 10, 9 and
11 of the second architecture pass), plus the two small wins from its phase 0. It is to be reviewed
before any step is built. "Today" means 7.1.5. "Branch" is `54876c9e7`.

Scope, all under `standard/packages/preact/src/` unless a path says otherwise:

- `options/refiner.ts`, `options/merge.ts` (what `setOption` does to the value given at creation);
- `data-sources/source.ts`, `store/reducers/event-sources.ts`, `store/reducers/event-store.ts`,
  premium `resource/store/reducers/resource-source.ts`, `icalendar/src/event-source-def.ts`;
- `plugins/plugin-system.ts`, `plugins/plugin-types.ts`, premium `adaptive/print-listeners.ts`;
- `store/CalendarStore.ts` (the dates stage, the events stage, the late stage),
  `calendar/CalendarInner.tsx`;
- `toolbar/parse.ts` and `getButtonState()` in `api/CalendarApiImpl.ts`.

Not in scope: `Scroller.tsx` and anything else held for FullGrid; the store's shape (settled, see
"What earlier plans settled").

## Summary

Five small things, in eight commits after the one that adds the specs. Each removes a place where the
same fact is written twice, or recorded at the wrong moment.

1. **`setOption` replaces what the developer gave at creation.** Today it joins: `eventClass: 'a'`, then
   `setOption('eventClass', 'b')`, gives `a b`. It becomes `b`, as in v6. Plugins' and themes' values
   still join. This is the change Adam approved. `setOption('views', …)` is ignored today; it starts
   working.
2. **The toolbar and `getButtonState()` get a button's text and hint from one pair of functions.**
   Today each computes them itself and they disagree in four ways.
3. **A plugin's init can return its cleanup.** The adaptive plugin adds an `_unmount` handler on every
   mount and never removes one.
4. **Each plugin extension point is declared once,** in one table, in place of five lists. On a
   minified bundle of the source this saved 568 B min+gzip, and gave the same hooks on 2,000 random
   plugin sets.
5. **A source records the dates it asked for, when it asks.** Today it records the dates of the last
   answer. That is the whole cause of the stale resource response.
6. **The store says when the dates moved,** and the event sources, the event store and the resource
   source act on that. Today each has its own copy of a list of five action names, and an option that
   moves the dates is on none of them: nothing is fetched and recurring events aren't expanded. The
   time-zone rewrite at the end of the reduction moves into the events stage, where it belongs, so
   `loading(true)` is reported for its refetch.
7. **`CalendarInner` becomes a plain function component.**
8. **Optional, last: a source def can keep something between fetches,** so the iCalendar feed stops
   writing into the source's `meta`.

Steps 5 and 6 were prototyped on copies of five files: B1, B2 and B3 below fixed, 36 fewer lines, and
on a minified bundle 58 B smaller (standard) and about 21 B smaller (the resource plugin). On 240
random sequences of navigation, fetch answers, refetches and added events, the prototype and the
current code gave identical logs: the same fetch calls, the same `loading` calls, the same events after
every step.

**Where this differs from the phasing doc.** It asked for "building state apart from publishing it".
That is already so: `reduce()` returns a new state and data, the drain installs them, effects are
queued and one notification goes out per drain (phase 9). The one place that writes to state after it
is built is the time-zone block in `reduceLate`. For dates there is no late rewrite at all; the date
problem is the three lists. So the store part of this plan is two moves, not a new shape. An effects
layer and an actions layer were both built on this branch and then removed for size (below); this
plan does not bring either back.

**Still open, for Adam:** whether a `views` entry should replace the developer's top-level value too.
Recommendation: no, keep joining there. See "The `views` option".

## Bugs found

Measured 2026-12-23 in Node, by calling the real functions: the branch's source bundled with esbuild,
and the published `fullcalendar@7.1.5` and `fullcalendar-scheduler@7.1.5` global bundles with a minimal
`window`. Nothing was run in a browser (step 0 does that). Where 7.1.5 was not run, it says so.

### B1. A slow resource response replaces the resources of the dates in view

`refetchResourcesOnNavigate: true`, a week view, a `resources` function that answers late. Same result
on 7.1.5 and the branch:

| Step | Dates in view | `source.fetchRange` | Fetching | Resources shown | Fetches |
|---|---|---|---|---|---|
| A answered | May 31 to Jun 7 | A | no | for A | 1 |
| `next()` | Jun 7 to 14 | A | yes | for A | 2 |
| `prev()`, B not answered yet | May 31 to Jun 7 | A | yes | for A | 2 |
| B answers | May 31 to Jun 7 | **B** | no | **for B** | 2 |
| `next()` again | Jun 7 to 14 | B | no | for B | 2 |

At the third row the calendar is back on A and asks whether A needs fetching. `fetchRange` still says
A, because it is only written when an answer arrives, so nothing is fetched. B's answer is the answer
to the latest fetch, so it is taken, while A is on screen.

Events, same sequence: `prev()` starts a third fetch (a source that is fetching always counts as
needing one), B's answer is outdated and ignored, and A's second answer is shown. Fetch calls
`05-31, 06-07, 05-31`, the same with `lazyFetching` on and off. `event-sources/navigation.ts` pins this
(#4975).

### B2. An option that moves the dates fetches nothing and expands nothing

The dates stage rebuilds the date profile whenever the generator changes, under any action. The three
reducers that react to new dates only look at the action's name. Branch; the `visibleRange` and
recurring cases were also run on 7.1.5, with the same result.

| Change | Dates in view after | What was fetched |
|---|---|---|
| `dayGridWeek`, `setOption('firstDay', 3)` | Jun 3 to 10 | still May 31 to Jun 7 |
| `setOption('visibleRange', Jul 1 to 4)` | Jul 1 to 4 | still Jun 1 to 4 |
| `setOption('dayCount', 10)` | Jun 3 to 13 | still Jun 3 to 5 |

A `gotoDate()` to the date already shown then fetches the right range.

Recurring events: a daily event, `dayCount` 2 changed to 5. The view shows Jun 3 to 7 and the event
store holds occurrences on Jun 3 and 4. The other three appear after the next navigation.

Resources with `refetchResourcesOnNavigate`: `setOption('firstDay', 3)` moves the dates and doesn't
fetch.

### B3. `loading(true)` is not reported for a time-zone refetch

`setOption('timeZone', …)` with a settled function source. The refetch is started in the last stage of
the reduction, after the stage that compares "was loading" with "is loading". So `loading` is called
with `false` when the answer arrives, and never with `true`. A plugin reducer running in that reduction
sees `isFetching: false` on a source that the installed state says is fetching.
`event-sources/data-layer-order.ts` pins the `[false]`, with the comment "only the end". Branch; not
run on 7.1.5.

### B4. `setOption('views', …)` is ignored

`views: { dayGridMonth: { eventClass: 'from-creation' } }`, then
`setOption('views', { dayGridMonth: { eventClass: 'from-setOption' } })`. `getOption('views')` returns
the new object and the view keeps `from-creation`. The view specs are built from the creation options
only (`refiner.ts:202`). Same on 7.1.5.

### B5. `getButtonState()` disagrees with the toolbar

`buttons: { today: { text: 'Now', hint: 'Jump to now' }, dayGridWeek: { text: 'W', hint: 'Week view' },
next: { hint: (unit) => 'Forward one ' + unit } }`, `prevYearText: 'PY'`, `nextYearText: 'NY'`. Branch:

| Button | Toolbar: text, hint | `getButtonState()`: text, hint |
|---|---|---|
| `today` | Now, Jump to now | **Today, This Month** |
| `next` | Next, Forward one month | Next, **Next Month** |
| `nextYear` | NY, Next Year | **PY**, Next Year |
| `dayGridWeek` | W, Week view | W, **W view** |
| `prev`, `prevYear`, `dayGridMonth` | agree | agree |

On 7.1.5: `nextYear.text` is `PY`, and `today` is `Today`, `This Month`. The `nextYear` line is a typo
(`CalendarApiImpl.ts:513`). The rest: the API reads `buttons[name].text` for view buttons only, and
`buttons[name].hint` for none. `getButtonState()` is what `CalendarController`, the Vue hooks and every
shadcn and MUI toolbar render from.

### B6. The adaptive plugin's cleanup piles up

`adaptive/print-listeners.ts` calls `calendarApi.on('_unmount', …)` in its init and never `off`. Five
mount and unmount cycles on one calendar (function level, branch; the file is the same on 7.1.5):

| Cycle | `_unmount` handlers on the emitter | Cleanup runs so far |
|---|---|---|
| 1 | 1 | 1 |
| 2 | 2 | 3 |
| 3 | 3 | 6 |
| 5 | 5 | 15 |

`window.addEventListener` is called 10 times and `removeEventListener` 30. Each stale handler also
holds that mount's whole `CalendarData`, which is what the plugin keeps in its list; it only needs the
emitter.

### Seen, and left alone

- Resources are not fetched again on a `timeZone` change, though a `resources` function is given the
  zone and offset strings. Events are. Question 6.
- `setOption`'s layer sits above the creation options for good: `setOption('weekends', false)` then
  `resetOptions({ weekends: true })` leaves `false`. v6 did the same. React never mixes the two.
- `event-sources/option-change-handlers.ts` updates a kept source in place (`Object.assign(match, …)`),
  outside a reduction. Deliberate (nothing to render). Step 8 removes half of the reason.
- `calendarApi._eventTimeZone` is memory on the API object. Recent and deliberate.

## What's there

### Options

`refineOptionLayers` takes default layers and user layers:

```ts
// defaults: joined with mergeCalendarOptions
[BASE_OPTION_DEFAULTS, ...pluginHooks.optionDefaults, viewSpec.optionDefaults, localeDefaults]

// the developer's: joined with mergeUserOptions (refiner.ts:294)
[optionOverrides, viewSpec.optionOverrides, dynamicOptionOverrides]   // creation, `views`, setOption
```

Both merges use the same rule for three families of option: class options join, a `*Content` option
falls back to the earlier one when the later returns `true`, and lifecycle callbacks both run. They
differ only for `buttons`. Everything else is last wins. So the developer's three layers join each
other exactly as plugins join.

Measured, branch and 7.1.5: `eventClass: 'a'` with `views` giving `d` and `m` renders `a d m`.
`setOption('eventClass', 'b')` renders `a d m b`, and `getOption('eventClass')` returns `a b`.

Scalars already replace, and `setOption` already beats a `views` entry:
`views.dayGridMonth.weekends: false`, then `setOption('weekends', true)`, gives `true`.
`setOption(name, undefined)` already unsets a scalar, the view's value included.

### Fetching

`data-sources/source.ts` is shared by event sources and the resource source since the input-processing
plan. A source has `isFetching`, `latestFetchId` and:

```ts
fetchRange: DateRange | null // of the latest response. Also marks that one has come
```

Events need a fetch when `!lazyFetching || !fetchRange || isFetching || the dates are outside
fetchRange`. Resources need one when `refetchResourcesOnNavigate && !ignoreRange && (!fetchRange ||
fetchRange isn't the dates)`. Both take an answer only if it is for `latestFetchId`.

The two rules read the same field and mean different things by it. For events, "the last answer" is
safe because of the `isFetching ||` clause. Resources have no such clause, which is B1.

The checks run on five action names, written out three times, each with the same comment:

```ts
case 'PREV': // TODO: how do we track all actions that affect dateProfile :(
case 'NEXT':
case 'CHANGE_DATE':
case 'CHANGE_VIEW_TYPE':
case 'REFRESH_DATE_PROFILE':
```

at `event-sources.ts:72` (fetch), `event-store.ts:55` (expand recurring events) and premium
`resource-source.ts:49` (fetch). `reduceDateProfile` has its own switch on the same names, which is the
one place that needs them.

The iCalendar def fetches the whole feed once and expands it for each range asked. It keeps the feed
on the source's `meta` (`meta.internalState`, "HACK. TODO: use classes in future") by writing to it in
place, and `option-change-handlers.ts` merges old and new `meta` so that survives ("a plugin may keep
what it fetched there").

### Plugins

A hook is named in five places: `PluginInput`, `PluginHooks`, `refinePluginDef`, the starting object in
`buildPluginHooks`, and `combineHooks` (twice on its line). There are 33. The file opens with "TODO:
easier way to add new hooks? need to update a million things".

How hooks combine, as `combineHooks` has it:

| Kind | Hooks |
|---|---|
| A list, in plugin order (19) | `reducers`, `isLoadingFuncs`, `contextInit`, `eventDefMemberAdders`, `isDraggableTransformers`, `eventDragMutationMassagers`, `eventDefMutationAppliers`, `dateSelectionTransformers`, `datePointTransforms`, `dateSpanTransforms`, `viewPropsTransformers`, `externalDefTransforms`, `viewContainerAppends`, `eventDropTransformers`, `componentInteractions`, `calendarInteractions`, `eventSourceDefs`, `recurringTypes`, `optionDefaults` |
| A map, later plugin wins a key (7) | `eventRefiners`, `eventSourceRefiners`, `optionChangeHandlers`, `listenerRefiners`, `optionRefiners`, `dataOptionRefiners`, `propSetHandlers` |
| One value, the later plugin's (2) | `isPropsValid`, `cmdFormatter` |
| One value, the earlier plugin's (3) | `initialView`, `elementDraggingImpl`, `scrollerSyncerClass` |
| Its own rule (2) | `views` (`mergeViewOptionsMap`), `premiumReleaseDate` (the latest) |

Order: each plugin, then its `deps`, then the global plugins. A plugin named twice counts once.

`contextInit?: (context: CalendarContext) => void` runs once per mount, in `CalendarInner`'s mount
effect. There is no matching teardown, so a plugin listens for the `_unmount` event that
`CalendarInner` triggers.

### The store

`reduce()` runs one action through eleven stages. Stage 10 builds `CalendarData`. Stage 11,
`reduceLate`, then does two things:

```ts
if (isNewTimeZone) {
  let prevEventTimeZone = calendarApi._eventTimeZone

  // HACK
  newState.eventSources = newData.eventSources = reduceEventSourcesNewTimeZone(newData.eventSources, dateProfile, newData)
  …
  newState.eventStore = newData.eventStore = expand(eventStore)
  newState.renderableEventStore = newData.renderableEventStore = …
}
// then: the change handlers of the options that changed
```

The first writes three fields of the state and the data that stages 5 and 6 produced and that stages 7
to 10 already read. The second has to be last (the handlers are given the finished data).

`CalendarInner` is a function component that makes one `CalendarInnerState` class instance in
`useState`, assigns `inner.props = props` on every render, and calls its `render()`, `didMount()`,
`didUpdate()` and `willUnmount()` from two effects. It is a class component written by hand.

### What makes it hard

1. **The option layers can't tell "the same option, written again" from "a second party adding to
   it".** `setOption` is the first, a plugin is the second, and both go through one join.
2. **"What was fetched" is recorded at the wrong moment,** and each side covers for it differently.
3. **"The dates moved" isn't a fact anyone can read.** It is inferred from action names, in four
   files, and the inference is wrong for option changes.
4. **One stage edits finished state.** Everything between stage 6 and stage 11 saw the sources and
   events as they were before the zone changed.
5. **Adding a hook means five edits,** and a missed one is silent: the hook is dropped by
   `refinePluginDef` or by `combineHooks`.
6. **Init has no cleanup,** so cleanup is an event, and nothing removes the listener.

## What earlier plans settled

Not reopened here.

- **[phase-8-reducer-purity.md](phase-8-reducer-purity.md):** effects (`loading`, the change handlers'
  dispatches) are queued and run after the reduction; in React they are held until mount. Fetching
  stays inside the reduction: server rendering and same-render results depend on it.
- **[phase-9-store.md](phase-9-store.md):** `createCalendarStore` and its eleven stages with
  checkpoints at fixed points; one notification per drain; `getOption()` sees new raw options during a
  dispatch while `getCurrentData()` returns the previous data. Two layers were built and then removed
  for size: reducers that describe fetches as effects (`6fad9452b`, saved 297 B standard and 56 B
  scheduler by going) and `store.actions` (`4e9e212d8`, saved 468 B and 187 B). `1ae99955d` made the
  store and the refiner closures (saved 479 B): class members don't minify, closure locals do.
- **[phase-11-contexts-and-store-reads.md](phase-11-contexts-and-store-reads.md):** the reduction runs
  during React's render and stays there. No `useSyncExternalStore`, no transactional store.
- **[input-processing-plan.md](input-processing-plan.md):** one equality rule (`isInputEqual`), applied
  to the developer's layers before they are merged; the refiner's reuse and its changed-names list;
  `data-sources/source.ts` shared by both kinds of source (`a39970819`).
- **[data-model-plan.md](data-model-plan.md):** `reconcileList` and `matchEntries` for events, resources
  and event sources; one live API object per record.
- **[refactor-roadmap.md](refactor-roadmap.md) ground rules:** public options and their meaning, the
  API objects and rendered DOM don't change. Callback timing may shift a little. Render-hook counts
  may go down, never up.
- **[follow-ups.md](follow-ups.md) item 2** is the options question. Adam answered the `setOption` half
  on 2026-12-23; the `views` half is below.

## The proposed shape

### 1. Options: `setOption` replaces

One function in `options/merge.ts`, used for the last of the developer's layers:

```ts
/*
The developer's options with what setOption() gave since. A value given again replaces the earlier
one, whatever kind of option it is. `buttons` is still per button, per property, as it always was
*/
export function replaceOptions(options: CalendarOptions, laterOptions: CalendarOptions): CalendarOptions {
  let res = { ...options, ...laterOptions }

  if (options.buttons && laterOptions.buttons) {
    res.buttons = mergeMaybePropsDepth1(options.buttons, laterOptions.buttons)
  }

  return res
}
```

and one line of `refineOptionLayers` changes:

```ts
// before
let userOptions = filterKnownOptions(mergeUserOptions(...userLayers), refiners, dataRefiners)

// after: the last layer is setOption's
let userOptions = filterKnownOptions(
  replaceOptions(mergeUserOptions(...userLayers.slice(0, -1)), userLayers[userLayers.length - 1]),
  refiners,
  dataRefiners,
)
```

The result still joins the default layers (`mergeCalendarOptions(...defaultLayers, userOptions)`), so
a plugin's or a theme's value is kept. The reuse and changed-names logic below that line is untouched.

`setOption('views', …)`: the view specs are built from
`'views' in dynamicOptionOverrides ? dynamicOptionOverrides.views : optionOverrides.views`.

Old against new, run on a copy of `refiner.ts` with that change:

| Case | Today | Proposed |
|---|---|---|
| created `a`; `setOption` `b`; `getOption`; `setOption` `c`; `setOption` `undefined` | `a`; `a b`; `a b`; `a c`; `a` | `a`; `b`; `b`; `c`; none |
| a theme plugin gives `T` (and `TV` in the view), created `a`, `views` give `d`, `m`; then `setOption` `b` | `T TV a d m`; `T TV a d m b` | `T TV a d m`; `T TV b` |
| `eventDidMount` at creation, then another by `setOption` | both run | the new one |
| `eventContent` at creation, then one that returns `true` | the creation's content | the default content |
| `buttons: { today: { class: 'ca' }, next: { text: 'N' } }`, then `setOption('buttons', { today: { text: 'B' } })` | `today` has both | the same |
| a scalar | replaces | the same |

Second row: `setOption` also replaces what the developer's `views` entry gave for that option. That
follows from where its layer already sits (it beats a view's scalar today), and v6 did the same.
Question 1 asks the reviewer to confirm it.

`buttons` stays per button: `toolbar/button-options-merging.ts` pins it, and v6 merged `buttonText`,
`buttonIcons` and `buttonHints` the same way.

Not proposed: moving `setOption`'s value into the creation layer (that would change scalar precedence
over `views`), or restructuring the refiner. It was rebuilt in the input-processing plan and has a
600-line spec.

### The `views` option

By the same principle, a `views` entry would replace the developer's top-level value: v6 did. Today it
joins, and the theme components rely on that.

**What relies on it.** The shadcn and MUI components, the default-UI fork templates and the components
the `@fullcalendar/theme-fork` CLI writes for React, Preact and Angular all pass the theme as props:

```tsx
<FullCalendar
  {...theme.optionDefaults}
  {...restOptions}
  views={mergeViewOptionsMap(theme.views, userViews)}
/>
```

Each theme sets some class options both at the top level and in a view, and needs both applied:

| Theme | Class options set at both levels |
|---|---|
| classic | 9: `listItemEventClass`, `listItemEventBeforeClass`, `listItemEventInnerClass`, `rowEventClass`, `rowEventInnerClass`, `rowEventTimeClass`, `rowEventBeforeClass`, `rowEventAfterClass`, `slotHeaderClass` |
| forma | 6: `listItemEventClass`, `listItemEventInnerClass`, `rowEventClass`, `rowEventInnerClass`, `dayHeaderInnerClass`, `slotHeaderClass` |
| monarch | 6: `listItemEventClass`, `listItemEventBeforeClass`, `listItemEventInnerClass`, `rowEventClass`, `rowEventInnerClass`, `dayHeaderInnerClass` |
| pulse | 7: `listItemEventTimeClass`, `listItemEventTitleClass`, `rowEventClass`, `rowEventInnerClass`, `className`, `tableBodyClass`, `slotHeaderInnerClass` |
| breezy | 6: `rowEventClass`, `rowEventInnerClass`, `dayHeaderClass`, `dayCellClass`, `slotHeaderInnerClass`, `resourceDayHeaderClass` |

Run on the copy: props shaped like a fork's, `listItemEventClass: 'theme-top'` with
`views.dayGrid.listItemEventClass: 'theme-dayGrid'`. Today, and with step 1: `theme-top
theme-dayGrid`. With views replacing: `theme-dayGrid`. The theme's top-level class is gone from that
view.

**Could those components pass the theme as a plugin instead?** Mechanically, yes.
`createEventCalendarOptions(params)` already returns `{ optionDefaults, views }`, which is a plugin
without a name, and `theme-*-tailwind/src/index.ts` already is that plugin. The `plugins` array's
identity is already made stable by `isInputEqual`. But:

1. **It can't reach code that is already in people's repositories.** The fork CLI is released, shadcn
   components are copied into apps, and both pass props. On upgrade those apps would lose the theme's
   top-level class in the views above, with no error.
2. **It changes those components' own rule.** Today an app's top-level prop replaces the theme's (a
   plain spread, and `jsx.ts` documents it). From a plugin, the theme's value would join the app's.
3. **The icon options are spread last** in those components so they override. As plugin defaults they
   would become fallbacks.
4. **Cost:** the four fork writers (`jsx.ts`, `angular.ts`, `vue.ts`, `components.ts`), five themes
   across the shadcn, MUI and default-UI hand-compiled files, the fork docs, and the render tests.

**Recommendation: keep joining in `views`.** It can be said in one sentence that holds for every
layer: *`setOption` and `resetOptions` write an option again, so they replace; a `views` entry narrows
an option for one view, so for class, content and lifecycle options it adds to the calendar-wide
value, as a view type adds to the type it extends.* That is what 7.1.5 does and what the docs page for
view-specific options should say. Nothing in step 1 depends on this answer.

If Adam prefers replacing: it would be its own step after this plan, with the themes moved to plugins
first and a changelog note for forks, and not before the fork CLI can rewrite an existing fork.

### 2. The toolbar's button text and hint

A new `toolbar/button-text.ts`, read by `parse.ts` and by `getButtonState()`:

```ts
// what a button says: the developer's `buttons` entry, else the option for it, else its name
export function getButtonText(
  name: string,
  viewSpec: ViewSpec | undefined, // for a view's button
  options: CalendarOptionsRefined,
): string

/*
Its accessible label. A view's button is told its own text; `prevYear` and `nextYear` a year;
`today`, `prev` and `next` the unit the current view moves by
*/
export function getButtonHint(
  name: string,
  viewSpec: ViewSpec | undefined,
  options: CalendarOptionsRefined,
  navUnit: string | undefined,
): string
```

`parse.ts` keeps `ToolbarWidget` as it is: `buttonText` is `getButtonText(…)`, and `buttonHint` is a
string for view and year buttons and `(navUnit) => getButtonHint(name, undefined, options, navUnit)`
for the three that depend on the view. `getButtonState()` becomes a loop over the five navigation
names and the view specs calling the same two functions, with `toolbarProps.navUnit` as the unit, which
is the value `ToolbarSection` already passes.

The rendered toolbar doesn't change. `getButtonState()` changes to match it (B5's four rows).

### 3. A plugin's init returns its cleanup

```ts
// plugin-types.ts, PluginInput
contextInit?: (context: CalendarContext) => void | (() => void)
```

Additive: a plugin that returns nothing behaves as today. `CalendarInner` keeps what the inits return
and calls them on unmount, before it triggers `_unmount`, which stays for anything listening.

```ts
// adaptive/print-listeners.ts
let emitters: Emitter<any>[] = []

export function contextInit({ emitter }: CalendarContext): () => void {
  if (!emitters.length) {
    attachGlobalHandlers()
  }
  emitters.push(emitter)

  return () => {
    removeExact(emitters, emitter)

    if (!emitters.length) {
      removeGlobalHandlers()
    }
  }
}
```

### 4. Each extension point, declared once

`plugin-system.ts` becomes one table and a loop. This is the prototype that was measured:

```ts
type HookCombiner = (value0: any, value1: any) => any

const concat: HookCombiner = (list0, value1) => (value1 ? list0.concat(value1) : list0) // one, or a list
const assign: HookCombiner = (map0, map1) => ({ ...map0, ...map1 })
const takeFirst: HookCombiner = (value0, value1) => value0 || value1 // the earlier plugin's
const takeLast: HookCombiner = (value0, value1) => value1 || value0
const mergeViews: HookCombiner = (views0, views1) => (views1 ? mergeViewOptionsMap(views0, views1) : views0)

// every extension point, with how a plugin's value is added to those of the plugins before it
const HOOK_COMBINERS: { [Name in keyof PluginHooks]: HookCombiner } = {
  premiumReleaseDate: (date0, input1) => {
    let date1 = input1 ? new Date(input1) : undefined
    return date0 && date1 ? new Date(Math.max(date0.valueOf(), date1.valueOf())) : (date0 || date1)
  },
  reducers: concat,
  isLoadingFuncs: concat,
  contextInit: concat,
  eventRefiners: assign,
  // … 26 more lines of the same kind
  views: mergeViews,
  isPropsValid: takeLast,
  initialView: takeFirst,
}

export function buildPluginHooks(pluginDefs: PluginInput[], globalDefs: PluginInput[]): PluginHooks {
  let pluginNames: { [pluginName: string]: true } = {}
  let hooks = {} as PluginHooks

  for (let hookName in HOOK_COMBINERS) {
    let combine = HOOK_COMBINERS[hookName]
    hooks[hookName] = combine === concat ? [] : (combine === assign || combine === mergeViews) ? {} : undefined
  }

  function addDefs(defs: PluginInput[]) {
    for (let def of defs) {
      let { name } = def

      if (!name) {
        throw new Error('Plugin must specify a name')
      }
      if (def.majorVersionError) { // a plugin from an older major version, which can't work here
        throw new Error(def.majorVersionError)
      }

      if (!pluginNames[name]) {
        pluginNames[name] = true

        for (let hookName in HOOK_COMBINERS) {
          hooks[hookName] = HOOK_COMBINERS[hookName](hooks[hookName], def[hookName])
        }

        addDefs(def.deps || [])
      }
    }
  }

  addDefs(pluginDefs || [])
  addDefs(globalDefs)

  return hooks
}
```

`refinePluginDef`, the `PluginDef` type, the starting object, `combineHooks` and `compareOptionalDates`
go. The table's type makes a hook missing from it a compile error. `PluginInput` and `PluginHooks`
keep their shapes: the LWC wrapper reads `listenerRefiners` key names off plugin objects, and
`PluginInput` is public.

Measured: the file alone, 1,141 B to 769 B min+gzip. In a minified bundle of the standard source,
88,475 B to 87,907 B (saved 568 B; 3,468 B before gzip). On 2,000 random sets drawn from the five real
view and interaction plugins, three made-up ones with `deps`, and the six global plugins, both builds
gave the same hooks: same lists in the same order, same map keys in the same order. The only
difference is how "not set" is spelled for the five single-value hooks (`null` or `''` today,
`undefined` after). Every reader tests them for truthiness; step 4 checks that by grep.

### 5. A source records the dates it asked for

```ts
// data-sources/source.ts
export interface Source<Meta> {
  …
  fetchRange: DateRange | null // of the latest fetch, answered or not
}

export function startFetch<S extends Source<any>>(source: S, fetchId: string, fetchRange: DateRange | null): S {
  return { ...source, isFetching: true, latestFetchId: fetchId, fetchRange }
}

// for a response to the latest fetch
export function receiveFetch<S extends Source<any>>(source: S): S {
  return { ...source, isFetching: false }
}
```

`RECEIVE_EVENTS`, `RECEIVE_EVENT_ERROR`, `RECEIVE_RESOURCES` and `RECEIVE_RESOURCE_ERROR` lose their
`fetchRange` field: an answer is only taken for the latest fetch, whose range the source has.
`event-store.ts` expands a response's recurring events over `eventSource.fetchRange`.

That is all B1 needs. Resources' existing check, unchanged, now compares the dates in view with the
dates last asked for. Back on A with B pending, they differ, so A is fetched again and B's answer is
outdated: three fetches, A's resources shown, the same as events.

For events nothing changes. When a source isn't fetching, "last asked" and "last answered" are the
same range. When it is fetching, the `isFetching ||` clause decides, as today. The prototype confirmed
it (240 identical logs).

**Each side keeps its own one-line rule.** A shared `needsFetch(source, range, 'once' | 'covering' |
'same')` was prototyped first: it was 89 B larger on the standard bundle than today, where the
version without it is 58 B smaller. The two rules read one field that now means one thing, and that
is enough.

**Not proposed: dropping `isFetching ||` from the events' rule.** With the range recorded at the
request it is no longer needed for correctness, and without it a pending fetch that already covers the
new dates isn't replaced (one request fewer). But it changes how many requests ordinary navigation
makes: 122 of 300 random navigation sequences made different fetch calls without it. Question 4.

### 6. The dates stage says when the dates moved

`reduceDates` already has both facts. It returns one more value:

```ts
let builtProfile = dateProfile // the previous, or rebuilt because an option changed the generator
dateProfile = reduceDateProfile(dateProfile, action, currentDate, nowDate, currentViewData.dateProfileGenerator)

// the action navigated, or an option moved the dates
let datesChanged = dateProfile !== builtProfile ||
  !rangesEqual(dateProfile.activeRange, prevState.dateProfile.activeRange)
```

The first test keeps today's behavior for navigation, including `lazyFetching: false`, where
`gotoDate()` to the date in view fetches again. The second is by value on purpose: the generator is
rebuilt by options that don't move the dates (`weekends` in a month view, a `visibleRange` function
given again), and those must not fetch.

The events stage takes it, and the time-zone block moves into it from `reduceLate`:

```ts
function reduceEvents(prevState, prevData, action, optionsData, currentViewData, dateProfile, datesChanged, calendarContext) {
  let { timeZone, eventTimeZone } = optionsData.calendarOptions
  // the view's dates are other moments now, and the given events' own times may be
  let isNewTimeZone = Boolean(prevData) && (
    prevData.calendarOptions.timeZone !== timeZone ||
    prevData.calendarOptions.eventTimeZone !== eventTimeZone
  )
  let prevEventTimeZone = calendarApi._eventTimeZone // before anything is parsed in the new one

  let eventSources = prevState
    ? reduceEventSources(prevState.eventSources, action, dateProfile, datesChanged, isNewTimeZone, prevState.eventStore, calendarContext)
    : initEventSources(optionsRefiner.currentCalendarOptionsInput, dateProfile, calendarContext)

  let eventStore = prevState
    ? reduceEventStore(prevState.eventStore, action, eventSources, dateProfile, calendarContext)
    : createEmptyEventStore()
  let shownEventStore = prevState ? (prevState.renderableEventStore || eventStore) : eventStore

  // other dates have other occurrences. In another zone, the given events are read again too
  if (isNewTimeZone || datesChanged) {
    let expand = (store: EventStore) => expandRecurring(
      isNewTimeZone ? rereadEvents(store, prevEventTimeZone, calendarContext) : store,
      { kind: 'plain', range: dateProfile.activeRange },
      calendarContext,
      isNewTimeZone, // keeps edits
    )
    let isOneStore = shownEventStore === eventStore

    eventStore = expand(eventStore)

    if (isOneStore) {
      shownEventStore = eventStore
    } else if (isNewTimeZone) {
      shownEventStore = expand(shownEventStore)
    }
  }
  // … then, as today: shownEventStore while sources load and rendering isn't progressive, else eventStore
}
```

In `reduceEventSources`, the five cases and `reduceEventSourcesNewTimeZone` become one block at the
top, before the switch:

```ts
// the dates first: a response to a fetch they make outdated is ignored below
if (isNewTimeZone || datesChanged) {
  eventSources = fetchSourcesByIds(
    eventSources,
    filterHash(eventSources, (eventSource) => (
      isNewTimeZone ? doesSourceNeedRange(eventSource, context) : isSourceDirty(eventSource, activeRange, context)
    )),
    activeRange,
    isNewTimeZone, // a refetch
    context,
  )
}
```

`reduceEventStore` loses its five cases. The resource reducer is a plugin reducer, whose signature is
public, so it isn't handed a flag. It runs its own check on every action, which is one comparison of
two ranges:

```ts
// the dates first: a response to a fetch they make outdated is ignored below
source = handleRangeChange(source, dateProfile.activeRange, options.refetchResourcesOnNavigate, context)

switch (action.type) { … } // RECEIVE_*, REFETCH_RESOURCES
```

That is safe because of step 5: once a fetch has started, the recorded range is the range in view, so
the check is false until the dates move again. An error records the range too, as today.

"Dates first" matters because options are applied when they are given, not when their action is
reduced, so any action can arrive together with a date change. If the dates make a pending fetch
outdated, its answer must be ignored in that same reduction.

`reduceLate` keeps only the option change handlers and is renamed `runOptionChangeHandlers`. Nothing
writes to the state after `buildData`.

Old against new, the prototype against the branch, 120 random sequences of 25 steps per set (300 for
the `isFetching` variant above), a function source and an array source with a recurring event:

| Operations in the set | Identical logs | What differs |
|---|---|---|
| navigation, views, answers in any order, `refetchEvents`, `addEvent`, an unrelated option | 120 of 120 | nothing |
| the same, every fetch answered at once | 120 of 120 | nothing |
| plus `firstDay`, `weekends`, `validRange` | 13 of 120 | the new fetch for the moved dates (B2), and recurring occurrences that follow the dates |
| plus `timeZone`, `eventTimeZone` | 64 of 120 | `loading true` (B3); the same events at the end in all 120 |

And the cases from "Bugs found": `firstDay`, `visibleRange` and `dayCount` each fetch the new range;
the daily event has its five occurrences at once; resources fetch after `firstDay`; `loading` is called
`[true, false]`; a plugin reducer sees the refetching source.

### 7. `CalendarInner` as a function component

The class goes; its members become locals of the function:

```tsx
export const CalendarInner = memoWithEquality(function CalendarInner(props: CalendarInnerProps) {
  const propsRef = useRef(props)
  propsRef.current = props // hit targets that the children register in this render's commit read it

  const [hitTargets] = useState(() => new HitTargetRegistry(() => propsRef.current.pluginHooks.componentInteractions))
  const mounted = useRef<{ props: CalendarInnerProps, teardowns: (() => void)[] } | null>(null)

  const viewContext = useMemo(() => buildViewContext(/* the same 14 values */), [/* the same 14 values */])
  const customRenderingOptions = useMemo(…)
  const viewPropTransformers = useMemo(…)

  // layout timing, as before: mount, then every update
  useIsomorphicLayoutEffect(() => {
    const prev = mounted.current
    const teardowns = prev ? prev.teardowns : []
    mounted.current = { props, teardowns }

    if (!prev) {
      for (let CalendarInteractionClass of props.pluginHooks.calendarInteractions) {
        let interaction = new CalendarInteractionClass(props)
        teardowns.push(() => interaction.destroy())
      }
    }

    // before callbacks like datesSet, so the controller receives them, and so they can replace it
    props.syncController(props.calendarOptions.controller)

    let { propSetHandlers } = props.pluginHooks
    for (let propName in propSetHandlers) {
      if (!prev || props[propName] !== prev.props[propName]) {
        propSetHandlers[propName](props[propName], props)
      }
    }

    if (!prev) {
      for (let init of props.pluginHooks.contextInit) {
        let teardown = init(props)

        if (teardown) {
          teardowns.push(teardown)
        }
      }
    }
  })

  useIsomorphicLayoutEffect(() => () => {
    for (let teardown of mounted.current.teardowns) {
      teardown()
    }
    mounted.current = null // a remount (Strict Mode, <Activity>) mounts again
    propsRef.current.emitter.trigger('_unmount')
  }, [])

  return (/* the same JSX */)
}, {})
```

The order inside the mount is today's: interactions, the controller, the prop handlers (`datesSet`),
then the plugins' inits. The JSX and the effect timing don't change, so neither does the DOM nor a
render-hook count.

What it buys is size and one fewer idea. The class has a dozen members that a minifier can't rename. If
the step doesn't come out smaller, it is dropped.

### 8. A source def can keep something between fetches (optional)

```ts
// event-sources/event-source.ts: the fetcher may return what to keep
export type EventSourceFetcher<Meta, Kept = unknown> = (
  arg: {
    eventSource: EventSource<Meta>
    range: DateRange
    isRefetch: boolean
    context: CalendarContext
    kept?: Kept // what this def's last fetch for the source returned. Not given on a refetch
  },
  successCallback: …,
  errorCallback: …,
) => Kept | void
```

`Source` gets a `kept` field, written by `startFetch`. The iCalendar def becomes:

```ts
fetch(arg, successCallback, errorCallback) {
  let { dateEnv, options } = arg.context
  let feed = arg.kept || downloadFeed(arg.eventSource.meta.url, dateEnv, options)

  feed.then(
    ({ feedEvents, response }) => {
      successCallback({ rawEvents: buildRawEvents(feedEvents, arg.range, dateEnv), response })
    },
    errorCallback,
  )

  return feed
}
```

`meta.internalState` and its in-place write go, and so does the `meta` merge in
`option-change-handlers.ts`. A def that returns nothing behaves as today, so third-party defs are
unaffected. This is a tidy-up, not a fix: built last, and only if the two bundles don't grow.

## What stays

- The store: its closure, its eleven stages and checkpoints, the drain, the effect queue, mount gating,
  one notification per drain, `syncController`.
- The refiner: equality before merging, reuse of raw and refined values, the changed-names list, data
  options merged but not refined.
- Fetching inside the reduction, a new id per fetch, only the latest answer taken.
- The events' `isFetching` rule, so the number of requests ordinary navigation makes.
- `PluginInput`'s shape and every hook's name and combine rule. The order: a plugin, its `deps`, then
  the global plugins.
- `EventSourceDef` (`ignoreRange`, `parseMeta`, `fetch`) and the resource source def.
- `_unmount`, `_beforeprint`, `_afterprint` events.
- `ToolbarWidget` and the toolbar's DOM.
- Joining in the `views` option (recommended; Adam's call).
- `calendarApi._eventTimeZone`, and the in-place update of a kept source.

## Alternatives considered

- **Fetching: back on A with B pending, show A without fetching.** A is still held, so abandoning B
  would save a request. It changes #4975's pinned count for events, and resources would need to know
  that what they hold is for A, which is the "what it has" half of the phasing doc's sentence. One
  field recorded at the right moment fixes the bug without it.
- **A shared cache-policy function.** Measured larger (above).
- **An `expand` hook for feeds,** so a feed is fetched once and the store asks the def for each range's
  events. It moves when a feed's events arrive (during navigation instead of after a callback) and adds
  a second public hook. Step 8 is one optional return value.
- **Occurrences derived from the defs and the dates, not stored.** Bigger than this phase, and edits
  to single occurrences live in the stored instances.
- **Reducers that describe fetches as effects; `store.actions`; a transactional store.** Built and
  removed, or decided against (phases 9 and 11).
- **The pipeline as its own factory, apart from the store's publishing half.** They already don't
  share state except through `reduce()`'s arguments and return value. Splitting the file costs bytes
  for a boundary that exists.
- **Options: a typed layer list** (`{ kind: 'plugin' | 'theme' | 'developer' | 'view' | 'set' }`).
  The two arrays in `refineOptionLayers` already are that list. The only thing missing was the rule
  for the last one.

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes, the React packages'
tests, the DOM snapshots against the step before, and min+gzip size of the two global bundles. All of
the code is in `preact`, `preact-scheduler` and `icalendar`, so the `-w-react` mirrors need no edits.

0. **Specs for the bugs,** as `it.fails`, in a browser. Record the DOM-snapshot baseline and the sizes.
   - `resource-data/refetch-on-navigate.ts` (premium): away and back before the answer, the resources
     of the dates in view are shown (B1).
   - `event-sources/option-moves-dates.ts` (new): `visibleRange`, `dayCount` and `firstDay` changes
     fetch the new dates; a daily event is drawn on every new day; with `lazyFetching` on, a change
     inside the fetched dates doesn't fetch; `selectable` never does. Premium: resources are fetched
     for the new dates (B2).
   - `event-sources/data-layer-order.ts`: a twin of the pinned spec expecting `[true, false]` (B3).
   - `options/set-option.ts`: a class option, a lifecycle callback and a content option replace the
     creation value; a plugin's class stays; `setOption(name, undefined)`; `setOption('views', …)`
     takes effect (B4).
   - `toolbar/button-state.ts`: B5's four rows, each against the rendered button's text and
     `aria-label`.
   - `calendar-lifecycle/` (premium): five mount and unmount cycles of one calendar add and remove the
     print listeners five times each, counted on `window` (B6). In vanilla that is `destroy()` then
     `render()`, which keeps the store; in React, an `<Activity>` hidden and shown.
1. **`setOption` replaces,** and `setOption('views')` works. `replaceOptions`, two lines in
   `refiner.ts`, a unit test of the table in section 1. Step 0's options specs become `it`. Changelog
   line. No DOM-snapshot change expected.
2. **Button text and hint.** `button-text.ts`; `parse.ts` and `getButtonState()` call it. Toolbar
   snapshots identical; step 0's toolbar specs become `it`.
3. **Init returns its cleanup.** The type, `CalendarInner`'s unmount, the adaptive plugin. B6's spec
   becomes `it`.
4. **The hook table.** Before the old functions are deleted, both builds run on random plugin sets (as
   in section 4) and must agree. Grep every reader of the five single-value hooks for a comparison with
   `null` or `''`. No behavior change, no DOM change. Size recorded.
5. **The range is recorded at the request.** `source.ts`, the two reducers' calls, the four action
   types. B1's spec becomes `it`. Before the old code is deleted, the random navigation sequences of
   section 6 run on both and must give identical event logs.
6. **The dates stage says when the dates moved; the zone block moves.** The three lists go.
   `reduceLate` becomes `runOptionChangeHandlers`. B2's and B3's specs become `it`, and the pinned
   `[false]` becomes `[true, false]`. Before the old code is deleted: the four sets of section 6, with
   every difference explained by B2 or B3. Render-hook count scenarios must not go up.
7. **`CalendarInner` as a function.** DOM snapshots and render-hook counts identical. Dropped if not
   smaller.
8. **(Optional) `kept`.** The iCalendar specs (`event-sources/icalendar.ts`) unchanged and passing.
   Dropped if either bundle grows.

Steps 1 to 4 are independent of each other and of the rest. Step 6 needs step 5. Step 7 is easier
after step 3. Any one can be dropped.

Success: B1 to B6 fixed; the DOM changes only where B2 changes which events are drawn; no render-hook
count higher; both bundles smaller than before step 0 (branch: standard 94,563 B, scheduler 35,626 B,
to be measured again at step 0); fewer lines.

## Behavior changes

For the changelog (`standard/CHANGELOG.md`):

- **Change:** `setOption` replaces the value given at creation for class, content and lifecycle
  options, as in v6. It was added to it. Values from plugins and themes are still kept.
- **Fix:** `setOption('views', …)` had no effect.
- **Fix:** with `refetchResourcesOnNavigate`, going back before a fetch answered showed the other
  dates' resources.
- **Fix:** an option change that moves the dates (`visibleRange`, `dayCount`, `firstDay`, `hiddenDays`,
  `validRange`, …) now fetches events and resources for them and shows recurring events on them.
- **Fix:** `loading(true)` is called when a time-zone change refetches.
- **Fix:** `getButtonState()`: `nextYear.text`, and `buttons` text and hints.
- **Fix:** the adaptive plugin's listeners after a remount.

Smaller, for the phase's own list:

- `eventsSet` is also called when an option moves the dates, as it is on navigation.
- With `lazyFetching: false`, an option change that moves the dates fetches.
- `refetchResourcesOnNavigate` turned on with `setOption` fetches at once, not at the next navigation.
- B1's sequence makes three resource requests where it made two.
- Occurrences outside dates that an option shrank are dropped at once, not at the next navigation.
- A plugin reducer sees a source as fetching in the reduction that changes the time zone.

Docs owed, for `fullcalendar-evals/queues/docs-changes-big-refactor.md`:

- `vanilla-js/dynamic-options.md`: `setOption` replaces; plugins' and themes' values stay; `buttons` is
  per button; `setOption(name, undefined)`.
- `vanilla-js/view-specific-options.md`: for class, content and lifecycle options a view's value adds
  to the calendar's; for the rest it replaces. `views` can be set with `setOption`.
- `toolbar/CalendarController.md` and `toolbar/buttons.md`: `getButtonState()` reflects `buttons`.
- `event-source/lazyFetching.md` and `resource-data/refetchResourcesOnNavigate.md`: options that move
  the dates count as navigation.
- `event-source/loading.md`: called for a time-zone refetch.

## Risks

- **A developer relies on `setOption` adding.** Adam's call: a changelog note. The specs show the new
  rule for each option family.
- **Checking the resource range on every action.** If something moved the dates and the fetch failed
  to record them, it would fetch on every action. `startFetch` is the only way a fetch starts and it
  always records. A spec counts fetches across twenty unrelated actions.
- **Effects order.** The zone refetch's dispatch moves from stage 11 to stage 5. It still comes before
  the option change handlers' dispatches, which were the only others in that reduction. The
  `data-layer-order.ts` specs pin the order.
- **`expandRecurring` returns a new store each call.** So `eventsSet` fires where step 6 adds an
  expansion. That is only when the dates moved.
- **The hook table and "not set".** Covered by the grep in step 4 and by TypeScript where a hook is
  typed `| null`.
- **`CalendarInner` and Strict Mode.** The double mount is handled by the same `mounted` ref the
  current code uses; `calendar-lifecycle/activity-rerender.ts` covers it.
- **Measured in Node only.** Every number here comes from calling functions or from esbuild bundles
  of the source, not from the release build or a browser. Step 0 repeats the bugs in a browser, and
  each step measures the real bundles.

## Questions for the reviewer

1. `setOption` replacing a developer's `views` value for the same option, as well as the top-level one:
   right, or should the view's value stay joined?
2. `views` keeps joining. Is the one-sentence rule in "The `views` option" one a developer can hold? Is
   there a way to make existing forks safe that this misses?
3. `datesChanged`: is "the action produced a profile, or the dates differ by value" the right test? Is
   there a way the dates move that it misses, or an option change it would wrongly fetch for?
4. The events' `isFetching` clause is kept so request counts don't change. Should it go, now that it
   isn't needed for correctness?
5. The resource reducer checks its range on every action, because a plugin reducer can't be handed a
   flag without changing its signature. Is there a cleaner way that doesn't cost bytes?
6. Should resources be fetched again on a `timeZone` change, as events are? Not in this plan.
7. Is anything else in this area wrong that should be fixed in the same pass, or named as left out?
8. Is step 8 worth having at all?
