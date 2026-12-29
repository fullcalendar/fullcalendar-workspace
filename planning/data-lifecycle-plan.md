# Data lifecycle: options, fetching, plugins, the store's late stage (2026-12-23)

Status: Steps 2 and 3 (B5 and B6) implemented in [Phase 0](refactor-phasing.md#phase-0-pin-the-bugs-and-take-the-two-small-wins). The remaining steps are implemented locally. See the results below. Revised after its three reviews
([data-lifecycle-plan-review-1.md](data-lifecycle-plan-review-1.md),
[data-lifecycle-plan-review-2.md](data-lifecycle-plan-review-2.md),
[data-lifecycle-plan-review-3.md](data-lifecycle-plan-review-3.md)); what each changed is at the end.
The third's verdict was "ready with the changes listed", and they are in. Two narrow checks followed.
The first ([data-lifecycle-plan-check-4.md](data-lifecycle-plan-check-4.md)) looked at the two places
that departed from the third review: one holds, and the other didn't on a return to dates seen
before. The second ([data-lifecycle-plan-check-5.md](data-lifecycle-plan-check-5.md)) looked at the
limit written to cover that return, and it doesn't hold: it hides occurrences the release draws. The
limit is out of the plan, and the difference it was for is question 5.
Phase 4 of [refactor-phasing.md](refactor-phasing.md) (items 5, 10, 9 and 11 of the second
architecture pass), plus the two small wins from its phase 0.

"Today" means 7.2.0, the latest release. Every claim here about the release was first measured on
7.1.5 and run again on the published 7.2.0 packages; all of them came out the same, and what 7.2.0
changed nearby is said under "Bugs found". "Branch" is the source at `98604c43b`, which has main's
7.2.0 merged in.

Scope, all under `standard/packages/preact/src/` unless a path says otherwise:

- `options/refiner.ts`, `options/merge.ts` (what `setOption` does to the value given at creation);
- `data-sources/source.ts`, `store/reducers/event-sources.ts`, `store/reducers/event-store.ts`,
  premium `resource/store/reducers/resource-source.ts`;
- `plugins/plugin-system.ts`, premium `adaptive/print-listeners.ts`;
- `store/CalendarStore.ts` (the dates stage, the drain, the order of the last stages),
  `store/actions.ts` and premium's `resource/store/actions.ts` (three optional fields between
  them), `calendar/CalendarInner.tsx`;
- `toolbar/parse.ts` and `getButtonState()` in `api/CalendarApiImpl.ts`.

Not in scope: `Scroller.tsx` and anything else held for FullGrid; the store's shape (settled, see
"What earlier plans settled"); the public plugin contract, which this plan doesn't touch.

## Implementation results

Phase 4 follows Phase 1. The implementation uses the existing drain and one final idle pass
when options change the active dates. The store retains the last successful options when a
reduction throws. The date-dependent source record is cleared after a failed request.
The `CalendarInner` class helper is gone. Before review corrections, the combined standard build measured 95,785 bytes
minified and gzipped before the hook conversion and recurrence cleanup and 95,600 after,
against 95,674 before Phase 4. The Scheduler extension measured 35,757 against 35,704.

The D27 decision supersedes the edge-day exception in section 9. When a wait starts with
progressive rendering off, extend the display snapshot one day on each side. This uses the
existing recurrence machinery and keeps moved occurrences by ID. The API store stays separate.
With June 1–3 displayed, navigation to May 31 shows May 31 and June 1–2 immediately. June 1
to 2 and back shows June 1–3 immediately. For daily RRULE navigation to June 4, June 4 shows
while pending and June 4–6 show on either success or failure. The tests check both rendering
modes. No limit was added to the earlier option-driven occurrences allowed by D25.

Targeted checks passed on Preact (789 standard, 354 Scheduler) and React (802 standard, 366
Scheduler), plus 41 React lifecycle, hit, rendering and SSR checks. The three test packages
type-check. The plugin comparison matched 5,000 generated combinations including duplicate
names and dependencies, after correcting the absent dragging implementation's default.
One further unit test covers plugin composition and defaults. Before the final two-byte
plugin default correction, all 187 DOM fixtures and 43 hook-count scenarios matched Phase 1
on both runtimes. Both baselines and candidates suppressed ResizeObserver loops in 24 fixtures. Changed source and test files
pass lint except for the 86 existing formatting findings in `react/tests/index.tsx`, confirmed
against the Phase 1 commit. No unrelated reformat of that file.

### Review corrections

Retain the last settled range through option changes and extend the held display after the
time-zone refetch stage. With a daily rule and a pending source, June to July by visibleRange
shows no July days until settlement. After visiting August, returning to July by option shows
all three known days immediately. Both success and failure paths are tested. A pending zone
refetch, including a zone change during another refetch, no longer hides the adjacent day.

A throwing idle refresh is retried on the next drain. Replacing queued source changes carries
forward any named in-place edits. A failed array transformation permits an explicit setter or
reset retry of the same input. Automatic render retries remain disabled to avoid loops.
Both newly added and replaced array inputs have retry coverage. Track the expanded range
separately from the range currently on screen. A shrink retains the wider edges through an
edit, generator rebuild, or refetch before or after the shrink, including eager fetching.
For shifts such as firstDay changes, retain the union of overlapping or adjacent visits.
Never fill a gap between disjoint ranges. The last Opus 5.6 high review made approval
conditional on this fix and the two firstDay directions passing on both renderers.
All 44 dates-moved and throwing cases passed on both, including lazy fetching on and off.
Strict Mode and Activity tests check the interaction, dates, context initialization and cleanup
order on each mount.

## Summary

Eleven bugs, and one tidy-up whose saving covers their fixes: the two bundles end 8 B and 32 B
smaller than they began. With step 8, 4 B larger and 12 B smaller. Thirteen commits after the one
that adds the specs.

1. **Props replace props; explicit setters stay on top.** `setOption` replaces what the developer
   gave for that option. Today it joins: `eventClass: 'a'`, then `setOption('eventClass', 'b')`, gives
   `a b`. It becomes `b`, as in v6. Plugins' values still join. This is the change Adam approved.
   With it, `setOption('buttons', undefined)` stops throwing.
2. **The toolbar and `getButtonState()` get a button's text and hint from one pair of functions.**
   Today each computes them itself and they disagree in four ways.
3. **The adaptive plugin removes its own `_unmount` listener.** It adds one on every mount and never
   removes one. No change to the plugin contract.
4. **A throw no longer freezes the calendar.** After an `events` function throws once, or
   `changeView('bogus')`, no later API call does anything, on 7.2.0 too. An action whose reduction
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
   action type. With it, in a commit of its own: two changes of `events` or `resources` queued
   together no longer leave the first one's sources in place. One difference from navigation is
   left in and named: on a return to dates the view has shown, with a request out and progressive
   rendering off, an option's move draws the recurring events at once, where navigation draws them
   when the answer comes (D25, accepted).
10. **A late answer is expanded over the dates in view,** not the dates it was asked for.
11. **`setOption('views', …)` works.** It is ignored today.
12. **`CalendarInner` becomes a plain function component,** if that comes out smaller.

Measured on minified bundles of the source (not the release build), min+gzip, standard / with the
resource plugin. One recipe for every row: the source as it is after the merge of main, which comes
to 88,468 B / 88,415 B, with that row's files swapped in and nothing else.

| Prototype | Standard | With the resource plugin |
|---|---|---|
| The options change (1, 11) | 62 B more | 56 B more |
| A throw (4) | 230 B more | 273 B more |
| `loading`, the range, the dates, late answers (5, 7, 9, 10) | 247 B more | 234 B more |
| A failed fetch (8) | 12 B more | 20 B more |
| The hook table (6) | saved 539 B | saved 573 B |
| All of the above together, without 8 | saved 8 B | saved 32 B |
| The same with 8 | 4 B more | saved 12 B |

The rows don't add up to the totals exactly: measured alone, a part shares less with the code around
it than the parts do together. Step 3 has no row, because the adaptive plugin is in neither measured
bundle. Step 12 isn't counted.

Earlier revisions of this table mixed rows measured before the merge with totals measured after it.
Every row above was measured again. What could not be: the variants that were tried and dropped,
whose copies weren't kept. Their figures are from before the merge and say so where they appear
(sections 4, 7 and 9, and "Alternatives considered"). The real bundles' sizes in "Steps" are from
before the merge too, since no build was run for this revision.

Earlier drafts reported "saved 378 B" and then "saved 172 B". Each review's cases added bytes: the
second's about 200 B, the third's 146 B on the standard bundle and 153 B with the resource plugin
(what each part adds is in section 4 and question 6). The hook table's saving still covers the
fixes.

Items 4, 5, 7, 9 and 10 were prototyped on copies of six files and compared with the current code:

- 500 random sequences, logging every request, every `loading` and source callback, and after every
  step the event store, the store the view draws from, the resources and the dates. Ordinary
  navigation came out identical in all 100 runs. The other four sets differ only by the fixes (the
  table is in section 9).
- 400 more with fetch functions that change options, replace sources and refetch before they answer,
  about 1,000 such calls. Once everything had answered, the branch had the wrong occurrences for
  the dates in view in 107 runs. The prototype had none.
- Every sequence the three reviews gave. The third's changes leave the 500 runs exactly as they
  were, request for request, and the 400 with the same result.
- The sequences of both narrow checks, each against `gotoDate` on 7.2.0, while a request is out and
  after it answers and fails (section 9, "While a request is out").
- All of it once more on the source as it is after the merge, with the prototype's bundle rebuilt
  on it: the 500 are identical to the earlier build's, run for run, and the 400 give the same row.

**Where this differs from the phasing doc.** It asked for "building state apart from publishing it".
That is already so: `reduce()` returns a new state and data, the drain installs them, and one
notification goes out per drain (phase 9). It also asked for "no late rewrite for date and time-zone
changes". There is none for dates. There is one for time zones, and this plan leaves it where it is:
moving it changes which options the refetch reads and what is drawn while it loads. The three lists
of navigation actions stay too, for the same reason. What the plan takes from those items is the
bugs, fixed at the size of the bugs.

**For Adam,** six questions, at the end.

## Bugs found

Measured 2026-12-23 in Node, by calling the real functions: the branch's source bundled with esbuild,
and the published `fullcalendar@7.2.0` and `fullcalendar-scheduler@7.2.0` global bundles (with
`@fullcalendar/rrule@7.2.0` where a sequence has an RRULE) with a minimal `window`. Nothing was run
in a browser (step 0 does that). The release results were first taken on 7.1.5. Run again on 7.2.0,
every one is the same, so "7.2.0" below holds for 7.1.5 too. The reviews reproduced B1 to B6 and B9
on the branch and on 7.1.5. B11 came out of the third review.

Two of 7.2.0's fixes are in this area. Neither takes a bug off this list.

- **"Options without a default stayed active when removed."** On 7.1.5, new props that only left
  out `eventClass`, `dayMaxEvents`, `dateClick` and `colorScheme` kept all four in effect. On 7.2.0
  they go. The branch's refiner already did that. It is about props that leave an option out;
  `setOption('buttons', undefined)` is the `buttons` merge and still throws on 7.2.0 (B9).
- **An equal `locales` array reuses the previous one (#7701).** `setOption('locales', …)` with a new
  array of the same locale objects rebuilt the date env and the date profile on 7.1.5. On 7.2.0 both
  are kept. On the branch, new props with such an array kept both, and the setter rebuilt the date
  env and fired `datesSet`, until `5a584afc7` ported the rest of the fix: the branch now keeps both
  on either path, with a spec. In none of these do the dates move, so nothing below that says
  "an option that moves the dates" is touched: no fetch on either release or the branch, and no
  catch-up on the prototype (counted: 0).

### B1. A slow resource response replaces the resources of the dates in view

`refetchResourcesOnNavigate: true`, a week view, a `resources` function that answers late. Same result
on 7.2.0 and the branch:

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
reducers that react to new dates only look at the action's name. Every row is the same on 7.2.0.

| Change | Dates in view after | What was fetched |
|---|---|---|
| June month view, `changeView('timeGrid', { start: '2026-08-01', end: '2026-08-04' })` | Aug 1 to 4 | nothing for August. With `lazyFetching: false`: Jun 3 to 4 |
| `setOption('visibleRange', Jul 1 to 4)` | Jul 1 to 4 | still Jun 1 to 4 |
| `dayGridWeek`, `setOption('firstDay', 3)` | Jun 3 to 10 | still May 31 to Jun 7 |
| `setOption('dayCount', 10)` | Jun 3 to 13 | still Jun 3 to 5 |

The first row is a documented call. `changeView` with a range dispatches the view change and then sets
`visibleRange` (`CalendarApiImpl.ts:108`); the first fetches for the view's default dates and the
second fetches nothing. A `gotoDate()` to the date already shown then fetches the right range.

Recurring events: a daily event, `dayCount` 2 changed to 5. The view shows Jun 3 to 7 and the event
store holds occurrences on Jun 3 and 4 (on 7.2.0 also Jun 2, a start it keeps from outside the view;
see the last item of "Seen, and left alone"). The other three appear after the next navigation.

Resources with `refetchResourcesOnNavigate`: `setOption('firstDay', 3)` moves the dates and doesn't
fetch.

In React the same happens when a prop moves the dates: the render's `update()` fetches nothing.

### B3. `loading(true)` is not reported for a time-zone refetch

`setOption('timeZone', …)` with a settled function source. The refetch is started in the last stage of
the reduction, after the stage that compares "was loading" with "is loading". So `loading` is called
with `false` when the answer arrives, and never with `true`.
`event-sources/data-layer-order.ts` pins the `[false]`, with the comment "only the end". Same on
7.2.0: `[false]`.

### B4. `setOption('views', …)` is ignored

`views: { dayGridMonth: { eventClass: 'from-creation' } }`, then
`setOption('views', { dayGridMonth: { eventClass: 'from-setOption' } })`. `getOption('views')` returns
the new object and the view keeps `from-creation`. The view specs are built from the creation options
only (`refiner.ts:202`). Same on 7.2.0.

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

On 7.2.0 `getButtonState()` returns the same right-hand column, all four rows (its toolbar's own
text can't be read in Node). The `nextYear` line is a typo
(`CalendarApiImpl.ts:513`). The rest: the API reads `buttons[name].text` for view buttons only, and
`buttons[name].hint` for none. `getButtonState()` is what `CalendarController`, the Vue hooks and every
shadcn and MUI toolbar render from.

### B6. The adaptive plugin's cleanup piles up

`adaptive/print-listeners.ts` calls `calendarApi.on('_unmount', …)` in its init and never `off`. Five
mount and unmount cycles on one calendar (function level, branch; in the release the file is
`adaptive/global-handlers.ts`, the same code, unchanged from 7.1.5 to 7.2.0):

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
Every later `dispatch` sees the flag set and only queues. On 7.2.0:

| What threw | Then |
|---|---|
| an `events` function, once, during `next()` | `next()` again: still June. `setOption('weekends', false)`: still `true` |
| `changeView('bogus')` | the same |
| `setOption('buttons', undefined)` (B9) | the same |

On the branch, a `loading` callback that throws does it too. In React the next render's `update()`
drains anyway, so a calendar there recovers when it next renders; a vanilla calendar never does.

The second half, found by the second review: the options were already taken in when the view was
found missing. Start in a custom view defined in `views`, with events A. Give `views: {}` and events
B: it throws, as it should. Give the right `views` again, still with B. On 7.2.0 and the branch
`getOption('events')` is B and `getEvents()` is A. The failed pass consumed the change from A to B,
so the retry sees none.

### B8. A late answer leaves the view without its occurrences

A source whose def has `ignoreRange: true` is fetched once and never again on navigation. Start a
two-day view on Jun 3 to 4, call `next()`, then let the source answer with a daily event:

| | Dates in view | Occurrences in the store |
|---|---|---|
| 7.2.0 | Jun 4 to 6 | Jun 2, 3, 4 |
| Branch | Jun 4 to 6 | Jun 3, 4 |

Jun 5 is in view and has no occurrence, until the next navigation. An answer's recurring events are
expanded over the dates that were in view when it was asked for (`event-store.ts:33`). For a source
that is fetched per range that is always the dates in view; for this kind it need not be. In the
random runs with such a source, 3 of 100 ended this way.

### B9. `setOption('buttons', undefined)` throws

"Cannot use 'in' operator to search for 'today' in undefined", from the `buttons` merge, whenever
there is a button to merge. On 7.2.0 and the branch:

| `buttons` given by | `setOption('buttons', undefined)` |
|---|---|
| nobody | fine |
| the developer | throws |
| a plugin | throws |
| both | throws |

Then B7 applies. (The last draft said the branch only. It had tried the first row.)

### B10. After a failed fetch, the dates that failed count as fetched

A source keeps the range of its last answer, and a failure is an answer. With `lazyFetching` (the
default), on 7.2.0: the month's fetch fails, then `changeView('dayGridWeek')` to a week inside it.
Nothing is asked, and the week has no events. With `lazyFetching: false` the week is asked for.
`refetchEvents()` is the only retry.

### B11. Two changes of `events` or `resources` queued together leave the first one's sources

An option's change handler compares the option with the sources the calendar has, and queues what to
remove and add. A second change that is reduced before those run compares with the same sources, as
if the first had not been made. Two changes are only ever queued together from inside a callback:
here, a fetch function that sets the option twice before it answers. Same on 7.2.0 and the branch:

| Inside a refetch of `events: A` | `getOption` after | The calendar has |
|---|---|---|
| `events` to function B, then to `[]` | `[]` | B and the array; B was called, and its events are shown |
| `events` to B, then back to A | A | B only, and B's events |
| `events` from array X to array Y, then back to X | X | Y's events |
| `resources` from R0 to R1, then back to R0 (premium) | R0 | R1's resources |
| `events` to B, to C, to B | B | B, C and B again: three sources |

With step 9 as it was drafted, the first row got worse: B stayed, so the catch-up asked it again.

### Seen, and left alone

- **After a failed fetch, a recurring event that an earlier answer gave is still shown, on the new
  dates.** A three-day view of June 1; the function answers with a daily event; `gotoDate` to July 1;
  July's request fails. On 7.2.0 and the branch the daily event is on July 1, 2 and 3, as it already
  is while July's request is out: navigation expands every event in the store over the new dates.
  The rule itself has no end, so these are the days it gives. What isn't known is whether the source
  would still give the event for July. Step 9 does the same when an option moves the dates. While a
  request is out it can draw them sooner than navigation does (section 9, "While a request is
  out"). Question 5 for Adam.
- Resources are not fetched again on a `timeZone` change, though a `resources` function is given the
  zone and offset strings. Events are. Same on 7.2.0. Deferred under D24.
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
  (fullcalendar-architecture's `bugs/options-explicitly-undefined.md`). At creation that is so on
  7.2.0 and the branch. By `setOption(name, undefined)` they differ: the branch leaves `undefined`,
  and 7.2.0 puts it through the option's refiner, so `weekends` and `weekNumbers` become `false`,
  `eventDisplay` the string `"undefined"`, and `firstDay` throws (then B7). Either way the value
  given before is gone, the view's too.
- A refetch replaces a source's events, an occurrence the user moved included
  (`event-store.ts:84`). So an option that widens a function source's dates keeps a moved occurrence
  only until the new answer arrives, as after any refetch.
- The iCalendar def keeps its downloaded feed by writing to the source's `meta` in place, and
  `event-sources/option-change-handlers.ts` updates a kept source in place. A third-party def may
  rely on the second (see "Alternatives considered").
- `calendarApi._eventTimeZone` is memory on the API object. Recent and deliberate.
- **The release keeps a recurring event's starts from just outside the dates it expanded for, and
  the branch doesn't. It shows while a request is out with progressive rendering off.** 7.2.0
  expands a simple rule from the start of the day that holds the view's start less the event's
  duration, and keeps every start from there; its RRULE plugin asks for one more day on either side.
  The branch keeps only the occurrences that touch the dates (`events/recurring-event.ts:155`).
  Those extra starts are out of view until the view moves while the store it draws from is held. A
  three-day view of June 1, a daily 09:00 event in an array beside a function source, every request
  answered `[]` but the last:

  | Moves by `gotoDate`, the last request out | 7.2.0 draws | The branch draws |
  |---|---|---|
  | to May 31 | May 31, June 1, 2 | June 1, 2 |
  | the event as a daily RRULE; to June 4 | June 4 | nothing |
  | to June 2, back to June 1 | June 1, 2, 3 | June 2, 3 |
  | the RRULE; to June 4, June 1, June 4 | June 4 | nothing |

  Once the request answers or fails both draw the same days. On the first two rows the prototype's
  option path draws what the branch's navigation draws. On the last two it draws June 1, 2, 3 and
  June 4, 5, 6, because it keeps the days of the earlier visit (section 9). The same starts are why
  the stores in B2 and B8 hold a day more on 7.2.0. This is older than this plan and not fixed by
  it. It gets its own ticket.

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

Measured, branch and 7.2.0: `eventClass: 'a'` with `views` giving `d` and `m` renders `a d m`.
`setOption('eventClass', 'b')` renders `a d m b`, and `getOption('eventClass')` returns `a b`.

Scalars already replace, and `setOption` already beats a `views` entry:
`views.dayGridMonth.weekends: false`, then `setOption('weekends', true)`, gives `true`.
`setOption(name, undefined)` already unsets a scalar, the view's value included (what is left in
its place differs between 7.2.0 and the branch; see "Seen, and left alone").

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

- **"A theme's values stay" is true only for a theme given as a plugin,** which a vanilla fork is.
  The shadcn and MUI components, and the React, Preact, Angular and Vue forks, pass the theme as
  props. The calendar can't tell those from the app's own. `setOption('eventClass', 'b')` on such a calendar removes the
  theme's `eventClass` at the root and in the view. Measured: `theme-top theme-dayGrid`, then `b`.
  `setOption('views', map)` likewise replaces the whole map, the theme's view part with it:
  `theme-top theme-dayGrid`, then `theme-top mine`. Accepted in D23.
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

Old against new, run on copies of `refiner.ts` and `merge.ts`. The "Today" column is the branch's,
and 7.2.0 gives the same in every row:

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
already in people's repositories relies on that. Every copied theme component passes the theme as
props, in one of two shapes.

The shadcn and MUI components and the default-UI templates merge the app's `views` into the theme's
with the calendar's own function:

```tsx
<FullCalendar
  {...theme.optionDefaults}
  {...restOptions}
  views={mergeViewOptionsMap(theme.views, userViews)}
/>
```

The components the `@fullcalendar/theme-fork` CLI writes for React, Preact and Vue, as of 7.2.0, have
the theme inline and merge less. They join `className` and `scopeClass` with the app's and merge
`buttons` per button. Any other option the app gives replaces the theme's, at the root and inside
each view. Angular's does the same in a class.

```tsx
<FullCalendar
  scopeClass={joinClassNames('root-reset', userScopeClass)}
  className={(info) => joinClassNames(
    'gap-(--fc-classic-toolbar-view-gap)',
    typeof userClassName === 'function' ? userClassName(info) : userClassName,
  )}
  slotHeaderClass={getSlotClass} // the theme's own, at the root
  views={{
    ...userViews,
    dayGrid: {
      ...dayRowCommonClasses,
      dayCellBottomClass: 'min-h-px',
      ...userViews?.dayGrid,
    },
    // … the theme's other views, each ending with the app's entry for it
  }}
  {...restOptions}
/>
```

A vanilla fork is a plugin module, with `optionDefaults` and `views`, and joins as any plugin does.

In both shapes, what the app's value does to the theme's is settled before the calendar is given
either. What still needs the calendar's joining is the theme against itself. Each theme sets some
class options both at the root and in a view, and needs both applied (counted again on the tree as
it is after the merge, whose theming sources are 7.2.0's):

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
returns the plugin shape, and the vanilla forks do it), but it can't reach copies that exist, it turns "an app's prop replaces the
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

Run on the prototype, with today's result (7.2.0 where it was run, else the branch) for comparison:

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
  measured 14 B before the merge; not taken, and not measured again. If the function answers at
  once, the throw passes through the fetch and the second rule applies.
- A resources answer whose reduction throws leaves the resource source fetching until
  `refetchResources()` or the next fetch. Nothing in that reduction calls the developer's code, so
  it takes a plugin reducer that throws.

What each part adds, alone, over the prototype without it (standard / with the resource plugin).
All of them are in the totals of the summary:

| Part | Size | Without it |
|---|---|---|
| Dropping the action, putting the options back, running the rest (the second draft) | 121 B / 119 B | frozen (B7) |
| A source whose fetch throws has failed | 42 B / 30 B | a source lost on add; dates that can't be reached |
| The same for resources | 0 / 35 B | the same, for a `resources` function |
| A failed answer's source is settled | 28 B / 20 B | `loading` stays on after `eventDataTransform` throws |
| Answers are kept through a dropped reduction | 26 B / 18 B | a held answer resolved during it is lost, and `loading` stays on |
| The events' zone is put back | 16 B / 2 B | a rejected zone change still changes the times of events added after |
| Effects' errors are kept | 14 B / 9 B | an effect that throws hides an earlier error and the effects after it |

Measured one at a time the parts share less with each other than they do together, so the column
doesn't add up exactly. Together they are the 230 B / 273 B of the summary.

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
`captureLoading` from inside the one function instead was measured, and is larger (14 B more on
the standard bundle, 31 B more with the resource plugin).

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

Measured: on the minified standard bundle, saved 539 B (3,384 B before gzip). Compared strictly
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
'same')` was prototyped first and was 89 B larger than today (before the merge; not measured again).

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

| Sequence | Today (7.2.0 for the first two rows) | With this step |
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
every one of the navigation runs below.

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
too), and the next navigation prunes and resets them, as today. While a request is out and
progressive rendering is off, the view draws the store as it was before the wait, and the
occurrences kept there from an earlier visit show: "While a request is out", below.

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

36 B / 38 B alone. Keeping the pairs in a `WeakMap` measured 58 B / 71 B, and a list of actions per
handler 65 B / 76 B (those two before the merge, when this form measured 32 B / 38 B; not measured
again).

What remains: a source can still be asked once after the app dropped it, when props are given from
inside a fetch function while that reset's own sources are being added ("Seen, and left alone"). It
is asked by the reduction that takes the new props in, not by the catch-up, and removed right after.
11 of the 400 runs below, 12 today.

**A rule from an earlier answer.** The catch-up gives every recurring event in the store its
occurrences on the new days, as navigation does, and as a zone change does. For a source that is
asked by dates, that puts a rule from the last answer on days the source wasn't asked about, until
the new answer replaces the source's events. If the new request fails, they stay. A three-day view of
June 1, answered with a daily event; then July 1 to 3, with July's request held and then failed:

| | By `gotoDate`, 7.2.0 and the branch | By `visibleRange`, prototype |
|---|---|---|
| While July's request is out | the event is on July 1, 2, 3 in the store; drawn at once with progressive rendering, else when loading ends | the same |
| After it fails | drawn on July 1, 2, 3 | drawn on July 1, 2, 3 (June's three stay in the store, out of view) |
| After it succeeds | July's answer only | the same |

An overlapping move (June 1 to 3, then June 3 to 5 by option) that fails leaves the event on June 1
to 5; one that succeeds leaves the new answer's. A shrink and a widening inside dates already
answered asks nothing and adds the days back.

So an option's first move to new dates does what the navigation to them does. A return to dates
seen before doesn't, while the request is out; that is the next part. The third review asked for
more on the option's path: keep the dates of the source's last accepted answer with its events, and
give those events new occurrences only inside them. Prototyped, it does that: after the failure
nothing is drawn in July by the option, and the three still are by `gotoDate`. 116 B / 102 B, before
the same limit in the time-zone block. It is not in this plan, because it makes two rules where
there is one, and the one is how navigation has always kept recurring events on screen while the
next dates load. D25 preserves this behavior after a failed fetch.

**While a request is out.** With progressive rendering off, the view keeps drawing the store it drew
before the wait began. That rule is today's and this plan doesn't touch it. After navigation that
store has the recurring events' occurrences for the dates before the move, because every navigation
expands them afresh. The catch-up removes none, so after an option's move that store also has the
occurrences of every earlier visit. When the view goes back to dates it has shown, they are drawn at
once, where navigation draws them when the answer comes.

So here an option's move and navigation differ, and the plan leaves the difference in. **The
option's path draws a recurring event earlier than navigation, never later, and never draws fewer
occurrences than navigation does on the branch.**

Both narrow checks' sequences, each run on 7.2.0 by `gotoDate` and on the prototype by
`visibleRange`: a three-day `dayGrid` view in UTC, progressive rendering off, a daily 09:00 event in
an array beside a function source unless the row says otherwise, and every request answered `[]`
but the last. The cells are what is drawn while that last request is out. Shortest first.

| Sequence | 7.2.0, `gotoDate` | Prototype, `visibleRange` | |
|---|---|---|---|
| June 1, June 2, back to June 1. The same with an all-day event, one from 22:00 to midnight, and a daily RRULE | June 1, 2, 3 | June 1, 2, 3 | same |
| The RRULE: June 1, June 4, June 1, June 4 | June 4 | June 4, 5, 6 | more |
| Only a function source. On a refetch it answers, removes itself, moves to July 1, adds the daily event with `addEvent` and adds a source that waits | July 1, 2, 3 | July 1, 2, 3 | same |
| The first request never answered. A second function source moves to July 1, removes every source, adds the daily event and a source that waits | July 1, 2, 3 | July 1, 2, 3 | same |
| The June 2 occurrence moved by the API to June 10 at 11:00; then to June 10 | that one, at 11:00 | that one, at 11:00 | same |
| The same, moved to June 10 at 09:00 | that one | that one | same |
| A daily 23:00 to 01:00 event, its May 31 occurrence shortened to 23:30; from June 1 to May 30 | May 31 ending 23:30, and June 1 | May 31 ending 23:30, and June 1 | same |
| July; August with progressive rendering on, turned off while August loads; back to July | nothing | July 1, 2, 3 | more |
| A recurring event given as data beside a function source: July, August, back to July | nothing | July 1, 2, 3 | more |
| `refetchEvents()` in August, and to July while that request is out | nothing | July 1, 2, 3 | more |
| The daily event from the function's first answer: July's request fails, August's fails, back to July | nothing | July 1, 2, 3 | more |

Six rows are the same, five are more, none is fewer. The five draw days the view showed the last
time it was on those dates, which are also the days both sides draw with progressive rendering on.
Step 8 changes no cell. The last row is the same when the way back is made by `gotoDate` after two
moves by an option.

After the last request answers, with `[]` and with a failure, both sides draw the same days in every
row. (In the last row that is the three days after a failure and none after `[]`: for the length of
the wait the option's path showed a rule the new answer then takes away, as both sides do with
progressive rendering on.) One difference after the answer is older than this step and already in
the plan: navigation resets an occurrence the API moved, and an option keeps it. In the 11:00 row
7.2.0 ends with June 10, 11 and 12 at 09:00 and the prototype with those and the one at 11:00; in
the 09:00 row the prototype has two at 09:00 on June 10, the moved one and that day's own; and
May 31 ends at 01:00 again on 7.2.0 and still at 23:30 on the prototype.

Against navigation on the branch, the same eleven are the same or more. They can't be fewer: the
store before a wait is the event store as it last settled, and the catch-up only ever adds to what
navigation would have there. Against 7.2.0 there is one place where the branch draws fewer while a
request is out, by `gotoDate` and by an option alike. It is older than this plan and not changed by
it: the release keeps a start or two from outside the dates it expanded for, so on a first move one
day back it draws May 31, June 1 and 2 where the branch draws June 1 and 2 ("Seen, and left alone",
the last item).

Parity with navigation was tried twice, and neither is proposed.

- **A limit on the store the view keeps drawing.** As a wait starts, that store loses the recurring
  occurrences that don't touch the dates the view last settled on. 70 B / 116 B. It made the last
  three rows draw nothing, as navigation does, and was in the last revision of this plan. The
  second check showed what else it hides: June 1 in the first row, June 4 in the second, all three
  days in the third and fourth, and the moved occurrences in the next three. And the eighth row
  still drew the three days. A view must not fail to show a correct occurrence the release shows.
  Rejected.
- **Re-expanding that store with the release's bounds** when a wait starts, keeping edits. The
  second check's probe, not built here. 147 B / 232 B. By the check's account it matched its
  sequences in both modes. It calls the recurrence plugins again for a store that is only being
  held, it gave the view a new store object in 13 of 100 navigation runs where today's is the same
  object, and it was shown for the rules probed, not for any recurrence plugin.

So: 0 B, the table above pinned by step 0's tests, as decided in D25.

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

Run again with the third review's changes in: the 500 are the last prototype's in every column, run
for run, with and without step 8, and the 400 give the same row.

And once more on the source as it is after the merge of main, with the prototype's bundle rebuilt on
it. Both tables above are that run's. The rebuilt prototype is identical to the earlier build in all
500, and step 8's requests differ from the branch's as section 8 says.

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
- **[D17](decisions/5-phases-1-to-4.html#D17), decided 2026-12-29.** Build Phase 4 before
  Phase 2. Steps 7 and 9 here provide the request tracking and option-driven refresh that
  Phase 2 step 8 needs when valid dates return.
- **Specs.** Through empty and back, by option, by reset and by props, with a zone change in between;
  an answer to an earlier request arriving in the same queue as the option that empties the view,
  later while it is empty, and after the return, for events and for resources; a refetch and a new
  source while empty; a source that doesn't need dates through all of it. Phase 2 step 8 owns these tests,
  once the empty view exists.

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
  view draws from while sources load: the one from before the wait, with everything in it.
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
  subscribers that are never told. 113 B smaller (before the merge; not measured again).
- **Dropping the action when a fetch throws** (the third draft), also only for navigation, as the
  third review had it. Loses an added source, and locks the calendar out of dates a source throws
  for. Section 4.
- **A fetch that throws reported like a rejected promise:** to `eventSourceFailure`, and not thrown.
  One line and about 20 B less (before the merge; not measured again), since nothing has to carry
  the error to the drain. But today the
  error reaches the caller, a `resources` function has no failure callback to receive it, and an
  app's own bug would end as a console warning.
- **The handler remembering what it queued,** in place of the store superseding it. It has to know
  whether its last actions ran, which only the queue knows; and it would be written twice, once for
  each handler.
- **Change handlers run once the queue is empty,** like the catch-up. That also makes two queued
  changes one. But a handler that throws could then no longer reject its option, and every plugin's
  handlers would run at a different moment.
- **Making an option's move draw exactly what navigation draws while a request is out.** Two forms:
  a limit on the store the view keeps drawing, which hides occurrences the release draws, and
  re-expanding that store with the release's bounds, which is 147 B / 232 B and calls the
  recurrence plugins for a store that is only being held. Section 9, "While a request is out".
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
       draws it on, for a move to other dates and for an overlapping one; in React, a prop that moves the dates.
     - `it.fails`, step 9, for what is drawn while a request is out with progressive rendering
       off: the eleven rows of section 9's table, moved by `visibleRange`. Each asserts the days
       drawn at three points: while the last request is out (the table's right-hand column), after
       it answers `[]`, and after it fails. And the ten that don't switch the mode, with
       progressive rendering on, where the event store's occurrences in view are drawn at every
       point. After each, `getEvents()` still has the occurrences out of view. These pin the option's path as it is, the five rows that draw
       earlier than navigation included, so the difference is on record.
     - `it`, must stay: a change inside the fetched dates doesn't fetch with `lazyFetching`;
       `selectable` never does; a moved occurrence keeps its time through an option change, through
       five days to two and back, and loses it on navigation; a rejected `next()` with
       `lazyFetching: false` fetches and calls `eventsSet`; one reset that moves the dates and replaces
       `events` and `resources` calls only the new functions, once each; `dayCount` then `events` set
       from inside a refetch, by the function and by a plugin reducer, asks old then new; a reset
       whose new function calls `refetchEvents()` asks new, kept, new; a `refetchEvents()` from
       inside a refetch followed by a reset makes two requests; five days to two and back, inside
       dates already answered, asks nothing and draws all five. Each with the function answering at
       once and later. And for what is drawn while a request is out, by `gotoDate`, with
       progressive rendering off and on: the eleven rows of section 9's table as navigation draws
       them on 7.2.0 (the two missing edge days on the branch are D27 regression tests,
       initially failing until the separate fix lands); two moves in one drain, the second one
       waiting, draws the days the view before it had; an occurrence the API moved to a day
       outside the view is drawn on that day while a request for it is out.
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
9. **An option that moves the dates** (B2). Two commits. First, a handler's queued actions are
   superseded (B11), which needs nothing else. Then the catch-up, which needs step 7 and that
   commit. Before the old code is deleted, in the second commit: the five sets, every column that
   should be identical identical, the end checks at zero, and the 400 runs with fetch functions
   that act before they answer. One check is zero only after step 10: the occurrences in view, in
   the set with a def that ignores the dates. Render-hook count scenarios must not go up.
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
higher. Sizes (branch: standard 94,563 B, scheduler 35,626 B, both from before the merge, to be
measured again at step 0): each step within its figure in the summary, and the standard bundle no
larger at the end than before step 0, but for step 8's own bytes if it is in. The scheduler bundle
carries premium's own share (its catch-up case and its `try`). Anything over goes to Adam with the
list in question 6. The comparisons of sections 6 and 9 as stated.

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
- While a request is out and `progressiveEventRendering` is off, an option that moves the view back
  to dates it has shown draws the recurring events on them at once. Navigation to the same dates
  draws them when the answer comes. (Question 5.)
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
- On the shadcn, MUI and theme-fork pages, recommend editing internal class hooks directly in
  the copied files. Explain that `setOption` replaces the supplied class option and setting
  `views` replaces the whole map, including overrides supplied by a copied component.
  Show how callers can style the outer calendar where the wrapper joins `className` and
  `scopeClass`. These wrapper merges do not change imperative setter behavior.
- Already queued in Phase 0 for `toolbar/CalendarController.md` and `toolbar/buttons.md` — `getButtonState()` reflects `buttons`.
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
  its `events` function threw now sees it move. On 7.2.0 that calendar was frozen, so nothing can
  rely on it.
- **What is drawn while a request is out can differ between an option's move and navigation.** In
  five of the eleven sequences of section 9 the option's path draws recurring events earlier. It
  is known, never fewer than navigation draws on the branch, pinned by step 0, and Adam's call
  (question 5). The store the view draws from is not touched by this plan at all, which is where
  the first draft went wrong and where the limit that was taken out went wrong again.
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

The third review was the last full one. Two narrow checks followed.

The first looked at the two places that departed from the third review:

1. **A fetch that throws during navigation isn't rolled back** (section 4). The departure holds.
   With the rollback the calendar stays on June; without, it reaches September, keeps the sources
   that can be asked again, ends `loading` and throws once. Both limits named in section 4
   reproduced. Nothing changed.
2. **A rule from an earlier answer is still expanded onto the new dates** (section 9). The first
   move matches navigation, as the plan said. A return to dates seen before didn't.

The second looked at the limit written for that return, and found it hides occurrences the release
draws. The limit is out. The plan is back to the design the third review and the first check
examined, with the difference they found named, tested and put to Adam.

What nobody but the author has looked at:

- section 9's table of what is drawn while a request is out, and the claim under it that the
  option's path never draws fewer than navigation does on the branch. Every row was run. The claim
  rests on the catch-up only adding to the store;
- the run of every release claim on 7.2.0, and the sizes, all measured again on the merged source;
- the account of what 7.2.0's theme forks pass (section 1);
- the browser. Like the rest, all of it was measured on the store's values in Node. Step 0's tests
  draw.

## Questions for Adam

1. **`views` keeps joining in v7?** Recommended: yes. A view's value adds to the root value for class,
   content and lifecycle options, because copied theme components depend on it. Replacing there would
   be a v8 change.
2. **[D23](decisions/5-phases-1-to-4.html#D23), decided 2026-12-29 — A.** Apply replacement
   to options supplied by copied components. Owners customize internal styling in their fork.
   Keep existing wrapper merges for outer `className` and `scopeClass` without extending them
   to every class hook. Preserve plugin defaults and the separate root-to-view joining rule.
   Document the behavior in the theme guides.
3. **[D24](decisions/5-phases-1-to-4.html#D24), decided 2026-12-29 — A.** Keep Phase 4’s
   existing behavior on `timeZone` changes. [Create a future planning ticket](refactor-phasing.md#end-of-plan-ticket-checklist)
   for automatic refetching of resource sources that take a date range.
4. **After a failed fetch, should moving to dates inside those that failed ask again?** Today
   navigation doesn't (B10); only `refetchEvents()` does. Recommended: yes, for navigation and options
   alike, a `gotoDate` to the date in view included (step 8, 12 B). If no, step 8 is dropped and an
   option's move doesn't ask either.
5. **With progressive rendering off, may an option that moves the dates draw a recurring event's
   occurrences on the new dates before the fetch answers, where navigation draws nothing, or
   fewer?** It happens when the view goes back to dates it has shown. The sequences, shortest
   first, each ending with a request out (section 9 has the table):
   - a daily RRULE; June 1, June 4, June 1, June 4: June 4, 5 and 6 are drawn, where navigation on
     7.2.0 draws June 4;
   - a recurring event given as data beside a function source; July, August, back to July: July 1,
     2 and 3, where navigation draws nothing until the answer;
   - `refetchEvents()`, then a move to dates seen before while that request is out: the same;
   - July; August with progressive rendering on, turned off while August loads; back to July: the
     same;
   - a daily event from a function source's own answer; July's request fails, August's fails, back
     to July: the same. An empty answer then takes the three days away again.

   They are the days the view showed the last time it was on those dates, and the days both paths
   draw with progressive rendering on. The option's path never draws fewer than navigation does on
   the branch.

   **D25 decided 2026-12-29 — A.** Accept the earlier display. Step 0 pins it at no added runtime cost. The other answer is parity
   with navigation, by a mechanism this plan doesn't have. Two were tried, and neither is
   proposed:
   - a limit on the store the view keeps drawing, to the dates it last settled on. 70 B (116 B with
     the resource plugin). It hides occurrences the release draws: after one day forward and one
     day back, a day is missing. Rejected;
   - re-expanding that store with the release's bounds when a wait starts (the second check's
     probe). 147 B (232 B). It calls the recurrence plugins again, it gave the view a new store
     object in 13 of 100 navigation runs, and it was shown for the rules probed, not for any
     recurrence plugin.

   One more choice sits beside it, unchanged: after a fetch that failed, a recurring event from the
   source's earlier answer shows on the new dates, by navigation today and by an option's first
   move alike. The plan keeps one rule for both. Limiting the option's path alone is 116 B (102 B)
   more, changes that first move, and doesn't cover an event given as data. Limiting both changes
   what navigation draws while it loads, and is its own ticket.
6. **D26 decided 2026-12-29 — A.** Keep all six recovery fixes from the third review.
   They cost 146 B standard and 153 B with resources. Including the agreed retry fix and
   savings elsewhere, Phase 4 projects to +4 B standard and −12 B with resources.
   Test each failure path, including queued replies across rollback and throwing resource sources.

The reviews' own answers to 1 to 4: yes, accept, separately, yes.

## What the first review changed

The first review's verdict was "not ready". Each finding was checked in Node before it was accepted.
Where the second review moved an answer further, it says so. In these three sections "the release"
is 7.1.5, which is what the reviews ran. Each of those results was run again on 7.2.0 and is the
same. The sizes are the ones measured again on the merged source.

1. **The view drew from a different store during ordinary navigation. Accepted.** The first draft's
   prototype differed in the shown store in 37 of 60 navigation runs, and the comparison had logged
   only the event store. The shown store's rule is no longer touched, and the comparison logs both
   stores, the callbacks and every request. (A limit that added to that rule was written after the
   first narrow check and taken out after the second.)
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
   draft added that the release doesn't throw. That was wrong; see the second review, 8.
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

1. **A failed update consumes the change it should retry. Accepted.** Reproduced on the release too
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
     B10): the same gap exists for navigation on the release, and a retry on one and not the other is
     harder to explain and needs a field. It changes navigation's requests after a failure, so it is
     its own step and Adam's question 4. Without it the gap stays for `lazyFetching` on, and is named.
8. **Baseline and step gates. Accepted.** B9 throws on the release whenever there is a button to merge; the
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
`events` function that throws once freezes a release calendar (the commonest way into B7), and a second
reset made from inside a fetch function can leave a dropped source asked once, today and after
(listed, not fixed).

## What the third review changed

Verdict "ready with the changes listed": the design stands, the second review's findings 1, 4, 6, 7
and 8 are settled, and 2, 3 and 5 in part. Six blockers. Each was reproduced in Node on the last
prototype, and on the branch and the release where that says something, then run on the new one. "Applied
as stated" means the review's change, with nothing left out.

1. **A discarded answer still counts as coverage. Applied as stated.** Reproduced in all four cases
   (`lazyFetching` on and off, success and failure): fetching, no request out, `loading` on for
   good. The set-aside clears the range too, the source stays fetching until it is asked or removed,
   and the four cases are in step 0. All four now ask again and end `loading`. 1 B. Section 9.
2. **A settled rule is projected onto unfetched dates. Not applied: kept as navigation has it, and
   put to Adam.** Reproduced: June's daily event on July 1 to 3 after July's request fails. Then the
   same by `gotoDate` on the release: the same three days, and already while the request is out
   with progressive rendering on. So the option's first move does what navigation does today. The
   review's limit (the dates of the last accepted answer kept with the source; new occurrences only
   inside them) was prototyped: it works for the option's path, leaves navigation as it is, and is
   116 B / 102 B more, before the time-zone block.
   Two rules for one situation, at that size, is Adam's choice and not this plan's: question 5. The
   tests the review listed are in step 0, pinning today's rule for both paths. Section 9, "A rule
   from an earlier answer".
3. **Two replacements can leave a discarded function live. Applied as stated,** in the store: when a
   change handler is called again, what its last call queued and hasn't run is taken out of the
   queue, so the call compares the latest options with the sources there are. Explicit API calls
   aren't a handler's and stay. Reproduced first, on the release too, without any of this plan: B is
   called once and stays, with `events: []`. Three more shapes of it, one with resources, are B11.
   On the prototype B is never added, never called, and not asked by a later move; `events` to B, C,
   B leaves one B. 36 B / 38 B. What remains is the older case in "Seen, and left alone" (props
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
   - Beyond what was asked: the same `try` for a `resources` function (35 B, premium only), since
     the same two failures exist there.
   - Not closed, and named in section 4: a success callback that throws on an answer that comes
     later (14 B measured, not taken), and a resources answer whose reduction throws.
   Step 4 doesn't promise a transactional store, and still says so. Its two rules and the sizes of
   their parts are in section 4.
5. **A rejected zone change still changes event times. Applied as stated.** Reproduced: 09:00Z and
   13:00Z, before and after the retry. `calendarApi._eventTimeZone` is saved before each reduction
   and put back when it throws: both 09:00Z before the retry, both 13:00Z after. On the branch only;
   `eventTimeZone` isn't in 7.2.0 either. 16 B / 2 B.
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

Sizes: the third review's changes are 146 B on the standard bundle and 153 B with the resource
plugin. The 500 random runs are unchanged by them in every column, and the 400 give the same result.

## What the two narrow checks changed

**The first** ([data-lifecycle-plan-check-4.md](data-lifecycle-plan-check-4.md)) looked at the two
places where the plan departed from the third review, and at nothing else.

1. **A fetch that throws during navigation isn't rolled back. Holds. Nothing changed.** The check
   ran both: with the rollback navigation is stuck on June; without it the calendar reaches
   September, keeps the sources that can be asked again, ends `loading` and throws once. Both limits
   that section 4 names reproduced.
2. **"The option's path matches navigation" for a rule from an earlier answer. Holds for the first
   move, not for a return.** July fails, August fails, back on July with the request out: the
   release by `gotoDate` draws nothing with progressive rendering off, and the prototype by
   `visibleRange` drew July 1, 2 and 3. With it on, both draw the three. After the failure both
   draw the three, after an empty answer neither draws any. The cause is as the check says: the
   catch-up keeps every occurrence in the event store, and the store the view draws from during a
   wait is the one from before it. Three more ways into it were found then: the way back made by
   `gotoDate` after two moves by an option; no failure at all, with a recurring event given as data
   beside a source that is loading; and a refetch, then a move by an option while its request is
   out.

   The plan was revised with a limit for it: as a wait starts, the store the view keeps drawing
   lost the recurring occurrences that don't touch the dates the view last settled on. 70 B /
   116 B.

**The second** ([data-lifecycle-plan-check-5.md](data-lifecycle-plan-check-5.md)) looked at that
limit, and it doesn't hold.

1. **It hides occurrences the release draws.** One day forward and one day back, and June 1 is
   missing where the release draws all three days; the same with an all-day event, one that ends at
   midnight and an RRULE. An event added in the same drain as the move, or before the view has ever
   settled, isn't drawn at all. An occurrence the API moved is hidden. Each reproduced here on
   7.2.0 and on the limit's prototype.
2. **And it doesn't remove the difference it was for:** with progressive rendering turned off while
   a request is out, the return still drew early.
3. **Taken out, as the check says.** Section 9's "While a request is out", step 9's third commit,
   its tests in step 0, its row in the size table, its risk and its line in "What stays" are gone.
   Step 9 is two commits again. `events/recurring-event.ts` is no longer touched.
4. **What replaces it is a record, not a mechanism.** Every sequence of both checks was run again
   without the limit, against `gotoDate` on 7.2.0: six draw the same while the request is out, five
   draw more, none fewer (section 9). Step 0 pins all eleven at three points. Question 5 is now one
   question, with the two things tried for parity and why neither is proposed: the limit, and the
   check's own probe of re-expanding the held store (147 B / 232 B).
5. **Found by the check and older than this plan:** the release keeps a recurring event's starts
   from just outside the dates it expanded for, and the branch doesn't, so the branch's navigation
   already draws a day fewer than 7.2.0 in two of those sequences and on a first move back.
   Reproduced, and listed under "Seen, and left alone" for its own ticket.

## What the move to 7.2.0 changed

Main's 7.2.0 was merged into the branch, and the plan was measured against 7.1.5. So everything
that says what the release does was run again on the published 7.2.0 packages, in Node.

- **Every release result is the same.** B1, B2 (every row; three had not been run on a release
  before), B3 (not run on a release before), B4, B5's `getButtonState()` column, B7 and its second
  half, B8, B9 with all four rows, B10, B11 (five rows, where four had been run), the "Today"
  column of section 1's table, the release rows of sections 4, 8 and 9, and both checks'
  sequences. No bug leaves the list.
- **Two of 7.2.0's fixes are nearby, and are described under "Bugs found":** options removed by new
  props, which the branch already handled, and an equal `locales` array, which moves no dates.
- **Two differences between the branch and 7.2.0 came out of the run,** both older than this plan.
  What `setOption(name, undefined)` leaves for a scalar is under "Seen, and left alone". The date
  env after `setOption('locales', …)` with an equal array was fixed on the branch (`5a584afc7`).
- **Copied themes (section 1).** The plan described one shape, `mergeViewOptionsMap(theme.views,
  userViews)`. The components the fork CLI writes as of 7.2.0 don't use it: they join `className`
  and `scopeClass` and replace the rest per option. Both shapes are now shown. The argument for
  keeping `views` joining is unchanged, because it rests on a theme setting one class option at the
  root and in a view, and those counts are the same.
- **Not run again, with the reason.** B6's five cycles: the adaptive plugin's file didn't change
  between 7.1.5 and 7.2.0 or in the merge. The branch and prototype columns of the tables in
  sections 1 to 6, 10 and 11, and the reviews' sequences in sections 4 and 9: the merge and the fix
  after it changed thirteen source files (the resource timeline's column files,
  `calendar/Calendar.tsx`, a comment in `options/options.ts`, `vdom.ts`), and none of them is on the
  path of a probe, which call the store and the API object directly. `Calendar.tsx` now takes `id`
  out of the props before `store.update()`; the render still makes that one call. The 500 and the
  400 random runs and both checks' sequences were run again all the same, on the merged source.
- **Sizes.** Every row of the summary's table and of section 4's, the hook table, the failed fetch,
  superseding, the coverage alternative and the loading-stage variant were measured again with one
  recipe on the merged source. The plan ends 8 B and 32 B smaller than the source, as it did before
  the limit. Six figures for dropped variants could not be measured again and say so where they
  stand; the real bundles' sizes wait for step 0.
