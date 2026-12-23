# Data lifecycle: options, fetching, plugins, the store's late stage (2026-12-23)

Status: proposal, not built. Revised after its first and second reviews
([data-lifecycle-plan-review-1.md](data-lifecycle-plan-review-1.md),
[data-lifecycle-plan-review-2.md](data-lifecycle-plan-review-2.md)); what each changed is at the end.
Phase 4 of [refactor-phasing.md](refactor-phasing.md) (items 5, 10, 9 and 11 of the second
architecture pass), plus the two small wins from its phase 0. "Today" means 7.1.5. "Branch" is
`54876c9e7`.

Scope, all under `standard/packages/preact/src/` unless a path says otherwise:

- `options/refiner.ts`, `options/merge.ts` (what `setOption` does to the value given at creation);
- `data-sources/source.ts`, `store/reducers/event-sources.ts`, `store/reducers/event-store.ts`,
  premium `resource/store/reducers/resource-source.ts`;
- `plugins/plugin-system.ts`, premium `adaptive/print-listeners.ts`;
- `store/CalendarStore.ts` (the dates stage, the drain, the order of the last stages),
  `store/actions.ts` (one optional field), `calendar/CalendarInner.tsx`;
- `toolbar/parse.ts` and `getButtonState()` in `api/CalendarApiImpl.ts`.

Not in scope: `Scroller.tsx` and anything else held for FullGrid; the store's shape (settled, see
"What earlier plans settled"); the public plugin contract, which this plan doesn't touch.

## Summary

Ten bugs, and one tidy-up that pays for their fixes. Twelve commits after the one that adds the
specs.

1. **Props replace props; explicit setters stay on top.** `setOption` replaces what the developer
   gave for that option. Today it joins: `eventClass: 'a'`, then `setOption('eventClass', 'b')`, gives
   `a b`. It becomes `b`, as in v6. Plugins' values still join. This is the change Adam approved.
   With it, `setOption('buttons', undefined)` stops throwing.
2. **The toolbar and `getButtonState()` get a button's text and hint from one pair of functions.**
   Today each computes them itself and they disagree in four ways.
3. **The adaptive plugin removes its own `_unmount` listener.** It adds one on every mount and never
   removes one. No change to the plugin contract.
4. **A reduction that throws no longer freezes the calendar.** After an `events` function throws
   once, or `changeView('bogus')`, no later API call does anything, on 7.1.5 too. The action that
   threw is dropped, the options go back to what they were, and the rest of the queue runs.
5. **`loading(true)` is reported for a time-zone refetch.** One call moves down three lines.
6. **Each plugin extension point is declared once,** in one table, in place of five lists.
7. **A source records the dates it asked for, when it asks.** Today it records the dates of the last
   answer. That is the whole cause of the stale resource response.
8. **A fetch that failed doesn't count as having asked.** Today its dates count as fetched. One line.
   Adam's call (question 4).
9. **An option that moves the dates fetches and expands for them.** Today nothing does:
   `changeView('timeGrid', { start, end })` shows dates nothing was fetched for. When the drain's
   queue has run dry, the sources that are left are asked for dates they weren't asked for. No new
   action type.
10. **A late answer is expanded over the dates in view,** not the dates it was asked for.
11. **`setOption('views', …)` works.** It is ignored today.
12. **`CalendarInner` becomes a plain function component,** if that comes out smaller.

Measured on minified bundles of the source (not the release build), min+gzip, standard / with the
resource plugin; today is 88,449 B / 88,380 B:

| Prototype | Standard | With the resource plugin |
|---|---|---|
| The options change (1, 11) | 63 B more | 55 B more |
| A reduction that throws (4) | 123 B more | 125 B more |
| `loading`, the range, the dates, late answers (5, 7, 9, 10) | 188 B more | 192 B more |
| A failed fetch (8) | 14 B more | 19 B more |
| The hook table (6) | saved 542 B | saved 554 B |
| All of the above together, without 8 | saved 172 B | saved 166 B |
| The same with 8 | saved 159 B | saved 142 B |

The fixes are about 200 B larger than in the last draft, which reported "saved 378 B". That is what
the second review's cases cost: handling a throw properly (113 B of it) and settling the dates only
once queued work has run (the rest). The phase still ends smaller than it starts.

Items 4, 5, 7, 9 and 10 were prototyped on copies of six files and compared with the current code:

- 500 random sequences, logging every request, every `loading` and source callback, and after every
  step the event store, the store the view draws from, the resources and the dates. Ordinary
  navigation came out identical in all 100 runs. The other four sets differ only by the fixes (the
  table is in section 9).
- 400 more with fetch functions that change options, replace sources and refetch before they answer,
  about 1,000 such calls. Once everything had answered, today's code had the wrong occurrences for
  the dates in view in 107 runs. The prototype had none.
- Every sequence the two reviews gave.

**Where this differs from the phasing doc.** It asked for "building state apart from publishing it".
That is already so: `reduce()` returns a new state and data, the drain installs them, and one
notification goes out per drain (phase 9). It also asked for "no late rewrite for date and time-zone
changes". There is none for dates. There is one for time zones, and this plan leaves it where it is:
moving it changes which options the refetch reads and what is drawn while it loads. The three lists
of navigation actions stay too, for the same reason. What the plan takes from those items is the
bugs, fixed at the size of the bugs.

**For Adam,** four yes-or-no questions, at the end.

## Bugs found

Measured 2026-12-23 in Node, by calling the real functions: the branch's source bundled with esbuild,
and the published `fullcalendar@7.1.5` and `fullcalendar-scheduler@7.1.5` global bundles with a minimal
`window`. Nothing was run in a browser (step 0 does that). Where 7.1.5 was not run, it says so. The
reviews reproduced B1 to B6 and B9 on both.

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

In React the same happens when a prop moves the dates: the render's `update()` fetches nothing.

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

### B7. After a reduction throws, the calendar does nothing, and a retry loses changes

The drain sets a flag, reduces, and clears the flag, with no `finally` (`CalendarStore.ts:322`, `:357`).
Every later `dispatch` sees the flag set and only queues. On 7.1.5:

| What threw | Then |
|---|---|
| an `events` function, once, during `next()` | `next()` again: still June. `setOption('weekends', false)`: still `true` |
| `changeView('bogus')` | the same |
| `setOption('buttons', undefined)` (B9) | the same |

On the branch, a `loading` callback that throws does it too. In React the next render's `update()`
drains anyway, so a calendar there recovers when it next renders; a vanilla calendar never does.

The second half, found by the second review: the options were already taken in when the view was
found missing. Start in a custom view defined in `views`, with events A. Give `views: {}` and events
B: it throws, as it should. Give the right `views` again, still with B. On 7.1.5 and the branch
`getOption('events')` is B and `getEvents()` is A. The failed pass consumed the change from A to B,
so the retry sees none.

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
random runs with such a source, 3 of 100 ended this way.

### B9. `setOption('buttons', undefined)` throws

"Cannot use 'in' operator to search for 'today' in undefined", from the `buttons` merge, whenever
there is a button to merge. On 7.1.5 and the branch:

| `buttons` given by | `setOption('buttons', undefined)` |
|---|---|
| nobody | fine |
| the developer | throws |
| a plugin | throws |
| both | throws |

Then B7 applies. (The last draft said the branch only. It had tried the first row.)

### B10. After a failed fetch, the dates that failed count as fetched

A source keeps the range of its last answer, and a failure is an answer. With `lazyFetching` (the
default), on 7.1.5: the month's fetch fails, then `changeView('dayGridWeek')` to a week inside it.
Nothing is asked, and the week has no events. With `lazyFetching: false` the week is asked for.
`refetchEvents()` is the only retry.

### Seen, and left alone

- Resources are not fetched again on a `timeZone` change, though a `resources` function is given the
  zone and offset strings. Events are. Question 3 for Adam.
- The time-zone refetch reads the current view's options; every other fetch reads the root's. With
  `eventSourceSuccess` at the root (R) and in `views.dayGrid` (V): the first fetch runs R, a zone
  change runs V, navigation runs R again. Left as it is, so that this plan changes no answer's data.
- The time-zone block still writes to the state after it is built (`// HACK`). See "Alternatives
  considered". One reset that changes the zone and replaces a source asks the old source once more
  from that block, before the handler removes it.
- `resetOptions` called from inside a callback takes effect at the next reduction, whatever its
  action, because the props are stored at the call. So while one reset's sources are being added, a
  second reset made from inside a fetch function can drop a source that is then still asked once. In
  400 random runs with such calls: 12 times today, 11 with the prototype, all from the adding of
  sources, none from this plan's code.
- `setOption`'s layer sits above the props for good: `setOption('weekends', false)` then
  `resetOptions({ weekends: true })` leaves `false`. v6 did the same. Part of the rule in section 1.
- `setOption('plugins', …)` changes only what `getOption` returns. `setOption('duration', undefined)`
  leaves the creation's duration (`refiner.ts:204`). A view's own duration beats the calendar's.
- An option given as `undefined` stays `undefined` for a scalar, not its default
  (fullcalendar-architecture's `bugs/options-explicitly-undefined.md`).
- A refetch replaces a source's events, an occurrence the user moved included
  (`event-store.ts:84`). So an option that widens a function source's dates keeps a moved occurrence
  only until the new answer arrives, as after any refetch.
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

The refiner keeps its last pass: the layers as given, the merged raw values (which `getOption` reads),
the refined ones, and the names that changed. A new pass replaces it as soon as it is computed, which
is the first thing a reduction does.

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

The drain takes actions off a queue one at a time, reduces each, and installs the result. Then it
runs the queued effects (`loading` callbacks), which may queue more actions. `update()`, which React
calls in every render, queues an `IDLE` action so that the reducers run on the new props.

`reduce()` runs one action through eleven stages. Stage 1 refines the options. Stage 9 queues
`loading` if "is loading" changed. Stage 10 builds `CalendarData`. Stage 11, `reduceLate`, then does two
things:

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
4. **Which sources exist is settled by actions still in the queue.** An option's handlers add and
   remove sources after the option is applied, a fetch function can call `setOption` or
   `refetchEvents` before it answers, and an answer can arrive in the same drain. Fetching for new
   dates at any fixed point before the queue is empty asks a source that is about to go, or asks
   twice. The first two drafts of this plan each picked such a point.
5. **Much of what looks incidental is load-bearing.** The view draws from a second store, a rejected
   navigation still fetches, and a moved occurrence is reset by navigation but must not be by an
   option.
6. **Adding a hook means five edits,** and a missed one is silent: the hook is dropped by
   `refinePluginDef` or by `combineHooks`.
7. **A throw leaves three things half done:** the drain's flag, the refiner's pass, and whatever the
   failed reduction queued.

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
  `setOption('views', map)` likewise replaces the whole map, the theme's view part with it:
  `theme-top theme-dayGrid`, then `theme-top mine`. Question 2 for Adam.
- **`buttons` is per button, per property, at every level,** as it always was
  (`toolbar/button-options-merging.ts` pins it; v6 merged `buttonText`, `buttonIcons` and
  `buttonHints` the same way). `setOption('buttons', undefined)` removes the developer's buttons and
  keeps a plugin's (B9).
- **A `views` entry keyed by a unit is a fallback, not a layer.** Root `A`, `month` giving `U`,
  `dayGrid` giving `D` and `dayGridMonth` giving `M` render `A D M`. With only the `month` entry,
  `A U`. So today.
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
| a plugin gives `buttons.today`; `setOption('buttons', undefined)` | throws | the plugin's button |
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
differ today the toolbar's answer is kept. That includes one the first review measured: in a three-day
view, which has no unit, a hint function is called with `(undefined, '')` by the toolbar and
`('', '')` by the API. It becomes `(undefined, '')` for both.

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

Not a transactional store. One rule, small enough to test: **the action that threw didn't happen, and
everything else did.**

| | After the throw |
|---|---|
| The action that threw | Dropped. State and data are those before it. |
| What its reduction queued: actions, `loading` callbacks | Dropped with it. |
| The options | The props and `setOption` values as before it. `getOption` returns those, option callbacks are bound to those, and the next reduction compares against those, so a retry applies every change in it. |
| Actions reduced earlier in the same drain | Stay. Subscribers are told once, as for any drain. |
| Actions queued earlier and not reduced yet, answers included | Reduced after it, in order. |
| Dates an option moved earlier in the drain | The sources and occurrences still catch up (section 9), in the same drain. |
| The error | Thrown to whoever started the drain, once the queue has run. The first, if more than one. |

Not undone, and not promised: what user or plugin code did outside the store before it threw. A
request already sent is one of those; its answer is ignored, because the fetch id it carries was
never installed.

In the drain:

```ts
let reducedOptionOverrides = optionOverrides // of the last reduction that didn't throw

function drainActionQueue(isRendering = false) {
  const isInit = !state
  const actionsComplete: Action[] = [] // non-idle
  const errors: unknown[] = []
  const canRunEffects = !isRendering && (isMounted || !isMountGated)

  isDrainingActionQueue = true

  try {
    // effects run after the reduction that queued them, and may dispatch more actions
    while (actionQueue.length || datesMoved || (canRunEffects && effectQueue.length)) {
      if (actionQueue.length || datesMoved) {
        let action = actionQueue.shift()
        // … with no action left, the catch-up for dates an option moved (section 9)

        const actionCnt = actionQueue.length
        const effectCnt = effectQueue.length
        const givenOptionOverrides = optionOverrides // a callback in the reduction may give others
        const restoreOptions = optionsRefiner.save()

        try {
          ;({ state, data } = reduce(state, data, action))
        } catch (error) {
          // the action is dropped with what its reduction queued, and the options are those before it
          actionQueue.length = actionCnt
          effectQueue.length = effectCnt
          optionOverrides = reducedOptionOverrides
          restoreOptions()
          if (data) {
            emitter.setOptions(data.options)
          }
          errors.push(error)
          continue
        }

        reducedOptionOverrides = givenOptionOverrides
        // … sync the live API objects and the controller, note the action: as today
      } else {
        // … run the effects: as today
      }
    }
  } finally {
    isDrainingActionQueue = false // also when an effect throws, or nothing would run again
  }

  // … settle the live API objects, tell the subscribers: as today

  if (errors.length) {
    throw errors[0] // to the caller, after the rest of the queue ran
  }
}
```

and in the refiner, whose pass is five closure variables:

```ts
// the inputs and results as they are, for a reduction that throws to put back
save() {
  let saved = [optionOverrides, dynamicOptionOverrides, calendarPass, viewPass, optionsData] as const

  return () => {
    [optionOverrides, dynamicOptionOverrides, calendarPass, viewPass, optionsData] = saved
  }
},
```

During a reduction that succeeds nothing changes: `getOption()` still sees the new raw options from
its first stage on (phase 9).

Run on the prototype, with today's result (branch, and 7.1.5 where it was run) for comparison:

| Sequence | Today | Prototype |
|---|---|---|
| an `events` function throws once during `next()`; `next()` again | still June, for good | June after the first, July after the second |
| `changeView('bogus')`; `setOption('weekends', false)`; `next()` | nothing, nothing | both work |
| custom view, events A; props `views: {}` with events B (throws); `next()`; then the right `views` with B. By `resetOptions`, and by a render's `update()` | after the throw `getOption('events')` is B. After the retry: `getOption` B, `getEvents` A | after the throw `getOption('events')` is A and `views` is the old map. `next()` works. After the retry: B and B |
| `setOption('views', {})` in that view; `getOption('views')` at once; an unrelated `setOption` | ignored (B4) | throws; the old map; works |
| a plugin reducer calls `next()` and then throws on `setOption('selectable', true)`; then `setOption('editable', true)` | `selectable` true, `editable` unchanged | `selectable` unchanged, still June, `editable` true, subscribers told of it once |
| `setOption('selectable', true)` whose change handler calls `changeView('bogus')` | `selectable` true, subscribers told nothing, then frozen | `selectable` true, subscribers told once, the error thrown, `next()` works |
| a `loading` callback throws | frozen | the next call works |
| during `next()`, a fetch function gives props without the view in use | the error, then `getOption('views')` is the rejected map and no call works | `next()` has happened, the error is thrown, `views` is the old map, the next calls work |

Three limits, each from user code that throws in a particular place:

- An effect that throws takes the rest of its batch of effects with it, as today.
- `resetOptions` called from inside a callback, when the very next reduction throws: its props go
  back with the restore, and its own action then changes nothing. Run: a fetch function calls
  `changeView('bogus')` and then `resetOptions` with `selectable: true`. The error is thrown and
  `selectable` stays `false`. The props are stored at the call, not carried by the action, so the
  store can't tell whose they were; putting back the last ones that worked is the choice that can't
  leave a calendar throwing on every call.
- A fetch function that throws from inside the catch-up of section 9 leaves its source unasked for
  the new dates until the next navigation or `refetchEvents()`. If an answer had just been set aside
  for it, it also stays marked fetching until then. Run: `refetchEvents()` afterwards asks it and
  `loading` ends.

### 5. `loading` for a time-zone refetch

The loading stage moves below the time-zone block, and stays above the option change handlers, where
it is today relative to them: a handler is plugin code, and can change what a plugin's loading
function reads.

```ts
// 9. CalendarData
let newData = buildData(optionsData, currentViewData, derived, newState, currentDate, dateProfile, nowDate)

// 10. time zone change (writes into the new state and data)
reduceNewTimeZone(prevData, optionsData, dateProfile, newState, newData)

// 11. loading transition, which a time zone's refetch is part of (checkpoint: queues the deferred
// `loading` callback)
captureLoading(prevState, newState, calendarContext)

// 12. option change handlers (checkpoint: runs them)
runChangeHandlers(prevData, optionsData, newData)
```

`reduceLate` is split in two at the line where the handlers begin; neither half changes. Calling
`captureLoading` from inside the one function instead was measured, and is no smaller (33 B more on
the standard bundle, 2 B less with the resource plugin).

Run on the prototype:

| Sequence | Today | Prototype |
|---|---|---|
| zone change with a settled function source, then its answer | `[false]` | `[true, false]` |
| a plugin whose `selectable` handler changes what its loading function reads; `selectable` true, then false | `[true, false]` | `[true, false]` |
| inside a refetch, the function sets the zone and then answers | `[true, false]` | `[true, false]` |
| inside a refetch, the function answers and then sets the zone | `[true, false, false]` | `[true, false, true, false]` |

The refetch still runs after a plugin reducer's own dispatch, and still reads the view's options.

### 6. Each extension point, declared once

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
today's is `null`, and the `premiumReleaseDate` key is absent where today's is `undefined`. The second
review got the same.

### 7. A source records the dates it asked for

```ts
// data-sources/source.ts
export interface Source<Meta> {
  …
  fetchRange: DateRange | null // the dates last asked for, answered or not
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

### 8. A fetch that failed doesn't count as having asked

With step 7 the field means "the dates last asked for". A failure clears it:

```ts
// for a response to the latest fetch. One that failed leaves nothing asked
export function receiveFetch<S extends Source<any>>(source: S, hasFailed: boolean): S {
  return { ...source, isFetching: false, fetchRange: hasFailed ? null : source.fetchRange }
}
```

called with `action.type === 'RECEIVE_EVENT_ERROR'`, and `'RECEIVE_RESOURCE_ERROR'` in premium. The
existing rules already read a missing range as "ask": navigation's (`!eventSource.fetchRange`), the
resources' (`!source.fetchRange`), and the catch-up of section 9.

Nothing retries by itself: a failure moves no dates, so nothing asks until the user or the app
moves them or refetches.

| Sequence | Today (7.1.5 for the first row) | With this step |
|---|---|---|
| month fails; `changeView('dayGridWeek')` inside it; `lazyFetching` on | week not asked | week asked |
| the same, `lazyFetching` off | week asked | week asked |
| two days answered; `dayCount` 5 fails; `dayCount` 4; `lazyFetching` on | (B2) | four days asked. Without this step: not asked, the failed five cover them |

This is the one step that changes what navigation requests. In the random runs, which fail fetches
on purpose: the navigation set's requests differ from today's in 5 of 100 runs, and the other sets'
in 3, 5, 2 and 8 more than without it. Each difference is a request for dates whose last fetch failed.

It is Adam's call (question 4), and droppable: without it, a move inside dates that failed doesn't
ask again, by navigation as today and by an option alike.

### 9. An option that moves the dates

Navigation is left exactly as it is: the three lists stay, a rejected `next()` still fetches and
still makes a new event store, and the store the view draws from is not touched.

What is added is a catch-up, at the one point where it can be right: **when the drain's queue has run
dry.** By then every source that the option's handlers, a plugin's reducer or a fetch function
replaced is gone, every source they added or refetched has been asked for the dates in view, and
every answer that arrived in the meantime has been dealt with. What is left to do can be read off the
state: a source that wasn't last asked for these dates is asked, and the new days get their
occurrences.

Three parts.

**The dates stage notices.**

```ts
// reduceDates
let builtProfile = dateProfile // the previous, or rebuilt because an option changed the generator
dateProfile = reduceDateProfile(dateProfile, action, currentDate, nowDate, currentViewData.dateProfileGenerator)

// by an option, not by this action navigating, which fetches and expands in its own reduction. By
// value: an option may rebuild the generator without moving anything. Either range may be missing
let datesMovedByOption = dateProfile === builtProfile &&
  !isInputEqual(dateProfile.activeRange, prevState.dateProfile.activeRange)
```

and `reduce()`, as its last line, where nothing can throw anymore, sets the store's
`datesMoved = datesMoved || datesMovedByOption`.

**The drain catches up.** With the queue empty and the flag set, it reduces one more action before it
runs any effect or tells any subscriber:

```ts
let action = actionQueue.shift()

// the queue has run, with what replaced or fetched sources: those left catch up with the dates
if (!action) {
  action = { type: 'IDLE', datesMoved: true }
  datesMoved = false
}
```

`IDLE` is the action `update()` already queues on every render, so plugin reducers and their types
know it. It gains one optional field:

```ts
// store/actions.ts
// `datesMoved`: an option moved the dates, and the queue has run since. From the drain only
{ type: 'IDLE', datesMoved?: boolean } | // hack
```

Checked with `tsc`: a reducer with a `switch` over every action type and `const unexpected: never =
action` in its `default` still compiles. With a new action type it doesn't (TS2322), which is what
the second review found in the last draft's `DATES_MOVED`.

The catch-up shares a drain with the action that moved the dates, always: the flag is only set by a
reduction, the loop doesn't end while it is set, and effects, the only other code that can end the
drain by throwing, don't run while it is set. So subscribers hear of both at once, and a render's
`update()` returns data that has both.

**The three reducers read it.**

```ts
// event-sources.ts
case 'IDLE':
  // an option moved the dates, and what was queued behind it has run: a source left that wasn't asked for
  // them is asked now
  if (action.datesMoved && dateProfile) {
    return fetchDirtySources(eventSources, activeRange, false, context)
  }
  return eventSources

/*
Navigation fetches again without `lazyFetching`, and when a fetch is in progress. An option that moved the
dates only asks a source that wasn't last asked for them: one added or fetched again since is left. Without
`lazyFetching` that means for exactly them
*/
function isSourceDirty(
  eventSource: EventSource<any>,
  fetchRange: DateRange,
  isNavigation: boolean,
  context: CalendarContext,
) {
  if (!doesSourceNeedRange(eventSource, context)) {
    return !eventSource.latestFetchId
  }
  let { lazyFetching } = context.options

  return (isNavigation && (!lazyFetching || eventSource.isFetching)) ||
      isOutsideAsked(eventSource, fetchRange) ||
      (!lazyFetching && !rangesEqual(eventSource.fetchRange, fetchRange))
}

// whether the dates a source was last asked for leave some of these out
function isOutsideAsked(eventSource: EventSource<any>, range: DateRange): boolean {
  let asked = eventSource.fetchRange

  return !asked || range.start < asked.start || range.end > asked.end
}
```

For navigation (`isNavigation` true, the five existing cases) the expression is today's, rearranged.

```ts
// event-store.ts
case 'IDLE':
  // an option moved the dates, which isn't navigation: the new days get their occurrences, and those in
  // the store stay as they are, a moved one too, also outside the dates now
  if (action.datesMoved && dateProfile) {
    let { instances } = expandRecurring(eventStore, { kind: 'plain', range: dateProfile.activeRange }, context, true)

    return { defs: eventStore.defs, instances: { ...eventStore.instances, ...instances } }
  }
  return eventStore
```

An occurrence's id is its event's id and the start its rule gives, so "already there" is a lookup.
Nothing is removed: shrink five days to two and the other three stay in the store, out of view, as
they do today. The next navigation prunes and resets them, as today.

```ts
// premium resource-source.ts
case 'IDLE':
  return action.datesMoved // by an option, once what was queued behind it has run
    ? handleRangeChange(source, dateProfile.activeRange, options.refetchResourcesOnNavigate, context)
    : source
```

Its check is already by value against the range last asked for (step 7).

**An answer for other dates is set aside.** Between the option's reduction and the catch-up, an
answer can arrive for the source's latest fetch, asked for dates that no longer cover the view. Taken,
it would put those dates' events on screen as the current ones. So:

```ts
// event-sources.ts, RECEIVE_EVENTS and RECEIVE_EVENT_ERROR, after the check for the latest fetch
// an option moved the dates since it was asked, and it's asked again once the queue has run. Until
// then it stays fetching, and this answer is outdated like any other
if (doesSourceNeedRange(eventSource, context) && isOutsideAsked(eventSource, activeRange)) {
  return { ...eventSources, [action.sourceId]: { ...eventSource, latestFetchId: '' } }
}
```

With the fetch id cleared, the event store's own check (`eventSource.latestFetchId === action.fetchId`)
fails too, so nothing of the answer is installed. The source stays fetching, so `loading` doesn't end
and start again. It can't be left that way: an answer is outside the dates in view only when an
option moved them after it was asked (navigation always asks a fetching source again), and then the
flag is set, and the catch-up asks every source that is outside. An answer that still covers the view
is taken, as is any answer of a source that doesn't need dates.

Resources need no such rule. An answer for other dates shows those resources until the next answer,
as after any navigation.

The sequences from both reviews, run on the prototype:

| Case | Today | Prototype |
|---|---|---|
| One reset: `dayCount` 2 to 5, new `events` and `resources` functions | new events, new resources (and B2 for a kept source) | new events, new resources, each once; `loading` `[true, false]` |
| The same with one source kept | new source only | new source, then the kept one, each once, for the new dates |
| Inside a refetch the function sets `dayCount` 5, then `events` to a new function, then answers. Also with the new `events` set by a plugin reducer | old to Jun 5, new to Jun 8; two `loading` pairs | the same |
| One reset moves the dates and replaces one of two sources; the new function calls `refetchEvents()` before it answers | new, kept, new; one `loading` pair | the same |
| `refetchEvents()` queued from inside a refetch, then a reset that moves the dates | requests end Jun 5, Jun 8 | the same |
| June 1 to 4, empty. On a refetch the function sets `visibleRange` to July 1 to 4, then answers June's request with a daily event. July's answer is held | July in view; the store has June's occurrences for June (out of view); July is never asked | July asked. Both stores empty while it is held. Then July's occurrences, or none if it fails. `loading` `[true, false]` |
| Five days asked, `dayCount` 2 before the answer, then the answer, then `dayCount` 5; `lazyFetching` on | (B2) | the answer is taken; occurrences on the two days; then on all five, with no request |
| Jun 3's 09:00 occurrence moved to 11:00, then `dayCount` 5 | 11:00 kept, no new days (B2) | 11:00 kept, three new days; `next()` and `prev()` reset it to 09:00, as today |
| Jun 7's occurrence moved to 11:00, five days to two and back to five | 11:00 | 11:00; `next()` and `prev()` reset it, as today |
| A `next()` the dates reducer rejects, `lazyFetching: false` | a second fetch, a new event store | the same |
| `eventSourceSuccess` at the root (R) and in `views` (V) | R; V after a zone change; R after navigation | the same |
| `changeView('timeGrid', Aug 1 to 4)`, `lazyFetching` on | nothing fetched for August | Aug 1 to 4, one `loading` pair |
| The same, `lazyFetching` off | Jun 3 to 4 | Jun 3 to 4, then Aug 1 to 4. Two `loading` pairs if the function answers at once, one if the answers overlap |
| Five days, then: `dayCount` 2; the same again with an unrelated option; `dayCount` 7; `firstDay` that moves nothing; `lazyFetching` toggled | nothing asked | `lazyFetching` on: only the seven days. Off: the two days, then the seven. Nothing for the rest |
| React: a prop moves the dates, in a render | nothing asked | asked during that render's `update()`; the data it returns has the new dates and the fetch |

`changeView` with a range is two dispatches, so the store can change twice and `eventsSet` may be
called twice. Nothing here promises one.

Old against new: the prototype of steps 4, 5, 7, 9 and 10 against the branch, five sets of 100 random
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
| Plus options that move dates, alone and with sources replaced | 5 | 10 | 10 | 7 | 7 | 51 | 83 |
| Plus `timeZone` and `eventTimeZone` | 50 | 100 | 100 | 100 | 100 | 65 | 82 |

Row 2 differs by step 7's resource requests, and `loading` with them. Row 3 by step 10. Row 4 by this
step. Row 5 by step 5's `loading(true)` and by step 7.

To show the differences are the fixes, checks at the end of each run, once everything has answered.
Runs that fail, today and with the prototype:

| Check | Today | Prototype |
|---|---|---|
| The last request of the per-range source covers the dates in view (row 4) | 11 of 100 | 0 |
| The recurring events' days in view are those a `gotoDate()` to the same date gives (row 3; row 4) | 3 of 100; 11 of 100 | 0; 0 |
| The resources were asked for the dates in view (row 2; row 4) | 2 of 50; 9 of 50 | 0; 0 |

(In row 5 one run of 21 fails the resource check in both: a zone change, which doesn't refetch
resources. See "Seen, and left alone".)

Then 400 runs of 30 operations with the same checks, where a fetch function, before it answers, may
set `dayCount`, set `visibleRange` and change the view, reset the options with new sources, or change
`dayCount` and call `refetchEvents()`. About 1,000 such calls.

| Check, of 400 runs (resources: of 100) | Today | Prototype |
|---|---|---|
| The last request covers the dates in view | 54 fail | 0 |
| The occurrences in view are the right ones | 107 fail | 0 |
| The resources were asked for the dates in view | 30 fail | 0 |
| A function is called after the options dropped its source | 12 | 11, all while sources are being added (see "Seen, and left alone"), none from the catch-up |
| An error thrown | 0 | 0 |

### 10. A late answer is expanded over the dates in view

One argument in `reduceEventStore`, after step 9:

```ts
case 'RECEIVE_EVENTS':
  return eventSource && eventSource.latestFetchId === action.fetchId
    ? replaceSourceEvents(eventStore, eventSource, false, dateProfile.activeRange, context) // was action.fetchRange
    : eventStore
```

For a source whose def ignores the range, this is B8's fix. For a source fetched per range, step 9
has made sure an answer that is taken was asked for dates that cover the view, so its occurrences in
view are the same either way. `RESET_EVENT_SOURCE` already expands over the dates in view.

It needs step 9. Alone, the June answer of section 9's table would be expanded over July.

### With phase 2: a view with no dates

Phase 2 ([time-axis-plan.md](time-axis-plan.md), "A view with no valid date") lets the active range be
`null`. The two plans meet here, so who owns what. The step numbers are this plan's: **7** (a source
records the dates it asked for) and **9** (an option that moves the dates).

- **This plan owns the signal.** `datesMovedByOption` is true for any change of the active range by
  an option, from dates to none and from none to dates included. The comparison is `isInputEqual`,
  which takes a missing range. So when a valid range returns after a `SET_OPTION`, a `RESET_OPTIONS`
  or a render's `update()`, the catch-up runs. A source with nothing asked (`!fetchRange`) and an
  array never loaded (`!latestFetchId`) both count as unasked, so they are fetched then, and the
  recurring events expand.
- **Phase 2 owns what the reducers do with no range,** for navigation and for the catch-up alike:
  skip expansion, and for a source that needs dates, don't fetch. Two things for it to keep to, both
  in `data-sources/source.ts` terms:
  1. Wherever it skips a fetch for want of dates (navigation, the catch-up, the time-zone block), the
     source is voided: `{ ...source, isFetching: false, latestFetchId: '', fetchRange: null }`. Not
     asked, so the dates' return asks it. Not fetching, so `loading` ends. No latest id, so a request
     sent before, in the old zone say, can't land while the view is empty or after the dates return.
  2. `isOutsideAsked(eventSource, range)` gets `!range ||`: with no dates in view, an answer for a
     source that needs dates is set aside. With 1, there is none pending by then.
  A source that doesn't need dates is left alone by both.
- **Order.** This plan's steps 7 and 9 go first. Until then phase 2 has no way to resume after an
  option change, which is what its own review found. If phase 2 has to go first, it takes this plan's
  steps 7 and 9 with it.
- **Specs.** Through empty and back, by option, by reset and by props, with a zone change in between,
  and with an answer to an earlier request arriving on each side of the return: written by whichever
  of the two lands second, since before phase 2 there is no way to make an empty view. Listed in both
  plans.

### 11. `setOption('views', …)`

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
| in a custom view defined in `views`: `setOption('views', { dayGridMonth: {} })` | throws "viewType "custom" is not available", the error `changeView` gives. By step 4 it didn't happen: `getOption('views')` returns the old map at once, and the view and its options are as before |
| then `setOption('eventClass', 'b')` | works |
| `setOption('views', undefined)` in that view | throws the same way; nothing changes |
| `views: { dayGrid: { dayCount: 2 } }`, then `setOption('views', { dayGrid: { dayCount: 5 } })` | the view ends Jun 8 and Jun 8 is fetched (step 9) |

Without step 4 the second row would freeze the calendar and leave `getOption` on the rejected map,
and without step 9 the last would show days that were never fetched. Hence the order.

### 12. `CalendarInner` as a function component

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

- The store: its closure, its stages and checkpoints, the effect queue, mount gating, one
  notification per drain, `syncController`.
- The time-zone block in the late stage, reading the view's options, and the rule for the store the
  view draws from while sources load.
- The three lists of navigation actions and everything navigation does: the events' `isFetching`
  rule and so the number of requests (but for step 8, after a failure), a rejected navigation's
  fetch, a moved occurrence reset by navigation.
- The action types. `IDLE` gains an optional field.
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
  what a rejected navigation does and reset moved occurrences on option changes. The lists stay.
- **Fetching for an option's new dates in the option's own reduction.** Asks sources that the same
  reset discards, and asks twice.
- **A follow-up action queued after the option's handlers** (`DATES_MOVED`, the second draft). Right
  when the handlers' actions are the only ones queued. Wrong when a second `setOption` or a
  `refetchEvents()` is queued behind the first: those run after the follow-up, so it asks a source
  that is about to go, or one that is about to be asked anyway. And a new action type breaks
  exhaustive plugin reducers.
- **No flag: at the end of every drain, ask any source not asked for the dates in view.** Smaller by
  the flag. But then `setOption('lazyFetching', false)` inside a wider fetched range refetches, which
  is a change nobody asked for, and with step 8 a failed source would be asked again by every drain.
- **Checking a `views` map before the options are taken in,** in place of putting the options back
  after a throw. It covers the missing view and nothing else: a `validRange` function that throws in
  the same reset leaves the same half-taken options. And the store's own copy of the props would
  still be the rejected one.
- **Only a `finally` around the drain** (the second draft). Unfreezes, and leaves the three things of
  B7's second half: the retry that loses a change, the `next()` a failed reducer queued, and the
  subscribers that are never told. 113 B smaller.
- **A marker on the source for "last fetch failed", read only by the catch-up,** in place of step 8.
  It would retry on an option's move and not on navigation into the same dates, which is harder to
  explain than either answer to question 4, and costs a field.
- **An init that returns its cleanup,** or a new opt-in hook for it. The first breaks legal inits. The
  second is a public addition for one internal plugin, which can remove its own listener.
- **A source def keeps something between fetches** (the first draft's optional step), to stop the
  iCalendar def writing to `meta` in place. It meant removing the `meta` merge in
  `option-change-handlers.ts`, and the first review showed a third-party def that caches on plain
  `meta` and returns nothing would lose its cache on an equal source given again. Dropped.
- **Fetching: back on A with B pending, show A without fetching.** Saves a request and changes
  #4975's pinned count. One field recorded at the right moment fixes B1 without it.
- **A shared cache-policy function.** Measured larger (section 7).
- **Reducers that describe fetches as effects; `store.actions`; a transactional store.** Built and
  removed, or decided against (phases 9 and 11).
- **Options: a typed layer list.** The two arrays in `refineOptionLayers` already are that list. The
  only thing missing was the rule for the last one.

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes, the React packages'
tests, the DOM snapshots against the step before, and min+gzip size of the two global bundles. All of
the code is in `preact` and `preact-scheduler`, so the `-w-react` mirrors need no edits.

0. **Specs,** in a browser, and the DOM-snapshot and size baselines. A bug is an `it.fails`, flipped
   by the step that fixes it. What works today is a plain `it`, in its own test, so that a fix can't
   pass by breaking its neighbour. Each line says which.
   - `resource-data/refetch-on-navigate.ts` (premium). `it.fails`: away and back before the answer
     shows the resources of the dates in view (B1, step 7). `it`: a second navigation to dates being
     fetched makes two requests (step 7 changes the count to one, on purpose).
   - `event-sources/option-moves-dates.ts` (new).
     - `it.fails`, step 9: `changeView(view, range)`, `visibleRange`, `dayCount` and `firstDay` fetch
       the new dates, with `lazyFetching` on and off; a daily event is drawn on every new day;
       premium, resources are fetched for them; one reset that moves the dates and replaces one of
       two sources asks the kept one for the new dates; a function that sets `visibleRange` and then
       answers the old request never has its events drawn on the new dates, with the new request
       answered and failed, and `loading` is one pair; in React, a prop that moves the dates.
     - `it`, must stay: a change inside the fetched dates doesn't fetch with `lazyFetching`;
       `selectable` never does; a moved occurrence keeps its time through an option change, through
       five days to two and back, and loses it on navigation; a rejected `next()` with
       `lazyFetching: false` fetches and calls `eventsSet`; one reset that moves the dates and replaces
       `events` and `resources` calls only the new functions, once each; `dayCount` then `events` set
       from inside a refetch, by the function and by a plugin reducer, asks old then new; a reset
       whose new function calls `refetchEvents()` asks new, kept, new; a `refetchEvents()` from
       inside a refetch followed by a reset makes two requests. Each with the function answering at
       once and later.
   - `event-sources/data-layer-order.ts`: the pinned `[false]` is flipped to `[true, false]` and
     marked `it.fails` (B3, step 5), not kept beside a twin. `it.fails`: a function that answers and
     then sets the zone gives two pairs. `it`: the zone refetch runs after a plugin reducer's
     dispatch; `eventSourceSuccess` in `views` is the one a zone refetch calls; a plugin handler that
     changes what its loading function reads gives `[true, false]`; a function that sets the zone
     and then answers gives one pair.
   - `event-sources/late-answer.ts` (new). `it.fails`, step 10: a def with `ignoreRange` that answers
     after `next()`, and after an option moved the dates, has its occurrences on every day in view
     (B8). `it`: all occurrences are drawn once every source has answered, after a partial answer and
     after a failure, with and without progressive rendering.
   - `event-sources/failed-fetch.ts` (new). `it.fails`, step 8: after a failed fetch, a view change
     inside its dates asks again with `lazyFetching` (B10); after step 9, so does an option. `it`:
     nothing is asked again without a move; `lazyFetching: false` asks as today.
   - `calendar-lifecycle/throwing.ts` (new). `it.fails`, step 4: each row of section 4's table (B7),
     with the error that reaches the caller, what subscribers were told, and `getOption` right after
     the throw.
   - `options/set-option.ts`.
     - `it.fails`, step 1: a class option, a content option and a lifecycle callback replace the
       creation value (for `eventDidMount`, checked on an event mounted after the change, since a
       mounted one has run its hook); `setOption('buttons', undefined)` with the developer's buttons,
       a plugin's, both, and a button given in part (B9). Step 11: the rows of section 11 (B4).
     - `it`: a plugin's class stays through a setter; `resetOptions` leaves a setter in place;
       `setOption('buttons', undefined)` with no buttons anywhere; a unit-keyed `views` entry is a
       fallback.
   - `toolbar/button-state.ts`. `it.fails`, step 2: B5's four rows, each against the rendered button's
     text and `aria-label`, with text display forced (the themes give icons), a hint function checked
     for both of its arguments, and `getButtonState()` giving a three-day view's hint function the
     toolbar's arguments. `it`: the toolbar's arguments for a custom button's hint and in a three-day
     view.
   - `calendar-lifecycle/` (premium). `it.fails`, step 3: five mount and unmount cycles of one
     calendar add and remove the print listeners five times each, counted on `window` (B6). In
     vanilla that is `destroy()` then `render()`, which keeps the store; in React, an `<Activity>`
     hidden and shown, and Strict Mode.
   - Type fixtures: a `contextInit` that returns a number and an async one compile; a plugin reducer
     reads `action.fetchRange` on `RECEIVE_EVENTS`; a plugin reducer with a `switch` over every action
     type and a `never` default compiles.
1. **`setOption` replaces** (section 1), with B9's guards. A unit test of the table. Changelog line.
2. **Button text and hint** (B5). Toolbar snapshots identical.
3. **The adaptive plugin's listener** (B6).
4. **A reduction that throws** (B7).
5. **`loading` for a time-zone refetch** (B3).
6. **The hook table.** Before the old functions are deleted, both builds run on random plugin sets,
   compared strictly, and must agree wherever there is a plugin. No behavior change, no DOM change.
7. **The range is recorded at the request** (B1). Before the old code is deleted, the random
   sequences of section 9 run on both: the event side must be identical.
8. **A failed fetch doesn't count as having asked** (B10). If Adam says yes to question 4. Needs
   step 7.
9. **An option that moves the dates** (B2). Needs step 7. Before the old code is deleted: the five
   sets, every column that should be identical identical, the end checks at zero, and the 400 runs
   with fetch functions that act before they answer. Render-hook count scenarios must not go up.
10. **A late answer over the dates in view** (B8). Needs step 9.
11. **`setOption('views')`** (B4). Needs steps 4 and 9.
12. **`CalendarInner` as a function.** DOM snapshots and render-hook counts identical. Specs with a
    plugin that counts its inits, two calendars, a replaced controller, Strict Mode and `<Activity>`:
    interactions destroyed, `_unmount` once per unmount, the mount order above. Dropped if not
    smaller.

Steps 1 to 6 are independent of each other and of the rest. Any step can be dropped, with those that
need it.

Success: B1 to B9 fixed, and B10 if approved. The DOM changes only where a fix changes what is
drawn: which events (B2, B8), which resources (B1), a view's options after `setOption('views')` (B4),
a toolbar driven by `getButtonState()` (B5, which then shows the texts and hints the built-in one
does), and the classes, content and callbacks a `setOption` replaces (step 1). No render-hook count
higher. Both bundles smaller than before step 0 (branch: standard 94,563 B, scheduler 35,626 B, to
be measured again at step 0). The comparisons of sections 6 and 9 as stated.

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
- **Fix:** after an error, such as one thrown by an `events` function or a `changeView` to a view
  that doesn't exist, the calendar stopped responding.
- **Fix:** `setOption('buttons', undefined)` threw.
- **Fix:** after a failed fetch, moving to dates inside those that failed didn't fetch again. (If
  step 8 is approved.)
- **Fix:** `getButtonState()`: `nextYear.text`, and `buttons` text and hints.
- **Fix:** the adaptive plugin's listeners after a remount.

Smaller, for the phase's own list:

- `eventsSet` is also called when an option moves the dates, as it is on navigation.
- `changeView(view, dateRange)` with `lazyFetching: false` makes two requests where it made one: the
  view's default dates, then the range. The second is the one that was missing.
- With `lazyFetching: false`, an option that shrinks the dates fetches for exactly them, as
  navigation would.
- An answer to a request made before an option moved the dates, for dates that no longer cover the
  view, is not shown; the source is asked for the new dates in the same pass. `eventSourceSuccess` is
  still called for it, as for any outdated answer.
- With `refetchResourcesOnNavigate`, a request already pending for the dates in view is not sent
  again; B1's sequence makes three requests where it made two.
- A source's `fetchRange` is set when it asks. A plugin reducer that reads it sees it earlier.
- After an option moves the dates, plugin reducers see one more `IDLE` action, with `datesMoved`.
- When an action throws, the actions queued before it still run, and the error is thrown after them.
  The options are as before the action: `getOption` right after the throw returns the old values.
- `setOption('views', …)` that leaves out the view in use throws, as `changeView` to it would, and
  changes nothing.
- `setOption('buttons', undefined)` removes the developer's buttons and keeps a plugin's.

Docs owed, for `fullcalendar-evals/queues/docs-changes-big-refactor.md`:

- `vanilla-js/dynamic-options.md`: the rule of section 1. `setOption` replaces; it stays through
  `resetOptions`; plugins' values stay; a theme given as props is replaced with the rest; `buttons` is
  per button; `setOption(name, undefined)`.
- `vanilla-js/view-specific-options.md`: for class, content and lifecycle options a view's value adds
  to the calendar's; for the rest it replaces. `views` can be set with `setOption`, which replaces
  the whole map and must keep the view in use.
- The shadcn and MUI pages, and the theme-fork docs: a `setOption` for a class option, or for `views`,
  replaces the theme's values for it; pass the value as a prop to the component instead.
- `toolbar/CalendarController.md` and `toolbar/buttons.md`: `getButtonState()` reflects `buttons`.
- `event-source/lazyFetching.md` and `resource-data/refetchResourcesOnNavigate.md`: options that move
  the dates fetch for them; a failed fetch doesn't count (step 8).
- `event-source/loading.md`: called for a time-zone refetch.
- `view-api/Calendar-changeView.md`: with a date range, that range's events are fetched.

## Risks

- **A developer relies on `setOption` adding.** Adam's call: a changelog note. The specs show the new
  rule for each option family.
- **The catch-up is a new thing in the drain.** It can't loop: it clears the flag before it reduces,
  and its own reduction moves no dates. It runs before anything renders. Between the option's
  reduction and it, `getCurrentData()` has new dates and old occurrences, as it already has between
  an option's reduction and its handlers' actions.
- **A source set aside and never asked again** would show `loading` for good. The argument that it
  can't happen is in section 9, the 400 runs found none, and question 1 asks the reviewer to break it.
  The one known way is the third limit of section 4: user code that throws inside the catch-up.
- **`isSourceDirty` has a second mode.** The navigation mode is the old expression rearranged; the 100
  identical navigation runs and the specs in step 0 guard it.
- **Occurrences added by the catch-up come after the existing ones in the store,** where a fresh
  expansion would interleave them. Rendering sorts events by start, duration and title, so it can
  only matter between two events equal in all of those, until the next navigation.
- **Putting the options back after a throw** restores five variables of the refiner. A sixth added
  later and forgotten there would be a quiet bug. The comment on `save()` says so, and the spec's
  "retry applies every change" row is the guard.
- **The hook table and "not set".** Exact for every calendar; see section 6 for the difference that
  needs no plugins at all.
- **`CalendarInner` and Strict Mode.** The double mount is handled by the same ref the current code
  uses. `activity-rerender.ts` measures renders, not cleanup, so step 12 adds its own specs.
- **Measured in Node only.** Every number here comes from calling functions or from esbuild bundles
  of the source. The comparisons see store values, requests and option callbacks. They cannot see the
  DOM, committed callbacks (`datesSet`, `eventsSet`) or render-hook counts. Step 0 repeats the bugs in
  a browser, and each step measures the real bundles.

## Questions for the reviewer

This is the last round. For each, a sequence that breaks it, or "holds".

1. Section 9 claims an answer is set aside only when the catch-up is pending, so the source is
   always asked again. Is there a sequence, without user code throwing, that leaves a source marked
   fetching with no request out?
2. Is there a sequence, at the end of which everything has answered, where the view has an
   occurrence it shouldn't, lacks one it should have, or a request went from the catch-up to a
   source the options had dropped?
3. Section 4's table: after a throw, is anything in the store out of step with it that the table
   doesn't name?
4. Step 8 changes navigation after a failure. Is there a case where asking again is wrong?
5. The hand-off with phase 2: are the two obligations enough for through-empty-and-back?

## Questions for Adam

1. **`views` keeps joining in v7?** Recommended: yes. A view's value adds to the root value for class,
   content and lifecycle options, because copied theme components depend on it. Replacing there would
   be a v8 change.
2. **A `setOption` for a class option, or for `views`, removes a copied theme component's values for
   it.** Themes given as props can't be told from the app's props. Recommended: accept it, with the
   docs note above. The other choice is to hold step 1 until the shadcn and MUI components pass their
   theme as a plugin, which can't reach copies that exist.
3. **Should a `timeZone` change fetch resources again,** as it does events? A `resources` function is
   told the zone. Not in this plan. Recommended: yes, as its own ticket, for sources that take a range.
4. **After a failed fetch, should moving to dates inside those that failed ask again?** Today
   navigation doesn't (B10); only `refetchEvents()` does. Recommended: yes, for navigation and options
   alike (step 8, 14 B). If no, step 8 is dropped and an option's move doesn't ask either.

## What the first review changed

The first review's verdict was "not ready". Each finding was checked in Node before it was accepted.
Where the second review moved an answer further, it says so.

1. **The view drew from a different store during ordinary navigation. Accepted.** The first draft's
   prototype differed in the shown store in 37 of 60 navigation runs, and the comparison had logged
   only the event store. The shown store's rule is no longer touched, and the comparison logs both
   stores, the callbacks and every request.
2. **Moving the zone block changed which options the refetch reads, and could reorder dispatches.
   Accepted.** The block stays where it is. B3 is fixed by moving the loading stage below it. The
   goal "nothing writes to the state after it is built" is given up.
3. **A late answer from a source that ignores dates leaves occurrences missing. Accepted,** as B8.
4. **The dates signal assumed a range, where phase 2 allows none. Accepted.** The comparison takes a
   missing range, and "With phase 2" says who owns what and in what order.
5. **`contextInit` returning a cleanup breaks legal inits; removing `fetchRange` from `RECEIVE_EVENTS`
   breaks plugin reducers. Accepted, both.** The plugin contract is not touched.
6. **A `views` map without the view in use froze the calendar; a view's `dayCount` set that way
   didn't fetch. Accepted, and wider than reported:** the freeze follows any throw (B7). The second
   draft then said the throw installs nothing, which was wrong; see the second review, 1.
7. **One reset that moves dates and replaces sources fetched the discarded sources, and twice.
   Accepted.** The second draft's answer, an action queued behind the handlers, was right for that
   case only; see the second review, 3.
8. **Option-only expansion reset a moved occurrence; a rejected navigation stopped fetching.
   Accepted, both.** Navigation is not changed at all, and an option's move only adds occurrences;
   see the second review, 7.
9. **`setOption('buttons', undefined)` threw in the proposed `replaceOptions`. Accepted.** The second
   draft added that 7.1.5 doesn't throw. That was wrong; see the second review, 8.
10. **The hook table needs exact defaults and `-?`. Accepted.** Both added, and the comparison is
    strict.
11. **Step 0 needs passing controls and better fixtures. Accepted,** and split further by the second
    review, 8.

Also from the first review: the optional step for iCalendar is dropped; the events' `isFetching` rule
and the resource check stay; the options rule is written as "props replace props, explicit setters
stay on top", with its scope; the line about phase 8 is corrected (change handlers dispatch during the
reduction). And the sizes are measured from standard input: `gzip` had been given file names of
different lengths, which it stores.

## What the second review changed

Verdict "not ready" again: the first review's findings 1 to 5 and 10 settled, 6 and 7 open, 8 and 11
in part, and the narrowing of 9 rejected. Each of its eight findings was reproduced in Node on the
second draft's prototype, then run on the new one.

1. **A failed update consumes the change it should retry. Accepted.** Reproduced on 7.1.5 too
   (`getOption` B, `getEvents` A), so it is part of B7. "The reduction throws before it installs
   anything" was wrong: the refiner's pass and the store's props were already the rejected ones. Of
   the two remedies offered, this plan puts the options back after the throw, since checking the map
   first covers only a missing view. Section 4.
2. **A per-range answer can be latest and already obsolete. Accepted.** Reproduced: June's rule on
   July 1 to 3. An answer whose dates don't cover the view is set aside and the source stays
   fetching until the catch-up asks it again; a covering answer after a shrink and an answer that
   needs no dates are taken. Step 10 (the late answer) now comes after step 9 and says why.
3. **The follow-up can fetch a discarded source or double a retained one. Accepted.** Both sequences
   reproduced. The design is changed, not patched: there is no queued follow-up. The drain catches up
   when its queue is empty, before effects and before subscribers, so a second setter's actions and
   an explicit refetch have run by then. Both sequences now make today's requests. One part stays
   out of scope, as the review suggested: a reset that also changes the zone asks the old source from
   the zone block, as today.
4. **`DATES_MOVED` breaks exhaustive plugin reducers. Accepted.** Reproduced with `tsc`. No new action
   type: the drain sends the existing `IDLE` with an optional field. Idle actions aren't reported to
   subscribers, which is fine here because the catch-up always shares a drain with the action that
   moved the dates.
5. **Clearing the drain flag leaves work behind. Accepted.** Both sequences reproduced. Section 4
   says what survives. It goes one step further than asked: actions queued before the failed one are
   reduced in the same drain, not left for the next call, and the error is thrown after them. Left
   for a later call they could sit there with `loading` on.
6. **Capturing loading after the option handlers can swallow a transition. Accepted.** Reproduced
   with the review's plugin. The capture is right after the zone block, before the handlers. Both
   orders of "answers at once" and "sets the zone" are in step 0.
7. **Limits of keeping edits and reusing requests. Accepted, the second half in a different form.**
   - Shrink and restore lost a moved occurrence. Fixed: an option's move adds occurrences and removes
     none.
   - A refetch replaces a moved occurrence: documented under "Seen, and left alone".
   - A failed fetch counted as coverage for the next option move. The review asked that an option's
     move retry while nothing else changes. This plan proposes one rule for both instead (step 8,
     B10): the same gap exists for navigation on 7.1.5, and a retry on one and not the other is
     harder to explain and needs a field. It changes navigation's requests after a failure, so it is
     its own step and Adam's question 4. Without it the gap stays for `lazyFetching` on, and is named.
8. **Baseline and step gates. Accepted.** B9 throws on 7.1.5 whenever there is a button to merge; the
   last draft had tried the one case that doesn't. Step 0 separates what passes today from what each
   step flips. The success criteria allow the DOM changes the fixes cause.

From its answers to the last draft's questions:

- With `lazyFetching: false`, an option's move asks for exactly the new dates, and an identical
  request already made for them isn't repeated (answer 1). Done; a shrink then refetches.
- `changeView(view, range)` can change the store twice; one committed callback isn't promised
  (answer 2). The text now says so, and gives the `loading` pairs for both timings.
- A request pending from before must not land while the view is empty (answer 4). Written into the
  hand-off as phase 2's first obligation, and the step numbers there are spelled out.
- The options rule's two clarifications (answer 5), unit-keyed entries and view durations, are in
  section 1 and "Seen, and left alone", along with a `views` setter replacing a copied theme's view
  part.

Nothing is disputed outright. Two things were found while checking and aren't from the review: an
`events` function that throws once freezes a 7.1.5 calendar (the commonest way into B7), and a second
reset made from inside a fetch function can leave a dropped source asked once, today and after
(listed, not fixed).
