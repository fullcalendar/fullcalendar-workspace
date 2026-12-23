# Data lifecycle: options, fetching, plugins, the store's late stage (2026-12-23)

Status: proposal, not built. Revised after its first review
([data-lifecycle-plan-review-1.md](data-lifecycle-plan-review-1.md)); what that changed is at the end.
Phase 4 of [refactor-phasing.md](refactor-phasing.md) (items 5, 10, 9 and 11 of the second
architecture pass), plus the two small wins from its phase 0. "Today" means 7.1.5. "Branch" is
`54876c9e7`.

Scope, all under `standard/packages/preact/src/` unless a path says otherwise:

- `options/refiner.ts`, `options/merge.ts` (what `setOption` does to the value given at creation);
- `data-sources/source.ts`, `store/reducers/event-sources.ts`, `store/reducers/event-store.ts`,
  premium `resource/store/reducers/resource-source.ts`;
- `plugins/plugin-system.ts`, premium `adaptive/print-listeners.ts`;
- `store/CalendarStore.ts` (the dates stage, the drain, the order of the last stages),
  `calendar/CalendarInner.tsx`;
- `toolbar/parse.ts` and `getButtonState()` in `api/CalendarApiImpl.ts`.

Not in scope: `Scroller.tsx` and anything else held for FullGrid; the store's shape (settled, see
"What earlier plans settled"); the public plugin contract, which this plan no longer touches.

## Summary

Nine bugs, and one tidy-up that pays for their fixes. Eleven small commits after the one that adds
the specs.

1. **Props replace props; explicit setters stay on top.** `setOption` replaces what the developer
   gave for that option. Today it joins: `eventClass: 'a'`, then `setOption('eventClass', 'b')`, gives
   `a b`. It becomes `b`, as in v6. Plugins' values still join. This is the change Adam approved.
2. **The toolbar and `getButtonState()` get a button's text and hint from one pair of functions.**
   Today each computes them itself and they disagree in four ways.
3. **The adaptive plugin removes its own `_unmount` listener.** It adds one on every mount and never
   removes one. No change to the plugin contract.
4. **A reduction that throws no longer freezes the calendar.** After `changeView('bogus')` throws, no
   later API call does anything, on 7.1.5 too.
5. **`loading(true)` is reported for a time-zone refetch.** One call moves down three lines.
6. **A late answer is expanded over the dates in view,** not the dates it was asked for.
7. **Each plugin extension point is declared once,** in one table, in place of five lists.
8. **A source records the dates it asked for, when it asks.** Today it records the dates of the last
   answer. That is the whole cause of the stale resource response.
9. **An option that moves the dates fetches and expands for them.** Today nothing does:
   `changeView('timeGrid', { start, end })` shows dates nothing was fetched for. The store sends one
   follow-up action, after the option handlers have settled which sources exist.
10. **`setOption('views', …)` works.** It is ignored today.
11. **`CalendarInner` becomes a plain function component,** if that comes out smaller.

Measured on minified bundles of the source (not the release build), min+gzip, standard / with the
resource plugin; today is 88,449 B / 88,380 B:

| Prototype | Standard | With the resource plugin |
|---|---|---|
| The options change (1, 10) | 63 B more | 55 B more |
| A throw, `loading`, late answers, the range, the dates (4, 5, 6, 8, 9) | 90 B more | 113 B more |
| The hook table (7) | saved 542 B | saved 554 B |
| All of the above together | saved 378 B | saved 411 B |

Items 4, 5, 6, 8 and 9 were prototyped on copies of five files and compared with the current code on
500 random sequences, logging every request, every `loading` and source callback, and after every
step the event store, the store the view draws from, the resources and the dates. Ordinary navigation
came out identical in all 100 runs. The other four sets differ only by the fixes; the table is in
section 8.

**Where this differs from the phasing doc.** It asked for "building state apart from publishing it".
That is already so: `reduce()` returns a new state and data, the drain installs them, and one
notification goes out per drain (phase 9). It also asked for "no late rewrite for date and time-zone
changes". There is none for dates. There is one for time zones, and after review this plan leaves it
where it is: moving it changes which options the refetch reads and what is drawn while it loads (see
"What the first review changed", 1 and 2). The three lists of navigation actions stay too, for the same
reason. What the plan takes from those items is the bugs, fixed at the size of the bugs.

**For Adam,** three yes-or-no questions, at the end.

## Bugs found

Measured 2026-12-23 in Node, by calling the real functions: the branch's source bundled with esbuild,
and the published `fullcalendar@7.1.5` and `fullcalendar-scheduler@7.1.5` global bundles with a minimal
`window`. Nothing was run in a browser (step 0 does that). Where 7.1.5 was not run, it says so. The
review reproduced B1 to B6 on both.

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
reducers that react to new dates only look at the action's name. Same on 7.1.5 where marked.

| Change | Dates in view after | What was fetched |
|---|---|---|
| June month view, `changeView('timeGrid', { start: '2026-08-01', end: '2026-08-04' })` (7.1.5 too) | Aug 1 to 4 | nothing for August. With `lazyFetching: false`: Jun 3 to 4 |
| `setOption('visibleRange', Jul 1 to 4)` (7.1.5 too) | Jul 1 to 4 | still Jun 1 to 4 |
| `dayGridWeek`, `setOption('firstDay', 3)` | Jun 3 to 10 | still May 31 to Jun 7 |
| `setOption('dayCount', 10)` | Jun 3 to 13 | still Jun 3 to 5 |

The first row is a documented call. `changeView` with a range dispatches the view change and then sets
`visibleRange` (`CalendarApiImpl.ts:108`); the first fetches for the view's default dates and the
second fetches nothing. A `gotoDate()` to the date already shown then fetches the right range.

Recurring events: a daily event, `dayCount` 2 changed to 5 (7.1.5 too). The view shows Jun 3 to 7 and
the event store holds occurrences on Jun 3 and 4. The other three appear after the next navigation.

Resources with `refetchResourcesOnNavigate`: `setOption('firstDay', 3)` moves the dates and doesn't
fetch.

### B3. `loading(true)` is not reported for a time-zone refetch

`setOption('timeZone', …)` with a settled function source. The refetch is started in the last stage of
the reduction, after the stage that compares "was loading" with "is loading". So `loading` is called
with `false` when the answer arrives, and never with `true`.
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

### B7. After a reduction throws, the calendar does nothing

Found while checking the review's sixth finding. The drain sets a flag, reduces, and clears the flag,
with no `finally` (`CalendarStore.ts:322`, `:357`). Same on 7.1.5:

| Call | Result |
|---|---|
| `changeView('bogus')` | throws "viewType "bogus" is not available", as it should |
| then `setOption('weekends', false)` | nothing: `weekends` is still `true` |
| then `next()` | nothing: still June |

Every later `dispatch` sees the flag set and only queues. In React the next render's `update()` drains
anyway, so a calendar there recovers when it next renders; a vanilla calendar never does.

### B8. A late answer leaves the view without its occurrences

A source whose def has `ignoreRange: true` is fetched once and never again on navigation. Start a
two-day view on Jun 3 to 4, call `next()`, then let the source answer with a daily event:

| | Dates in view | Occurrences in the store |
|---|---|---|
| 7.1.5 | Jun 4 to 6 | Jun 2, 3, 4 |
| Branch | Jun 4 to 6 | Jun 3, 4 |

Jun 5 is in view and has no occurrence, until the next navigation. An answer's recurring events are
expanded over the dates that were in view when it was asked for (`event-store.ts:33`). For a source
that is fetched per range that is always the dates in view; for this kind it need not be. In the
random runs with such a source, 5 of 100 ended this way.

### B9. `setOption('buttons', undefined)` throws (branch only)

"Cannot use 'in' operator to search for 'today' in undefined", from the `buttons` merge, with or
without `buttons` at creation. Then B7 applies. 7.1.5 doesn't throw.

### Seen, and left alone

- Resources are not fetched again on a `timeZone` change, though a `resources` function is given the
  zone and offset strings. Events are. Question 3 for Adam.
- The time-zone refetch reads the current view's options; every other fetch reads the root's. With
  `eventSourceSuccess` at the root (R) and in `views.dayGrid` (V): the first fetch runs R, a zone
  change runs V, navigation runs R again. Found by the review. Left as it is, so that this plan
  changes no answer's data.
- The time-zone block still writes to the state after it is built (`// HACK`, `reduceLate`). See
  "Alternatives considered".
- `setOption`'s layer sits above the props for good: `setOption('weekends', false)` then
  `resetOptions({ weekends: true })` leaves `false`. v6 did the same. Part of the rule in section 1.
- `setOption('plugins', …)` changes only what `getOption` returns. `setOption('duration', undefined)`
  leaves the creation's duration (`refiner.ts:204`).
- An option given as `undefined` stays `undefined` for a scalar, not its default
  (fullcalendar-architecture's `bugs/options-explicitly-undefined.md`).
- The iCalendar def keeps its downloaded feed by writing to the source's `meta` in place, and
  `event-sources/option-change-handlers.ts` updates a kept source in place. A third-party def may
  rely on the second (see "Alternatives considered").
- `calendarApi._eventTimeZone` is memory on the API object. Recent and deliberate.

## What's there

### Options

`refineOptionLayers` takes default layers and user layers:

```ts
// defaults: joined with mergeCalendarOptions
[BASE_OPTION_DEFAULTS, ...pluginHooks.optionDefaults, viewSpec.optionDefaults, localeDefaults]

// the developer's: joined with mergeUserOptions (refiner.ts:294)
[optionOverrides, viewSpec.optionOverrides, dynamicOptionOverrides]   // props, `views`, setOption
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
`resource-source.ts:49` (fetch). The comment's question has an answer: an option. That is B2.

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

`reduce()` runs one action through eleven stages. Stage 9 queues `loading` if "is loading" changed.
Stage 10 builds `CalendarData`. Stage 11, `reduceLate`, then does two things:

```ts
if (isNewTimeZone) {
  let prevEventTimeZone = calendarApi._eventTimeZone

  // HACK
  newState.eventSources = newData.eventSources = reduceEventSourcesNewTimeZone(newData.eventSources, dateProfile, newData)
  …
  newState.eventStore = newData.eventStore = expand(eventStore)
  newState.renderableEventStore = newData.renderableEventStore = …
}
// then: the change handlers of the options that changed, which dispatch (add, remove, reset a source)
```

`newData` is passed as the context, so this refetch reads the view's options. The change handlers'
actions are queued and reduced in the same drain, in a render too. Only `loading` waits in the effect
queue.

The store the view draws from is `renderableEventStore`: while sources load and rendering isn't
progressive it stays the previous one (`CalendarStore.ts:599`), and `CalendarInner` passes it to the
view (`CalendarInner.tsx:187`).

`CalendarInner` is a function component that makes one `CalendarInnerState` class instance in
`useState`, assigns `inner.props = props` on every render, and calls its `render()`, `didMount()`,
`didUpdate()` and `willUnmount()` from two effects. It is a class component written by hand.

### What makes it hard

1. **The option layers can't tell "the same option, written again" from "a second party adding to
   it".** `setOption` is the first, a plugin is the second, and both go through one join.
2. **"What was fetched" is recorded at the wrong moment,** and each side covers for it differently.
3. **"The dates moved" isn't a fact anyone can read.** It is inferred from action names, and the
   inference is wrong for option changes.
4. **Much of what looks incidental is load-bearing.** The view draws from a second store, a rejected
   navigation still fetches, a moved occurrence is reset by navigation but must not be by an option,
   and sources are replaced by actions that run after the options were applied. The first draft of
   this plan changed all four without meaning to.
5. **Adding a hook means five edits,** and a missed one is silent: the hook is dropped by
   `refinePluginDef` or by `combineHooks`.
6. **One uncaught error stops everything,** because the drain's flag is never cleared.

## What earlier plans settled

Not reopened here.

- **[phase-8-reducer-purity.md](phase-8-reducer-purity.md):** `loading` is queued as an effect and
  runs after the reduction; in React, effects are held until mount. Fetching stays inside the
  reduction, and so do the change handlers' dispatches: server rendering and same-render results
  depend on it.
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
  and event sources; one live API object per record; "a dragged occurrence goes back to where the rule
  says on navigation, as today".
- **[refactor-roadmap.md](refactor-roadmap.md) ground rules:** public options and their meaning, the
  API objects and rendered DOM don't change. Callback timing may shift a little. Render-hook counts
  may go down, never up.
- **[follow-ups.md](follow-ups.md) item 2** is the options question. Adam answered the `setOption` half
  on 2026-12-23; the `views` half is question 1 for Adam.

## The proposed shape

### 1. Options: props replace props, explicit setters stay on top

The rule, with its scope:

| Who gives the value | What it does to an earlier value for the same option |
|---|---|
| Props: the options at creation, a component's props, `resetOptions` | A new value replaces the old one. So today. |
| `setOption(name, value)` | Replaces what the developer gave for that option, at the root and in `views`. It stays on top until it is set again: new props and `resetOptions` don't remove it. `setOption(name, undefined)` means the developer gives nothing for it. |
| A plugin, a theme given as a plugin | Joins: with other plugins, and with the developer's value. So today. |
| A `views` entry, within the props | Narrows the option for one view. For class, content and lifecycle options it joins the root value, as a view type joins the type it extends. So today; kept in v7 as a compatibility exception (below). |

What the rule does not cover, stated so nobody assumes it:

- **"A theme's values stay" is true only for a theme given as a plugin.** The shadcn and MUI
  components, and the React, Preact, Angular and Vue forks, pass the theme as props. The calendar
  can't tell those from the app's own. `setOption('eventClass', 'b')` on such a calendar removes the
  theme's `eventClass` at the root and in the view. Measured: `theme-top theme-dayGrid`, then `b`.
  Question 2 for Adam.
- **`buttons` is per button, per property, at every level,** as it always was
  (`toolbar/button-options-merging.ts` pins it; v6 merged `buttonText`, `buttonIcons` and
  `buttonHints` the same way). `setOption('buttons', undefined)` removes the developer's buttons and
  keeps a plugin's (B9).
- `plugins` and `duration` through `setOption`, and a scalar given as `undefined`: as today (see
  "Seen, and left alone").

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

one line of `refineOptionLayers`:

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

and, for B9, the two `buttons` merges return the other side when one is missing:

```ts
export function mergeMaybeButtonInputs(buttons0: any, buttons1: any): any {
  if (!buttons0 || !buttons1) {
    return buttons1 || buttons0
  }

  return mergePropsWithFunc(buttons0, buttons1, mergeButtonInput)
}
```

The result still joins the default layers (`mergeCalendarOptions(...defaultLayers, userOptions)`), so
a plugin's value is kept. The reuse and changed-names logic below that line is untouched.

Old against new, run on copies of `refiner.ts` and `merge.ts`:

| Case | Today | Proposed |
|---|---|---|
| created `a`; `setOption` `b`; `getOption`; `setOption` `c`; `setOption` `undefined` | `a`; `a b`; `a b`; `a c`; `a` | `a`; `b`; `b`; `c`; none |
| a plugin theme gives `T` (and `TV` in the view), created `a`, `views` give `d`, `m`; `setOption` `b`; `resetOptions` to `a2`; `setOption` `undefined` | `T TV a d m`; `T TV a d m b`; `T TV a2 d m b`; `T TV a2 d m` | `T TV a d m`; `T TV b`; `T TV b`; `T TV` |
| a theme given as props, `theme-top` and `theme-dayGrid` in the view; `setOption` `b` | `theme-top theme-dayGrid`; `theme-top theme-dayGrid b` | `theme-top theme-dayGrid`; `b` |
| `eventDidMount` at creation, then another by `setOption` | both run | the new one |
| `eventContent` at creation, then one that returns `true` | the creation's content | the default content |
| `buttons: { today: { class: 'ca' }, next: { text: 'N' } }`, then `setOption('buttons', { today: { text: 'B' } })` | `today` has both | the same |
| a plugin gives `buttons.today`; `setOption('buttons', undefined)` | throws (branch) | the plugin's button |
| a scalar | replaces | the same |

Not proposed: moving `setOption`'s value into the props layer (that would change scalar precedence
over `views`, and `resetOptions` would remove it), or restructuring the refiner. It was rebuilt in the
input-processing plan and has a 600-line spec.

### The `views` option: joining stays in v7

By the rule's own logic a `views` entry would replace the root value: v6 did. Today it joins, and code
already in people's repositories relies on that. The shadcn and MUI components, the default-UI fork
templates and the components the `@fullcalendar/theme-fork` CLI writes all pass the theme as props:

```tsx
<FullCalendar
  {...theme.optionDefaults}
  {...restOptions}
  views={mergeViewOptionsMap(theme.views, userViews)}
/>
```

Each theme sets some class options both at the root and in a view, and needs both applied:

| Theme | Class options set at both levels |
|---|---|
| classic | 9: `listItemEventClass`, `listItemEventBeforeClass`, `listItemEventInnerClass`, `rowEventClass`, `rowEventInnerClass`, `rowEventTimeClass`, `rowEventBeforeClass`, `rowEventAfterClass`, `slotHeaderClass` |
| forma | 6: `listItemEventClass`, `listItemEventInnerClass`, `rowEventClass`, `rowEventInnerClass`, `dayHeaderInnerClass`, `slotHeaderClass` |
| monarch | 6: `listItemEventClass`, `listItemEventBeforeClass`, `listItemEventInnerClass`, `rowEventClass`, `rowEventInnerClass`, `dayHeaderInnerClass` |
| pulse | 7: `listItemEventTimeClass`, `listItemEventTitleClass`, `rowEventClass`, `rowEventInnerClass`, `className`, `tableBodyClass`, `slotHeaderInnerClass` |
| breezy | 6: `rowEventClass`, `rowEventInnerClass`, `dayHeaderClass`, `dayCellClass`, `slotHeaderInnerClass`, `resourceDayHeaderClass` |

Run on the copy: props shaped like a fork's, `listItemEventClass: 'theme-top'` with
`views.dayGrid.listItemEventClass: 'theme-dayGrid'`. Today, and with step 1: `theme-top
theme-dayGrid`. With views replacing: `theme-dayGrid`. The theme's root class is gone from that view,
with no error.

Passing the theme as a plugin instead works mechanically (`createEventCalendarOptions(params)` already
returns the plugin shape), but it can't reach copies that exist, it turns "an app's prop replaces the
theme's" into "joins", and it makes the icon options, which are spread last so they win, into
fallbacks. So in v7 joining in `views` stays, as an exception with a reason. Replacing there is a
major-version change, or an opt-in, and needs the fork CLI to be able to rewrite an existing fork
first. Nothing in this plan depends on it.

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
Its accessible label. A view's button is told its own text; `prevYear` and `nextYear` a year; any
other button the unit the current view moves by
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
for every other button, custom ones included, as today (`parse.ts:143`). `getButtonState()` becomes a
loop over the five navigation names and the view specs calling the same two functions, with
`toolbarProps.navUnit` as the unit, which is the value `ToolbarSection` already passes.

The functions are the toolbar's code moved, so the rendered toolbar doesn't change, and where the two
differ today the toolbar's answer is kept. That includes one the review measured: in a three-day view,
which has no unit, a hint function is called with `(undefined, '')` by the toolbar and `('', '')` by
the API. It becomes `(undefined, '')` for both.

### 3. The adaptive plugin removes its own listener

No change to `contextInit`. The first draft let an init return its cleanup; that breaks inits that
are legal today and return something else (`() => log.push(1)`, an async init), at type level and
when the returned value is called. The bug is one plugin's, and so is the fix:

```ts
// adaptive/print-listeners.ts
let emitters: CalendarContext['emitter'][] = []

export function contextInit({ emitter }: CalendarContext): void {
  if (!emitters.length) {
    attachGlobalHandlers()
  }
  emitters.push(emitter)

  // once: this is called again on the next mount
  emitter.on('_unmount', function handleUnmount() {
    emitter.off('_unmount', handleUnmount)
    removeExact(emitters, emitter)

    if (!emitters.length) {
      removeGlobalHandlers()
    }
  })
}
```

`Emitter.trigger` calls a copy of its handler list, so removing one during the call is safe. Run on a
copy: after each of five cycles no `_unmount` handler is left, and `window` listeners are added 10
times and removed 10.

### 4. A reduction that throws

```ts
isDrainingActionQueue = true

try {
  // effects run after the reduction that queued them, and may dispatch more actions
  while (actionQueue.length || (canRunEffects && effectQueue.length)) {
    …
  }
} finally {
  isDrainingActionQueue = false // also when a reduction throws, or nothing would run again
}
```

The error still reaches the caller. The state is the one before the action that threw, since `reduce`
returns nothing until it finishes. Run on a copy: after `changeView('bogus')` throws,
`setOption('weekends', false)` and `next()` both work.

### 5. `loading` for a time-zone refetch

The loading stage moves below the late stage. Nothing else in the late stage changes:

```ts
// 9. CalendarData
let newData = buildData(optionsData, currentViewData, derived, newState, currentDate, dateProfile, nowDate)

// 10. late stage: time zone change, option change handlers (checkpoint: runs the handlers)
reduceLate(prevData, optionsData, dateProfile, newState, newData)

// 11. loading transition, which a time zone's refetch is part of (checkpoint: queues the deferred
// `loading` callback)
captureLoading(prevState, newState, calendarContext)
```

`captureLoading` only reads the two states and queues an effect; the handlers only queue actions. So
the order of everything else is as it was. Run on the copy: `loading` is called `[true, false]`; the
refetch still runs after a plugin reducer's own dispatch, and still reads the view's options.

### 6. A late answer is expanded over the dates in view

One argument in `reduceEventStore`:

```ts
case 'RECEIVE_EVENTS':
  return eventSource && eventSource.latestFetchId === action.fetchId
    ? replaceSourceEvents(eventStore, eventSource, false, dateProfile.activeRange, context) // was action.fetchRange
    : eventStore
```

For a source fetched per range, an answer that is taken is the latest fetch's, and navigation has
fetched again since any earlier one, so its range is the dates in view: no change. For a source whose
def ignores the range, this is B8's fix. `RESET_EVENT_SOURCE` already expands over the dates in view.

### 7. Each extension point, declared once

`plugin-system.ts` becomes one table, the starting values that aren't an empty list or map, and a
loop. This is the prototype that was measured:

```ts
type HookCombiner = (value0: any, value1: any) => any

const concat: HookCombiner = (list0, value1) => (value1 ? list0.concat(value1) : list0) // one, or a list
const assign: HookCombiner = (map0, map1) => ({ ...map0, ...map1 })
const takeFirst: HookCombiner = (value0, value1) => value0 || value1 || value0 // the earlier plugin's
const takeLast: HookCombiner = (value0, value1) => value1 || value0
const mergeViews: HookCombiner = (views0, views1) => (views1 ? mergeViewOptionsMap(views0, views1) : views0)

/*
Every extension point, with how a plugin's value is added to those of the plugins before it. The one
place a hook is declared: leaving one out doesn't compile
*/
const HOOK_COMBINERS: { [Name in keyof PluginHooks]-?: HookCombiner } = {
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

// what a single-value hook is when no plugin gives one. A list starts empty, and so does a map
const HOOK_DEFAULTS: Partial<PluginHooks> = {
  initialView: '',
  isPropsValid: null,
  cmdFormatter: null,
  scrollerSyncerClass: null,
}

export function buildPluginHooks(pluginDefs: PluginInput[], globalDefs: PluginInput[]): PluginHooks {
  let pluginNames: { [pluginName: string]: true } = {}
  let hooks = { ...HOOK_DEFAULTS } as PluginHooks

  for (let hookName in HOOK_COMBINERS) {
    let combine = HOOK_COMBINERS[hookName]

    if (combine === concat) {
      hooks[hookName] = []
    } else if (combine === assign || combine === mergeViews) {
      hooks[hookName] = {}
    }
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
go. `-?` makes every hook required in the table, the optional ones (`cmdFormatter`,
`elementDraggingImpl`) too. `PluginInput` and `PluginHooks` keep their shapes: the LWC wrapper reads
`listenerRefiners` key names off plugin objects, and `PluginInput` is public.

Measured: on the minified standard bundle, saved 542 B (3,384 B before gzip). Compared strictly
(`===` for a hook nothing gave, so `''`, `null` and `undefined` are three things) on 2,000 random sets
drawn from the five real view and interaction plugins, six made-up ones with `deps`, and the six
global plugins: no difference in any set with at least one plugin, which is every calendar, since the
global plugins are always there. With no plugin at all `elementDraggingImpl` is `undefined` where
today's is `null`; today's is `undefined` too as soon as there is one plugin.

### 8. A source records the dates it asked for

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

The four `RECEIVE_*` actions keep their `fetchRange` field. The core stops reading it, but a plugin's
reducer is handed these actions and may read it.

That is all B1 needs. Resources' existing check, unchanged, now compares the dates in view with the
dates last asked for. Back on A with B pending, they differ, so A is fetched again and B's answer is
outdated: three fetches, A's resources shown, the same as events.

For events nothing changes. When a source isn't fetching, "last asked" and "last answered" are the
same range. When it is fetching, the `isFetching ||` clause decides, as today. This step alone against
today, on the 300 random runs that have no option or zone changes: the event side (requests,
callbacks, both stores) identical in all 300.

For resources there is a second effect, which is the same fix seen from the other side: a request
already pending for the dates in view is not sent again. Today `gotoDate()` within the week being
fetched sends a second request for it. In 100 runs with `refetchResourcesOnNavigate`: 41 made the same
requests, 13 made more (B1), 42 made fewer, 4 the same number for other dates; 890 requests in total
became 843. Once everything had answered, the resources shown were not those of the dates in view in 2
of 50 runs today, and in none after.

**Each side keeps its own one-line rule.** A shared `needsFetch(source, range, 'once' | 'covering' |
'same')` was prototyped first and was 89 B larger than today.

**Not proposed: dropping `isFetching ||` from the events' rule.** With the range recorded at the
request it is no longer needed for correctness, but without it 122 of 300 navigation runs made
different requests.

### 9. An option that moves the dates

Navigation is left exactly as it is: the three lists stay, a rejected `next()` still fetches and
still makes a new event store, and the store the view draws from is not touched. One thing is added.
The dates stage notices that an option moved the dates, and the store sends one action about it after
the option handlers have run.

```ts
// reduceDates
let builtProfile = dateProfile // the previous, or rebuilt because an option changed the generator
dateProfile = reduceDateProfile(dateProfile, action, currentDate, nowDate, currentViewData.dateProfileGenerator)

// by an option, not by this action navigating, which fetches and expands in its own reduction. By
// value: an option may rebuild the generator without moving anything. Either range may be missing
let datesMovedByOption = dateProfile === builtProfile &&
  !isInputEqual(dateProfile.activeRange, prevState.dateProfile.activeRange)
```

```ts
// reduce(), after the late stage
reduceLate(prevData, optionsData, dateProfile, newState, newData)

// after the handlers' actions, which may replace sources: what is left fetches and expands for the dates
if (datesMovedByOption) {
  dispatch({ type: 'DATES_MOVED' })
}
```

`DATES_MOVED` is a sixth name in each of the three lists, with two differences from navigation:

```ts
// event-sources.ts
case 'REFRESH_DATE_PROFILE':
case 'DATES_MOVED': // by an option
  if (dateProfile) {
    return fetchDirtySources(eventSources, activeRange, action.type !== 'DATES_MOVED', context)
  }
  return eventSources

/*
Navigation fetches again without `lazyFetching`, and when a fetch is in progress. An option that moved the
dates only asks a source for dates it wasn't last asked for: one added or fetched again since is left
*/
function isSourceDirty(eventSource: EventSource<any>, fetchRange: DateRange, isNavigation: boolean, context: CalendarContext) {
  if (!doesSourceNeedRange(eventSource, context)) {
    return !eventSource.latestFetchId
  }
  return (isNavigation && (!context.options.lazyFetching || eventSource.isFetching)) ||
      !eventSource.fetchRange ||
      fetchRange.start < eventSource.fetchRange.start ||
      fetchRange.end > eventSource.fetchRange.end
}
```

```ts
// event-store.ts
case 'REFRESH_DATE_PROFILE':
case 'DATES_MOVED': // by an option, which isn't navigation: a moved occurrence stays where it was put
  if (dateProfile) {
    return expandRecurring(
      eventStore,
      { kind: 'plain', range: dateProfile.activeRange },
      context,
      action.type === 'DATES_MOVED', // keeps edits
    )
  }
  return eventStore
```

Premium's `resource-source.ts` gets the case label and nothing else: its check is already by value
against the range the source last asked for (step 8).

Why a follow-up action, and why after the handlers. One `resetOptions` can move the dates and replace
a source. The option handlers find that out and dispatch the removal and the addition, and the
addition fetches for the new dates. Fetching in the option's own reduction, as the first draft did,
asked the sources that were about to be discarded, and then asked twice. Queued behind the handlers'
actions, `DATES_MOVED` sees only the sources that are left, and "asked for these dates already" is true
of every one that was just added or refetched. That rule rests on step 8.

It is drained with the rest, in the same drain and before anything renders, a render-time drain
included.

The review's cases, run on the prototype:

| Case | Today | Prototype |
|---|---|---|
| One reset: `dayCount` 2 to 5, new `events` and `resources` functions | new events, new resources (and B2 for a kept source) | new events, new resources; one `loading` pair |
| The same with one source kept | new source only | new source, then the kept one, each once, for the new dates |
| `refetchEvents()` queued from inside a refetch, then a reset that moves the dates | requests end Jun 5, Jun 8 | Jun 5, Jun 8 |
| Jun 3's 09:00 occurrence moved to 11:00, then `dayCount` 5 | 11:00 kept, no new days (B2) | 11:00 kept, three new days; `next()` and `prev()` reset it to 09:00, as today |
| A `next()` the dates reducer rejects, `lazyFetching: false` | a second fetch, a new event store | the same |
| `eventSourceSuccess` at the root (R) and in `views` (V) | R; V after a zone change; R after navigation | the same |
| `changeView('timeGrid', Aug 1 to 4)` | nothing fetched for August | Aug 1 to 4 fetched. With `lazyFetching: false`, Jun 3 to 4 and then Aug 1 to 4, one `loading` pair |

Old against new: the prototype of steps 4, 5, 6, 8 and 9 against the branch, five sets of 100 random
sequences of 25 operations. A function source that answers when told (or fails), a second that answers
at once, an array with a recurring event, resources; `lazyFetching`, progressive rendering and
`refetchResourcesOnNavigate` each on in part of the runs. The operations: navigation, view changes,
answers and failures in any order, `refetchEvents`, `addEvent`, moving an occurrence, an unrelated
option, and what each set adds. Logged: every request, every `loading`, `eventSourceSuccess` and
`eventSourceFailure` call, and after every operation the dates, the event store, the store the view
draws from, the resources, and which of those are new objects. The cells are runs with that column
identical.

| Set | Whole log | Event requests | Source callbacks | Event store | Shown store | Resource requests | `loading` |
|---|---|---|---|---|---|---|---|
| Navigation, answers, failures, edits | 100 | 100 | 100 | 100 | 100 | 100 | 100 |
| The same with resources, a source that answers at once, sources replaced | 67 | 100 | 100 | 100 | 100 | 68 | 93 |
| The same with a source whose def ignores the dates | 48 | 100 | 100 | 48 | 56 | 100 | 100 |
| Plus options that move dates, alone and with sources replaced | 5 | 15 | 15 | 7 | 9 | 51 | 83 |
| Plus `timeZone` and `eventTimeZone` | 50 | 100 | 100 | 100 | 100 | 65 | 82 |

Row 2 differs by step 8's resource requests, and `loading` with them. Row 3 by step 6. Row 4 by this
step. Row 5 by step 5's `loading(true)` and by step 8.

To show the differences are the fixes, three checks at the end of each run, once everything has
answered. Runs that fail, today and with the prototype:

| Check | Today | Prototype |
|---|---|---|
| The last request of the per-range source covers the dates in view (row 4) | 11 of 100 | 0 |
| The recurring events' days are those a `gotoDate()` to the same date gives (row 3; row 4) | 5 of 100; 18 of 100 | 0; 0 |
| The resources were asked for the dates in view (row 2; row 4) | 2 of 50; 9 of 50 | 0; 0 |

The first draft's prototype, run through the same comparison, drew from a different store than today
in 37 of 60 navigation runs while its event store matched in all 60. That is the review's first
finding, and what the "Shown store" column is for.

### With phase 2: a view with no dates

Phase 2 ([time-axis-plan.md](time-axis-plan.md), "A view with no valid date") lets the active range be
`null`. The two plans meet here, so who owns what:

- **This plan owns the signal.** `datesMovedByOption` is true for any change of the active range by
  an option, from dates to none and from none to dates included. The comparison is `isInputEqual`,
  which takes a missing range. So when a valid range returns after a `SET_OPTION` or a
  `RESET_OPTIONS`, `DATES_MOVED` is sent. A source never asked (`!fetchRange`) and an array never
  loaded (`!latestFetchId`) both count as dirty, so deferred sources fetch then, and recurring events
  expand.
- **Phase 2 owns what the three cases do with no range,** for navigation and for `DATES_MOVED` alike,
  since they are the same cases: skip the fetch for a source that needs a range, skip expansion. One
  thing for it to keep to: a fetch skipped for want of a range must leave the source marked as not
  asked (`fetchRange: null`), or a zone change made while the view was empty is lost when the dates
  return.
- **Order.** This plan's steps 8 and 9 go first. Until then phase 2 has no way to resume after an
  option change, which is what its own review found. If phase 2 has to go first, it takes this plan's
  steps 8 and 9 with it.
- **Specs.** Through empty and back, by option, by reset, with a zone change and with an answer
  pending in between: written by whichever of the two lands second, since before phase 2 there is no
  way to make an empty view. Listed in both plans.

### 10. `setOption('views', …)`

One line, after steps 4 and 9:

```ts
let viewSpecs = buildViewSpecsMemo(
  pluginHooks.views,
  'views' in dynamicOptionOverrides ? dynamicOptionOverrides.views : optionOverrides.views,
  dynamicOptionOverrides.duration || optionOverrides.duration,
  viewSpecsForcedCnt,
)
```

By the rule in section 1 the setter's map replaces the props' map. Run on the combined prototype:

| Call | Result |
|---|---|
| `setOption('views', { dayGridMonth: { eventClass: 'from-setOption' } })` | the view has `from-setOption` |
| in a custom view defined in `views`: `setOption('views', { dayGridMonth: {} })` | throws "viewType "custom" is not available", the error `changeView` gives. Nothing is installed: the view, its options and `getOption('views')` are as before |
| then `setOption('eventClass', 'b')` | works (step 4) |
| `setOption('views', undefined)` in that view | throws the same way; nothing changes |
| `views: { dayGrid: { dayCount: 2 } }`, then `setOption('views', { dayGrid: { dayCount: 5 } })` | the view ends Jun 8 and Jun 8 is fetched (step 9) |

Without step 4 the second row would freeze the calendar, and without step 9 the last would show days
that were never fetched. Hence the order.

### 11. `CalendarInner` as a function component

The class goes; its members become locals of the function:

```tsx
export const CalendarInner = memoWithEquality(function CalendarInner(props: CalendarInnerProps) {
  const propsRef = useRef(props)
  propsRef.current = props // hit targets that the children register in this render's commit read it

  const [hitTargets] = useState(() => new HitTargetRegistry(() => propsRef.current.pluginHooks.componentInteractions))
  const mounted = useRef<{ props: CalendarInnerProps, interactions: CalendarInteraction[] } | null>(null)

  const viewContext = useMemo(() => buildViewContext(/* the same 14 values */), [/* the same 14 values */])
  const customRenderingOptions = useMemo(…)
  const viewPropTransformers = useMemo(…)

  // layout timing, as before: mount, then every update
  useIsomorphicLayoutEffect(() => {
    const prev = mounted.current
    const interactions = prev
      ? prev.interactions
      : props.pluginHooks.calendarInteractions.map((CalendarInteractionClass) => new CalendarInteractionClass(props))
    mounted.current = { props, interactions }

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
        init(props)
      }
    }
  })

  useIsomorphicLayoutEffect(() => () => {
    for (let interaction of mounted.current.interactions) {
      interaction.destroy()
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

What it buys is size and one fewer idea. The class has a dozen members that a minifier can't rename.
Not prototyped. If the step doesn't come out smaller, it is dropped.

## What stays

- The store: its closure, its stages and checkpoints, the drain, the effect queue, mount gating, one
  notification per drain, `syncController`.
- The time-zone block in the late stage, reading the view's options, and the rule for the store the
  view draws from while sources load.
- The three lists of navigation actions and everything navigation does: the events' `isFetching`
  rule and so the number of requests, a rejected navigation's fetch, a moved occurrence reset by
  navigation.
- The refiner: equality before merging, reuse of raw and refined values, the changed-names list, data
  options merged but not refined.
- Fetching inside the reduction, a new id per fetch, only the latest answer taken.
- `PluginInput`, `contextInit`'s type, every hook's name and combine rule. The order: a plugin, its
  `deps`, then the global plugins. The `RECEIVE_*` actions' payloads.
- `EventSourceDef` (`ignoreRange`, `parseMeta`, `fetch`), the resource source def, and a source's
  `meta` surviving an equal source given again.
- `_unmount`, `_beforeprint`, `_afterprint` events.
- `ToolbarWidget` and the toolbar's DOM.
- Joining in the `views` option, in v7.

## Alternatives considered

- **Moving the time-zone block into the events stage,** so that nothing writes to the state after it
  is built. The first draft's proposal. It makes the refetch read the root's options where today it
  reads the view's (R where today gives V, above), it can put the refetch ahead of a plugin reducer's
  dispatch, and it changes the store the view draws from when an action carries both a zone change
  and something else. Each can be worked around, at a size larger than the `// HACK` it removes. B3
  is fixed without it.
- **Replacing the three lists with a flag from the dates stage.** Also the first draft's. It changed
  what a rejected navigation does and reset moved occurrences on option changes. A flag that
  reproduces navigation exactly needs the reducer to report "this action was a navigation attempt",
  which is the list again in another place. The lists stay and get one name.
- **Fetching for an option's new dates in the option's own reduction.** Asks sources that the same
  reset discards, and asks twice. See section 9.
- **An init that returns its cleanup,** or a new opt-in hook for it. The first breaks legal inits. The
  second is a public addition for one internal plugin, which can remove its own listener.
- **A source def keeps something between fetches** (the first draft's optional step 8), to stop the
  iCalendar def writing to `meta` in place. It meant removing the `meta` merge in
  `option-change-handlers.ts`, and the review showed a third-party def that caches on plain `meta` and
  returns nothing would lose its cache on an equal source given again. Keeping the merge as well
  removes nothing. Dropped.
- **Fetching: back on A with B pending, show A without fetching.** Saves a request and changes
  #4975's pinned count. One field recorded at the right moment fixes B1 without it.
- **A shared cache-policy function.** Measured larger (section 8).
- **Reducers that describe fetches as effects; `store.actions`; a transactional store.** Built and
  removed, or decided against (phases 9 and 11).
- **Options: a typed layer list.** The two arrays in `refineOptionLayers` already are that list. The
  only thing missing was the rule for the last one.
- **Checking a `views` map before installing it.** The reduction already throws before anything is
  installed; step 4 makes that safe. A separate check would say the same thing twice.

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes, the React packages'
tests, the DOM snapshots against the step before, and min+gzip size of the two global bundles. All of
the code is in `preact` and `preact-scheduler`, so the `-w-react` mirrors need no edits.

0. **Specs,** in a browser, and the DOM-snapshot and size baselines. The bugs as `it.fails`; what
   already works as plain `it`, so that a fix can't pass by breaking its neighbour.
   - `resource-data/refetch-on-navigate.ts` (premium). `it.fails`: away and back before the answer
     shows the resources of the dates in view (B1). `it`: a second navigation to dates being fetched
     makes two requests today (the count step 8 changes to one, on purpose).
   - `event-sources/option-moves-dates.ts` (new). `it.fails`: `changeView(view, range)`,
     `visibleRange`, `dayCount` and `firstDay` fetch the new dates; a daily event is drawn on every new
     day; premium, resources are fetched for them (B2). `it`: a change inside the fetched dates
     doesn't fetch with `lazyFetching`; `selectable` never does; a moved occurrence keeps its time
     through an option change and loses it on navigation; a rejected `next()` with
     `lazyFetching: false` fetches and calls `eventsSet`; one reset that moves the dates and replaces
     `events` and `resources` calls only the new functions, once each, also with one source kept; a
     `refetchEvents()` from inside a refetch followed by a reset makes two requests.
   - `event-sources/data-layer-order.ts`: the pinned `[false]` is flipped to `[true, false]` and
     marked `it.fails` (B3), not kept beside a twin. `it`: the zone refetch runs after a plugin
     reducer's dispatch; `eventSourceSuccess` in `views` is the one a zone refetch calls.
   - `event-sources/late-answer.ts` (new). `it.fails`: a def with `ignoreRange` that answers after
     `next()`, and after an option moved the dates, has its occurrences on every day in view (B8).
     `it`: all occurrences are drawn once every source has answered, after a partial answer and
     after a failure, with and without progressive rendering.
   - `calendar-lifecycle/` (new file). `it.fails`: after `changeView('bogus')` throws, `setOption` and
     `next()` work (B7).
   - `options/set-option.ts`. `it.fails`: a class option, a content option and a lifecycle callback
     replace the creation value (for `eventDidMount`, checked on an event mounted after the change,
     since a mounted one has run its hook); a plugin's class stays; `resetOptions` leaves a setter in
     place; `setOption('buttons', undefined)` with a plugin's buttons, with and without the
     developer's and with a button given in part (B9). Later, with step 10: the `views` rows of
     section 10 (B4).
   - `toolbar/button-state.ts`. `it.fails`: B5's four rows, each against the rendered button's text
     and `aria-label`, with text display forced (the themes give icons), a hint function checked for
     both of its arguments, and a custom button. `it`: the three-day view's hint arguments.
   - `calendar-lifecycle/` (premium). `it.fails`: five mount and unmount cycles of one calendar add
     and remove the print listeners five times each, counted on `window` (B6). In vanilla that is
     `destroy()` then `render()`, which keeps the store; in React, an `<Activity>` hidden and shown,
     and Strict Mode.
   - Type fixtures: a `contextInit` that returns a number and an async one compile; a plugin reducer
     reads `action.fetchRange` on `RECEIVE_EVENTS`.
1. **`setOption` replaces** (section 1), with B9's guards. A unit test of the table. Changelog line.
   No DOM-snapshot change expected.
2. **Button text and hint.** Toolbar snapshots identical.
3. **The adaptive plugin's listener.**
4. **A reduction that throws** (B7).
5. **`loading` for a time-zone refetch** (B3).
6. **A late answer over the dates in view** (B8).
7. **The hook table.** Before the old functions are deleted, both builds run on random plugin sets,
   compared strictly, and must agree wherever there is a plugin. No behavior change, no DOM change.
8. **The range is recorded at the request** (B1). Before the old code is deleted, the random
   sequences of section 9 run on both: the event side must be identical.
9. **An option that moves the dates** (B2). Needs step 8. Before the old code is deleted: the five
   sets, every column that should be identical identical, the three end checks at zero. Render-hook
   count scenarios must not go up.
10. **`setOption('views')`** (B4). Needs steps 4 and 9.
11. **`CalendarInner` as a function.** DOM snapshots and render-hook counts identical. Specs with a
    plugin that counts its inits, two calendars, a replaced controller, Strict Mode and `<Activity>`:
    interactions destroyed, `_unmount` once per unmount, the mount order above. Dropped if not
    smaller.

Steps 1 to 7 are independent of each other and of the rest. Any step can be dropped, with those that
need it.

Success: B1 to B9 fixed; the DOM changes only where B2 and B8 change which events are drawn; a
toolbar driven by `getButtonState()` shows the texts and hints the built-in one does; no render-hook
count higher; both bundles smaller than before step 0 (branch: standard 94,563 B, scheduler 35,626 B,
to be measured again at step 0); the comparisons of sections 7 and 9 as stated.

## Behavior changes

For the changelog (`standard/CHANGELOG.md`):

- **Change:** `setOption` replaces the value given at creation for class, content and lifecycle
  options, as in v6. It was added to it. Values from plugins are still kept.
- **Fix:** `setOption('views', …)` had no effect.
- **Fix:** `changeView(view, dateRange)`, and any option that moves the dates (`visibleRange`,
  `dayCount`, `firstDay`, `hiddenDays`, `validRange`, …), now fetch events and resources for them
  and show recurring events on them.
- **Fix:** with `refetchResourcesOnNavigate`, going back before a fetch answered showed the other
  dates' resources.
- **Fix:** events from a source that answered after the dates changed could be missing occurrences.
- **Fix:** `loading(true)` is called when a time-zone change refetches.
- **Fix:** after an error such as `changeView` to a view that doesn't exist, the calendar stopped
  responding.
- **Fix:** `getButtonState()`: `nextYear.text`, and `buttons` text and hints.
- **Fix:** the adaptive plugin's listeners after a remount.

Smaller, for the phase's own list:

- `eventsSet` is also called when an option moves the dates, as it is on navigation.
- `changeView(view, dateRange)` with `lazyFetching: false` makes two requests where it made one: the
  view's default dates, then the range. The second is the one that was missing.
- With `refetchResourcesOnNavigate`, a request already pending for the dates in view is not sent
  again; B1's sequence makes three requests where it made two.
- A source's `fetchRange` is set when it asks. A plugin reducer that reads it sees it earlier.
- Plugin reducers and store listeners see a new action, `DATES_MOVED`.
- Occurrences outside dates that an option shrank are dropped at once, not at the next navigation.
- `setOption('views', …)` that leaves out the view in use throws, as `changeView` to it would.
- `setOption('buttons', undefined)` removes the developer's buttons (it threw on the branch).

Docs owed, for `fullcalendar-evals/queues/docs-changes-big-refactor.md`:

- `vanilla-js/dynamic-options.md`: the rule of section 1. `setOption` replaces; it stays through
  `resetOptions`; plugins' values stay; a theme given as props is replaced with the rest; `buttons` is
  per button; `setOption(name, undefined)`.
- `vanilla-js/view-specific-options.md`: for class, content and lifecycle options a view's value adds
  to the calendar's; for the rest it replaces. `views` can be set with `setOption`, and must keep the
  view in use.
- The shadcn and MUI pages, and the theme-fork docs: a `setOption` for a class option replaces the
  theme's classes for it; pass the class as a prop to the component instead.
- `toolbar/CalendarController.md` and `toolbar/buttons.md`: `getButtonState()` reflects `buttons`.
- `event-source/lazyFetching.md` and `resource-data/refetchResourcesOnNavigate.md`: options that move
  the dates fetch for them.
- `event-source/loading.md`: called for a time-zone refetch.
- `view-api/Calendar-changeView.md`: with a date range, that range's events are fetched.

## Risks

- **A developer relies on `setOption` adding.** Adam's call: a changelog note. The specs show the new
  rule for each option family.
- **A follow-up action is a new thing in the drain.** It can't loop: it is sent only when the dates
  differ from the previous state's, and its own reduction starts from the state that has them. It is
  reduced before anything renders. Between the option's reduction and it, `getCurrentData()` has new
  dates and old occurrences, as it already has between an option's reduction and its handlers'
  actions.
- **`isSourceDirty` has a second mode.** The navigation mode is the old expression with one term
  factored out; the 100 identical navigation runs and the specs in step 0 guard it.
- **Step 6 for a per-range source.** The argument that the answer's range is the dates in view rests
  on navigation refetching a source that is fetching. The review asked for that clause to stay, and it
  does. If it ever goes, step 6 is still right: it expands over the dates in view either way.
- **The hook table and "not set".** Exact for every calendar; see section 7 for the one difference
  that needs no plugins at all.
- **`CalendarInner` and Strict Mode.** The double mount is handled by the same ref the current code
  uses. `activity-rerender.ts` measures renders, not cleanup, so step 11 adds its own specs.
- **Measured in Node only.** Every number here comes from calling functions or from esbuild bundles
  of the source. The comparisons see store values, requests and option callbacks. They cannot see the
  DOM, committed callbacks (`datesSet`, `eventsSet`) or render-hook counts. Step 0 repeats the bugs in
  a browser, and each step measures the real bundles.

## Questions for the reviewer

1. Section 9's rule for `DATES_MOVED`, "a source is asked only for dates it wasn't last asked for",
   ignores `lazyFetching: false`: an option that shrinks the dates doesn't refetch. Right, or should
   it be "not asked for exactly these dates" when lazy fetching is off?
2. Is there an action that can arrive together with an option's date change for which "the action's
   own work, then `DATES_MOVED` behind the handlers" gives a wrong or doubled request? The review's
   two were tried; look for a third.
3. Step 5 moves the loading stage below the handlers. Can a change handler alter what `captureLoading`
   reads?
4. The hand-off with phase 2: is "a skipped fetch leaves `fetchRange` null" the right contract, and is
   anything else needed for through-empty-and-back?
5. Is the options rule's table complete, or is there a way to give a value that it doesn't place?
6. Is anything else in this area wrong that should be fixed in the same pass, or named as left out?

## Questions for Adam

1. **`views` keeps joining in v7?** Recommended: yes. A view's value adds to the root value for class,
   content and lifecycle options, because copied theme components depend on it. Replacing there would
   be a v8 change.
2. **A `setOption` for a class option removes a copied theme component's classes for that option.**
   Themes given as props can't be told from the app's props. Recommended: accept it, with the docs
   note above. The other choice is to hold step 1 until the shadcn and MUI components pass their theme
   as a plugin.
3. **Should a `timeZone` change fetch resources again,** as it does events? A `resources` function is
   told the zone. Not in this plan. Recommended: yes, as its own ticket, for sources that take a range.

## What the first review changed

The review's verdict was "not ready". Each finding was checked in Node before it was accepted.

1. **The view drew from a different store during ordinary navigation. Accepted.** Confirmed: the
   first draft's prototype differed in the shown store in 37 of 60 navigation runs, and the
   comparison had logged only the event store. The shown store's rule is no longer touched, and the
   comparison logs both stores, the callbacks and every request.
2. **Moving the zone block changed which options the refetch reads, and could reorder dispatches.
   Accepted.** Confirmed (R where today gives V). The block stays where it is. B3 is fixed by moving
   the loading stage below it (step 5). The goal "nothing writes to the state after it is built" is
   given up; it is under "Seen, and left alone".
3. **A late answer from a source that ignores dates leaves occurrences missing. Accepted,** as B8, on
   7.1.5 too. Step 6.
4. **The dates signal assumed a range, where phase 2 allows none. Accepted.** The comparison takes a
   missing range, and "With phase 2" says who owns what and in what order.
5. **`contextInit` returning a cleanup breaks legal inits; removing `fetchRange` from `RECEIVE_EVENTS`
   breaks plugin reducers. Accepted, both.** The plugin contract is not touched: the adaptive plugin
   removes its own listener, and the actions keep their payload.
6. **A `views` map without the view in use froze the calendar; a view's `dayCount` set that way
   didn't fetch. Accepted, and wider than reported.** The freeze follows any throw, with no `views`
   involved, on 7.1.5 too: B7, its own step. In React the next render recovers; vanilla never does.
   B4 moved to the end, after the throw and the date fixes. Not taken: a separate check of the map
   before installing it, since the reduction already throws before it installs anything.
7. **One reset that moves dates and replaces sources fetched the discarded sources, and twice.
   Accepted.** This is why the fetch is now a follow-up action behind the handlers. Done differently
   from the suggestion (working out the survivors before fetching): the handlers already do that.
8. **Option-only expansion reset a moved occurrence; a rejected navigation stopped fetching.
   Accepted, both.** `DATES_MOVED` expands keeping edits, and navigation is not changed at all.
9. **`setOption('buttons', undefined)` threw in the proposed `replaceOptions`. Accepted, with a
   correction:** it throws on the branch as it is, with or without the proposal, and not on 7.1.5.
   B9, fixed in step 1.
10. **The hook table needs exact defaults and `-?`. Accepted.** Both added, and the comparison is now
    strict. One difference remains where there is no plugin at all, which no calendar has; section 7
    says what it is.
11. **Step 0 needs passing controls and better fixtures. Accepted,** item by item, in step 0.

Also from the review: the optional step for iCalendar is dropped (its cache-hit case has no answer
that keeps the step worth having); the events' `isFetching` rule and the resource check stay; the
options rule is written as "props replace props, explicit setters stay on top", with its scope; the
line about phase 8 is corrected (change handlers dispatch during the reduction).

The sizes in the first draft were each a few bytes off: `gzip` had been given file names of different
lengths, which it stores. They are measured from standard input now.
