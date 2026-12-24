# Data lifecycle: options, fetching, plugins, the store's late stage (2026-12-23)

Status: proposal, not built. Revised after its three reviews
([data-lifecycle-plan-review-1.md](data-lifecycle-plan-review-1.md),
[data-lifecycle-plan-review-2.md](data-lifecycle-plan-review-2.md),
[data-lifecycle-plan-review-3.md](data-lifecycle-plan-review-3.md)); what each changed is at the end.
The third's verdict was "ready with the changes listed", and they are in. A narrow check of the two
places that departed from it followed ([data-lifecycle-plan-check-4.md](data-lifecycle-plan-check-4.md)):
one holds, and the other didn't on a return to dates seen before, which section 9 now covers.
Phase 4 of [refactor-phasing.md](refactor-phasing.md) (items 5, 10, 9 and 11 of the second
architecture pass), plus the two small wins from its phase 0. "Today" means 7.1.5. "Branch" is
`54876c9e7`.

Scope, all under `standard/packages/preact/src/` unless a path says otherwise:

- `options/refiner.ts`, `options/merge.ts` (what `setOption` does to the value given at creation);
- `data-sources/source.ts`, `store/reducers/event-sources.ts`, `store/reducers/event-store.ts`,
  premium `resource/store/reducers/resource-source.ts`, and one test moved out of a function in
  `events/recurring-event.ts`;
- `plugins/plugin-system.ts`, premium `adaptive/print-listeners.ts`;
- `store/CalendarStore.ts` (the dates stage, the drain, the order of the last stages),
  `store/actions.ts` and premium's `resource/store/actions.ts` (three optional fields between
  them), `calendar/CalendarInner.tsx`;
- `toolbar/parse.ts` and `getButtonState()` in `api/CalendarApiImpl.ts`.

Not in scope: `Scroller.tsx` and anything else held for FullGrid; the store's shape (settled, see
"What earlier plans settled"); the public plugin contract, which this plan doesn't touch.

## Summary

Eleven bugs, and one tidy-up whose saving covers most of their fixes: the two bundles end 62 B and
84 B larger, or 8 B and 32 B smaller without the one commit that question 5 is about. Fourteen
commits after the one that adds the specs.

1. **Props replace props; explicit setters stay on top.** `setOption` replaces what the developer
   gave for that option. Today it joins: `eventClass: 'a'`, then `setOption('eventClass', 'b')`, gives
   `a b`. It becomes `b`, as in v6. Plugins' values still join. This is the change Adam approved.
   With it, `setOption('buttons', undefined)` stops throwing.
2. **The toolbar and `getButtonState()` get a button's text and hint from one pair of functions.**
   Today each computes them itself and they disagree in four ways.
3. **The adaptive plugin removes its own `_unmount` listener.** It adds one on every mount and never
   removes one. No change to the plugin contract.
4. **A throw no longer freezes the calendar.** After an `events` function throws once, or
   `changeView('bogus')`, no later API call does anything, on 7.1.5 too. An action whose reduction
   throws is dropped, the options go back to what they were, and the rest of the queue runs. A
   source whose fetch throws has failed: it stays, the action that asked it goes on, and the error
   is thrown once the queue has run.
5. **`loading(true)` is reported for a time-zone refetch.** One call moves down three lines.
6. **Each plugin extension point is declared once,** in one table, in place of five lists.
7. **A source records the dates it asked for, when it asks.** Today it records the dates of the last
   answer. That is the whole cause of the stale resource response.
8. **A fetch that failed doesn't count as having asked.** Today its dates count as fetched. One line.
   Adam's call (question 4).
9. **An option that moves the dates fetches and expands for them.** Today nothing does:
   `changeView('timeGrid', { start, end })` shows dates nothing was fetched for. When the drain's
   queue has run dry, the sources that are left are asked for dates they weren't asked for. No new
   action type. With it, each in a commit of its own: two changes of `events` or `resources` queued
   together no longer leave the first one's sources in place; and while a request is out, the view
   draws what it would after navigation to the same dates (Adam's call, question 5).
10. **A late answer is expanded over the dates in view,** not the dates it was asked for.
11. **`setOption('views', …)` works.** It is ignored today.
12. **`CalendarInner` becomes a plain function component,** if that comes out smaller.

Measured on minified bundles of the source (not the release build), min+gzip, standard / with the
resource plugin. The parts were measured before main was merged into the branch, when the source
came to 88,449 B / 88,380 B, and are left as measured. The row for what is drawn while a request is
out, and the two totals, were measured after it, against 88,468 B / 88,415 B:

| Prototype | Standard | With the resource plugin |
|---|---|---|
| The options change (1, 11) | 63 B more | 55 B more |
| A throw (4) | 229 B more | 277 B more |
| `loading`, the range, the dates, late answers (5, 7, 9, 10), without the next row | 234 B more | 223 B more |
| What is drawn while a request is out (9's third commit) | 70 B more | 116 B more |
| A failed fetch (8) | 14 B more | 20 B more |
| The hook table (6) | saved 542 B | saved 554 B |
| All of the above together, without 8 | 62 B more | 84 B more |
| The same with 8 | 76 B more | 105 B more |

Without the fourth row the totals are: saved 8 B / saved 32 B, and with 8, 4 B more / saved 12 B.
(Before the merge the same two measured saved 28 B / 5 B more, and saved 14 B / 25 B more. None of
these files changed in the merge; the difference is what gzip finds in the code around them.)

Earlier drafts reported "saved 378 B" and then "saved 172 B". Each review's cases added bytes: the
second's about 200 B, the third's 144 B on the standard bundle and 171 B with the resource plugin
(what each part adds is in section 4 and question 6), and the narrow check's 70 B and 116 B (section
9 and question 5). The hook table's saving covered the fixes up to the third review. It doesn't cover
the last part. Step 12 isn't counted.

Items 4, 5, 7, 9 and 10 were prototyped on copies of seven files and compared with the current code:

- 500 random sequences, logging every request, every `loading` and source callback, and after every
  step the event store, the store the view draws from, the resources and the dates. Ordinary
  navigation came out identical in all 100 runs. The other four sets differ only by the fixes (the
  table is in section 9).
- 400 more with fetch functions that change options, replace sources and refetch before they answer,
  about 1,000 such calls. Once everything had answered, today's code had the wrong occurrences for
  the dates in view in 107 runs. The prototype had none.
- Every sequence the three reviews gave. The third's changes leave the 500 runs exactly as they
  were, request for request, and the 400 with the same result.
- The narrow check's return trip, and four more sequences found while fixing it (section 9, "While a
  request is out"). That change leaves every request, callback and event store of the 500 as it was,
  and four of the five sets identical in every column. In the set with options that move the dates,
  the store the view draws from differs in 27 runs, while a request is out. The 400 give the same
  result.

**Where this differs from the phasing doc.** It asked for "building state apart from publishing it".
That is already so: `reduce()` returns a new state and data, the drain installs them, and one
notification goes out per drain (phase 9). It also asked for "no late rewrite for date and time-zone
changes". There is none for dates. There is one for time zones, and this plan leaves it where it is:
moving it changes which options the refetch reads and what is drawn while it loads. The three lists
of navigation actions stay too, for the same reason. What the plan takes from those items is the
bugs, fixed at the size of the bugs.

**For Adam,** six questions, at the end. The fifth has two parts.

## Bugs found

Measured 2026-12-23 in Node, by calling the real functions: the branch's source bundled with esbuild,
and the published `fullcalendar@7.1.5` and `fullcalendar-scheduler@7.1.5` global bundles with a minimal
`window`. Nothing was run in a browser (step 0 does that). Where 7.1.5 was not run, it says so. The
reviews reproduced B1 to B6 and B9 on both. B11 came out of the third review.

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

### B11. Two changes of `events` or `resources` queued together leave the first one's sources

An option's change handler compares the option with the sources the calendar has, and queues what to
remove and add. A second change that is reduced before those run compares with the same sources, as
if the first had not been made. Two changes are only ever queued together from inside a callback:
here, a fetch function that sets the option twice before it answers. Same on 7.1.5 and the branch:

| Inside a refetch of `events: A` | `getOption` after | The calendar has |
|---|---|---|
| `events` to function B, then to `[]` | `[]` | B and the array; B was called, and its events are shown |
| `events` to B, then back to A | A | B only, and B's events |
| `events` from array X to array Y, then back to X | X | Y's events |
| `resources` from R0 to R1, then back to R0 (premium) | R0 | R1's resources |
| `events` to B, to C, to B (branch) | B | B, C and B again: three sources |

With step 9 as it was drafted, the first row got worse: B stayed, so the catch-up asked it again.

### Seen, and left alone

- **After a failed fetch, a recurring event that an earlier answer gave is still shown, on the new
  dates.** A three-day view of June 1; the function answers with a daily event; `gotoDate` to July 1;
  July's request fails. On 7.1.5 and the branch the daily event is on July 1, 2 and 3, as it already
  is while July's request is out: navigation expands every event in the store over the new dates.
  The rule itself has no end, so these are the days it gives. What isn't known is whether the source
  would still give the event for July. Step 9 does the same when an option moves the dates, and
  while a request is out it draws what navigation draws (section 9). Question 5 for Adam.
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
  second reset made from inside a fetch function can drop a source that is then still asked once: the
  reduction that adds it is the one that takes in the new props, and it asks before its handlers run.
  The source is removed right after. In 400 random runs with such calls: 12 times today, 11 with the
  prototype, all from the adding of sources, none from the catch-up.
- `getEvents()` and `eventsSet` include occurrences that are in the store and out of view: after an
  option shrinks the dates, the days left out keep theirs until the next navigation, as today. What
  is drawn is clipped to the view (`event-segs/event-ranges.ts:76`).
- An `eventSourceSuccess` or `success` callback that throws on an answer that comes later. It runs in
  the source's own callback, before any action, so nothing is dispatched and the source stays
  fetching until the next navigation or refetch asks it again. Same on the branch. See section 4's
  limits.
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

### 4. A throw

Not a transactional store. Two rules, each small enough to test.

**An action whose reduction throws didn't happen, and everything else did.**

| | After the throw |
|---|---|
| The action that threw | Dropped. State and data are those before it. |
| What its reduction queued: actions, `loading` callbacks | Dropped with it, but for answers. |
| An answer queued during it | Stays queued. One for a request the calendar still waits on is taken. One for a request the dropped reduction made is outdated, like any other: its fetch id was never installed. |
| An events answer whose own reduction throws (`eventDataTransform`, a plugin reducer) | Its source has failed: not fetching, its events as they were. |
| The options | The props and `setOption` values as before it. `getOption` returns those, option callbacks are bound to those, and the next reduction compares against those, so a retry applies every change in it. |
| The zone that given events were last read in (`calendarApi._eventTimeZone`) | As before it. |
| Actions reduced earlier in the same drain | Stay. Subscribers are told once, as for any drain. |
| Actions queued earlier and not reduced yet, answers included | Reduced after it, in order. A handler's actions that the dropped reduction superseded (section 9) are back among them. |
| Dates an option moved earlier in the drain | The sources and occurrences still catch up (section 9), in the same drain. |
| The error | Thrown to whoever started the drain, once the queue and the effects have run. The first, if more than one. |

**A source whose fetch throws has failed.** That is not a reduction that throws.

| | After the throw |
|---|---|
| The source | There, not fetching, failed. With step 8, nothing counts as asked. |
| The action that asked: navigation, an added source, `refetchEvents()`, the catch-up of section 9 | Happens. The other sources are asked. |
| The error | Not given to `eventSourceFailure`. Thrown to whoever started the drain, once the queue has run. |
| Asking again | `refetchEvents()` or the source's `refetch()`. With step 8, also the next navigation or option that moves the dates. Nothing asks by itself. |

The same for a `resources` function. For any def: the `try` is around the def's `fetch`.

And an effect that throws no longer takes the effects after it along: each error is kept, the rest
run, subscribers are told, and the first error is thrown.

Not undone, and not promised: what user or plugin code did outside the store before it threw.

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

        const queuedActions = actionQueue.slice()
        const effectCnt = effectQueue.length
        const givenOptionOverrides = optionOverrides // a callback in the reduction may give others
        const eventTimeZone = calendarApi._eventTimeZone
        const restoreOptions = optionsRefiner.save()

        try {
          ;({ state, data } = reduce(state, data, action))
        } catch (error) {
          // the action is dropped with what its reduction queued, but for the answers of sources, which
          // one that's still waiting takes. The queue and the options are those before it
          actionQueue = queuedActions.concat(
            actionQueue.filter((queuedAction) => queuedAction.fetchId && queuedActions.indexOf(queuedAction) === -1),
          )
          effectQueue.length = effectCnt
          optionOverrides = reducedOptionOverrides
          calendarApi._eventTimeZone = eventTimeZone
          restoreOptions()
          if (data) {
            emitter.setOptions(data.options)
          }
          if (action.type === 'RECEIVE_EVENTS') {
            actionQueue.unshift({ ...action, type: 'RECEIVE_EVENT_ERROR', error }) // its source isn't left waiting
          }
          errors.push(error)
          continue
        }

        reducedOptionOverrides = givenOptionOverrides

        if (action.isThrown) { // by a source's fetch, which the reduction went on without
          errors.push(action.error)
        }
        // … sync the live API objects and the controller, note the action: as today
      } else {
        const effects = effectQueue
        effectQueue = []

        for (const effect of effects) {
          try {
            effect()
          } catch (error) {
            errors.push(error) // the rest still run
          }
        }
      }
    }
  } finally {
    isDrainingActionQueue = false // whatever else throws, or nothing would run again
  }

  // … settle the live API objects, tell the subscribers: as today

  if (errors.length) {
    throw errors[0] // to the caller, after the rest of the queue ran
  }
}
```

The queue is copied, not counted, because a change handler may take actions out of it during the
reduction (section 9). The effects still wait for a commit in React: `canRunEffects` is untouched.

In the refiner, whose pass is five closure variables:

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

Where a source is asked:

```ts
// event-sources.ts, fetchSource
let fetchId = guid()
let receiveError = (error: Error, isThrown?: boolean) => {
  context.dispatch({
    type: 'RECEIVE_EVENT_ERROR',
    sourceId: eventSource.sourceId,
    fetchId,
    fetchRange,
    error,
    isThrown,
  })
}

// results come back as actions
try {
  sourceDef.fetch(
    { eventSource, range: fetchRange, isRefetch, context },
    (res) => {
      // … RECEIVE_EVENTS, as today
    },
    (error) => {
      // … eventSourceFailure and the source's own, as today
      receiveError(error)
    },
  )
} catch (error) {
  // the source has failed, the rest are still asked, and the store throws the error once the queue has run
  receiveError(error, true)
}

return startFetch(eventSource, fetchId, fetchRange)
```

Premium's `fetchSource` gets the same `try`, with `RECEIVE_RESOURCE_ERROR`. The two error actions
gain an optional field, as `IDLE` does in section 9:

```ts
// store/actions.ts
// `isThrown`: by the source's fetch. The store throws the error once the queue has run
{ type: 'RECEIVE_EVENT_ERROR', sourceId: string, fetchId: string, fetchRange: DateRange | null, error: Error, isThrown?: boolean }
```

The error action is queued before the source is marked as fetching, as an answer given at once
already is, so it settles the source in its turn. Checked with `tsc`: an exhaustive plugin reducer
compiles with both optional fields.

**Why a fetch that throws isn't rolled back, also in a navigation.** The last draft dropped the
action, which was right for a `changeView` to a view that doesn't exist and wrong here:

- An added source was lost. `eventSources` changed from an array to `[B, other]`, where B throws on
  its first call: the option named B, the calendar had no B, and nothing asked B again.
- A source that throws for some dates locked the calendar out of them. A function that throws for
  every date after June, beside a second source, `next()` three times: with the navigation dropped,
  still June after all three, and no call that gets past it. With the source failed: September, the
  second source's events shown, the error thrown each time.

Run on the prototype, with today's result (7.1.5 where it was run, else the branch) for comparison:

| Sequence | Today | Prototype |
|---|---|---|
| an `events` function throws once during `next()`; `next()` again | still June, for good | July after the first, which throws, with that source failed; August after the second |
| `eventSources` from an array to `[B, other]`, B throws on its first call. By `resetOptions`, and by a render's `update()` | throws; the calendar has no sources at all; frozen | throws once; B and `other` are there, B failed; the same props again ask nothing; `refetchEvents()` asks B and its events are shown |
| an `events` function throws at creation | throws; the store has no state and can't mount | `update()` throws once; the source is there, failed; `refetchEvents()` loads it |
| the function answers, then throws | frozen | the answer is shown, `loading` ends, the error is thrown |
| a fetch function throws from inside the catch-up of section 9, also right after its answer was set aside | (B2) | the option and dates are in, the source failed, `loading` ends, the error is thrown |
| a `resources` function throws on `next()` (premium) | frozen | the next week, the resources as they were, the error thrown; `next()` again asks |
| `eventDataTransform` throws once on a refetch | frozen, fetching | the error thrown; the source failed, its events as before, `loading` `[true, false]` |
| a plugin reducer throws on an answer that arrives later | frozen, fetching | thrown to the answer's caller; the source failed, `loading` `[true, false]` |
| `next()`, during which the function resolves an older request it had held, and then a plugin reducer throws | frozen, fetching | still June; the held answer is shown; `loading` ends |
| the same, but the function itself throws | frozen | July; the held answer is outdated by July's request, which failed; `loading` ends |
| `changeView('bogus')`; `setOption('weekends', false)`; `next()` | nothing, nothing | both work |
| custom view, events A; props `views: {}` with events B (throws); `next()`; then the right `views` with B. By `resetOptions`, and by a render's `update()` | after the throw `getOption('events')` is B. After the retry: `getOption` B, `getEvents` A | after the throw `getOption('events')` is A and `views` is the old map. `next()` works. After the retry: B and B |
| `setOption('views', {})` in that view; `getOption('views')` at once; an unrelated `setOption` | ignored (B4) | throws; the old map; works (from step 11 on) |
| a plugin reducer calls `next()` and then throws on `setOption('selectable', true)`; then `setOption('editable', true)` | `selectable` true, `editable` unchanged | `selectable` unchanged, still June, `editable` true, subscribers told of it once |
| `setOption('selectable', true)` whose change handler calls `changeView('bogus')` | `selectable` true, subscribers told nothing, then frozen | `selectable` true, subscribers told once, the error thrown, `next()` works |
| UTC, a given event at 09:00. `setOption('eventTimeZone', 'America/New_York')` with a plugin handler that throws once; `addEvent` at 09:00; the setter again (branch; the option is new) | frozen | 09:00Z and 09:00Z before the retry, 13:00Z and 13:00Z after. Without the zone put back: 09:00Z and 13:00Z, before and after |
| a `loading` callback throws on a refetch | `loading(true)`, then frozen | `loading(true)`, `loading(false)`, subscribers told once, the error thrown |
| inside a refetch a bad view change is queued, then `loading` throws | frozen | the view's error is thrown, being the first; subscribers told once; `next()` works |
| during `next()`, a fetch function gives props without the view in use | the error, then `getOption('views')` is the rejected map and no call works | `next()` has happened, the error is thrown, `views` is the old map, the next calls work |

Three limits, each from user code that throws in a particular place:

- `resetOptions` called from inside a callback, when the very next reduction throws: its props go
  back with the restore, and its own action then changes nothing. Run: a fetch function calls
  `changeView('bogus')` and then `resetOptions` with `selectable: true`. The error is thrown and
  `selectable` stays `false`. The props are stored at the call, not carried by the action, so the
  store can't tell whose they were; putting back the last ones that worked is the choice that can't
  leave a calendar throwing on every call.
- An `eventSourceSuccess` or `success` callback that throws on an answer that comes later. It runs
  before any action exists, so there is nothing to drop or settle: the source stays fetching, and
  `loading` on, until the next navigation or refetch asks it again. As on the branch. A `try` there
  measured 14 B; not taken. If the function answers at once, the throw passes through the fetch and
  the second rule applies.
- A resources answer whose reduction throws leaves the resource source fetching until
  `refetchResources()` or the next fetch. Nothing in that reduction calls the developer's code, so
  it takes a plugin reducer that throws.

What each part adds, alone, over the prototype without it (standard / with the resource plugin).
All of them are in the totals of the summary:

| Part | Size | Without it |
|---|---|---|
| Dropping the action, putting the options back, running the rest (the second draft) | 123 B / 125 B | frozen (B7) |
| A source whose fetch throws has failed | 35 B / 37 B | a source lost on add; dates that can't be reached |
| The same for resources | 0 / 36 B | the same, for a `resources` function |
| A failed answer's source is settled | 24 B / 24 B | `loading` stays on after `eventDataTransform` throws |
| Answers are kept through a dropped reduction | 20 B / 15 B | a held answer resolved during it is lost, and `loading` stays on |
| The events' zone is put back | 19 B / 9 B | a rejected zone change still changes the times of events added after |
| Effects' errors are kept | 14 B / 14 B | an effect that throws hides an earlier error and the effects after it |

Measured one at a time the parts share less with each other than they do together, so the column
doesn't add up exactly. Together they are the 229 B / 277 B of the summary.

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

Two things it does that are easy to miss, both run by the third review. A navigation to the date
already in view asks a failed source again: it is navigation, and nothing counts as asked. And a
source that fails at once while a catch-up is still pending is asked once more by that catch-up.
Neither repeats: the catch-up clears its flag before it runs, and a failure moves no dates. The
time-zone block's refetch is separate from both and unchanged.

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

Navigation is left as it is: the three lists stay, a rejected `next()` still fetches and still makes
a new event store, and the store the view draws from is the same object with the same contents in
every one of the navigation runs below. One case differs, an occurrence the API moved to a day
outside the view; it is under "While a request is out".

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
reduction, the loop doesn't end while it is set, and nothing ends the drain by throwing, since a
reduction's error and an effect's are both kept until the end (section 4). So subscribers hear of
both at once, and a render's `update()` returns data that has both.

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
they do today. `getEvents()` and `eventsSet` include them; what is drawn is clipped to the view.
Removing the event or its source removes them, a refetch that succeeds replaces them (a moved one
too), and the next navigation prunes and resets them, as today. While a request is out the view
draws from an earlier store, and there they must not show: "While a request is out", below.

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
  return { ...eventSources, [action.sourceId]: { ...eventSource, latestFetchId: '', fetchRange: null } }
}
```

With the fetch id cleared, the event store's own check (`eventSource.latestFetchId === action.fetchId`)
fails too, so nothing of the answer is installed. With the range cleared, nothing counts as asked, so
the catch-up asks the source whatever the dates are by then. Until it does, or the source is
removed, the source stays fetching, so `loading` doesn't end and start again. It can't be left that
way: an answer is outside the dates in view only when an option moved them after it was asked
(navigation always asks a fetching source again), and then the flag is set. An answer that still
covers the view is taken, as is any answer of a source that doesn't need dates.

The range has to go too. Two days in view; inside a refetch the function sets `dayCount` to 5,
answers, and sets it back to 2. The queue is setter, answer, setter, and then the catch-up. The answer
is set aside while five days are in view. By the catch-up two are, which the range of the answer
that was thrown away covers:

| `lazyFetching`, and the answer | Range kept (the last draft) | Range cleared |
|---|---|---|
| on, success | fetching, no request out, `loading` `[true]` for good | asked again for the two days; `loading` `[true, false]` |
| on, failure | the same | the same |
| off, success | the same | the same |
| off, failure | the same | the same |

Resources need no such rule. An answer for other dates shows those resources until the next answer,
as after any navigation.

**Two changes queued together** (B11). The catch-up asks every source that is left, so a source that
should be gone must be gone by then. A change handler makes the calendar's sources those its option
names: it compares the two and queues what to remove and add. What an earlier call queued is a plan
for an older value. So when a handler is called again while some of that is still in the queue, those
actions are taken out, and the call works from what the calendar has now:

```ts
// CalendarStore.ts
let actionQueue: (Action & { handler?: unknown })[] = [] // with the option change handler that queued it

// runChangeHandlers, around each handler's call
// what its last call queued and hasn't run is dropped: this call works from what there is now
actionQueue = actionQueue.filter((queuedAction) => queuedAction.handler !== changeHandler)
let queuedCnt = actionQueue.length

changeHandler(…) // as today

for (let queuedAction of actionQueue.slice(queuedCnt)) {
  queuedAction.handler = changeHandler
}
```

An action that already ran isn't in the queue, and the later call sees what it did. An action queued
by anything else isn't a handler's and stays: `addEventSource()`, `refetchEvents()`, an answer. It is
in the store, so it covers both handlers there are, `events` with `eventSources` and premium's
`resources`, and they don't change. If the later reduction throws, the queue it had is put back
(section 4), the earlier call's actions with it.

Each of these from inside a refetch of `events: A`. Today is B11's table:

| Sequence | Today | Prototype |
|---|---|---|
| `events` to B, then `[]`. B sets `dayCount` to 5 on its first call | B is called, stays beside the array, and its events are shown. With the catch-up and nothing else: B is asked again to Jun 8, and again by a later move | B is never added and never called. The array is the only source. `dayCount` 7 later asks nothing |
| `events` to B, then back to A | B only | A only; B never called |
| array X to array Y, then back to X | Y's events | X's |
| `resources` R0 to R1, then back to R0 | R1's | R0's |
| `events` to B, C, B | three sources | B, called once |
| `events` to B, `addEventSource(X)`, `events` to `[]` | X called, then removed; B stays | X called, then removed, as a handler removes sources the API added; B never called |
| `events` to B, to `[]`, then `addEventSource(X)` | X, B and the array | X and the array |

32 B / 38 B alone. Keeping the pairs in a `WeakMap` measured 58 B / 71 B, and a list of actions per
handler 65 B / 76 B.

What remains: a source can still be asked once after the app dropped it, when props are given from
inside a fetch function while that reset's own sources are being added ("Seen, and left alone"). It
is asked by the reduction that takes the new props in, not by the catch-up, and removed right after.
11 of the 400 runs below, 12 today.

**A rule from an earlier answer.** The catch-up gives every recurring event in the store its
occurrences on the new days, as navigation does, and as a zone change does. For a source that is
asked by dates, that puts a rule from the last answer on days the source wasn't asked about, until
the new answer replaces the source's events. If the new request fails, they stay. A three-day view of
June 1, answered with a daily event; then July 1 to 3, with July's request held and then failed:

| | By `gotoDate`, 7.1.5 and the branch | By `visibleRange`, prototype |
|---|---|---|
| While July's request is out | the event is on July 1, 2, 3 in the store; drawn at once with progressive rendering, else when loading ends | the same |
| After it fails | drawn on July 1, 2, 3 | drawn on July 1, 2, 3 (June's three stay in the store, out of view) |
| After it succeeds | July's answer only | the same |

An overlapping move (June 1 to 3, then June 3 to 5 by option) that fails leaves the event on June 1
to 5; one that succeeds leaves the new answer's. A shrink and a widening inside dates already
answered asks nothing and adds the days back.

So an option's first move to new dates does what the navigation to them does. (A return to dates
seen before needed more, which is the next part.) The third review asked for more on the option's
path: keep the dates of the source's last accepted answer with its events, and
give those events new occurrences only inside them. Prototyped, it does that: after the failure
nothing is drawn in July by the option, and the three still are by `gotoDate`. 115 B / 106 B, before
the same limit in the time-zone block. It is not in this plan, because it makes two rules where
there is one, and the one is how navigation has always kept recurring events on screen while the
next dates load. It is question 5 for Adam, whose rule is that a view never shows a wrong
occurrence: whether a rule's own days are wrong after a failed fetch is theirs to say.

**While a request is out.** With progressive rendering off, the view keeps drawing the store it drew
before the wait began. After navigation that store has the recurring events' occurrences for the
dates before the move and no others, because every navigation expands them afresh. The catch-up
removes none, so there the store before the wait can hold occurrences for the dates the view is
moving to. The narrow check found it on a return trip. The same three-day view; July's request
fails, August's fails, then back to July 1 to 3 with the request out:

| Back on July, request out | Progressive rendering off | On |
|---|---|---|
| By `gotoDate`, 7.1.5 | nothing drawn | July 1, 2, 3 |
| By `visibleRange`, the last prototype | **July 1, 2, 3** | July 1, 2, 3 |
| July and August by `visibleRange`, back by `gotoDate`, the last prototype | **July 1, 2, 3** | July 1, 2, 3 |
| All three, with the limit below | nothing drawn | July 1, 2, 3 |

Then, in every row and both modes: the three days if the request fails, none after an empty answer.

It doesn't take a failure, or a source asked by dates. A daily event given as data, beside a function
source that answers when told. July, answered; August, answered; back to July with the request out,
progressive rendering off:

| Back on July, request out | Drawn |
|---|---|
| By `gotoDate`, 7.1.5 | nothing, until the answer |
| By `visibleRange`, the last prototype | **the daily event on July 1, 2, 3** |
| By `visibleRange`, with the third review's coverage limit | **the same**: that event's source has no dates to be limited to |
| By `visibleRange`, with the limit below | nothing, until the answer |

And it doesn't take a move at the start of the wait: `refetchEvents()` in August, then a move to
July by `visibleRange` while that request is out, draws the same three days. By `gotoDate` on 7.1.5
it draws nothing.

The check's change: keep edits and retained occurrences in the event store, and for the wait limit
the store the view keeps drawing to the recurring occurrences that touch the last settled view. That
is what this does, with two differences from its wording. It limits every recurring event, not only
those of sources asked by dates, because of the second table. And it applies wherever a wait starts,
not only at the catch-up, because of the `gotoDate` row and the refetch. No new action.

```ts
// events/recurring-event.ts: the test `expandRecurring` already makes, moved out of it
// the instances, less the recurring events' occurrences that don't touch a range. Less all of them, without one
export function filterOccurrences(
  eventStore: EventStore,
  framing: DateValueRange | false | undefined,
  context: CalendarContext,
): EventInstanceHash {
  let { defs } = eventStore

  return filterHash(eventStore.instances, (instance: EventInstance) => {
    let def = defs[instance.defId]
    return !def.recurringDef ||
      (framing && dateValueRangesIntersect(getEventDates(def, instance), framing, context.dateEnv.zone))
  })
}

// expandRecurring
let instances = filterOccurrences(eventStore, keepsEdits && framing, context)
```

```ts
// CalendarStore.ts
let settledDates: DateValueRange | undefined // those in view when no event source was last fetching, caught up

// reduce(), after `datesMoved = datesMoved || datesMovedByOption`, where nothing can throw anymore
if (!datesMoved && !computeEventSourcesLoading(eventSources)) {
  settledDates = { kind: 'plain', range: dateProfile.activeRange }
}

// reduceEvents
// all of the answers are waited for, and the view keeps drawing what it drew
let isWaiting = prevState && computeEventSourcesLoading(eventSources) &&
  !currentViewData.options.progressiveEventRendering
let renderableEventStore = isWaiting ? (prevState.renderableEventStore || eventStore) : eventStore

// as the wait starts, the store the view keeps drawing loses the recurring events' occurrences outside the
// dates it last settled on. Navigation leaves none there. An option that moves the dates does
if (isWaiting && !computeEventSourcesLoading(prevState.eventSources)) {
  let instances = filterOccurrences(renderableEventStore, settledDates, calendarContext)

  if (Object.keys(instances).length < Object.keys(renderableEventStore.instances).length) {
    renderableEventStore = { defs: renderableEventStore.defs, instances }
  }
}
```

The first two lines of `reduceEvents` there are today's rule, written with a name. The event store
is not touched, so `getEvents()`, edits and the retained occurrences are as before.

Why it gives navigation's result. After navigation, the store before a wait has the recurring
occurrences that touch the dates the view last settled on: each navigation expanded them for exactly
those. After an option's move it has those and more. Taking the more away leaves the same set. The
dates are noted by every reduction that ends with no source fetching and no catch-up owed, so they
are the dates of the last state that was whole. The reduction in which an option moves the dates
isn't one, and the dates before the option stay noted until the catch-up has run.

They are noted per reduction, not per drain, and that was measured too. A first form noted them when
a drain ended. Two moves in one drain then went wrong, by navigation as well: a fetch function that
answers at once and calls `gotoDate` again, from June 1 to June 2 and on to June 3, with a second
source that then waits. 7.1.5 draws June 3 and 4 while it waits, the two days the view before had.
That form drew June 3 only, having limited to the dates before the drain. This one draws June 3 and
4, by `gotoDate` and by `visibleRange`. The first form also tested for the wait by the two stores
being different objects, which misses a refetch, where they are the same object.

What it changes for navigation alone, in one case. A three-day view of June 1; the API moves the
June 2 occurrence to June 10 at 11:00, outside the view; `gotoDate` to June 10 with a request out,
progressive rendering off. 7.1.5 and the branch draw that one occurrence at 11:00 while the request
is out, alone, then June 10, 11 and 12 at 09:00 once it answers, since navigation resets a moved
occurrence. With the limit nothing is drawn while the request is out, then the same three. The
edit navigation had already dropped is no longer shown in between. A flag that keeps the limit off
until an option has first moved the dates leaves this case as it is, for 17 B / 6 B more. Not taken:
the display it would keep is of an edit that is already gone.

When nothing is removed the store is the same object as today, so no view is given a new one. The
random runs log which stores are new objects: in the four sets without options that move the dates,
400 runs, that column and the store's contents are identical to the last prototype's, and the
navigation set is identical to the branch's.

70 B / 116 B. Measured against it:

| Form | Standard | With the resource plugin |
|---|---|---|
| As above | 70 B more | 116 B more |
| Its own test and the dates noted when a drain ends (wrong for two moves in one drain) | 125 B more | 162 B more |
| No check that something was removed: a new store object at the start of every wait, so every view is given new events on each refetch | 39 B more | 86 B more |
| The third review's coverage limit in its place (doesn't cover the second table, and changes the first move) | 116 B more | 102 B more |
| Nothing: the return trip draws early | 0 | 0 |

The sequences from the first two reviews, run on the prototype:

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
| Plus options that move dates, alone and with sources replaced | 4 | 10 | 10 | 7 | 6 | 51 | 83 |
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

Run again with the third review's changes in: the 500 are the last prototype's in every column, run
for run, with and without step 8, and the 400 give the same row.

And again with the limit of "While a request is out": requests, callbacks, `loading`, dates,
resources and the event store are that prototype's in all 500. The shown store is too in four sets.
In the fourth it differs in 27 runs of 100, each while a request is out, and the end checks stay at
zero. With and without step 8. The table above has the fourth set's row against the branch as it is
now (whole log 4, shown store 6; they were 5 and 7). The 400 give the same row.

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
  skip expansion, and for a source that needs dates, don't fetch. Three things for it to keep to, in
  `data-sources/source.ts` terms:
  1. **A source that needs dates is voided in the reduction that leaves the view without dates,**
     whatever its action, and before the reducer looks at the action:
     `{ ...source, isFetching: false, latestFetchId: '', fetchRange: null }`. Not asked, so the dates'
     return asks it. Not fetching, so `loading` ends. No latest id, so no answer to a request sent
     before can be taken, by the events' reducer or the resources', in that reduction or any later
     one. Waiting for the catch-up is too late: an answer queued behind the option is reduced before
     it. The third review ran that on the resources' side: an option empties the view, a pending
     answer follows in the same queue, premium's reducer takes it as the latest
     (`resource-source.ts:56`) and the resource store installs it (`resource-store.ts:20`); voiding
     the source afterwards leaves the rows.
  2. **While there are no dates, nothing asks such a source:** navigation, the catch-up, the
     time-zone block, `refetchEvents()` and `refetchResources()`, and a source created then
     (`ADD_EVENT_SOURCES`, `RESET_RESOURCE_SOURCE`, the first reduction). It is added voided. The
     dates' return asks it: by navigation, whose rule reads a missing range as "ask", or by the
     catch-up.
  3. `isOutsideAsked(eventSource, range)` gets `!range ||`: with no dates in view, an answer for a
     source that needs dates is set aside. With 1 and 2 there is none pending; this is the guard
     behind them.
  A source that doesn't need dates is left alone by all three: an array, a def with `ignoreRange`,
  resources without `refetchResourcesOnNavigate`. It is asked and answered as today, a time-zone
  change rereads it, and its answer is taken while the view is empty.
- **Order.** This plan's steps 7 and 9 go first. Until then phase 2 has no way to resume after an
  option change, which is what its own review found. If phase 2 has to go first, it takes this plan's
  steps 7 and 9 with it.
- **Specs.** Through empty and back, by option, by reset and by props, with a zone change in between;
  an answer to an earlier request arriving in the same queue as the option that empties the view,
  later while it is empty, and after the return, for events and for resources; a refetch and a new
  source while empty; a source that doesn't need dates through all of it. Written by whichever of the
  two lands second, since before phase 2 there is no way to make an empty view. Listed in both plans.

The time axis plan's part 8 states the split in the same terms, without step numbers. It has
obligation 1 as "its record is cleared" and 3 as "set aside"; the timing in 1 ("in the reduction
that leaves the view without dates") and the list in 2 are new here and need adding there.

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
  view draws from while sources load: the one from before the wait. Step 9's third commit takes
  from it, as the wait starts, the recurring occurrences outside the dates it last settled on.
- The three lists of navigation actions and everything navigation does: the events' `isFetching`
  rule and so the number of requests (but for step 8, after a failure), a rejected navigation's
  fetch, a moved occurrence reset by navigation.
- The action types. `IDLE` gains an optional field, and so do the two error answers. The two option
  change handlers, as they are.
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
- **Dropping the action when a fetch throws** (the third draft), also only for navigation, as the
  third review had it. Loses an added source, and locks the calendar out of dates a source throws
  for. Section 4.
- **A fetch that throws reported like a rejected promise:** to `eventSourceFailure`, and not thrown.
  One line and about 20 B less, since nothing has to carry the error to the drain. But today the
  error reaches the caller, a `resources` function has no failure callback to receive it, and an
  app's own bug would end as a console warning.
- **The handler remembering what it queued,** in place of the store superseding it. It has to know
  whether its last actions ran, which only the queue knows; and it would be written twice, once for
  each handler.
- **Change handlers run once the queue is empty,** like the catch-up. That also makes two queued
  changes one. But a handler that throws could then no longer reject its option, and every plugin's
  handlers would run at a different moment.
- **A marker on the source for "last fetch failed", read only by the catch-up,** in place of step 8.
  It would retry on an option's move and not on navigation into the same dates, which is harder to
  explain than either answer to question 4, and needs a field.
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
       answered and failed, and `loading` is one pair; two days, then from inside a refetch
       `dayCount` 5, the answer, `dayCount` 2: the two days are asked again and `loading` ends, with
       `lazyFetching` on and off, the answer a success and a failure; a daily event from an earlier
       answer, after a move whose request fails, is drawn on the days a `gotoDate` to the same dates
       draws it on, for a move to other dates and for an overlapping one (question 5 may change
       this one); in React, a prop that moves the dates.
     - `it.fails`, step 9's third commit, each against the same moves made by `gotoDate` in a
       second calendar, with progressive rendering off and on, at every point named: the return
       trip (July fails, August fails, back on July with the request out, then a failure, and then
       an empty answer), by an option throughout and with the way back by `gotoDate`; a daily event
       given as data beside a function source, July and August answered, back on July with the
       request out; `refetchEvents()` and then a move by an option while its request is out. With
       it off nothing is drawn while the request is out; with it on, the three days. After each,
       `getEvents()` still has the occurrences out of view. Question 5 may drop these with the
       commit.
     - `it`, must stay: a change inside the fetched dates doesn't fetch with `lazyFetching`;
       `selectable` never does; a moved occurrence keeps its time through an option change, through
       five days to two and back, and loses it on navigation; a rejected `next()` with
       `lazyFetching: false` fetches and calls `eventsSet`; one reset that moves the dates and replaces
       `events` and `resources` calls only the new functions, once each; `dayCount` then `events` set
       from inside a refetch, by the function and by a plugin reducer, asks old then new; a reset
       whose new function calls `refetchEvents()` asks new, kept, new; a `refetchEvents()` from
       inside a refetch followed by a reset makes two requests; five days to two and back, inside
       dates already answered, asks nothing and draws all five. Each with the function answering at
       once and later. And two for what is drawn while a request is out, by `gotoDate`: the
       return trip of section 9, with progressive rendering off and on; two moves in one drain,
       the second one waiting, draws the days the view before it had.
     - `it`, changed by step 9's third commit and rewritten there: an occurrence the API moved to
       a day outside the view is drawn on that day while a request for it is out (then: is not).
   - `event-sources/queued-option-changes.ts` (new). `it.fails`, step 9's first commit: the rows of
     B11's table, premium's included, with what `getOption` returns, which functions were called and
     what is drawn; after `events` to B and then `[]`, a later option that moves the dates doesn't
     call B. `it`: `addEventSource()` called after the two changes stays; one called between them is
     removed, as today.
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
     inside its dates asks again with `lazyFetching` (B10), and so does a `gotoDate` to the date in
     view. `it.fails`, flipped by whichever of steps 8 and 9 lands second: an option that moves the
     dates inside those that failed asks again. `it`: nothing is asked again without a move, twenty
     unrelated `setOption` calls included; `lazyFetching: false` asks as today.
   - `calendar-lifecycle/throwing.ts` (new). `it.fails`, step 4: each row of section 4's table (B7),
     with the error that reaches the caller, what subscribers were told, which functions were called
     again and `getOption` right after the throw. The row with `setOption('views', {})` is flipped by
     step 11, since until then the setter is ignored. `it`: after a function source threw, the same
     props again and an unrelated `setOption` don't call it; a function that throws on every call is
     called once per navigation.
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
4. **A throw** (B7): a reduction that throws, a fetch that throws, an effect that throws.
5. **`loading` for a time-zone refetch** (B3).
6. **The hook table.** Before the old functions are deleted, both builds run on random plugin sets,
   compared strictly, and must agree wherever there is a plugin. No behavior change, no DOM change.
7. **The range is recorded at the request** (B1). Before the old code is deleted, the random
   sequences of section 9 run on both: the event side must be identical.
8. **A failed fetch doesn't count as having asked** (B10). If Adam says yes to question 4. Needs
   step 7.
9. **An option that moves the dates** (B2). Three commits. First, a handler's queued actions are
   superseded (B11), which needs nothing else. Then the catch-up, which needs step 7 and that
   commit. Then what is drawn while a request is out, which needs the catch-up and which question 5
   can drop: its random runs must leave requests, callbacks and the event store as the commit
   before has them, and the shown store too in the sets without options that move the dates.
   Before the old code is deleted, in the second commit: the five sets, every column that should be identical
   identical, the end checks at zero, and the 400 runs with fetch functions that act before they
   answer. One check is zero only after step 10: the occurrences in view, in the set with a def that
   ignores the dates. Render-hook count scenarios must not go up.
10. **A late answer over the dates in view** (B8). Needs step 9.
11. **`setOption('views')`** (B4). Needs steps 4 and 9.
12. **`CalendarInner` as a function.** DOM snapshots and render-hook counts identical. Specs with a
    plugin that counts its inits, two calendars, a replaced controller, Strict Mode and `<Activity>`:
    interactions destroyed, `_unmount` once per unmount, the mount order above. Dropped if not
    smaller.

Steps 1 to 6 are independent of each other and of the rest. Any step can be dropped, with those that
need it.

Success: B1 to B9 and B11 fixed, and B10 if approved. The DOM changes only where a fix changes what is
drawn: which events (B2, B8), which resources (B1), a view's options after `setOption('views')` (B4),
a toolbar driven by `getButtonState()` (B5, which then shows the texts and hints the built-in one
does), and the classes, content and callbacks a `setOption` replaces (step 1). No render-hook count
higher. Sizes (branch: standard 94,563 B, scheduler 35,626 B, to be measured again at step 0): each
step within its figure in the summary, and the standard bundle no more than the summary's total
larger at the end than before step 0: 62 B, or 76 B with step 8. Without step 9's third commit, no
larger than it began but for step 8's own bytes. The scheduler bundle carries premium's own share
(its catch-up case and its `try`). Anything over goes to Adam with the lists in questions 5 and 6.
The comparisons of sections 6 and 9 as stated.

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
- **Fix:** `events`, `eventSources` or `resources` changed twice from inside a callback could leave
  the first change's sources in place.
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
- While a request is out and `progressiveEventRendering` is off, an occurrence the API moved to a
  day outside the view is no longer drawn on that day after a move to it. It was drawn alone, at its
  moved time, until the answer came and navigation's reset of it showed. Everything else drawn while
  a request is out is as today.
- A source's `fetchRange` is set when it asks. A plugin reducer that reads it sees it earlier.
- After an option moves the dates, plugin reducers see one more `IDLE` action, with `datesMoved`.
- When an action throws, the actions queued before it still run, and the error is thrown after them.
  The options are as before the action: `getOption` right after the throw returns the old values.
- An `events` or `resources` function that throws has failed, as one that calls its failure callback
  has, except that the error goes to the caller and not to `eventSourceFailure`. The navigation or
  option change that asked it has happened by then, and the other sources were asked.
- A callback that throws, `loading` say, no longer stops the callbacks queued after it. The first
  error is thrown after them.
- An option change handler's queued actions are dropped when the same handler is called again
  before they ran. For plugin authors: a handler should work from the state it is given, as the two
  built-in ones do.
- `RECEIVE_EVENT_ERROR` and `RECEIVE_RESOURCE_ERROR` can carry `isThrown`.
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
- `event-source/events-function.md` and `event-source/eventSourceFailure.md`: a function that throws
  counts as a failed fetch, and the error is thrown to the caller.
- `view-api/Calendar-changeView.md`: with a date range, that range's events are fetched.

## Risks

- **A developer relies on `setOption` adding.** Adam's call: a changelog note. The specs show the new
  rule for each option family.
- **The catch-up is a new thing in the drain.** It can't loop: it clears the flag before it reduces,
  and its own reduction moves no dates. It runs before anything renders. Between the option's
  reduction and it, `getCurrentData()` has new dates and old occurrences, as it already has between
  an option's reduction and its handlers' actions.
- **A source set aside and never asked again** would show `loading` for good. The argument that it
  can't happen is in section 9 and the 400 runs found none. The third review found one way, an
  option that moves the dates back before the catch-up, which clearing the range closes; and a
  fetch that throws inside the catch-up now fails its source and ends `loading`.
- **Superseding is by handler, for every plugin's handlers.** A handler that queues something other
  than "make the state match the option" would lose it when called twice in one queue. Neither
  built-in handler does, and one that did would already be wrong whenever its option is set twice.
- **A fetch that throws no longer stops the action.** Code that relied on `next()` not moving when
  its `events` function threw now sees it move. On 7.1.5 that calendar was frozen, so nothing can
  rely on it.
- **The store the view draws from is filtered when a wait starts.** One pass over the instances, with
  a date test for the recurring ones, at the start of a wait and not during it. It is the first time
  this plan touches that store, which is where the first draft went wrong. The guards: the same
  object when nothing is removed; 400 random runs without option moves identical to the prototype
  before it in contents and in which objects are new, the navigation set identical to the branch;
  the one known navigation difference named and in step 0. `settledDates` is a second variable of
  the store beside `datesMoved`. It is written after the last thing that can throw, so a dropped
  reduction leaves it.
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

## What is left to check

The third review was the last full one. Two places departed from it, and a narrow check looked at
those two:

1. **A fetch that throws during navigation isn't rolled back** (section 4). The check: the departure
   holds. With the rollback the calendar stays on June; without, it reaches September, keeps the
   sources that can be asked again, ends `loading` and throws once. Both limits named in section 4
   reproduced. Nothing changed.
2. **A rule from an earlier answer is still expanded onto the new dates** (section 9). The check: the
   first move matches navigation, as the plan said. A return to dates seen before didn't. Changed:
   "While a request is out" in section 9, and the first part of question 5 is as it was.

What nobody but the author has looked at is that last change: the limit on the store the view draws
from, written after the check. In particular:

- the one case where it changes what navigation alone draws (an occurrence moved outside the view);
- whether there is another way for the store before a wait to hold a recurring occurrence that
  navigation would have had there and the limit removes. The runs found none: `addEvent`, an answer,
  a zone change and navigation all expand over the dates in view, which are the settled ones or
  become them in the same reduction;
- the browser. Like the rest, it was measured on the store's values in Node. Step 0's tests draw.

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
   alike, a `gotoDate` to the date in view included (step 8, 14 B). If no, step 8 is dropped and an
   option's move doesn't ask either.
5. Two parts, about a recurring event while and after its source is asked for other dates.
   - **After a failed fetch, may a recurring event from the source's earlier answer show on the new
     dates?** It does today after navigation, and it already does while the request is out with
     progressive rendering on. This plan makes an option's first move there the same. Recommended:
     yes, one rule for both. If no: limiting the option's path alone is 115 B more, changes that
     first move (nothing is drawn after the failure, where `gotoDate` still draws the three days),
     and navigation would still show it; limiting both changes what navigation draws while it
     loads, and is its own ticket.
   - **On a return to dates seen before, by an option, is it acceptable that recurring events are
     drawn while the request is out, with progressive rendering off?** Navigation draws none until
     the answer. Without step 9's third commit the option's path draws them at once: a failed
     source's rule on those days, and, with no failure at all, a recurring event given as data
     beside a source that is still loading. They are the days the view showed the last time it was
     on those dates, and the days it shows with progressive rendering on. The commit makes the
     option's path draw what navigation draws, for 70 B (116 B with the resource plugin), and with
     it the plan ends larger than it began: 62 B and 84 B. Recommended: keep the commit. "An
     option's move draws what navigation to the same dates draws" is then true at every moment and
     can be tested as one sentence, and without it the plan's main claim for this step has an
     exception. If the earlier display is acceptable: drop the commit and its tests, and the plan
     ends 8 B and 32 B smaller than it began.
6. **Keep everything the third review asked for, at 144 B** (171 B with the resource plugin)? It
   used up the hook table's saving: before question 5's commit the standard bundle ends 8 B smaller
   and, with the resource plugin, 32 B smaller (measured after the merge of main). Recommended: yes.
   Each part closes a way to lose a source or leave `loading` on after the app's own code throws.
   The two that guard the rarest cases, if the bytes matter more: answers kept through a dropped
   reduction (20 B), and the `try` around a `resources` function (36 B, premium only).

The reviews' own answers to 1 to 4: yes, accept, separately, yes.

## What the first review changed

The first review's verdict was "not ready". Each finding was checked in Node before it was accepted.
Where the second review moved an answer further, it says so.

1. **The view drew from a different store during ordinary navigation. Accepted.** The first draft's
   prototype differed in the shown store in 37 of 60 navigation runs, and the comparison had logged
   only the event store. The shown store's rule is no longer touched, and the comparison logs both
   stores, the callbacks and every request. (The narrow check's change, at the end, is the one place
   that now adds to that rule, and is held to this comparison.)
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

## What the third review changed

Verdict "ready with the changes listed": the design stands, the second review's findings 1, 4, 6, 7
and 8 are settled, and 2, 3 and 5 in part. Six blockers. Each was reproduced in Node on the last
prototype, and on the branch and 7.1.5 where that says something, then run on the new one. "Applied
as stated" means the review's change, with nothing left out.

1. **A discarded answer still counts as coverage. Applied as stated.** Reproduced in all four cases
   (`lazyFetching` on and off, success and failure): fetching, no request out, `loading` on for
   good. The set-aside clears the range too, the source stays fetching until it is asked or removed,
   and the four cases are in step 0. All four now ask again and end `loading`. 1 B. Section 9.
2. **A settled rule is projected onto unfetched dates. Not applied: kept as navigation has it, and
   put to Adam.** Reproduced: June's daily event on July 1 to 3 after July's request fails. Then the
   same by `gotoDate` on 7.1.5: the same three days, and already while the request is out. So the
   option's path does what navigation does today. The review's limit (the dates of the last accepted
   answer kept with the source; new occurrences only inside them) was prototyped: it works for the
   option's path, leaves navigation as it is, and is 115 B / 106 B more, before the time-zone block.
   Two rules for one situation, at that size, is Adam's choice and not this plan's: question 5. The
   tests the review listed are in step 0, pinning today's rule for both paths. Section 9, "A rule
   from an earlier answer".
3. **Two replacements can leave a discarded function live. Applied as stated,** in the store: when a
   change handler is called again, what its last call queued and hasn't run is taken out of the
   queue, so the call compares the latest options with the sources there are. Explicit API calls
   aren't a handler's and stay. Reproduced first, on 7.1.5 too, without any of this plan: B is
   called once and stays, with `events: []`. Three more shapes of it, one with resources, are B11.
   On the prototype B is never added, never called, and not asked by a later move; `events` to B, C,
   B leaves one B. 32 B / 38 B. What remains is the older case in "Seen, and left alone" (props
   given from inside a fetch while that reset's sources are being added): 11 of 400 runs, none from
   the catch-up. Section 9, "Two changes queued together".
4. **Dropping a source action can lose a source or strand a request. Applied, with one departure.**
   Both reproduced: an option naming B with no B in the calendar, and `loading` left on after
   `eventDataTransform` threw.
   - As stated: a fetch that throws fails its own source, which stays and can be asked again; the
     others are asked; the error is thrown once the queue has run. A latest answer whose reduction
     throws is settled as an error. Answers queued during a dropped reduction are kept; one for a
     request the calendar no longer knows is dropped by the usual check. Asking again takes an
     explicit call (or, with step 8, a move), and a function that always throws is called once per
     navigation.
   - **The departure:** the review kept the rollback for a navigation whose fetch throws. This plan
     doesn't: a fetch that throws fails its source on every path. Run with the rollback: a function
     that throws for every date after June, beside a second source, `next()` three times, and the
     calendar is still on June with no call that gets it past. Without: September, the second
     source's events drawn, the error thrown each time. One rule is also less code than two. The
     rollback stays for anything else that throws in a navigation's reduction (run: a plugin reducer
     throws during `next()`; still June, and a held answer resolved meanwhile is shown).
   - Beyond what was asked: the same `try` for a `resources` function (36 B, premium only), since
     the same two failures exist there.
   - Not closed, and named in section 4: a success callback that throws on an answer that comes
     later (14 B measured, not taken), and a resources answer whose reduction throws.
   Step 4 doesn't promise a transactional store, and still says so. Its two rules and the sizes of
   their parts are in section 4.
5. **A rejected zone change still changes event times. Applied as stated.** Reproduced: 09:00Z and
   13:00Z, before and after the retry. `calendarApi._eventTimeZone` is saved before each reduction
   and put back when it throws: both 09:00Z before the retry, both 13:00Z after. On the branch only;
   `eventTimeZone` isn't in 7.1.5. 19 B / 9 B.
6. **Phase 2 needs one earlier guard. Applied as stated,** in "With phase 2": a source that needs
   dates is voided in the reduction that leaves the view without dates, before either reducer can
   take an answer; nothing asks such a source while the view is empty, an explicit refetch and a
   new source included; a source that doesn't need dates is left alone; the specs include an answer
   in the same queue and on both sides of the return. The time axis plan needs the same two lines.
   It is not this plan's file, so that is still to do.

Its notes:

- **Effects' errors are kept too, and the first error of the drain is thrown. Applied as stated.**
  Reproduced: `loading`'s error hid the bad view's. Now the view's error is thrown, the other
  effects run and subscribers are told. React's commit gate is untouched. 14 B.
- **Step gates. Applied as stated.** The `views` setter row of the throwing spec flips at step 11.
  The option's retry after a failure flips when both 8 and 9 are in. Step 9's occurrences check for
  a source that ignores the dates is zero only after step 10. The time axis plan no longer cites
  this plan's steps by number, so nothing there needed renumbering.
- **Retained occurrences. Documented:** `getEvents()` and `eventsSet` include those out of view
  until navigation; drawing clips them; removal clears them; a successful refetch replaces edits.
- **Step 8's two extra requests,** on a navigation to the same date and behind a pending catch-up,
  are in section 8, with why neither loops.

Found while checking, not from the review: the count of queued actions that the last draft kept for
a rollback goes wrong once a handler takes actions out of the queue, so the queue is copied; and
with a function that answers at once, a success callback that throws now fails its source like any
throw from the fetch.

Sizes: the third review's changes are 144 B on the standard bundle and 171 B with the resource
plugin. The 500 random runs are unchanged by them in every column, and the 400 give the same result.

## What the narrow check changed

A check of the two places where the last revision departed from the third review, and of nothing
else ([data-lifecycle-plan-check-4.md](data-lifecycle-plan-check-4.md)).

1. **A fetch that throws during navigation isn't rolled back. Holds. Nothing changed.** The check
   ran both: with the rollback navigation is stuck on June; without it the calendar reaches
   September, keeps the sources that can be asked again, ends `loading` and throws once. Both limits
   that section 4 names reproduced.
2. **"The option's path matches navigation" for a rule from an earlier answer. Holds for the first
   move, not for a return. Changed.**
   - Reproduced first, on 7.1.5 and on the last prototype, with progressive rendering off and on,
     ending in a failure and in an empty answer. July fails, August fails, back on July with the
     request out: 7.1.5 by `gotoDate` draws nothing with progressive rendering off, the prototype by
     `visibleRange` drew July 1, 2 and 3. With it on, both draw the three. After the failure both
     draw the three, after the empty answer neither draws any.
   - The cause is as the check says: the catch-up keeps every occurrence in the event store, and
     the store the view draws from during a wait is the one from before it.
   - Three more ways into it were found while fixing it: the way back made by `gotoDate` after two
     moves by an option; no failure at all, with a recurring event given as data beside a source
     that is loading; and a refetch, then a move by an option while its request is out.
   - The change is the check's, in section 9 ("While a request is out") and step 0: the event store
     keeps edits and retained occurrences, and as a wait starts the store the view keeps drawing
     loses the recurring occurrences that don't touch the dates the view last settled on. It
     differs from the check's wording in two ways, each for one of those three: every recurring
     event is limited, not only those of sources asked by dates; and it applies wherever a wait
     starts, not only at the catch-up. No new action, and one test shared with `expandRecurring`.
   - A first form of it, with the dates noted when a drain ended, was wrong for two moves in one
     drain, by navigation too, and was replaced before it was written down here.
   - It changes navigation alone in one case, which is named in section 9, in "Behavior changes" and
     in step 0: an occurrence the API moved to a day outside the view is no longer drawn there
     during a wait.
   - All five sequences now draw what `gotoDate` on 7.1.5 draws at every point, in both modes. The
     500 random runs keep every request, callback and event store; the shown store differs in 27
     runs of the set with options that move the dates, while a request is out, and nowhere else.
     The 400 give the same row.
   - 70 B on the standard bundle and 116 B with the resource plugin. With it the plan ends 62 B and
     84 B larger than the source is today; without it, 8 B and 32 B smaller.

Question 5 keeps its description of the first move and gains the return trip as a second part:
whether Adam accepts the earlier display, and saves the commit. The third review's coverage limit
is still there as the alternative for the first part. It changes the first move, and it does not
cover a recurring event given as data.

The sizes of the totals were measured again after main was merged into the branch. The parts' rows
in the summary are from before it and say so.
