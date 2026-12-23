# Editing events: `setProp` through parsing, validation by scope, and one calendar identity (2026-12-23)

Status: proposal, revised after its second review. Not built. "Today" means 7.1.5.

Scope: phase 3 of [refactor-phasing.md](refactor-phasing.md), which is items 4, 3 and 7 of the second
architecture pass:

1. **Event fields:** how a field of an event's input is stored, for parsing and for `setProp`.
2. **Validation:** whether a selection, a drag, a resize or a drop from outside is allowed.
3. **Drag and resize:** `EventDragging.ts` and the three interactions beside it.

Out of scope, held for FullGrid: turning a pixel into a row or slot, autoscroll, scrollers. The pointer
and hit-target code (`PointerDragging`, `HitDragging`, `useHitTarget`, `HitTargetRegistry`) was redone
in [hit-system-plan.md](hit-system-plan.md) and [phase-6-hit-target.md](phase-6-hit-target.md) and
isn't touched.

Paths are under `standard/packages/preact/src/` unless they start with `premium/`, which stands for
`premium/packages/preact-scheduler/src/`.

## Summary

Reading this code and running it in Node found six bugs. Two were in the second pass's list. Four
are new. All six are in 7.1.5's code as well.

| | Bug | Where it comes from |
|---|---|---|
| B1 | `event.setProp('constraint' \| 'allow' \| 'class', …)` changes nothing | `setProp` has its own copy of how fields are stored |
| B2 | A field given as `undefined` or `null` isn't treated as missing: `title: undefined` is the title "undefined", `groupId: undefined` puts events in one group, `editable: undefined` locks the event | the refiners run on missing values |
| B3 | `event.moveDates()`, `setStart()` and four more do nothing to an event with `editable: false` | applying a change also checks permission, and the API fakes its way past only part of it |
| B4 | With the scheduler, an event in a resource that isn't loaded is never validated: `eventAllow`, `eventConstraint` and `eventOverlap` are skipped for it | validation loops over the loaded resources, not over the change |
| B5 | An option change during a drag turns the drop into a move "between calendars": `eventLeave` and `eventReceive` fire, `eventDrop` doesn't | a calendar is recognized by its context object, which is rebuilt when options change |
| B6 | With the scheduler, a resource called `constructor` or `toString` breaks every drag and selection as soon as it's loaded, and an event that names one throws in the timeline too | resources and events are split into plain objects |

**One more, which is the branch's and not 7.1.5's.** The second review found that the branch already
asks `eventOverlap` and `selectOverlap` about other events in a different order than 7.1.5, before
any step here. A function that keeps state can then decide differently. It comes from the stable
occurrence ids of an earlier phase. It's written up as R1 below, with what 7.1.5's order is, what
keeping it would take, and a recommendation. It's question 1.

**The first proposal was too big, and the first review showed it.** It had a field table that parsing
and `setProp` would both read, a scope list for validation, and a rewrite of the drag classes. Compared
strictly, the field table changed what ordinary events store, the scope list changed the order
callbacks are called in, and nobody could show the drag rewrite would be smaller. The plan keeps each
fix and drops what wasn't needed for it:

1. **`setProp` asks parsing.** A UI field is stored as `createEventUi` stores it, which is the function
   parsing uses. Parsing isn't touched. What `setProp` refuses today it still refuses, first.
   Premium's patch of `EventImpl.prototype.setProp` stays.
2. **Validation checks a change in the scopes it's in.** The scheduler finds the resources the change
   is in, splits the events once, and checks each of those resources in today's order. It no longer
   visits every loaded resource. The made-up view props go. Which resources an event is in is read in
   one file, which the day table's slicing and the timeline's splitter use too, and every map keyed
   by a resource id there has no prototype.
3. **A calendar is recognized by its `CalendarApi`,** in all six places `EventDragging` compares
   calendars. The drag classes are not restructured.

**Size.** By isolated snippets (not builds): `setProp` 61 B more in standard; missing values about
26 B more in standard and 11 B in the scheduler; the API's date methods saved 50 B; validation by
scope with B6's fix saved 42 B in standard and 10 B in the scheduler; the two validation fixes and
the calendar identity are not measured yet, with limits of 80 B and 60 B. Each step has a limit, and
is measured on its own.

## How this was checked

Everything below was run in Node, with Vitest's Node environment, source files imported by path and
`react` aliased to Preact. Premium's source ran against the standard package's built `protected-api`,
as its own unit specs do. The source is as it was at `54876c9e7`. **No browser was used,** so every
result is function level. Step 0 repeats each one in Chromium, on 7.1.5's published bundle and on the
branch.

"Same in 7.1.5" means the code was read at the `v7.1.5` tag and is the same. In review, B1 to B5 were
run again on the source extracted from that tag, and reproduced.

**After the second review, whole calendars were run in Node, on both sides.** 7.1.5's source was
extracted from the tag (`git archive v7.1.5`) and its own modules were run: its data manager, event
parsing, recurrence expansion, validation and resource plugin. The branch's were run the same way,
through `createCalendarStore`. The same options and events went into both, and validation was called
as a drag and a selection call it. R1, B6, findings 4 and 5 of the second review, `setProp` and the
resource rows of B2 were all run this way. Still no DOM and no pointer.

Sizes are min+gzip of a snippet holding only the code that changes, before and after. They show
direction. A build decides.

The scripts were scratch files and aren't in the repo. Each step writes its comparison again as a
unit test.

## The second pass's three claims

| Claim | Result |
|---|---|
| `setProp('constraint' \| 'allow' \| 'class', …)` leaves `constraints`, `allows` and `className` unchanged, while creating an event with them sets them | **Holds.** It's B1. The full field table is there |
| A selection in one of 1,000 resources with no events makes 1,000 store merges and 1,001 validation calls, with a new `ResourceSplitter` each time | **Holds, exactly.** With no events it costs a few ms. With many events in no resource it costs up to a second. See "What validation costs" |
| A calendar is recognized by comparing view context objects, which are rebuilt when options change | **Holds.** It's B5 |

## Bugs found

### B1. `setProp` stores three fields under the wrong name

```js
const event = calendar.getEventById('a') // given { constraint: 'businessHours', allow: fnA, class: 'x' }

event.setProp('constraint', 'otherGroup')
event.setProp('allow', fnB)
event.setProp('class', 'y')

event.constraint // 'businessHours'
event.allow      // fnA
event.className  // 'x'
```

`eventChange` fires each time. The def's `ui` gains three stray keys, `constraint`, `allow` and
`class`, which nothing reads.

Cause: `EventImpl.setProp` (`api/EventImpl.ts:72`) refines the value, throws the result away, and
stores the raw value under the public name. Parsing (`createEventUi`, `events/event-ui.ts:75`) stores
these three under other names.

Every field, parsing against `setProp`:

| Field | Parsing stores | `setProp` stores | Agree |
|---|---|---|---|
| `id` | `publicId` | `publicId` | yes |
| `groupId`, `title`, `url`, `interactive` | the same name | the same name | yes |
| `display`, `startEditable`, `durationEditable`, `overlap`, `color`, `contrastColor` | `ui`, the same name | `ui`, the same name, the value as given | yes, for a valid value. `display: ''` is stored as `null` by parsing and as `''` by `setProp` |
| `editable` | `ui.startEditable`, `ui.durationEditable` | the same | yes |
| `constraint` | `ui.constraints`, a list of one, normalized | `ui.constraint`, raw | **no** |
| `allow` | `ui.allows`, a list of one | `ui.allow` | **no** |
| `class` | `ui.className` | `ui.class` | **no** |
| `className` | `ui.className`. `false`, `0` and an array become `''`, the array with a warning | `ui.className`, as given: `false`, `0` or the array | for a string |
| `start`, `end`, `date`, `allDay` | the dates | refused, with a warning to use a method | by design |
| `extendedProps`, an unknown field | `extendedProps` | refused, with a warning to use `setExtendedProp` | by design |
| `resourceId`, `resourceIds` (premium) | `resourceIds` | refused. The warning says "Use setExtendedProp instead", which wouldn't do it | by design, wrong advice |
| `resourceEditable` (premium) | `resourceEditable` | works, because premium replaces `EventImpl.prototype.setProp` (#5166). Read, not run | yes |
| recurrence (`daysOfWeek`, `startTime`, `rrule`, …) | `recurringDef` | refused, the same warning | decided elsewhere: a feature (#4393, #6488) |

All of this is for an event with an occurrence. An `EventApi` for a recurring series as a whole, which
`getEventById` returns, has none, and `mutate` skips it without a warning (`api/EventImpl.ts:248`). So
`setProp` and the date methods do nothing to it. That's left as it is: it belongs with setting
recurrence.

### B2. A missing value is read as a value

`refineProps` (`options/refine.ts:22`) runs a field's refiner when the key is there, whatever the
value. `String(undefined)` is `'undefined'` and `Boolean(undefined)` is `false`.

Each known field of an event, given as `undefined` and as `null`, against the same event without the
field. Three events were tried: all-day, timed, and weekly.

| Field | Stored | What the app sees |
|---|---|---|
| `id` | `'undefined'` | `event.id` is "undefined", and `getEventById('undefined')` finds it |
| `groupId` | `'undefined'` | every such event is in one group. Dragging one moves the others. Checked: `getRelevantEvents` returns both of two such events |
| `title` | `'undefined'` | the event shows "undefined" |
| `url` | `'undefined'` | the event is a link to "undefined" |
| `allDay` | `false` | a date-only event is timed, and an hour long |
| `editable`, `startEditable`, `durationEditable` | `false` | the event can't be dragged, though the calendar is `editable` |
| `display`, `color`, `contrastColor` | `'undefined'` | the event's own value hides the source's and the calendar's |
| `interactive` | `false` | |
| `resourceId` (premium) | `resourceIds: ['undefined']` | the event is in a resource that doesn't exist |
| `resourceEditable` (premium) | `false` | the event can't change resource |
| `start`, `end`, `date`, `extendedProps`, `constraint`, `overlap`, `allow`, `class`, `className`, `resourceIds`, and the six weekly-recurrence fields | as if left out | fine |
| a field the calendar doesn't know | an extended prop with that value | fine, and kept |

`null` gives the same, with "null" for "undefined".

This is what `{ id: row.id, groupId: row.series, editable: row.locked ? false : undefined }` runs into.

The other objects an app passes go through the same function:

| Object | Given | Result |
|---|---|---|
| Event source | `{ events: [], url: undefined }` | **a JSON feed** that fetches "undefined". The array is ignored |
| Event source | `{ url: '/feed', method: undefined }` | the request method is "UNDEFINED" |
| Event source | `{ url: '/feed', format: undefined }` | no source at all |
| Event source | `id`, `defaultAllDay`, `editable`, `color`, `display` as `undefined` | id "undefined", `defaultAllDay: false`, not editable, color and display "undefined" |
| Resource | two resources with `id: undefined` | both get the id "undefined", so one replaces the other. 7.1.5 keeps the first and the branch the last |
| Resource | `title: undefined`, `eventColor: undefined` | title "undefined", colour "undefined" |
| Resource | `parentId: undefined` | 7.1.5: the parent "undefined". The branch already reads it as no parent (`premium/resource/resource-entries.ts:51`), so nothing to fix there |
| Resource | `eventOverlap: undefined`, `eventEditable: undefined` | its events can't overlap and can't be edited |
| Dragged-in data | `sourceId: undefined` | the source "undefined" |
| Dragged-in data | `create: undefined` or `null` | **no event is created.** `create` defaults to true only when the key is absent |

The resource rows were run on whole calendars, 7.1.5's and the branch's. `select()`'s input and
resource sources use the same function. They weren't measured. Step 0 does.

**The last row is the one that matters for the fix.** Every other row's fix turns a wrong value into
a missing one. That row's fix would turn "no event" into "an event is added and `eventReceive`
fires". So `create` is kept out of it, unless Adam says otherwise (part 2, question 2).

**What B2 is about:** the result of refining an input. Two things keep the input itself and still
tell `{ url: undefined }` from `{}`, before and after: a source's copy of its input, which decides
whether a new `events` or `resources` value is the same source (`data-sources/source.ts:26`), and
a given timed event's `zonelessInput`, which is the refined input kept for parsing again in another
time zone (`events/event-parse.ts:122`) and so loses its `null` keys with the fix. The fix changes
what neither of them does. Step 2's comparison is of refined results, not of these copies.

Fixing it changes what an input means, so it needs Adam's answer (question 2).

### B3. The API can't move an event that isn't editable

An all-day event from `2026-01-05` to `2026-01-07`. One call per cell:

| Call | nothing given | `editable: false` | `startEditable: false` | `durationEditable: false` |
|---|---|---|---|---|
| `moveDates({ days: 1 })` | 01-06 to 01-08 | **no change** | **no change** | 01-06 to 01-08 |
| `moveStart({ days: 1 })` | 01-06 to 01-07 | **no change** | 01-06 to 01-07 | **no change** |
| `moveEnd({ days: 1 })` | 01-05 to 01-08 | **no change** | 01-05 to 01-08 | **no change** |
| `setStart('2026-01-04')` | 01-04 to 01-07 | **no change** | 01-04 to 01-07 | **no change** |
| `setStart('2026-01-04', { maintainDuration: true })` | 01-04 to 01-06 | **no change** | **no change** | 01-04 to 01-06 |
| `setEnd('2026-01-09')` | 01-05 to 01-09 | **no change** | 01-05 to 01-09 | **no change** |
| `setDates`, both a day later | 01-06 to 01-08 | **no change** | **no change** | 01-06 to 01-08 |
| `setDates`, start a day later, end two | 01-06 to 01-09 | **no change** | 01-06 to 01-09 | **no change** |
| `setEnd(null)` | end cleared | end cleared | end cleared | end cleared |
| `setAllDay(false)` | timed | timed | timed | timed |

`eventChange` fires for every call, moved or not. What's blocked is the deltas: moving both ends
together needs `startEditable`, and moving one end needs `durationEditable`, which is why a plain
`setStart` is stopped by `durationEditable` and not by `startEditable`. `setProp`, `setExtendedProp`,
`setResources`, `setEnd(null)` and `setAllDay` have no delta and always work.

A group is the same, per event: with two events in a group, one of them `editable: false`,
`moveDates` on the other moves it and leaves the locked one behind.

Cause: `applyMutationToEventStore` (`events/event-mutation.ts:56`) applies a change only where the
event's compiled settings allow it. That's right for a drag. For the API, `EventImpl.mutate`
(`api/EventImpl.ts:255`) passes made-up settings, commented "HACK. always allow API to mutate events",
with no source settings ("a source's editable:false mustn't block the API"). The event's own settings
are still compiled on top, and win.

The comments say what was meant. In review it was found in v6.1.22 too, so it's old. Still a behaviour
change, so it's question 3.

### B4. An event in a resource that isn't loaded skips validation

Premium's validation, called with a drag of one event by one day, under a constraint that nothing can
pass (so any drag that's checked is refused):

| The event's `resourceIds` | Resources loaded | Allowed |
|---|---|---|
| `['a']` | a, b | no |
| `[]` | a, b | no |
| `['zz']` | a, b | **yes** |

Cause: `isPropsValidWithResources` (`premium/resource/validation.ts:4`) splits the change by resource,
then loops over the keys of the resource store. A part whose key isn't in the store is never looked at.

Where it shows: a view without resources (dayGrid, timeGrid, list) in a calendar that has the
scheduler plugin, while `resources` is still being fetched, or for events whose resource was never
given. An event in `['a', 'zz']` shows in resource a in a resource view too, and its `zz` part is
skipped there.

### B5. An option change during a drag makes the drop a transfer

`EventDragging` driven in Node, with the pointer and hit classes stubbed and everything else real. An
event is dragged two days later in its own calendar and released. In the second run the calendar's
view context is rebuilt between the last hit change and the release, as it is after any option change:

| | Callbacks, in order | Store actions at the release |
|---|---|---|
| No option change | `eventDragStart`, `eventDragStop`, `eventDrop`, `eventChange` | `SET_EVENT_DRAG` (hiding only), `UNSET_EVENT_DRAG`, `MERGE_EVENTS` |
| Option change while resting | `eventDragStart`, `eventDragStop`, **`eventLeave`, `eventRemove`, `eventAdd`, `drop`, `eventReceive`** | `UNSET_EVENT_DRAG` three times, `REMOVE_EVENTS`, `MERGE_EVENTS` |

The event ends up on the right day both times. But an app that saves in `eventDrop` saves nothing, and
one that creates a record in `eventReceive` creates a second one.

Two more, found in review and run again here:

| After an option change, the pointer… | Today | Without the option change |
|---|---|---|
| leaves the calendar | `UNSET_EVENT_DRAG`: the event shows again in its old place while its mirror is still being dragged | `SET_EVENT_DRAG` that only hides the event |
| moves to one more cell | `UNSET_EVENT_DRAG`, then `SET_EVENT_DRAG` | `SET_EVENT_DRAG` |

Cause: `EventDragging` compares contexts in six places (`EventDragging.ts:173`, `217`, `267`, `372`,
`375`, `405`). One side is kept from the last hit, and the other is read live from the pressed target
and is the newest context. `buildViewContext` is memoized on the view's options object
(`calendar/CalendarInner.tsx:98`), and any changed option gives a new one. The two contexts share
`calendarApi`, `dispatch` and `emitter`.

When it happens: the option has to change after the last time the pointer entered a new cell. A
function option is "changed" whenever it's a new function (`isInputEqual`, `util/object.ts:127`), so
in React a parent that re-renders with an inline callback does it. An `eventAllow` that sets state
does it on every hover. Not confirmed in a browser.

`ExternalElementDragging` compares contexts too (`interactions-external/ExternalElementDragging.ts:190`),
but only to decide between clearing and setting the same store, so nothing goes wrong there.

### B6. A resource id that's a name on `Object.prototype` throws

Run on whole calendars on the branch, with resource a loaded beside the one named. Each cell is the
same for a drag, a selection in a, a selection in the named resource, and
`ResourceSplitter.splitProps`, which the resource timeline renders through:

| The id | Loaded, holds an event | Loaded, holds none | Not loaded, an event names it |
|---|---|---|---|
| `constructor`, `toString` | throws "Cannot set properties of undefined" | **throws** "Cannot read properties of undefined" | throws "Cannot set properties of undefined" |
| `valueOf` | throws the same | throws "Cannot convert undefined or null to object" | throws the same |
| `__proto__` | throws | throws | throws "Cannot set properties of undefined" |
| `a2` | fine | fine | fine |

So a calendar that only loads a resource called `constructor` can't validate anything, with no event
in it.

Cause: `ResourceSplitter` keeps four maps keyed by resource id in plain objects, and each one already
has a `constructor`:

| Map | What goes wrong |
|---|---|
| `splitStores` (`premium/resource/ResourceSplitter.ts:93`) | `splitStores['constructor']` is a function, so the event is stored on it: the first throw |
| `dateSpans` (`:80`) and `splitStates` (`:119`) | the row called `constructor` gets a function as its selection, its drag and its resize: the second throw, and it needs no event |
| `eventUiBuilders` (`:25`, `:39`) | the row's settings are built by `Object`, which gives the calendar's settings back, so the resource's `eventColor` and the rest are lost |

Validation makes a splitter and splits the whole calendar on every call, so every drag and selection
is hit. The day table's slicing already uses `Object.create(null)` for this, with the comment
"resource ids are user data".

**What's fixed here:** the four maps and the split's result, in step 4a. Checked on a copy of the
splitter and on the scopes prototype, on the same calendars: nothing throws for `constructor`,
`toString` or `valueOf`, loaded or not, with or without an event; the row called `constructor` gets
its event, no drag, no selection, and its resource's settings; and an event that names `__proto__`,
not loaded, is fine.

**What isn't: a loaded resource with the id `__proto__`,** and the resource store's own lookups. The
store is a plain object too (`premium/resource/resource-entries.ts:110`). Seen on the same calendars:

- A loaded `__proto__` resource is never stored. It becomes the store's prototype, and the store
  then lists that resource's own field names as resources: `id`, `parentId`, `title`,
  `businessHours`, `ui`, `extendedProps`. `getResources()` throws.
- `getResourceById('constructor')` throws when no such resource is loaded, where it should give
  `null`. So does `event.getResources()` for an event that names one.

That's the resource data and its API, not editing. It's listed under "Smaller things" for the phase
that owns the resource store, and no step here depends on it.

Rare, but a crash.

### R1. The branch asks about other events in another order than 7.1.5

Not a bug of 7.1.5. A difference the branch has from it, before any step here. Found in the second
review, and reproduced with 7.1.5's own modules beside the branch's.

One resource, a. `m` is a single event on Monday, in a. `r` and `b` are on Tuesday: `r` in a, `b` a
background event in no resource. `eventOverlap` and `selectOverlap` log which event they're asked
about, and refuse only if the first one they're ever asked about is `b`. Then `m` is dragged onto
Tuesday, and, in a fresh calendar, Tuesday is selected in a. Both gave the same answer every time:

| | Events, in the order given | 7.1.5 | Branch | Branch, with option B below |
|---|---|---|---|---|
| 1 | `r` weekly in a, `b` weekly in none | `r`, `b`: allowed | **`b`: refused** | `r`, `b`: allowed |
| 2 | `b` weekly in none, `r` weekly in a | `b`: refused | `b`: refused | `b`: refused |
| 3 | `r` single in a, `b` single in none | `r`, `b`: allowed | `r`, `b`: allowed | `r`, `b`: allowed |
| 4 | `r` weekly in a, `b` single in none | `b`: refused | `b`: refused | `b`: refused |
| 5 | `b` single in none, `r` weekly in a | `b`: refused | `b`: refused | `b`: refused |
| 6 | `r` weekly in a. Then `addEvent(b)`, single, in none | `r`, `b`: allowed | **`b`: refused** | **`b`: refused** |
| 7 | as 6, then `next()` and `prev()` | `b`: refused | `b`: refused | `b`: refused |
| 8 | as 1, then `next()` and `prev()` | `r`, `b`: allowed | **`b`: refused** | `r`, `b`: allowed |
| 9 | `r` single in a, `b` weekly in none | `r`, `b`: allowed | `r`, `b`: allowed | `r`, `b`: allowed |
| 10 | nothing in a resource: `r` weekly, `b` single | `b`: refused | `b`: refused | `b`: refused |
| 11 | nothing in a resource: `r` weekly. Then `addEvent(b)`, single | `r`, `b`: allowed | **`b`: refused** | **`b`: refused** |
| 12 | as 11, then `next()` and `prev()` | `b`: refused | `b`: refused | `b`: refused |

**Cause.** Validation asks about the other events in the key order of one object, `instances`. A key
that looks like a whole number comes first, in number order. Any other key follows, in the order it
was added.

- **7.1.5:** every instance id is a counter (`createEventInstance`, `structs/event-instance.ts` at the
  tag). So the order is the order the instances were made: single events as they were given, then
  each recurring event's occurrences, **which are made again, with new ids, on every navigation.**
  Premium merges "the events in no resource, then the resource's" into one object, and the numbers
  sort back into that same order.
- **The branch:** an occurrence's id is its event's id and its start (`events/recurring-event.ts:159`),
  so that it survives a refetch. That isn't a number. So single events come first, then occurrences
  in the order they were added. After premium's merge, that's the occurrences in no resource, then
  the resource's.

Two differences come out of that:

1. **In a resource, an occurrence in no resource is asked about before the resource's own,** whatever
   order the events were given in. Rows 1 and 8. Scheduler only.
2. **A single event added after the recurring ones were expanded is asked about before them.** Rows 6
   and 11. With or without the scheduler. 7.1.5 doesn't keep its own answer here: at the next
   navigation it makes the occurrences again and gives the branch's (rows 7 and 12).

**Who sees it:** only an `eventOverlap` or `selectOverlap` function that keeps something between
calls, or a log of its calls. `eventAllow` and `selectAllow` aren't affected: they're called per
event of the change, not per other event. On 800,000 random cases, the branch's validation run with
its own ids and with 7.1.5's id rule gave the same decision every time, with functions that only log.
The calls differed in 140 to 155 cases per 100,000 from difference 1 alone, and in 704 to 805 when
single events were also added after the expansion.

**What keeping 7.1.5's order would take:**

| | What | Result | Size |
|---|---|---|---|
| A | Nothing. Pin the branch's order | both differences stay | none |
| B | A resource's events in the calendar's own order. Step 4b builds each scope's events in one pass over the calendar's events, in place of the merge | difference 1 gone: 0 different decisions and 0 different traces in 400,000 cases against 7.1.5's id rule. Difference 2 stays | saved 6 B by snippet against the merge. Done alone, as a patch of today's function: about 20 B more |
| C | 7.1.5's order exactly | both gone | not measured. It needs a creation number on every instance, kept across refetches, a new one for every occurrence at every navigation, and a sort of the other events on every validation |

**Recommended: B.** It costs nothing inside step 4b, and it gives the order a rule that can be
written down: **the calendar's own order, which is single events first, then occurrences, each in
the order their events were made.** That's also the order a calendar without the scheduler already
uses on the branch. Difference 2 is not restored: 7.1.5 held that order only until the next
navigation, and C would bring back the per-navigation ids the stable ones replaced.

Whatever is chosen, step 0 pins all twelve rows, and the changelog says what the order is. Question 1.

### Smaller things

- **A change is checked against where a group mate used to be.** Two events in one group, one in
  resource a and one in no resource, moved a day so that the first lands on the second's old day, under
  `eventOverlap: false`: refused. With both in resource a: allowed. Cause: the events being moved are
  taken out of the "others" per resource, and the one without a resource is only taken out of the
  no-resource part. Fixed in step 5.
- **A change is checked against the dragged event itself, if its resources changed during the
  drag.** An event in a is pressed, `eventDragStart` calls `event.setResources(['b'])`, and the event
  is dragged to b at the same time, under `eventOverlap: false`: refused, because the event as
  pressed is only taken out of a's "others", and the calendar's copy is now in b. Found in the second
  review and run on a whole calendar. The same cause as the one above, and fixed with it in step 5.
- **A selection that has no resource isn't blocked by events that have one.** In a view without
  resources, with the scheduler plugin and `selectOverlap: false`: selecting over an event in no
  resource is refused, and over an event in resource a is allowed. Events are the same: one with a
  resource can't be dropped on one without, and the other way round it can. Without the scheduler
  plugin every one of these is refused. Maybe intended. Not changed here, and pinned: question 5.
- **A selection in a resource that isn't loaded isn't validated.** Start selecting in resource zz of
  a resource time grid, remove zz, move on into a: the selection keeps zz, and `selectAllow`,
  `selectConstraint` and `selectOverlap` are skipped. B4 for selections. The gesture was read in
  review, not run. The validation call was run here: no `selectAllow` call, and allowed. Not changed
  in this plan: the span `selectAllow` would get has `resource: null`, which no `selectAllow` gets
  today. Pinned.
- **The resource store's own trouble with ids like `constructor` and `__proto__`:** see B6. Not here.
  It belongs with the resource store.
- **`extendedProps` is frozen after parsing and not after `setExtendedProp`.** After it,
  `Object.isFrozen(event.extendedProps)` is false, so `event.extendedProps.x = 1` edits the stored
  event without `eventChange`. It stays unfrozen through later `setProp` calls and their reverts, and
  is frozen again only when the `setExtendedProp` itself is reverted. The freeze is one level deep
  before and after: an object inside `extendedProps` was never frozen. Fixed in step 1.
- **`toPlainObject()` leaves fields out:** `startEditable`, `durationEditable`, `constraint`,
  `overlap`, `allow`, `interactive`, and premium's `resourceIds` and `resourceEditable`. Its own TODOs
  say so. Not changed: it's public output, and no step needs it.
- **A resource's settings are below its event source's** in resource views, against the docs, and a
  drag compiles the event's settings without the resource's. Both are already pinned as `it.fails`
  (`premium/…/vanilla-scheduler-tests/src/constraints/resources.ts:285`) and wait for a release that
  can change the order. Not here.

## What validation costs

`isPropsValidWithResources`, one call, which is one per hit change (a new cell under the pointer), not
one per pixel:

| Resources | Calls into standard validation | With something to check | Store merges | Splitters made | `memoize` closures made |
|---|---|---|---|---|---|
| 10 | 11 | 1 | 10 | 1 | 16 |
| 1,000 | 1,001 | 1 | 1,000 | 1 | 1,006 |
| 10,000 | 10,001 | 1 | 10,000 | 1 | 10,006 |

Time per call, against the prototype of part 4. Node, mean of 20 or 30 calls. The machine was busy
and two runs differed by up to two times, so each cell is the range of the two, and only its size
means anything:

| Resources | Events, and how many of them are in no resource | Drag, today | Drag, prototype | Select, today | Select, prototype |
|---|---|---|---|---|---|
| 1,000 | 0 | 1.4 to 4.2 ms | 0.4 ms | 2.3 to 9 ms | 0.4 to 1.5 ms |
| 1,000 | 5,000, none | 7.4 to 9.8 ms | 2.7 to 4.6 ms | 6.5 to 14.1 ms | 2.2 to 3.2 ms |
| 10,000 | 5,000, none | 41 to 73 ms | 7.3 to 12.9 ms | 43 to 61 ms | 12.3 to 16.3 ms |
| 100 | 5,000, none | 9.7 to 14.9 ms | 2.7 to 7.5 ms | 5.3 to 15.6 ms | 2.1 to 3.3 ms |
| 1,000 | 5,000, none. The dragged event is in every resource | 15 to 21 ms | 9 to 53 ms | | |
| 1,000 | 5,000, 100 of them | 50 ms | 12 ms | 76 ms | 4 ms |
| 1,000 | 5,000, 1,000 of them | **694 to 1,484 ms** | 4.8 to 7.1 ms | **491 to 869 ms** | 3.3 to 6.3 ms |
| 1,000 | 5,000, 1,000 of them. The dragged event is in every resource | 1,967 ms | 2,263 ms | | |

So it's wasteful everywhere, and slow in one case that the first round didn't try: many resources
and many events in no resource. Today every loaded resource gets a merged copy of all the unassigned
events, on every hit change, whether or not the change is in that resource. With 1,000 resources,
100 unassigned events cost 50 ms or more per hit change, and 1,000 cost about a second. The
prototype merges nothing, and only looks at the resources the change is in.

The last row is the same either way: an event in 1,000 resources is checked against 1,000 unassigned
events in each. That's the work, not the waste.

The fifth row is there because the first proposal got it badly wrong. It filtered the calendar's
events once per scope, and took 1,794 ms there.

## What's there

```
An event's fields
  refineEventDef            EVENT_UI_REFINERS + EVENT_REFINERS + the plugins' eventRefiners      events/event-parse.ts
  parseEventDef             title, groupId, publicId, url, interactive
    createEventUi           the UI fields. Also used for sources, resources, the calendar, the selection   events/event-ui.ts
    eventDefMemberAdders    premium: resourceIds, resourceEditable
  EventImpl.setProp         its own copy, in four branches                                       api/EventImpl.ts
    premium                 replaces EventImpl.prototype.setProp, for resourceEditable           premium/resource/api/EventApi.ts
  EventImpl getters, toPlainObject     stored name back to public name, twice more

A change
  EventMutation             deltas, standardProps (stored names), extendedProps                  events/event-mutation.ts
  applyMutationToEventStore applies it to an event and its group, where each one's settings allow
  EventImpl.mutate          with made-up settings, then changeEvents, then 'eventChange'

Validation
  isInteractionValid(interaction, dateProfile, context)       drag, resize, drop from outside    validation/validation.ts
  isDateSelectionValid(selection, dateProfile, context)       select
    isNewPropsValid         builds a view's props around the change. A resize goes in as `eventDrag`
      pluginHooks.isPropsValid || isPropsValid
        premium             new ResourceSplitter().splitProps(…), then per resource key:         premium/resource/validation.ts
                            merge in the events without a resource, isPropsValid(props, context, { resourceId }, filterConfig)
        isPropsValid        constraint, overlap, allow, for each event of the change

Interactions                                                                                     interaction-plugin/
  PointerDragging > FeaturefulElementDragging > HitDragging   pointer, mirror, hits. Stays
  EventDragging (480 lines), EventResizing (246), DateSelecting (162)                            interactions/
  ExternalElementDragging (279)                                                                  interactions-external/
```

What makes it hard to work with:

1. **How a field is stored is written five times:** parsing, `setProp`, the getters, `toPlainObject`,
   and premium's patch. Two of them disagree (B1).
2. **Applying a change and permitting it are one function.** `applyMutationToEventStore` needs
   settings to apply anything, so the API invents some (B3), and a drag compiles them from the
   calendar's layers without the resource's (the pinned bug above).
3. **Validation's input is a view's props.** `isNewPropsValid` fills seven fields to pass one, with
   `dateSelection: ''` and `eventSelection: ''` as fillers. A resize is passed as `eventDrag`, and the
   code says "HACK" twice.
4. **Premium's validation is driven by the resource store, not by the change** (B4, and the cost
   above). It reuses a class written for rendering a view, and makes a new one per call, so nothing it
   memoizes is ever reused.
5. **The order callbacks are called in comes from object key order,** twice. Resources are visited in
   the key order of `{ '': {}, ...resourceStore }`, so ids that look like whole numbers go first, in
   number order, then the events with no resource, then the other ids. And inside one resource the
   other events are the unassigned ones, then the resource's, merged into one object, with the same
   rule for their ids. An `eventAllow` or `eventOverlap` that keeps state can depend on both. Nothing
   in the code says so, and the second of the two already changed on the branch without anyone
   meaning it to (R1).
6. **Which resources an event is in is read in seven files,** with two copies of "split a store by
   resource" (`ResourceSplitter.ts:91`, `resource-day-table/slicing.ts:293`), one of which throws on
   some ids, as do three more maps beside it (B6).
7. **`EventDragging`'s state is seven fields that are null at different times.** `validMutation` can
   be null while `mutatedRelevantEvents` isn't (the event is back where it began). `receivingContext`
   is null both for "over nothing" and for "over a calendar that won't take it". Nothing says which
   combinations are possible.
8. **A calendar is recognized by an object that's replaced** (B5).
9. **The decisions are inside pointer handlers.** The suites cover them from outside (61 drag specs,
   20 resize, 20 select in standard; 39, 15 and 8 in premium), in a browser. The handlers can be
   driven in Node with the pointer classes stubbed, which is how B5 was found, but no committed test
   does it.

This code is old and settled. The date handling in it (`moveDate`, `joinMovedDates`,
`computeHitDelta`, the all-day and time-zone rules in `computeEventMutation`) was reworked in the date
model and has its own specs. **None of that arithmetic changes here.**

## Settled elsewhere

Not reopened. Listed so the plan doesn't contradict them.

- **One live `EventApi` object per event** ([data-model-plan.md](data-model-plan.md), step 5). A method
  on an event that's gone warns and does nothing. `changeEvents` and `buildRemovalRevert` keep their
  shapes.
- **Unsaved edits are undone when `events` changes,** as in 7.1.5.
- **An event dropped after its events were refetched during the drag** keeps its place if it has an
  `id` (`rebaseInteractionEvents`). Without ids, no code change (#6218,
  [date-and-data-fixes.md](date-and-data-fixes.md)).
- **Setting recurrence with `setProp`** is a feature for later (#4393, #6488).
- **Hits:** targets are geometry, drag state comes from the calendar, a hit's identity includes its
  target, selecting and resizing query the calendar's own targets, the resource views' rule for
  joining two hits is `useHitComboRule`, and what a calendar that isn't `droppable` does with an
  element from outside ([hit-system-plan.md](hit-system-plan.md)).
- **Event settings come in layers** (`EventUiBases`: calendar, section, source, a plugin's, the
  event's), ported from main in `ba62909e3`.
- **`protected-api` may break** ([refactor-roadmap.md](refactor-roadmap.md)).

## The proposed shape

**The rule for all of it:** today's stored values, today's getters and today's callbacks, in today's
order with today's arguments, everywhere except the changes each part lists. Each comparison is
strict: `undefined` is not `null`, a key that's there is not a key that's absent, and callbacks are
compared as one interleaved trace of calls with their arguments, up to the point validation stops.

### 1. `setProp` stores what parsing stores

Parsing isn't touched. `setProp` asks `createEventUi` what a UI field stores, and copies the members
that field decides. **Its branches stay in today's order,** so what's refused today is refused first.

```ts
// api/EventImpl.ts

// the members of an event's UI that a field decides, where that isn't the member of its own name
const EVENT_UI_MEMBERS: { [name: string]: (keyof EventUi)[] } = {
  editable: ['startEditable', 'durationEditable'],
  constraint: ['constraints'],
  allow: ['allows'],
  class: ['className'],
}

setProp(name: string, val: any): void {
  // first, as today. `in` finds the names every object has in all three tables, so this
  // is also what refuses `constructor`, `toString` and `__proto__`
  if (name in EVENT_DATE_REFINERS) {
    warn(`Cannot set date-related event property \`${name}\`. Use a method instead.`)
  } else if (name in EVENT_NON_DATE_REFINERS) {
    this.mutate({
      standardProps: { [name === 'id' ? 'publicId' : name]: EVENT_NON_DATE_REFINERS[name](val) },
    })
  } else if (name in EVENT_UI_REFINERS) {
    // what an event given only this field has. Null or undefined: what one never given it has
    let source = createEventUi(val == null ? {} : { [name]: EVENT_UI_REFINERS[name](val, name) }, this._context)
    let ui: Partial<EventUi> = {}

    for (let member of EVENT_UI_MEMBERS[name] || [name]) {
      ui[member] = source[member]
    }

    this.mutate({ standardProps: { ui } })
  } else {
    warn(`Cannot set event property \`${name}\`. Use setExtendedProp instead.`)
  }
}
```

`applyMutationToEventDef` already lays `standardProps.ui` over the def's `ui`. It gains one call:
the `extendedProps` object it makes for `setExtendedProp` is frozen, as parsing's is.

**What's refused stays refused.** `setProp` with `constructor`, `toString`, `__proto__`,
`hasOwnProperty` or `valueOf`, on whole calendars, today and with this code: one warning ("Cannot set
date-related event property…"), no `eventChange`, nothing stored, no throw. The round before had the
date check last, and then `constructor` and `toString` fired a change and `__proto__` threw. The five
names are in step 1's test, with the date fields, `extendedProps`, an unknown field, `daysOfWeek` and
premium's `resourceId` and `resourceIds`.

**What changes.** 31 field names and 12 values each (`'x'`, `''`, `'false'`, `0`, `1`, `true`,
`false`, `null`, `undefined`, an array, an object, a function), on whole calendars with the scheduler
plugin, today's `setProp` against this one. Compared strictly: the warnings' text, whether it throws,
the `eventChange` count, every getter, and the stored def. 272 of the 372 calls are the same. The
other 100 are all in this table:

| Call | Today | After |
|---|---|---|
| `setProp('constraint', value)` | nothing | stored as parsing stores it (B1): a string or number as a group id, an object or an array of objects as events. An array of anything else throws, as creating an event with it does |
| `setProp('allow', value)` | nothing | stored as given (B1). A falsy value clears it |
| `setProp('class', value)` | nothing | a string is stored (B1). Anything else gives `''`, with a warning if it's truthy |
| `setProp('className', value)`, not a string: `false`, `0`, `true`, `1`, an array, an object, a function | `event.className` is that value | `''`, with a warning if it's truthy, as parsing |
| `setProp('editable' \| 'startEditable' \| 'durationEditable', value)`, not a boolean | the getters give the value back: `'false'`, `''`, `0`, `1`, an array | a boolean, as parsing: `'false'` and `1` give `true`, `''` and `0` give `false`. What the event may do is the same, since today's value was read as truthy or not |
| `setProp('display', value)`, not a string | stored as given. `0` and `false` read back "auto" | a string, as parsing: "0", "false", "1", "true" |
| `setProp('display', '')` | stored `''`, which hides the source's and the calendar's `eventDisplay` | stored `null`, which doesn't, as parsing. `event.display` is "auto" both ways |
| `setProp('color' \| 'contrastColor', value)`, not a string | the getter gives the value back: `0`, `false`, `true`, an array | a string, as parsing: "0", "false", "true", "a" |
| `null` or `undefined`, for any UI field | see the next table | cleared |
| `event.extendedProps.x = 1` after `setExtendedProp` | edits the stored event | does nothing, or throws in strict mode, as before any change. One level deep, as after parsing |
| Everything else: every valid value of every field, `id`, `groupId`, `title`, `url` and `interactive` with any value, and everything refused | | the same |

For every value that isn't `null` or `undefined`, the def after `setProp(name, value)` equals, in the
members the field decides, the def of an event created with that value. By construction: it's the
same function.

**`null` and `undefined`, per field,** read back after the call:

| Field | Today | After step 1 | After step 2 as well |
|---|---|---|---|
| `id`, `groupId`, `title`, `url` | the text "null" or "undefined" | the same | `''` |
| `interactive` | stored `false` | the same | stored `undefined`, as never given, so `eventInteractive` decides. It has no getter |
| `display` | "auto". Stored as given | "auto". Stored `null` | the same |
| `editable`, `startEditable`, `durationEditable` | `null` reads back `null`, `undefined` reads back `undefined` | `undefined` for both, as never given | the same |
| `overlap` | `null` reads back `null`, `undefined` reads back `undefined` | `null` for both, as never given | the same |
| `constraint`, `allow` | nothing changes (B1) | `null` | the same |
| `class` | nothing changes (B1) | `event.className` is `''` | the same |
| `className`, `color`, `contrastColor` | reads back `null` or `undefined` | `''`, as never given | the same |
| `resourceEditable` (premium) | stored `false` | the same | stored `undefined`, as never given |
| the date fields, `resourceId`, `resourceIds`, an unknown field | refused | refused | refused |

`eventChange` fires in every row but the last, before and after.

**The warning for a class that isn't a string names the field.** Today's `setProp` calls the refiner
without the field's name, so the text says the option `undefined` is invalid: "expected a className
string or a falsy value". After, it names `class` or `className`. It's shown once per name per page,
and parsing's warning for the same field counts as that once. Step 1's test asserts the text.

**An object constraint is parsed as events, as at creation.** So `setProp('constraint', { start, end })`
parses that object, and parsing an event runs the plugins' member adders on it, on the constraint's
own def. The event `setProp` was called on isn't parsed again, and no adder touches it: an event in
"room B" (a plugin's member) stays in room B. That's in step 1's test.

**Premium's patch stays,** with nothing added: this was disputed in the first review and upheld in
the second. Its tests stay too: `setProp('resourceEditable', …)` works (#5166), and
`setProp('resourceId' | 'resourceIds', …)` is refused with no `eventChange`. The warning's advice for
those two stays wrong unless Adam wants it fixed (question 6).

**Size:** 61 B more by snippet (710 B to 771 B). The fix has to add the member list and the call.

### 2. Missing values, if Adam agrees

One condition, where the bug is. The value is read once:

```ts
// options/refine.ts
for (let propName in refiners) {
  let val = input[propName]

  if (val != null) { // given as null or undefined is not given
    refined[propName] = refiners[propName](val, propName)
  }
}
```

A known field that's `null` or `undefined` is then neither refined nor an extended prop. A field the
calendar doesn't know is kept with its value, as today, so `custom: undefined` still shows in
`extendedProps`.

**Read once,** because an input may have getters. The plan's earlier wording tested `input[propName]`
and then read it again. Run with a `title` getter that gives "A" and then "B": today stores "A" from
one read, the earlier wording stored "B" from two, and this stores "A" from one.

It covers all six callers: events, event sources, resources, resource sources, `select()`'s input and
the data of an element dragged in. That's every row of B2's two tables but one. Whether sources and
resources are in is question 2. If they're not, `refineEventDef` passes a flag and the others keep
today's.

**`create` is kept as it is.** It's the one field where "not given" does more than "given as
nothing":

```ts
// interactions/drag-meta.ts, in parseDragMeta
create: 'create' in raw ? Boolean(raw.create) : true, // only a missing key means yes
```

That's today's reading, written out: with the key there, `Boolean` of the value, and `true` without
it. Run for `{}`, `false`, `true`, `null`, `undefined`, `0` and `''`: the same as today for each.
Without this line, `create: null` and `create: undefined` would start adding an event and firing
`eventReceive` after `drop`, and the drag would be validated as an event where today it's validated
as a selection. If Adam wants `create` in as well, it's that, in the changelog, with both traces
pinned first.

**A plugin's refiner stops getting `null` and `undefined`.** One that turned `null` into a value gets
nothing to turn, as for a missing key today. Seen: a `room` refiner that gives "none" for `null`
gives nothing after. No built-in refiner in the six tables needs to see `null`: reviewed, and none
does.

**`setProp` follows,** for the five fields that aren't UI fields:

```ts
} else if (name in EVENT_NON_DATE_REFINERS) {
  this.mutate({
    standardProps: {
      [name === 'id' ? 'publicId' : name]: val != null
        ? EVENT_NON_DATE_REFINERS[name](val)
        : name === 'interactive' ? undefined : '', // as on an event never given it
    },
  })
}
```

and premium's `setProp('resourceEditable', null)` stores `undefined`. The third column of part 1's
table is this, run.

**Size,** by snippet: `refineProps` and `create`, 10 B more (260 B to 270 B). `setProp`'s part, 16 B
more (771 B to 787 B). Premium's, 11 B more (284 B to 295 B).

### 3. The API asks no permission, if Adam agrees

```ts
// applies the mutation to every event in the store
export function applyMutationToEventStore(
  eventStore: EventStore,
  eventConfigBase: EventUiBases | null, // null: the API, which may move any event
  mutation: EventMutation,
  context: CalendarContext,
  fromZone?: TimeZone,
): EventStore
```

With `null`, every event is treated as `{ startEditable: true, durationEditable: true }`. The order of
the arguments stays, so drags, resizes and `rebaseInteractionEvents` aren't touched. `EventImpl.mutate`
loses its 14 lines of made-up settings.

Checked on a copy of `event-mutation.ts`, on 20,000 random groups of three events (all-day and timed,
with and without an end, each with a random lock) and random mutations (each kind of delta, `allDay`
and `hasEnd` changes, `forceEventDuration` on and off):

- With settings given, the result is the same store, strictly, in all 20,000.
- With `null`, the events move exactly as the same events without their locks move today: dates,
  `allDay`, `hasEnd` and `zonelessInput`, in all 20,000.
- Against today's API path, 6,214 results differ. Every one has an event with its own lock.

**Size:** saved 50 B by snippet (277 B to 227 B).

### 4. Validation: scopes

A scope is where a change is checked.

```ts
// validation/validation.ts

/*
Where a proposed change is checked: the events it could collide with, and the settings and business
hours that apply there. Without resources, the calendar is the one scope. With them, each resource the
change is in is one
*/
export interface ValidationScope {
  eventStore: EventStore
  eventUiBases: EventUiBases
  businessHours: EventStore
  spanProps?: Dictionary // added to the span that `allow` functions get: `{ resourceId }`
  refineUi?: (ui: EventUi) => EventUi // premium: a constraint to events of another resource can't pass
}

// a change's part in one scope. One of the two is set
export interface ScopedChange {
  scope: ValidationScope
  dateSelection: DateSpan | null
  interaction: EventInteractionState | null // a drag, a resize, or a drop from outside
}

/*
The plugin hook, in place of `isPropsValid`. Checks the change in each of its scopes, by calling
`isValidInScope`, and stops at the first that refuses. The order it calls in is the order the app's
`allow` and overlap functions are called in
*/
export type ValidationScoper = (
  dateSelection: DateSpan | null,
  interaction: EventInteractionState | null,
  data: CalendarData,
  isValidInScope: (change: ScopedChange) => boolean,
) => boolean
```

The two entry points keep their signatures, so no interaction changes for this part:

```ts
export function isInteractionValid(interaction: EventInteractionState, dateProfile: DateProfile, context: CalendarContext): boolean
export function isDateSelectionValid(dateSelection: DateSpan, dateProfile: DateProfile, context: CalendarContext): boolean
```

After the `validRange` check they both call:

```ts
function isChangeValid(
  dateSelection: DateSpan | null,
  interaction: EventInteractionState | null,
  context: CalendarContext,
): boolean {
  let data = context.getCurrentData()
  let { validationScoper } = context.pluginHooks
  let isValidInScope = (change: ScopedChange) => (
    (!change.interaction || isInteractionValidInScope(change.interaction, change.scope, context)) &&
    (!change.dateSelection || isDateSelectionValidInScope(change.dateSelection, change.scope, context))
  )

  return validationScoper
    ? validationScoper(dateSelection, interaction, data, isValidInScope)
    : isValidInScope({ scope: data, dateSelection, interaction }) // the calendar's data has a scope's three fields
}
```

`isInteractionValidInScope` and `isDateSelectionValidInScope` are today's `isInteractionPropsValid`
and `isDateSelectionPropsValid` with `state.eventStore` read as `scope.eventStore`, and so on. **The
rules don't change:** constraint, then overlap against each other event (the other's `overlap`, the
subject's, then the `eventOverlap` or `selectOverlap` function), then each `allow`, per event of the
change, stopping at the first refusal. An `allow` function still gets the live event as it is in the
calendar, and an overlap function still gets a snapshot of the event as proposed. A drop from outside
that creates no event (`create: false`) is still checked with the selection's settings and the
events' overlap loop.

`isNewPropsValid`, `isPropsValid`, the `dateSpanMeta` and `filterConfig` parameters and the two
"HACK" comments go. `SplittableProps` stays, for the timeline's splitter only.

Three things about the hook stay as they are with `isPropsValid`, and step 4a's tests say so:

- **The calendar's data is read once, at the start, and that's what gets split.** An `allow` or
  overlap function that changes the calendar in the middle doesn't change which events the later
  scopes hold.
- **Inside a scope, the two reads that are live today stay live:** the selection's settings, and the
  calendar's events when looking up the event to hand an `allow` function
  (`validation/validation.ts:80`, `148`, `188`).
- **The last plugin that sets the hook wins** (`plugins/plugin-system.ts:130`).

**Premium, `premium/resource/validation.ts`,** as it is with option B of R1:

```ts
export function isChangeValidInResources(
  dateSelection: DateSpan | null,
  interaction: EventInteractionState | null,
  data: CalendarData,
  isValidInScope: (change: ScopedChange) => boolean,
): boolean {
  let { resourceStore } = data
  let keys = new Set<string>() // the resources the change is in. '' is none

  if (dateSelection) {
    keys.add(dateSelection.resourceId || '')
  }

  if (interaction) {
    for (let defId in interaction.mutatedEvents.defs) {
      for (let key of getDefResourceKeys(interaction.mutatedEvents.defs[defId])) {
        keys.add(key)
      }
    }
  }

  // split once, for those resources only. An event in no resource is in each of them
  let eventStores = splitEventStoreByResource(data.eventStore, keys, true)
  let mutatedStores = interaction && splitEventStoreByResource(interaction.mutatedEvents)
  let affectedStores = interaction && splitEventStoreByResource(interaction.affectedEvents) // step 5 removes this

  function isValidIn(key: string, resource: Resource | undefined): boolean {
    return isValidInScope({
      scope: {
        // in the calendar's order, which is the order overlap functions are asked in
        eventStore: eventStores[key] || EMPTY_EVENT_STORE,
        eventUiBases: buildSectionEventUiBases(data.eventUiBases, resource && resource.ui),
        businessHours: (resource && resource.businessHours) || data.businessHours,
        spanProps: { resourceId: key },
        refineUi: (ui) => ({ ...ui, constraints: filterConstraints(key, ui.constraints) }),
      },
      dateSelection: dateSelection && (dateSelection.resourceId || '') === key ? dateSelection : null,
      interaction: interaction && {
        affectedEvents: affectedStores[key] || EMPTY_EVENT_STORE,
        mutatedEvents: mutatedStores[key] || EMPTY_EVENT_STORE,
        isEvent: interaction.isEvent,
      },
    })
  }

  /*
  No resource and the loaded resources, in the order validation has always visited them, which the
  app's callbacks see: an object's key order, so ids that look like whole numbers go first
  */
  for (let key in { '': null, ...resourceStore }) {
    if (keys.delete(key) && !isValidIn(key, resourceStore[key])) {
      return false
    }
  }

  return true
}
```

A scope's check runs when it's reached, so a refusal in one resource still stops before the next
resource is checked, as today.

**The order of resources** is today's, and 7.1.5's. **The order of events inside a resource** is the
calendar's own (R1, option B). With option A the one line differs: the split leaves unassigned events
in their own store, and a scope's events are
`mergeEventStores(unassigned, eventStores[key] || EMPTY_EVENT_STORE)`, as in today's function.

**Compared with today's function,** on random cases. Every case has three resources with random
settings, up to eight events in none, one, two or three resources or an unloaded one, with groups,
second occurrences, constraints of every kind, `overlap`, and `allow`, `eventOverlap` and
`selectOverlap` functions that log each call with its arguments (the span's dates and `allDay`,
whether it has a `resource`, the event's title, its occurrence and its dates). The change is a
selection, a drag with or without a resource change, or a drop from outside. Resource ids are
`a, b, c`; `1, 2, 3`; `2, 1, a`; or `b, 10, 9`.

| Today's function, run with | Against | Cases | Different decisions | Different traces |
|---|---|---|---|---|
| the branch's ids | the merge (option A) | 1,600,000 | 0 | 0 |
| the branch's ids | the calendar's order (option B) | 800,000 | 0 | 131 to 155 per 100,000: R1's difference 1, removed |
| 7.1.5's id rule, single events all made before the expansion | the calendar's order (option B) | 400,000 | 0 | **0** |
| 7.1.5's id rule, some single events made after it | the calendar's order (option B) | 400,000 | 0 | 591 to 675 per 100,000, every one in a case with such an event: R1's difference 2, which stays |

"7.1.5's id rule" is the same stores with every instance id replaced by a counter, in the order 7.1.5
makes them. That the rule is 7.1.5's was checked on whole calendars: R1's table is 7.1.5's own
modules, and its third column is this prototype on the branch's.

**Step 4b's committed comparison** runs today's function with the instance ids replaced by counters
in the calendar's order, against the new one with the branch's ids, and requires the same decision
and the same trace in every case. With option A it runs both on the branch's ids.

- The first proposal's prototype, run on the first table row's cases, had the same results and 385 to
  1,888 different traces per 200,000. With ids `a, b, c` only overlap calls moved. With the other id
  sets `allow` calls moved too, up to 1,100 per 200,000.
- The cases from the first review, run directly:

| Case | Today | First proposal | This one |
|---|---|---|---|
| A group: one event in resources `2, 1, a`, one in none. `eventAllow` is called for | 1, 2, none, a | none, 1, 2, a | 1, 2, none, a |
| The same, and `eventAllow` refuses in resource 1 | one call | two calls | one call |

**What the prototype is not:** it calls today's `isPropsValid` once per scope. It tests the scoping,
the order and the events of each scope. It doesn't test the new hook or the renamed inner functions.
Step 4b's committed comparison runs the real implementation against the old one before the old one is
deleted.

**Resource membership, `premium/resource/membership.ts`:**

```ts
// an event's resources, or [''] for none. The one place that reads `resourceIds` for this
export function getDefResourceKeys(def: EventDef): string[]

/*
Per resource, its events, in the store's order. One in several resources is in each. Only `keys`, if
given. A resource with no events has no entry. The result has no prototype: resource ids are user data
*/
export function splitEventStoreByResource(
  eventStore: EventStore,
  keys?: Set<string>,
  isUnassignedInAll?: boolean, // an event in no resource goes in every one of `keys`. For validation
): { [key: string]: EventStore }
```

Used by validation, by `ResourceSplitter.ts` (its three copies go) and by
`resource-day-table/slicing.ts` (its `getDefKeys` and `splitEventStore` go; it keeps giving every
key of its model a store, an empty one where there are no events). `resource-filtering.ts`,
`ResourceApi.getEvents` and `view-props.ts` read `resourceIds` for other questions and stay as they
are.

`ResourceSplitter` stays, as the timeline's. Validation no longer makes one. **Every map in it that's
keyed by a resource id loses its prototype** (B6):

```ts
// premium/resource/ResourceSplitter.ts

private eventUiBuilders: { [key: string]: typeof buildSectionEventUiBases } = Object.create(null)

splitProps(props: SplittableResourceProps): { [key: string]: SplittableProps } {
  // …
  let splitProps: { [key: string]: SplittableProps } = Object.create(null)
  let eventUiBuilders: { [key: string]: typeof buildSectionEventUiBases } = Object.create(null)

  for (let key in keyInfos) {
    // a builder kept from the last call, or a new one. Never one the object was born with
    let buildEventUi = eventUiBuilders[key] = this.eventUiBuilders[key] || memoize(buildSectionEventUiBases)
    // …
  }

  this.eventUiBuilders = eventUiBuilders

  return splitProps
}

function splitDateSpan(dateSpan: DateSpan | null): { [key: string]: DateSpan } {
  let dateSpans: { [key: string]: DateSpan } = Object.create(null)

  if (dateSpan) {
    dateSpans[dateSpan.resourceId || ''] = dateSpan
  }

  return dateSpans
}

// and `splitStates` in splitInteraction, the same way
```

Checked on a copy, on whole calendars: B6's table, all fine. Step 4a's test has a resource called
`constructor`, `toString` and `valueOf`, loaded and missing, with and without an event; a resource
loaded, removed and added again, so the kept builders are exercised; and an event that names
`__proto__`. A loaded `__proto__` resource is not in it: see B6.

**Size,** by snippet, for 4a and 4b together with all of B6's fix: premium saved 10 B (1,117 B to
1,107 B) and core saved 42 B (296 B to 254 B). B6's fix alone, on today's code, is 2 B smaller than
today (1,115 B), so 4a and 4b come out 8 B smaller in premium and 42 B smaller in core than fixing B6
and stopping there. Option B is 6 B smaller than option A.

### 5. The two validation fixes

Both in `isChangeValidInResources`:

```ts
// an event in a resource that isn't loaded: the calendar's settings, and no `resource` in what
// `allow` gets. Not for a selection, which is left as it is
if (interaction) {
  for (let key of keys) {
    if (!isValidIn(key, undefined)) {
      return false
    }
  }
}
```

after the loop over the loaded ones, with `spanProps` left out when there's no resource. And
`affectedEvents: interaction.affectedEvents`, whole, in place of the per-resource part.

**What an unloaded resource's scope is:** the events in that resource and in none; the calendar's
settings and business hours, with the source's and the event's own on top as always; a constraint to
events of another resource still can't pass. Each unloaded id is its own scope. They come after the
loaded ones, in the order the change first names them. Run on a whole calendar: an event in
`['zz', 'a', 'yy']` with only a loaded gets `eventAllow` for a, then twice with no `resource`.

**What the app sees:** `eventAllow` is called once more per unloaded resource the event is in, after
the calls for the loaded ones. In that call `info.resource` is absent, not `null`, as it is for an
event in no resource. `premium/ambient.ts` types it as optional. An `eventAllow` that reads
`info.resource.id` without a check throws there, as it already does for an event with no resource.
Overlap functions are asked about events in the unloaded resource, which they never were.

**Selections are left out, on purpose.** Without the `if (interaction)`, a selection in a resource
that isn't loaded would start being validated, and `selectAllow` would be called with
`resource: null`: the selection carries its own `resourceId`, and the span is built from it
(`validation/validation.ts:225`, `premium/resource/date-span.ts:8`). Run on a whole calendar: with
the loop for everything, one `selectAllow` call with `resource: null`, and refused; with the loop for
events only, no call and allowed, as today. B4 stays an event fix. The selection case is under
"Smaller things".

**Passing the affected events whole fixes two things,** which are one cause:

- a group mate in no resource, checked against where it used to be;
- the dragged event itself, when its resources changed during the drag (`setResources` in
  `eventDragStart`). Run on a whole calendar: refused today and with step 4b, allowed with this.

**Compared, on 200,000 random cases,** made as above, but with each moving event's resources at the
press and in the calendar now drawn separately, so they can differ:

- 3,991 to 4,015 decisions change per 100,000, and another 1,875 to 1,968 keep their decision with a
  different trace.
- **Every one** is in one of two families: an event of the change is in an unloaded resource, or an
  affected occurrence is among a scope's other events today, because it isn't in that scope's part of
  the affected events. The second family is the two cases above, and 377 to 461 cases per 100,000. No
  case changes outside the two.
- No selection changes, in decision or in trace.
- With the loop for everything, 3,638 more cases per 100,000 changed, every one a selection in an
  unloaded resource.

Step 5's committed comparison allows exactly those two families and nothing else.

**A newly refused drag ends like any refused drag.** An event in an unloaded resource that
`eventAllow` now refuses takes the existing path: the mirror is marked to animate back
(`EventDragging.ts:223`, `dnd/ElementMirror.ts:74`), and the event in the calendar stays hidden until
the release. Step 0 pins that for a refusal that already happens, and step 5's spec asserts the same
for the new one.

### 6. A calendar is its `CalendarApi`

```ts
// EventDragging.ts

// whether two contexts are one calendar's. A calendar's context is rebuilt when an option changes
function isSameCalendar(context0: CalendarContext | null, context1: CalendarContext | null): boolean {
  return Boolean(context0 && context1 && context0.calendarApi === context1.calendarApi)
}
```

used in all six comparisons. Nothing else in the class changes.

Checked on a copy of `EventDragging.ts` with those six lines changed, driven in Node through twelve
gestures, logging every store action and callback of two calendars in one trace:

| Gesture | Result |
|---|---|
| Four without an option change: a plain drop; leaving and releasing outside; back to its own day; to another calendar on the same date | the copy's trace is today's |
| Rest, option change, drop | today: the transfer callbacks (B5). The copy: `eventDrop`, `eventChange` |
| Option change, then one more cell, then drop | today: an extra `UNSET_EVENT_DRAG`. The copy: none |
| Option change, leave, release outside | today: the event shows again while dragged. The copy: it stays hidden |
| Option change, leave, come back, drop | today: the event shows again while the pointer is outside. The copy: it stays hidden |
| Option change, back to its own day, release | today: an extra `UNSET_EVENT_DRAG`. The copy: none |
| To another calendar, with an option change in the receiver, or in the origin | the copy's trace is today's: the transfer callbacks, as they should be |
| To another calendar and back to the origin, with an option change in the origin on the way | the copy's trace is today's: **a local drop,** `eventDrop` and `eventChange`, with the event on its new day in the origin and nothing in the other calendar |

In all eight gestures with an option change, the copy's trace is exactly today's trace for the same
gesture without the option change. **Both statements are asserted now,** not read off a log: for
each of the twelve, the copy's trace equals today's (the four without a change) or today's without
the change (the eight with one), and how it ends is one of "a local drop", "a transfer" or
"nothing": five, three and four of them.

The round before said the last gesture ends in the transfer callbacks. It doesn't, and didn't then:
the table was wrong, not the code.

## What stays

- `PointerDragging`, `FeaturefulElementDragging`, `ElementMirror`, `AutoScroller`, `HitDragging`, the
  hit targets and their registry.
- `EventDragging`, `EventResizing`, `DateSelecting` and `ExternalElementDragging`, apart from the six
  comparisons. Their state, their handlers and the order of work in each handler.
- `computeEventMutation`, `computeMutation` (resize), `computeHitDelta`, `moveDate`, `joinMovedDates`,
  `applyMutationToEventInstance`: the date arithmetic.
- `rebaseInteractionEvents`, `changeEvents`, `buildRemovalRevert`.
- `EventMutation`, with `standardProps` in stored names.
- Parsing: `refineEventDef`, `parseEventDef`, `createEventUi`, the member adders.
- The validation rules, and `validation/constraint.ts`.
- `EventUi`, `EventUiBases`, `compileEventUi` and the order of the layers.
- Premium's patches of `EventImpl.prototype`: `getResources`, `setResources` and `setProp`.
- Every plugin hook except `isPropsValid`.
- Public options, `EventApi` and the callbacks' arguments.

**Callback order doesn't change.** For the record, today's, which step 0 pins wherever no spec does yet:

| Gesture | Order |
|---|---|
| Drag, same calendar | `unselect` (if dates were selected), `eventDragStart`; per hit change, validation's `eventAllow` and `eventOverlap` calls; at release `eventDragStop` (the event is still on its old dates), the events rebased if they were refetched, the store change, the plugins' additions to the drop's info, `eventDrop`, `eventChange` |
| Drag, to another calendar | origin: `eventDragStop`, `eventLeave`, the removal, `eventRemove`. Receiver: the addition, `eventAdd`, the event selected if it's touch, `drop`, `eventReceive` |
| Drag that changes nothing | `eventDragStart`, `eventDragStop` |
| Resize | `unselect`, `eventResizeStart`; at release `eventResizeStop`, the rebase, the store change, `eventResize`, `eventChange` |
| Drop from outside | `drop`, the addition, the event selected if it's touch, `eventReceive`. No `eventAdd`. With `create: false`, only `drop` |
| Select | `unselect` of the previous one at the start; `select` at release |

**Plugin hooks that change.** `PluginInput` is a public type, though writing a plugin needs
`protected-api`, which may break. Only our resource plugin uses the one that changes:

- `isPropsValid` is replaced by `validationScoper`. A plugin that still sets `isPropsValid` gets a type
  error, and at run time its function is no longer called. To move over: do the same loop, and call
  `isValidInScope` with a scope where it called `isPropsValid` with props. As with `isPropsValid`,
  the last plugin that sets it wins.
- `eventDefMemberAdders` doesn't change, and still runs only when an event is parsed. `setProp` never
  runs it on the event it's called on. An object given as a constraint is parsed as events, at
  creation and now in `setProp` too, and it runs for those. The first proposal ran it for the event
  itself. See "What the first review changed", 3.

`isPropsValid` leaves `protected-api`. `ValidationScope`, `ScopedChange` and `ValidationScoper` join
it. `applyMutationToEventStore` takes `null` for its settings.

## Alternatives considered

- **One field table that parsing and `setProp` both read.** The first proposal. Compared strictly with
  today's parsing on 100,000 random inputs, its prototype stored something else for 66,402 events:
  `startEditable` and `durationEditable` as `null` where today they're `undefined` (about 49,000
  each), and `className: false` or `0` kept where today it's `''` (6,814). The first comparison read
  `undefined` and `null` as equal and saw none of it. It could be patched to match, but its snippet
  was already 69 B larger than today's, and it replaces a function that isn't broken.
- **A plugin hook for `setProp`,** so premium's patch of the prototype goes: setters by field name,
  each giving what to store or refusing with its own warning. Measured: 76 B more in standard and
  13 B more in premium, on top of the fix. Premium would still patch `EventImpl.prototype` for
  `getResources` and `setResources`, so the practice wouldn't end with it. Not done. The second
  review agreed.
- **Member adders with an `isNew` argument,** run for `setProp` too. The first proposal. An adder
  written for parsing that returns `{ room: refined.room || 'A' }` then resets room B to A on any
  plugin field's `setProp`. And `setProp('daysOfWeek', [1])`, refused today, went through as an empty
  change with `eventChange` and no warning. Both run and seen.
- **Building every scope before checking the first,** or **filtering the calendar's events per
  scope.** The first proposal. The order of the other events differs from today's merge, and one
  event in 1,000 resources took 1.8 s per hit change.
- **Patch only, for part 4.** The fallback if steps 4a and 4b together come out larger than B6's fix
  alone. It still has to do four things, and is measured as these four:
  - B6's fix: the splitter's maps without a prototype, as in part 4;
  - in premium's loop, skip the resources the change isn't in;
  - R1's option B, if chosen: a resource's events filtered from the calendar's in its order, in place
    of the merge;
  - for step 5: the whole affected set taken out, and the splitter given the unloaded keys of the
    change, so the loop reaches them.

  By snippet the first three are 21 B more than today in premium, against 10 B saved for 4a and 4b.
  The made-up props and the per-call splitter stay.
- **`setProp` parses the event again from its input.** A def doesn't keep its input.
- **One helper for the loop all four interactions repeat.** They differ in what they show and
  remember, and the shared part is about ten lines each.

## Not doing, and why

**The drag and resize classes as a session, a proposal and a commit.** The first proposal's last step:
`EventDragging`'s seven fields as two, with functions without DOM for "what would a release here do"
and "do it".

Why not:

- B5 doesn't need it. Six comparisons fix it.
- Nothing showed it would be smaller, and the review found states the proposed types missed:
  - a resize that goes away and comes back shows a preview and commits nothing, so it needs the same
    "same" case a drag has;
  - a release is its own operation: the last hit update of a drag clears the display without
    replacing what was proposed, a release outside has no final hit, and a local release sends an
    empty `SET_EVENT_DRAG` before `UNSET_EVENT_DRAG` while a transfer clears the receiver twice and
    then the origin;
  - the plugins' additions to `eventDrop`'s info are computed after the store change, from the
    rebased events, so they can't be passed in ready-made;
  - a drag takes its group's events at the press and a resize at drag start.
- A comparison in Node can show the same actions and callbacks in the same order. It can't show the
  same timing against the document's pointerup, the mirror's animation, a paint or `eventsSet`, and
  the rewrite would move work between handlers.
- The handlers can already be driven in Node as they are, which is what the tests were meant to gain.

What would change that: a second caller that needs the drop decision without a pointer (keyboard
dragging, or FullGrid's own pointer layer in place of `HitDragging`); or a bug whose fix needs to tell
apart states the seven fields can't; or a prototype that is smaller in a build. The list above is
where to start.

**The plugin hook for `setProp`,** and **the field table:** see "Alternatives considered".

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes, one lane after the
other; the React packages' tests; the DOM snapshots against the step before; and min+gzip size, said
per package. Baseline: scheduler 35,626 B, standard 94,563 B. No step is expected to change a DOM
snapshot or a render-hook count.

Steps 1, 2, 3, 6 and the group 4a, 4b, 5 don't depend on each other. Steps 2 and 3 wait for Adam's
answers and can each be left out without touching the others. **Each step is measured on its own.** A
step that saves bytes doesn't make room for another.

| Step | Expected, by snippet | Limit. Over it, the step stops and is discussed |
|---|---|---|
| 1 | standard 61 B more | 100 B |
| 2 | standard 26 B more (10 B for `refineProps` and `create`, 16 B for `setProp`), scheduler 11 B more | standard 30 B, scheduler 15 B |
| 3 | standard saved 50 B | not larger |
| 4a and 4b together, with B6's fix | standard saved 42 B, scheduler saved 10 B | measured against a build with B6's fix alone: the two packages' gzip sizes added together not larger, and standard on its own not larger. Over it: the patch-only fallback |
| 5 | scheduler about 40 B more (not measured) | 80 B |
| 6 | standard about 30 B more (not measured) | 60 B |
| The `setResources` warning (question 6), its own commit | scheduler 62 B more | 70 B, and not counted in any step above |

The limits for steps 1, 2, 3, 5 and 6 are where to stop and talk, not targets. Step 4's is a rule.
"B6's fix alone" is built first, on its own branch commit, so there's a number to compare with: by
snippet it's 2 B smaller than today.

0. **Specs only.** No source change. Ordinary `it` for what works today. `it.fails` only for what a
   later step changes, each confirmed in Chromium on 7.1.5's bundle first.
   - B1: `it.fails` for `constraint`, `allow` and `class`, read back and enforced on a drag. Ordinary
     specs for every field and value that agrees today, getters included. Ordinary specs for what
     `setProp` refuses: the date fields, `extendedProps`, an unknown field, `daysOfWeek`, and
     `constructor`, `toString`, `__proto__`, `hasOwnProperty` and `valueOf`, each with its warning,
     no `eventChange` and nothing stored. With the scheduler: `resourceEditable` works (#5166), and
     `resourceId` and `resourceIds` are refused.
   - B2: `it.fails` for each affected field of an event, as `undefined` and as `null`. Ordinary specs
     for the fields that already read as left out, and for `custom: undefined` staying an extended
     prop. The same per-field table, measured first, for event sources, resources, resource sources,
     `select()` and dragged-in data. A spec for two resources with `id: undefined`. No spec pins the
     resource id "undefined" today. `parentId: undefined` gets an ordinary spec, since the branch
     already reads it as no parent. For dragged-in data, ordinary specs with the whole trace of
     `drop`, the store change and `eventReceive`, for `create` given as `false`, `null`, `undefined`
     and left out. An ordinary spec for an input whose `title` is a getter: read once.
   - B3: `it.fails` for the bold cells of B3's table and for the locked group mate. Ordinary specs for
     the other cells. `allDay` is given in each, so the dates are what's tested. One more for an
     event moved by the API and then read in another time zone.
   - B4: three `it.fails` in dayGrid, one each for `eventAllow`, `eventConstraint` and
     `eventOverlap: false`, so one refusal can't hide another. One for an event in `['zz', 'a', 'yy']`
     in a resource view, asserting the calls, their order, and that `'resource' in info` is false in
     the last two. One for the group with a mate in no resource. One for `setResources` in
     `eventDragStart`. An ordinary spec for a selection in a removed resource: no `selectAllow` call,
     and allowed.
   - B5: `it.fails` for resting, for one more cell, for leaving, and for leaving and coming back,
     each with `setOption` during the drag. Ordinary specs for a real transfer, on another date and on
     the same date, with and without an option change in either calendar, and for going to another
     calendar and back, which ends in a local drop. One through the React component with an inline
     callback prop and a parent that re-renders. `fullcalendar-w-react`'s class only changes an
     option when told to, so it gets the `setOption` form.
   - B6: `it.fails` for a resource called `constructor`, loaded with no event, with a selection and a
     drag in dayGrid; for an event in it, rendered in a resource timeline; and for an event that
     names `toString` or `__proto__` with no such resource loaded.
   - R1: the twelve rows of R1's table, each as a drag and as a selection, asserting the events the
     overlap function was asked about, in order, and the decision. First run on 7.1.5's bundle, to
     confirm the 7.1.5 column in a browser. Rows 1 and 8 are `it.fails` if question 1's answer is B
     or C, and rows 6 and 11 too if it's C. The rest are ordinary, with the branch's answer.
   - Pinned as today's, where no spec does yet, in both runtimes:
     - the callback orders in the table above. Values are recorded **inside** each callback: the
       event's dates, the store's events, and whether the `EventApi` is the same object as before;
     - `revert()` called inside `eventDrop` and inside `eventResize`: the new dates there, the old
       ones in the `eventChange` that follows;
     - `resourceEditable` changed in `eventDragStop`;
     - a press that's cancelled, a touch that only selects, a hit that's refused, a release outside,
       and a drop after a refetch of events with ids;
     - a drag that `eventAllow` refuses on its last hit: the mirror is told to animate back, and the
       event in the calendar stays hidden until the release. Nothing else about timing against
       pointerup, the mirror or paint is pinned: no step moves work between handlers;
     - `eventAllow`'s calls for an event in resources `2, 1, a` in a group with one in none: the order
       and `info.resource`;
     - the selection and overlap cases between events with and without a resource, in a view without
       resources (question 5);
     - `Object.isFrozen(event.extendedProps)` after parsing, and that an object inside it isn't
       frozen. `it.fails` for the same after `setExtendedProp`, after a `setProp` that follows it,
       and after reverting that `setProp`.
   - A Node spec file per part, importing source by path, with the stub context the experiments used.
   - Record the DOM-snapshot baseline.
1. **`setProp` stores what parsing stores** (B1). The `extendedProps` object a change makes is frozen.
   The unit test is the strict table: every field and value, today's `setProp` against the new one,
   warnings, throws, `eventChange` count, def and getters, with part 1's table as the only
   differences allowed; the new one against an event created with the value; the class warning's
   text; the event in "room B" given an object constraint; and random sequences of calls. B1's specs
   and the freeze specs become `it`.
2. **Missing values** (B2), if Adam agrees, for the objects he names, with `create` as he answers.
   Before the condition changes, every refiner table is run on random inputs with and without `null`
   and `undefined`: an input without them must give the same refined result, and one with them must
   give what the same input gives with those keys deleted. Inputs with getters are in it, and each
   getter must be read once. B2's specs become `it`. A CHANGE line in the changelog names every field
   whose result changes.
3. **The API doesn't ask permission** (B3), if Adam agrees. The comparison above, as a unit test,
   before the made-up settings are deleted. B3's specs become `it`.
4. **Validation by scope,** in two commits.
   - **4a. `membership.ts`,** with the splitter and the day table's slicing onto it, and the
     splitter's maps without a prototype. Before the old copies are deleted: on random stores and key
     sets, the same stores per key, with the same events in the same order. B6's specs become `it`.
     Nothing else may change, and the DOM snapshots say so.
   - **4b. Scopes,** with today's results and traces: unloaded resources still skipped, affected
     events still split by resource. Before `isPropsValidWithResources` is deleted, both run on the
     random cases of part 4 and must give the same decision and the same trace, with the ids as part
     4 says for the option chosen in question 1. R1's rows 1 and 8 become `it` with option B. Unit
     tests for each rule in one scope, for which scopes a change gets and in which order, and for the
     three things about the hook that stay.
5. **The two validation fixes:** an event in an unloaded resource is checked (B4), and the affected
   events are passed whole. B4's specs, the group's and the `setResources` one become `it`. The
   selection spec stays as it is. The comparison runs once more, with the resources at the press and
   now drawn separately, and may differ in decision or trace only in part 5's two families. If step 2
   was left out, a fixture's unassigned event leaves `resourceId` out, since `resourceId: undefined`
   is then still the resource "undefined".
6. **A calendar is its `CalendarApi`** (B5), in the six comparisons. The twelve gestures become a
   Node test that drives the real class and asserts, for each, the whole trace and how it ends. B5's
   specs become `it`.

## Risks

- **Callback order and timing.** Apps depend on `eventDragStop` before `eventDrop` before
  `eventChange`, on the event still being on its old dates in `eventDragStop`, and on `eventLeave`
  before `eventReceive`. No step changes a handler's order of work. Step 6 changes which callbacks
  fire in B5's cases, on purpose.
- **The order `eventAllow` and the overlap functions are called in** now has a test, where it was an
  accident of key order. The order of resources is kept exactly, so a resource with id `10` is still
  checked before `''` and before `b`. Odd, but observable, and not ours to change here.
- **The order of the other events differs from 7.1.5's in one case whatever is chosen,** short of
  option C: a single event added after the recurring ones were expanded, until the next navigation
  (R1). Only an overlap function that keeps state can tell. It gets a changelog line.
- **More calls after step 5.** `eventAllow` for each unloaded resource, with no `info.resource`, and
  overlap functions for events in it. An app with events in resources that never load gets calls it
  never got, and a drag it used to get may now be refused.
- **`setProp` reads a value as parsing does.** `setProp('editable', 'false')` reads back `true` where
  it read back the text, and `setProp('color', 0)` reads back "0". What the event does is the same.
  An invalid constraint, an array of things that aren't objects, throws where it was ignored.
- **B2 changes what an input means.** `title: null` is an empty title, not "null". `allDay: null` is
  guessed from the dates, not `false`. `editable: null` inherits, not `false`. An array of events with
  `url: undefined` is an array source, not a feed. Someone may rely on one. A plugin's refiner no
  longer sees `null`.
- **B6 is fixed for splitting, not for the resource store.** A resource called `constructor` works in
  validation and in the timeline's split after step 4a. `getResourceById('constructor')` with no
  such resource still throws, and a resource called `__proto__` still isn't stored. Step 4a's specs
  must not suggest otherwise.
- **B3 moves events that a call used to leave alone,** locked group mates too. An app that calls
  `moveDates` on every event and counted on `editable: false` to hold some still would see them move.
- **`extendedProps` frozen after a change.** Code that edits it in place after `setExtendedProp`
  stops working, and throws in strict mode. It never fired `eventChange`.
- **The scheduler has no `protected-api`,** so its Node specs import source by path, as
  `resource-hierarchy.unit.ts` does, and run against the built standard package. A stale build gives a
  stale result. Check the build before each run.
- **The sizes here are snippets.** A build can come out either side of them. The limits are the
  guard.

## Success

- B1, B4, B5 and B6 fixed, and B2 and B3 if agreed, each with a spec that failed before and was
  confirmed on 7.1.5. B6 within the bounds its section gives.
- R1 answered, with all twelve rows pinned and the order written in the changelog.
- Every comparison of old against new passes, strictly, before the old code is deleted.
- No stored value, getter, callback, callback argument or callback order changes outside the lists in
  parts 1 to 6. No DOM snapshot changes. No render-hook count higher.
- Every step is within its limit, on its own.
- Validation's order of calls, and the drag classes' actions and callbacks, have Node tests.

## Docs and changelog owed

For `fullcalendar-evals/queues/docs-changes-big-refactor.md`, when each step lands:

- `Event::setProp`: `constraint`, `allow` and `class` take effect; a value is read as in the event's
  input, so a flag becomes a boolean and a colour a string; `null` clears a field.
  (`docs/event-object`, `docs/Event-setProp`)
- `event.extendedProps` can't be edited in place. Use `setExtendedProp`. (`docs/event-object`,
  `docs/Event-setExtendedProp`)
- A field given as `null` or `undefined` is the same as not given, for each kind of object that's
  agreed. (`docs/event-object`, `docs/event-parsing`, `docs/event-source-object`,
  `docs/resource-object`)
- `Event::setStart`, `setEnd`, `setDates`, `moveStart`, `moveEnd`, `moveDates`: they work whatever
  `editable` says, on the event and its group. (each method's page, and `docs/editable`)
- `eventAllow`, `eventConstraint` and `eventOverlap` with the scheduler: an event whose resource
  isn't loaded is checked, and `info.resource` is absent in that call. (`docs/eventAllow`,
  `docs/resources-and-events`)
- `eventOverlap` and `selectOverlap`: the order the function is asked about other events, as
  question 1 settles it. (`docs/eventOverlap`, `docs/selectOverlap`)
- Nothing for step 6: its visible change is a fix.

`standard/CHANGELOG.md`, under "unreleased": a FIX line each for B1, B4, B5 and B6, with step
5's two self-collisions in B4's line; a CHANGE line each for B2, B3, the frozen `extendedProps`,
`setProp`'s reading of values, and the order of R1; and a line under the internal notes for
`validationScoper`.

No ticket was looked up for these six. Search before writing the changelog lines, and queue replies
in `queues/ticket-updates.md`.

## Questions for Adam

Each has a proposed answer. "Reviewed" is what the second review said.

1. **R1: the branch asks overlap functions about other events in another order than 7.1.5.** Which?
   - **A.** Leave the branch's order, and pin it. No code.
   - **B.** A resource's events in the calendar's own order: single events first, then occurrences,
     each in the order their events were made. Matches 7.1.5 except for a single event added after
     the recurring ones were expanded, where 7.1.5's own answer changes at the next navigation.
     Inside step 4b, 6 B smaller than A.
   - **C.** 7.1.5's order exactly. A creation number on every instance and a sort on every
     validation. Not measured.

   Proposed: **B.**
2. **B2: is a known field given as `null` or `undefined` the same as not given?** For which objects:
   - **(a)** events only;
   - **(b)** everything an app passes (events, event sources, resources, resource sources, `select()`,
     dragged-in data), except dragged-in `create`, which keeps today's reading;
   - **(c)** everything, `create` too: `create: null` or `undefined` then adds an event and fires
     `eventReceive`, where today it adds nothing.

   Proposed: **(b).** Reviewed: all six, and `create` only if creating there is meant.
3. **B3: should the API's date methods move an event with `editable: false`,** and a locked event in
   its group? Proposed: yes. Reviewed: yes, as a documented change.
4. **B4: for an event in a resource that isn't loaded, call `eventAllow` with no `info.resource`?**
   Proposed: yes. Reviewed: yes. The other choice is to check it as if it had no resource, with no
   extra call. Selections in a removed resource stay unvalidated either way.
5. **In a view without resources, with the scheduler plugin,** a selection isn't blocked by events
   that are in a resource, and an event in no resource isn't blocked by one in a resource. Leave it,
   and pin it? Proposed: yes. Reviewed: yes.
6. **The warning for `setProp('resourceId' | 'resourceIds')`** says to use `setExtendedProp`. Name
   `setResources` in it, once per refused call, for 62 B more in the scheduler? Proposed: yes.
   Reviewed: yes.
7. **Drag and resize are not restructured.** Say so if you want that step back. Reviewed: leave the
   classes alone.

Not a question any more: premium's patch of `setProp` stays. Replacing it with a plugin hook measured
about 90 B more, and the second review agreed to keep it.

## Questions for the third review

Nothing is disputed. These are where a mistake would cost most:

1. R1's table was run on 7.1.5's and the branch's modules in Node. Is any row different in a browser,
   on 7.1.5's published bundle?
2. Is "the calendar's own order" stable enough to write in the changelog? On the branch it's the key
   order of the store's `instances`: single events by def id, then occurrences as the last expansion
   added them. One case was run: a new `events` array with one more event at its front. Both 7.1.5
   and the branch keep the old events' ids and ask about the new one after them. Is there a refetch
   or a reconcile that reorders them?
3. Part 4's hook reads the calendar's data once and splits that. Is there a path where today's
   per-scope code sees newer events than the split, beyond the two live reads listed?
4. B6 is bounded to splitting. Is a loaded `constructor` resource fine everywhere else the scheduler
   keys something by resource id (row heights, expansion state, the hierarchy)? Not checked here.
5. Step 2 is expected at 26 B against a limit of 30 B. If it's over, `setProp`'s part (16 B) is what
   would be left to a later step. Agreed?

## What the first review changed

The review's verdict was "not ready". Each finding was run again in Node before it was taken.

1. **Step 4 changes callback order and can reverse a decision. Accepted.** Reproduced: the two cases
   in part 4's table, and 385 to 1,888 different traces per 200,000 on the first prototype. The
   design changed: the resources are visited in the key order of `{ '': null, ...resourceStore }`,
   the events are split once and merged unassigned-first, and the comparison is the whole interleaved
   trace with arguments, over four id sets. Zero differences on 1,600,000. (Against the branch. The
   second review found the branch itself differs from 7.1.5: R1.)
2. **Step 1 changes public getters. Accepted, with a different fix.** Reproduced: 66,402 of 100,000
   defs differ strictly (the review's pools gave 63,925). The review proposed patching the field
   table. The table is dropped: parsing isn't touched, and `setProp` calls `createEventUi`. Clearing
   with `null` is defined apart from parsing, for UI fields in step 1 and for the rest in step 2, and
   every getter that changes is listed.
3. **Parse-time adders must never run on `setProp`. Accepted. The setter hook: not taken.**
   Reproduced: the room reset from B to A, and `setProp('daysOfWeek', [1])` accepted. No adder runs
   on the event `setProp` is called on now, because nothing calls one for it. (An object constraint
   is parsed as events, and adders run on those: part 1.) The opt-in setter keyed by field was written and
   measured at about 90 B more than the fix alone, so premium's patch stays (upheld in the second
   review). One `setResources` warning for both id fields, with no change event: question 6, now
   62 B.
4. **Step 7 misses resize's "away and back", the release states, the order of the drop's work, and
   what Node can't prove. Accepted.** Read against the source, and each holds. Step 7 is now "Not
   doing", with the list. Kept from it for step 0: values recorded inside callbacks, `revert()` inside
   a callback, `resourceEditable` changed in `eventDragStop`, and the cancelled, touch, refused,
   outside and refetched gestures. Not kept: timing against pointerup, the mirror's stop and paint,
   since no remaining step moves work between handlers (reviewer's question 6).
5. **Step 6 needs all six comparisons. Accepted.** Reproduced: after an option change, leaving the
   calendar shows the event again mid-drag. Checked on a copy with the six changed, on twelve
   gestures.
6. **Step 0 would mark working cases `it.fails`, and B2's and B3's boundaries. Accepted.** Step 0 now
   says which specs are ordinary. B2's table is per field, measured, for events, with sources and
   resources beside it. B3's table is per method and flag, and matches the review's: deltas are what's
   blocked. B3's fix takes `null` settings in the same argument position, and was checked on a copy.
7. **B4's callback contract. Accepted.** `info.resource` is absent for an unloaded resource, the extra
   calls are documented, and question 4 asks Adam.

On the review's other notes:

- **Building every scope first loses the early exit.** Accepted, and it was worse than said: 1.8 s per
  call for one event in 1,000 resources. Scopes are built as they're reached.
- **The day table needs a store for every key.** Accepted, in `membership.ts`'s contract.
- **Events with no instance; `create: false`.** Accepted. Both are named as unchanged.
- **Steps 2 and 3 skippable on their own; each part measured without borrowing; what the fallbacks
  must include.** Accepted. See the table of limits, step 5's note on fixtures, and the fallback
  for part 4.
- **Stop at step 6.** Accepted.

Found while checking, not in the review: B6; an array of events with `url: undefined` becoming a JSON
feed; and that any fix for B1 adds bytes, the smallest about 65.

## What the second review changed

The review's verdict was "not ready", with six findings. Both things disputed after the first review
were upheld: premium's `setProp` patch stays, and there's no general suite of timing pins. Each
finding was run again in Node, this time on whole calendars, before it was taken.

1. **The branch already differs from 7.1.5 on a decision. Accepted. It's R1.** Reproduced with
   7.1.5's own modules: `r`, then `b`, allowed there; `b` alone, refused on the branch. The first
   round's comparison gave both sides the same ids and couldn't see it. The finding named one case.
   Running twelve found a second difference, with or without the scheduler: a single event added
   after the recurring ones were expanded. 7.1.5's order, what keeping it takes, and three options
   with sizes are in R1. The plan doesn't pick silently: question 1, proposed B. All twelve rows go
   into step 0 whatever the answer. One row of the first round's table is gone with it: it called the
   branch's answer "today's", and it was the first proposal that matched 7.1.5 there.
2. **B6's fix was incomplete. Accepted.** Reproduced, and it was worse than the finding said: a
   loaded resource called `constructor` breaks every validation with no event in it. The splitter's
   spans, interactions and builder cache get maps without a prototype, and the builders are never
   taken from the object's own inheritance. Checked on a copy for loaded and missing ids. Sized on
   its own: 2 B smaller than today by snippet. **Bounded, as the review allowed:** `__proto__` is
   fixed as an event's missing resource only. A loaded `__proto__` resource, and
   `getResourceById('constructor')` throwing, are the resource store's, are shown in B6, and are not
   fixed here.
3. **`setProp` must keep its first refusal, and the coercions weren't all listed. Accepted.**
   Reproduced on the round's code. The date check is first again, as today, which refuses every name
   an object is born with. The full list is part 1's table, from 372 calls on whole calendars: flags
   become booleans, `display` and the colours become strings, a class that isn't a string becomes
   `''`. Two more than the finding had: `display` given `false` or `0` reads back "false" or "0"
   where it read back "auto", and an invalid array constraint throws. The class warning's text is in
   step 1's test. The statement that no adder runs on `setProp` is narrowed to the event it's called
   on.
4. **Step 5 would start validating selections in a removed resource. Accepted, by leaving selections
   out.** Reproduced: `selectAllow` called with `resource: null`. The loop over unloaded resources
   runs for events only. On 200,000 cases no selection changes. The selection case is listed under
   "Smaller things" and pinned.
5. **Passing the affected events whole fixes a second self-collision. Accepted.** Reproduced on a
   whole calendar: refused today, allowed after. It's kept, listed as a fix, and the comparison now
   draws the resources at the press and now separately and allows exactly that family: 377 to 461
   cases per 100,000.
6. **B2 read a value twice, and `create` would flip. Accepted.** Reproduced both. The value is read
   once. B2 is said to be about refined results, and the two places that keep an input are named.
   `create` is kept as it is in the proposal, and the other choice is option (c) of question 2, with
   what it would do.

The review's answers to the plan's questions:

- **1, the hook.** Kept. The three things that must stay (one read of the data for splitting, the two
  live reads per scope, the last plugin wins) are in part 4 and in step 4a's tests.
- **2, a refiner that needs `null`.** None. Said in part 2, with what a plugin's refiner loses.
- **3, clearing.** Parsing's defaults, per field, before and after step 2: part 1's second table,
  from a run.
- **4, unloaded scopes.** One per missing id, after the loaded ones, in the order first named. Run.
- **5, limits.** 100, 30, 0, 80 and 60 B kept as places to stop and talk. The warning is its own
  commit and its own 62 B: 7 B more than the round before said, because it now names the two fields
  exactly, where `name in EVENT_REFINERS` would also have caught `constructor`. Steps 4a and 4b are
  measured against B6's fix alone, both packages added together, with standard not larger on its
  own. What the fallback must keep is under "Alternatives considered".
- **6, the freeze.** One level deep, checked after `setExtendedProp`, after a later `setProp`, and
  after a revert. Today's values are under "Smaller things".
- **7, the gestures.** Twelve are enough, and they're asserted. The table's last row was wrong and
  is corrected: going to another calendar and back ends in a local drop.

**Disputed: nothing.**

Found while checking, not in the review:

- Validation today takes about a second per hit change with 1,000 resources and 1,000 events in no
  resource, and 50 ms with 100. The first round timed only calendars with every event in a resource.
- Two resources given `id: undefined`: 7.1.5 keeps the first, the branch the last.
- `getResourceById('constructor')` and `event.getResources()` throw for a resource that isn't loaded.

