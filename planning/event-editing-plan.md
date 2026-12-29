# Editing events: `setProp` through parsing, validation by scope, and one calendar identity (2026-12-23)

Status: implemented locally. Opus 5.6 on high reasoning approved the Phase 3 corrections
at d8dbbd650. The proposal below uses 7.2.0 as "today". The decision log and these results
supersede its open questions.

## Implementation results

- D04 covers all known input fields, including resource sources and external drag data.
  An omitted or null create flag allows creation. Event edits use the same field parsers
  as input. Updated extended properties stay frozen. Scheduler keeps its warning for
  resource assignments, directing users to setResources (D21).
- D18 keeps editability checks on gestures. API date changes can move a locked group.
  D22 compares calendar identity across changes to options. The new test changes color
  while the pointer rests on the destination. The old comparison fired leave, remove,
  add and receive. The corrected code fires drop and change.
- D03 uses calendar store order in each resource. All 23 cases below have regression tests.
  D19 checks unloaded assignments and excludes the entire moving group. D20 checks
  unassigned proposals against all bookings. A room's overlap rules apply to both sides
  of each pair, in either direction. Explicit event and source overrides retain precedence.
  D30 covers resource lookup, expansion, filtering and updates to styles under inherited IDs.
- Initial checks on each renderer included 349 event API cases and 114 standard plus 45
  Scheduler validation cases. After review corrections 128 standard and 106 Scheduler
  cases passed on each renderer, including the three previously failing room-level cases.
  The changelog and local documentation queue record compatibility changes. Release replies
  remain queued until the published build is checked.

Minified and gzipped changes in bytes, measured in implementation order. The first two
columns are the standard bundle and Scheduler extension. Phase 2 review fixes landed
between the initial implementation and the last row.

| Step | Standard | Scheduler |
| --- | ---: | ---: |
| Setters and frozen properties | +68 | 0 |
| Missing values | +17 | +8 |
| Programmatic changes | −2 | 0 |
| Resource IDs alone | +13 | +5 |
| Shared scoping vs IDs alone | −66 | +50 |
| Missing assignments and group exclusion | 0 | +13 |
| Unassigned overlap | +1 | +9 |
| Drag identity and assignment warning | +22 | +39 |
| Room defaults and mapped UI correction | +49 | +66 |

The shared scoping step saved 16 bytes combined relative to the ID patch alone.
The later room-default correction fixes an additional D20 case found in review.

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
are new. All six are in 7.2.0 as well, each run on its own modules. B6 is narrower there than on the
branch: see its section.

| | Bug | Where it comes from |
|---|---|---|
| B1 | `event.setProp('constraint' \| 'allow' \| 'class', …)` changes nothing | `setProp` has its own copy of how fields are stored |
| B2 | A field given as `undefined` or `null` isn't treated as missing: `title: undefined` is the title "undefined", `groupId: undefined` puts events in one group, `editable: undefined` locks the event | the refiners run on missing values |
| B3 | `event.moveDates()`, `setStart()` and four more do nothing to an event with `editable: false` | applying a change also checks permission, and the API fakes its way past only part of it |
| B4 | With the scheduler, an event in a resource that isn't loaded is never validated: `eventAllow`, `eventConstraint` and `eventOverlap` are skipped for it | validation loops over the loaded resources, not over the change |
| B5 | An option change during a drag turns the drop into a move "between calendars": `eventLeave` and `eventReceive` fire, `eventDrop` doesn't | a calendar is recognized by its context object, which is rebuilt when options change |
| B6 | With the scheduler, an event that names a resource called `constructor` or `toString` throws in every drag and selection, and in the timeline. On the branch, loading such a resource is enough, with no event in it | resources and events are split into plain objects |

**One more, which is the branch's and not 7.2.0's.** The second review found that the branch already
asks `eventOverlap` and `selectOverlap` about other events in a different order than the release, before
any step here. The third found the same for `eventAllow` and the events of a group, and after a
refetch that gives events in another order. A function that keeps state can then decide differently.
It comes from the stable event and occurrence ids of an earlier phase. It's written up as R1 below,
with what 7.2.0's order is, what each of three choices keeps of it, and a recommendation. It's
question 1.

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

**Size.** By isolated snippets (not builds): `setProp` 70 B more in standard; missing values about
28 B more in standard and 12 B in the scheduler; the API's date methods saved 50 B; validation by
scope with B6's fix saved 42 B in standard and 1 B in the scheduler; the two validation fixes and
the calendar identity are not measured yet, with limits of 80 B and 60 B. Each step has a limit, and
is measured on its own.

## How this was checked

Everything below was run in Node, with Vitest's Node environment, source files imported by path and
`react` aliased to Preact. Premium's source ran against the standard package's built `protected-api`,
as its own unit specs do. The source is as it was at `54876c9e7`. **No browser was used,** so every
result is function level. Step 0 repeats each one in Chromium, on 7.2.0's published bundle and on the
branch.

The first three rounds were against 7.1.5, the release at the time: the code was read at the `v7.1.5`
tag, and in review B1 to B5 were run again on the source extracted from it. **Every claim about the
release has since been run again on 7.2.0's own modules.** What was run, what wasn't, and what came
out differently is under "Run again on 7.2.0" below.

**After the second review, whole calendars were run in Node, on both sides.** The release's source
was extracted from its tag (`git archive`) and its own modules were run: its data manager, event
parsing, recurrence expansion, validation and resource plugin. The branch's were run the same way,
through `createCalendarStore`. The same options and events went into both, and validation was called
as a drag and a selection call it. R1, B6, findings 4 and 5 of the second review, `setProp` and the
resource rows of B2 were all run this way. Still no DOM and no pointer.

**After the third review,** each of its four corrections was run the same way before it was taken:
on the release's modules, on the branch's, and on two copies of the branch's source with parts 1 and 2
written in, one as the round before had them and one as they are now.

Sizes are min+gzip of a snippet holding only the code that changes, before and after. They show
direction. A build decides. Since the third review they're taken with `gzip -cn`, which leaves the
file's name and time out of the header, so two snippets differ only by their code. The rounds before
had the name in, which made every figure 15 to 20 B larger and moved some differences by a byte or
two. Every figure for a step is measured again here. The figures for the alternatives that were
turned down are the earlier ones.

The scripts were scratch files and aren't in the repo. Each step writes its comparison again as a
unit test.

### Run again on 7.2.0

7.2.0 came out after the third review, and main was merged into the branch (`a4f4dcc9a`). Between
the `v7.1.5` and `v7.2.0` tags nothing changed under premium's `resource/`, in `validation.ts`, in
event parsing, in the event store's reducer or in `EventImpl`. What changed near this plan: the
options (`scopeClass`, the toolbar's options, two comparators), the data manager's handling of a
removed option and of `locales`, one line in `EventDragging` that gives the mirror its `scopeClass`,
guards for a view with no active range in `HitDragging` and in slicing, and type aliases in event
source parsing.

Run on 7.2.0's own modules (`git archive v7.2.0`), on whole calendars, with 7.1.5's beside them:

| What | On 7.2.0 |
|---|---|
| B1: the snippet, the field table, `allow` on a drag, every refusal and its warning | as written |
| `setProp`, 31 fields by 12 values: warnings, throws, `eventChange` count, getters | the same as the branch's in all 372 calls |
| B2: every row of the event table, the group of `undefined`, event sources, dragged-in data, the resource rows | as written |
| B2: a `title` getter | one read through `addEvent`. **One read through an `events` array too,** where the branch reads twice (part 2) |
| B3: the whole table, and the locked group mate | as written |
| B4: the table, the mixed lists, a selection in an unloaded resource, question 5's asymmetry, the group mate, `setResources` at the drag's start | as written |
| B5: the twelve gestures of part 6, between two whole calendars, with real option changes | as written |
| B5: which option changes make a new options object | **two differ from 7.1.5** (B5) |
| B6: the matrix | **differs for a resource that's given,** which 7.2.0 drops (B6) |
| R1: rows 1 to 23, the empty-id table of part 4, a partial refetch, a new `events` array | as written, cell for cell |
| An `allow` that isn't a function, at creation. `extendedProps` frozen or not | as written |
| Unsaved edits when `events` changes | undone, on 7.2.0 and on the branch alike |
| Validation's time with events in no resource | measured on 7.2.0's calendars: "What validation costs" |

7.1.5 and 7.2.0 gave the same output everywhere but the two option changes under B5.

Not run again, and why:

- **The random comparisons** (800,000 and 200,000 cases) and the merge counts. They run the
  branch's functions, with the release's id rule put on. Premium's validation and splitter and
  core's validation are the same at both tags, and the id rule was confirmed on 7.2.0's own modules
  by R1's twenty-three rows.
- **Sizes.** They're snippets of the branch's code.
- **B2 for `select()` and resource sources.** Never measured. Step 0 does.

**The branch after the merge.** The merge changed `calendar/Calendar.tsx`, a comment in
`options/options.ts`, `vdom.ts` and the resource timeline's column files, and nothing this plan
reads. The branch's whole-calendar runs were made again on the merged source anyway: 71 tests
passed, and every result is as written here.

## The second pass's three claims

| Claim | Result |
|---|---|
| `setProp('constraint' \| 'allow' \| 'class', …)` leaves `constraints`, `allows` and `className` unchanged, while creating an event with them sets them | **Holds.** It's B1. The full field table is there |
| A selection in one of 1,000 resources with no events makes 1,000 store merges and 1,001 validation calls, with a new `ResourceSplitter` each time | **Holds, exactly.** With no events it costs a few ms. With many events in no resource it costs a third of a second or more. See "What validation costs" |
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
| Resource | two resources with `id: undefined` | both get the id "undefined", so one replaces the other. 7.2.0 keeps the first and the branch the last |
| Resource | `title: undefined`, `eventColor: undefined` | title "undefined", colour "undefined" |
| Resource | `parentId: undefined` | 7.2.0: the parent "undefined". The branch already reads it as no parent (`premium/resource/resource-entries.ts:51`), so nothing to fix there |
| Resource | `eventOverlap: undefined`, `eventEditable: undefined` | its events can't overlap and can't be edited |
| Dragged-in data | `sourceId: undefined` | the source "undefined" |
| Dragged-in data | `create: undefined` or `null` | **no event is created.** `create` defaults to true only when the key is absent |

The resource rows were run on whole calendars, 7.2.0's and the branch's. `select()`'s input and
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
change, covered by the D18 changelog note below.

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
`375`, `405`; at the `v7.2.0` tag `175`, `216`, `266`, `388`, `391`, `421`). One side is kept from
the last hit, and the other is read live from the pressed target and is the newest context.
`buildViewContext` is memoized on the view's options object (`calendar/CalendarInner.tsx:98`), and
any changed option gives a new one. The two contexts share `calendarApi`, `dispatch` and `emitter`.

**On 7.2.0** the same gestures were run with its own `EventDragging`, between two whole calendars,
the option change being a real one through the data manager: `eventColor` given another value, or
`eventDidMount` given a new function. Every trace is the one in these tables and in part 6's. With
the same values given again there's no new context, and no B5.

When it happens: the option has to change after the last time the pointer entered a new cell, and
the change has to make a new options object. Run on 7.2.0 and on the branch, which agree:

| The calendar is given | A new options object |
|---|---|
| another value for an option | yes |
| a new function for a callback (`isInputEqual`, `util/object.ts:127`) | yes |
| one more option | yes |
| one option fewer, where the option has no default | yes. 7.1.5: no, and the old value stayed |
| the same values in a new object | no |
| the same function | no |
| an equal new object for `headerToolbar` | no |
| an equal new `locales` array | no. 7.1.5: yes |

So in React a parent that re-renders with an inline callback does it. An `eventAllow` that sets
state does it on every hover. Not confirmed in a browser.

`ExternalElementDragging` compares contexts too (`interactions-external/ExternalElementDragging.ts:190`),
but only to decide between clearing and setting the same store, so nothing goes wrong there.

### B6. A resource id that's a name on `Object.prototype` throws

Run on whole calendars, with resource a loaded beside the one named. Each cell is the same for a
drag, a selection in a, a selection in the named resource, and `ResourceSplitter.splitProps`, which
the resource timeline renders through.

**On 7.2.0:**

| The id | Given, and an event names it | Given, no event names it | Not given, an event names it |
|---|---|---|---|
| `constructor`, `toString`, `valueOf`, `__proto__` | throws "Cannot set properties of undefined" | fine, but the resource isn't there | throws "Cannot set properties of undefined" |
| `a2` | fine | fine | fine |

7.2.0 never stores such a resource. Its check for a repeated id, `if (!store[resource.id])`
(`premium/resource/structs/resource.ts:83` at the tag), finds the member every object inherits and
takes the resource for a repeat. Nothing warns, and `getResources()` doesn't list it. By the same
lines the children given inside it go with it (read, not run). So giving the resource makes no
difference there: an event that names one of these ids throws either way.

**On the branch,** which does store a resource called `constructor`, `toString` or `valueOf`, since
an earlier phase:

| The id | Loaded, holds an event | Loaded, holds none | Not loaded, an event names it |
|---|---|---|---|
| `constructor`, `toString` | throws "Cannot set properties of undefined" | **throws** "Cannot read properties of undefined" | throws "Cannot set properties of undefined" |
| `valueOf` | throws the same | throws "Cannot convert undefined or null to object" | throws the same |
| `__proto__` | throws | throws | throws "Cannot set properties of undefined" |
| `a2` | fine | fine | fine |

So on the branch a calendar that only loads a resource called `constructor` can't validate anything,
with no event in it. That middle column is the branch's own. The other two are 7.2.0's too.

Cause: `ResourceSplitter` keeps four maps keyed by resource id in plain objects, and each one already
has a `constructor`:

| Map | What goes wrong |
|---|---|
| `splitStores` (`premium/resource/ResourceSplitter.ts:93`) | `splitStores['constructor']` is a function, so the event is stored on it: the first throw |
| `dateSpans` (`:80`) and `splitStates` (`:119`) | the row called `constructor` gets a function as its selection, its drag and its resize: the second throw, and it needs no event. It needs the resource in the store, so 7.2.0 never gets here |
| `eventUiBuilders` (`:25`, `:39`) | the row's settings are built by `Object`, which gives the calendar's settings back, so the resource's `eventColor` and the rest are lost |

Validation makes a splitter and splits the whole calendar on every call, so every drag and selection
is hit. The day table's slicing already uses `Object.create(null)` for this, with the comment
"resource ids are user data".

**What's fixed here:** the four maps and the split's result, in step 4a. Checked on a copy of the
splitter and on the scopes prototype, on the same calendars: nothing throws for `constructor`,
`toString` or `valueOf`, loaded or not, with or without an event; the row called `constructor` gets
its event, no drag, no selection, and its resource's settings; and an event that names `__proto__`,
not loaded, is fine.

**Against 7.2.0 that's more than a crash fixed.** A resource called `constructor`, `toString` or
`valueOf` is in the calendar after step 4a, with its row and its events, where 7.2.0 leaves it out
without a word. The branch already keeps it. Step 4a is what makes it usable. The changelog line
says both.

**What isn't: a loaded resource with the id `__proto__`,** and the resource store's own lookups. The
store is a plain object too (`premium/resource/resource-entries.ts:110`). Seen on the same calendars:

- A loaded `__proto__` resource is never stored. It becomes the store's prototype, and the store
  then lists that resource's own field names as resources: `id`, `parentId`, `title`,
  `businessHours`, `ui`, `extendedProps`. `getResources()` throws. On 7.2.0 it's dropped like the
  other three, and `getResources()` works.
- `getResourceById('constructor')` throws when no such resource is loaded, where it should give
  `null`. So does `event.getResources()` for an event that names one. On 7.2.0 both throw whether
  or not the resource was given, since it's never stored.
- **A loaded `constructor` resource with children shows them when `resourcesInitiallyExpanded` is
  off.** On the branch only: 7.2.0 has no such row. The timeline's rows look a row's expansion up in
  a plain object too
  (`premium/resource-timeline/rows.ts:94`), find the function every object has, and read it as
  "expanded". Found in the third review, which also checked the rest of what the scheduler keys by
  resource id: linking parents and children worked, and row heights are kept by index.

That's the resource data, its API and the timeline's rows, not editing. It's listed under "Smaller
things" for the phase that owns the resource store, tracked apart from this plan, and no step here
depends on it.

Rare, but a crash.

### R1. The branch asks about events in another order than 7.2.0

Not a bug of 7.2.0. A difference the branch has from it, before any step here. Found in the second
review and widened in the third, when the release was 7.1.5. Run again with 7.2.0's own modules
beside the branch's: every cell of the three tables is the same.

**The first twelve fixtures.** One resource, a. `m` is a single event on Monday, in a. `r` and `b`
are on Tuesday: `r` in a, `b` a background event in no resource. `eventOverlap` and `selectOverlap`
log which event they're asked about, and refuse only if the first one they're ever asked about is
`b`. Then `m` is dragged onto Tuesday, and, in a fresh calendar, Tuesday is selected in a. Both gave
the same answer every time:

| | Events, in the order given | 7.2.0 | Branch | Branch, with option B below |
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

**Refetches,** from the third review, with the same `m`, `r`, `b` and the same functions. In rows 13
to 16 one function source gives `m, r, b` the first time and `m, b, r` when `refetchEvents()` is
called, each event with an `id`. In rows 17 to 20 there are two sources, `m` and `r` in the first and
`b` in the second, both weekly, none in a resource:

| | Fixture | 7.2.0 | Branch | Branch, with option B |
|---|---|---|---|---|
| 13 | `r` and `b` single, `r` in a. After the refetch | `b`: refused | **`r`, `b`: allowed** | **`r`, `b`: allowed** |
| 14 | as 13, nothing in a resource | `b`: refused | **`r`, `b`: allowed** | **`r`, `b`: allowed** |
| 15 | as 13, `r` and `b` weekly | `b`: refused | `b`: refused, but by row 1's difference | **`r`, `b`: allowed** |
| 16 | as 14, `r` and `b` weekly | `b`: refused | **`r`, `b`: allowed** | **`r`, `b`: allowed** |
| 17 | two sources, at first | `r`, `b`: allowed | `r`, `b`: allowed | `r`, `b`: allowed |
| 18 | as 17, after the first source alone is refetched | `b`: refused | `b`: refused | `b`: refused |
| 19 | as 18, then `next()` and `prev()`. Function sources | `r`, `b`: allowed | `r`, `b`: allowed | `r`, `b`: allowed |
| 20 | as 19, with array sources | `b`: refused | **`r`, `b`: allowed** | **`r`, `b`: allowed** |

**A group and `eventAllow`,** from the third review. `r` is weekly on Monday and `b` is a single
event on Tuesday, in one group and in no resource. `r` is dragged a day, so both move. `eventAllow`
logs the moving event it's asked about, and refuses only if the first one is `b`:

| | Fixture | 7.2.0 | Branch | Branch, with option B |
|---|---|---|---|---|
| 21 | `r` given. Then `addEvent(b)` | `r`, `b`: allowed | **`b`: refused** | **`b`: refused** |
| 22 | `r`, then `b`, both given | `b`: refused | `b`: refused | `b`: refused |
| 23 | as 21, then `next()` and `prev()` | `b`: refused | `b`: refused | `b`: refused |

**Cause.** Validation walks two lists in the key order of an object, `instances`: the events being
moved (`validation/validation.ts:104`), whose `allow` functions are called in that loop (`150` to
`170`), and for each of them the other events (`120`). A key that looks like a whole number comes
first, in number order. Any other key follows, in the order it was added.

- **7.2.0:** every instance id is a counter (`createEventInstance`, `structs/event-instance.ts` at the
  tag). So the order is the order the instances were made: single events as they were given, then
  each recurring event's occurrences. **Occurrences are made again, with new ids, on every
  navigation. Every event of a source is made again, with new ids, when the source is fetched**
  (`reducers/eventStore.ts:104` to `141` at the tag). A new `events` array keeps the ids of the
  objects it had before. Premium merges "the events in no resource, then the resource's" into one
  object, and the numbers sort back into that same order.
- **The branch:** an event keeps its internal id when a refetch gives it again
  (`data-sources/reconcile.ts:37` to `57`), and an occurrence's id is its event's id and its start
  (`events/recurring-event.ts:159`). The second isn't a number. So single events come first, in the
  order they were first made, then occurrences in the order they were last put in the store. After
  premium's merge, that's the occurrences in no resource, then the resource's.

Three differences come out of that:

1. **In a resource, an occurrence in no resource is asked about before the resource's own,** whatever
   order the events were given in. Rows 1, 8 and 15. Scheduler only.
2. **A single event added after the recurring ones were expanded comes before them.** Rows 6, 11 and
   21. With or without the scheduler. 7.2.0 doesn't keep its own answer here: at the next navigation
   it makes the occurrences again and gives the branch's (rows 7, 12 and 23).
3. **A fetch makes a source's events again on 7.2.0, in the feed's order and after everything made
   before. The branch keeps each event where it first was.** Rows 13 to 16: the feed changes its
   order. Row 20: one of two array sources is refetched, and the next navigation expands by event.
   With or without the scheduler. Row 18 agrees only because the branch, too, puts a refetched
   source's occurrences last until the next navigation.

**Who sees it:** a function that keeps something between calls, or a log of its calls. That's
`eventOverlap` and `selectOverlap` for the other events, and `eventAllow` for the events of a group
that move together (row 21). The round before said `eventAllow` wasn't affected. It is: the moving
events are walked in the same key order. `selectAllow` is called once and isn't. On 800,000 random
cases, the branch's validation run with its own ids and with 7.2.0's id rule gave the same decision
every time, with functions that only log. Those cases have one expansion and no refetch, so they
show differences 1 and 2 and can't show 3.

**The choices:**

| | What | Result | Size |
|---|---|---|---|
| A | Nothing. Pin the branch's order | all three differences stay | none |
| B | A resource's events in the store's own order. Step 4b builds each scope's events in one pass over the calendar's events, in place of the merge | difference 1 gone: 0 different decisions and 0 different traces in 400,000 cases against 7.2.0's id rule. Differences 2 and 3 stay, for the other events and for a group's. Row 15 moves away from 7.2.0's answer: the branch matched it there only because difference 1 hid difference 3 | 1 B more than A by snippet, inside step 4b. The round before said 6 B smaller. That was before B6's whole fix and before explicit empty resource ids were handled (part 4) |
| C | 7.2.0's order exactly, for the moving events and for the others | all three gone | not estimated. Its own step, with its own estimate and limit, if chosen |

**What B promises, and only this: the store's own order as it is at that moment.** Single events
first, by internal id, which is the order they were first made in and survives a refetch. Then
occurrences, in the order they were last put in the store. Run on whole calendars: refetching one of
two weekly sources moves its occurrences last (row 18), and the next navigation puts every occurrence
back in the order of its event (rows 19 and 20, `store/reducers/event-store.ts:61`, `104` to
`115`). A new `events` array with one more event at its front keeps the old events' places, on
7.2.0 too. That's also the order a calendar without the scheduler already uses on the branch.

**What C would need.** A creation number on every instance, apart from its id, so ids stay stable:

- given when a single event is first made, and again to every event of a source each time that
  source is fetched, in the feed's order;
- given again to every occurrence at every navigation, after the single events;
- kept when a new `events` array holds the same objects;
- and a sort by it, of the moving events and of the other events, on every validation.

Each of the four needs its own fixtures, since 7.2.0's order changes at a fetch, at a navigation and
at an array reset by different rules (rows 7, 12, 19, 20 and 23).

**Recommended: B.** It gives the scheduler the order a calendar without it already has, for 1 B, and
removes the one difference the scheduler adds. Difference 2 is an order 7.2.0 itself drops at the
next navigation. Difference 3 is 7.2.0 following the feed's latest order, which the branch gave up
when it began matching events across fetches so their ids and `EventApi` objects survive. C would
bring back a number that's renewed at every fetch and navigation, beside those ids. **Against B:** it
leaves two differences an app can see, and an app whose feed changes its order between fetches, with
an overlap or `eventAllow` function that depends on who's asked first, would need C.

Whatever is chosen, step 0 pins all twenty-three rows, and the changelog says what the order is.
Question 1.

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
  plugin every one of these is refused. D20 corrects this asymmetry in step 5a.
- **A selection in a resource that isn't loaded isn't validated.** Start selecting in resource zz of
  a resource time grid, remove zz, move on into a: the selection keeps zz, and `selectAllow`,
  `selectConstraint` and `selectOverlap` are skipped. B4 for selections. The gesture was read in
  review, not run. The validation call was run here: no `selectAllow` call, and allowed. Not changed
  in this plan: the span `selectAllow` would get has `resource: null`, which no `selectAllow` gets
  today. Pinned.
- **The resource store's own trouble with ids like `constructor` and `__proto__`,** and the
  timeline's expansion lookup: see B6. Not here. They belong with the resource store. So does what
  the branch already does differently from 7.2.0: it keeps a resource with such an id, where 7.2.0
  drops it without a warning.
- **An `events` array reads each input twice on the branch, and once on 7.2.0.** Only an input with
  a getter can tell: a `title` getter that gives "A" and then "B" is the event "A" on 7.2.0 and "B"
  on the branch. The second read is the copy kept to match later arrays
  (`data-sources/reconcile.ts:57`), from an earlier phase. Found when the plan was run again on
  7.2.0. [D31](decisions/5-phases-1-to-4.html#D31) keeps the two reads. The specs
  that need one read use `addEvent`.
- **An event created with an `allow` that isn't a function throws at its first drag:** "subjectAllow
  is not a function". `allow: false`, `0`, `''`, `'x'`, `1` and `true` were run, on the branch and on
  7.2.0. The value is stored as given (`events/event-ui.ts:84`) and called
  (`validation/validation.ts:167`).
  TypeScript refuses all of them in an event's input. Not changed: parsing isn't touched. `setProp`
  doesn't follow parsing for the falsy ones: part 1.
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
100 unassigned events cost 50 ms or more per hit change, and 1,000 cost a third of a second or
more. The prototype merges nothing, and only looks at the resources the change is in.

**"Today" in this table is the branch's copy of the function,** which loops and merges as 7.2.0's
does. 7.2.0's own was timed on whole calendars with 1,000 resources and only the events in no
resource, on a quieter machine, three calls each, a drag and a selection alike:

| Events in no resource | 7.2.0, per call |
|---|---|
| 0 | about 1 ms |
| 100 | 44 to 63 ms |
| 1,000 | 325 to 333 ms |

So the slow case is the release's too. The table above has 5,000 more events and a busy machine,
which is where its second or more comes from.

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
- **Unsaved edits are undone when `events` changes,** as in 7.2.0.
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
    // what an event given only this field has. Null or undefined: what one never given it has.
    // A falsy `allow` too, where parsing would store a value that validation then calls
    let source = createEventUi(
      val == null || (name === 'allow' && !val) ? {} : { [name]: EVENT_UI_REFINERS[name](val, name) },
      this._context,
    )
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
other 100 are all in this table. "Today" here is the branch's `setProp`. 7.2.0's own, given the same
372 calls, has the same warnings, throws, `eventChange` counts and getters in every one:

| Call | Today | After |
|---|---|---|
| `setProp('constraint', value)` | nothing | stored as parsing stores it (B1): a string or number as a group id, an object or an array of objects as events. An array of anything else throws, as creating an event with it does |
| `setProp('allow', value)` | nothing | a function is stored (B1). `null`, `undefined`, `false`, `0` and `''` clear it: see below |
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
same function. **With one exception, `allow` given `false`, `0` or `''`.**

**A falsy `allow` clears it, which is not what parsing does.** An event created with `allow: false`
stores `false`, reads back `null` from `event.allow`, and throws "subjectAllow is not a function" at
its next drag (see "Smaller things"). The round before had `setProp` do the same, while its table
said a falsy value clears. Found in the third review, and run on a copy of the source with the
round's code: after `setProp('allow', false)`, `0` or `''`, the getter gave `null` and the next drag
threw. With the condition above, on a second copy: nothing is stored, the getter gives `null`, and
the drag is validated and allowed, from an event that had no `allow` and from one whose `allow`
refused everything. Step 1's test validates a drag after each of the five clearing values.

A value that's truthy and not a function (`'x'`, `1`, `true`) is still stored as parsing stores it,
and still throws at the next drag, as an event created with it does. Refusing those too would be
8 B more by snippet and a second exception. Not proposed.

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

**Premium's patch stays.** Keeping it was disputed in the first review and upheld in
the second. Its tests stay too: `setProp('resourceEditable', …)` works (#5166), and
`setProp('resourceId' | 'resourceIds', …)` is refused with no `eventChange`. In a separate Scheduler commit,
assert that each refused call warns once and recommends `setResources` instead of `setExtendedProp` (D21).

**Size:** 70 B more by snippet (695 B to 765 B). The fix has to add the member list and the call.
The falsy `allow` is 11 B of it.

### 2. Missing values, if Adam agrees

One condition, where the bug is. The value is read once, and today's `in` stays:

```ts
// options/refine.ts
for (let propName in refiners) {
  // `in`, as today: an input that isn't an object still throws here
  let val = propName in input ? input[propName] : null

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
one read, the earlier wording stored "B" from two, and this stores "A" from one. That's through
`refineProps` and through `addEvent`, on 7.2.0 and on the branch. An `events` array is different on
the branch, and not because of this plan: the branch reads each input twice, once for the copy it
keeps to match later arrays (`data-sources/reconcile.ts:57`) and once to parse, so there the title
is "B" before and after. 7.2.0 reads it once there too, and stores "A". See "Smaller things". The
specs use `addEvent`.

**`in` stays, because an input may not be an object.** `constraint: ['a']` is parsed as an event
whose input is the string "a", and `'display' in 'a'` throws. The round before read `input[propName]`
with no `in`, which doesn't throw for a string. Found in the third review, and run on the two
copies: with the round's line, an event created with `constraint: ['a']` got a constraint with no
start and no end, which any drop passes. With `in` kept, it throws at creation and in `setProp`, as
creation does today. `[1]` and `[null]` the same.

It covers all six callers: events, event sources, resources, resource sources, `select()`'s input and
the data of an element dragged in. That's every row of B2's two tables but one. Whether sources and
resources are in is question 2. If they're not, `refineEventDef` passes a flag and the others keep
today's.

**`create` is kept as it is.** It's the one field where "not given" does more than "given as
nothing":

```ts
// interactions/drag-meta.ts, in parseDragMeta
create: refined.create ?? !('create' in raw), // only a missing key means yes
```

That's today's reading: with the key there, `Boolean` of the value, and `true` without it. The
value was already read and refined once, and this line doesn't read it again. Run through
`parseDragMeta` for `{}`, `false`, `true`, `null`, `undefined`, `0`, `''` and `'no'`: the same as
today for each. Without this line, `create: null` and `create: undefined` would start adding an
event and firing `eventReceive` after `drop`, and the drag would be validated as an event where
today it's validated as a selection. If Adam wants `create` in as well (question 2, (c)), the line
is `refined.create ?? true`, step 2's two expectations for `null` and `undefined` turn to "creates",
and it's in the changelog, with both traces pinned first.

The round before had `'create' in raw ? Boolean(raw.create) : true`, which reads the value a second
time. Found in the third review, and run through `parseDragMeta` with a `create` getter that gives
`false` and then `true`: today, one read and no event; the round's line, two reads and an event;
this line, one read and no event. A getter that gives `null` and then `true`: the same three.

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

**Size,** by snippet: `refineProps` and `create`, 14 B more (242 B to 256 B), 4 B of it for the two
corrections of the third review. `setProp`'s part, 14 B more (765 B to 779 B). Premium's, 12 B more
(268 B to 280 B). So 28 B in standard against a limit of 30 B. If a build puts it over, `setProp`'s
part waits for a later step, the five fields together, and step 1's expectations and docs stay as
they are.

### 3. API date changes ignore editability flags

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

**Size:** saved 50 B by snippet (263 B to 213 B).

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
- **Inside a scope, the reads that are live today stay live, and stay inside the loops:** the
  selection's settings; the calendar's events when looking up the event to hand an `allow` function
  (`validation/validation.ts:80`, `148`, `188`); and the `EventApi` an overlap function gets for
  another event, which is the calendar's live one (`validation/validation.ts:138`,
  `api/live-api.ts:44`). Seen in the third review: renaming event y inside the call about x, and the
  call about y gets the new title. None of these lookups is hoisted out of its loop.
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

  // split once, for those resources only. An event in no resource is in each of them, and so is
  // one whose resource ids include ''
  let eventStores = splitEventStoreByResource(data.eventStore, keys, true)
  let mutatedStores = interaction && splitEventStoreByResource(interaction.mutatedEvents)
  let affectedStores = interaction && splitEventStoreByResource(interaction.affectedEvents) // step 5 removes this

  function isValidIn(key: string, resource: Resource | undefined): boolean {
    return isValidInScope({
      scope: {
        // in the store's order, which is the order overlap functions are asked in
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

**The order of resources** is the branch's today, and 7.2.0's. **The order of events inside a resource** is the
store's own (R1, option B). With option A the one line differs: the split leaves unassigned events
in their own store, and a scope's events are
`mergeEventStores(unassigned, eventStores[key] || EMPTY_EVENT_STORE)`, as in today's function.

**An event whose resource ids include `''` blocks in every resource, as today.** `resourceIds: ['']`
and `['', 'z']` are kept as given by parsing (`premium/resource/event-resource-parse.ts:11`). Today's
splitter files such an event under the key `''`, and the merge puts everything under `''` into every
resource's events (`premium/resource/ResourceSplitter.ts:65`, `premium/resource/validation.ts:16`).
The round before sent an event to every resource only if it had no resource ids at all, so these
two were skipped. Found in the third review, and run on whole calendars, with a blocker on Tuesday,
`eventOverlap: false` and `selectOverlap: false`, a selection of Tuesday in a and a drag of
Monday's event there:

| The blocker's `resourceIds` | 7.2.0 | Branch | Option B, the round before | Option B, now |
|---|---|---|---|---|
| `['']` | refused | refused | **allowed** | refused |
| `['', 'z']` | refused | refused | **allowed** | refused |
| `[]` | refused | refused | refused | refused |
| `['z']` | allowed | allowed | allowed | allowed |

The same for the drag and the selection in every cell. The condition is on the event's keys, in
`splitEventStoreByResource` below. Option A doesn't need it: it still merges the `''` store in.

**Compared with today's function,** on random cases. Every case has three resources with random
settings, up to eight events in none, one, two or three resources or an unloaded one, with groups,
second occurrences, constraints of every kind, `overlap`, and `allow`, `eventOverlap` and
`selectOverlap` functions that log each call with its arguments (the span's dates and `allDay`,
whether it has a `resource`, the event's title, its occurrence and its dates). The change is a
selection, a drag with or without a resource change, or a drop from outside. Resource ids are
`a, b, c`; `1, 2, 3`; `2, 1, a`; or `b, 10, 9`. Since the third review an event's resources are also
drawn from `['']`, `['', 'zz']`, `['', a]` and `[b, '']`, and the table is from a run with those in:

| Today's function, run with | Against | Cases | Different decisions | Different traces |
|---|---|---|---|---|
| the branch's ids | the merge (option A) | 800,000 | 0 | 0 |
| the branch's ids | the store's order (option B) | 800,000 | 0 | 203 to 258 per 100,000: R1's difference 1, removed |
| 7.2.0's id rule, single events all made before the expansion | the store's order (option B) | 400,000 | 0 | **0** |
| 7.2.0's id rule, some single events made after it | the store's order (option B) | 400,000 | 0 | 786 to 866 per 100,000, every one in a case with such an event: R1's difference 2, which stays |
| 7.2.0's id rule | option B as the round before had it, without the `''` condition | 160,000 | **855 to 980 per 100,000** | more |

Before those four arrays were in, the first row was also run on 1,600,000 cases, with 0 and 0.

"7.2.0's id rule" is the same stores with every instance id replaced by a counter, in the order 7.2.0
makes them. That the rule is 7.2.0's was checked on whole calendars: R1's tables are 7.2.0's own
modules, and their last column is this prototype on the branch's. The rule is 7.1.5's too, which is
what these runs were made against. They weren't made again.

**What this comparison can't show:** R1's difference 3. The cases have one expansion and no fetch,
so nothing in them is ever made a second time. Rows 13 to 20 of R1 are what covers a refetch, on
whole calendars.

**Step 4b's committed comparison** runs today's function with the instance ids replaced by counters
in the store's order, against the new one with the branch's ids, and requires the same decision
and the same trace in every case. With option A it runs both on the branch's ids. Renumbering in the
store's order checks the split and the scopes. It can't show a refetch difference either, and
doesn't need to: R1's rows are specs of their own.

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
  // an event whose keys include '' goes in every one of `keys`. For validation's other events only
  isUnassignedInAll?: boolean,
): { [key: string]: EventStore } {
  let stores: { [key: string]: EventStore } = Object.create(null)
  let { defs, instances } = eventStore
  let getKeys = (def: EventDef): Iterable<string> => (
    isUnassignedInAll && getDefResourceKeys(def).includes('') ? keys : getDefResourceKeys(def)
  )

  for (let defId in defs) {
    for (let key of getKeys(defs[defId])) {
      if (!keys || keys.has(key)) {
        (stores[key] || (stores[key] = createEmptyEventStore())).defs[defId] = defs[defId]
      }
    }
  }

  for (let instanceId in instances) {
    let instance = instances[instanceId]

    for (let key of getKeys(defs[instance.defId])) {
      if (stores[key]) {
        stores[key].instances[instanceId] = instance
      }
    }
  }

  return stores
}
```

`getDefResourceKeys` gives `['']` for an event with no resource ids, so "its keys include `''`"
covers both an event in no resource and one that names `''`. The moving events and the affected ones
are split without the flag, as today: an event in `['', 'z']` that's dragged is checked in `''` and
in `z`.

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

**Size,** by snippet, for 4a and 4b together with all of B6's fix: premium saved 1 B (1,098 B to
1,097 B) and core saved 42 B (277 B to 235 B). B6's fix alone, on today's code, is 2 B smaller than
today (1,096 B), so 4a and 4b come out 1 B larger in premium and 42 B smaller in core than fixing B6
and stopping there. **Option B no longer saves bytes against option A:** A is 1,096 B and B is
1,097 B. Before the `''` condition B was 1,088 B. The third review measured the same three figures.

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
press and in the calendar now drawn separately, so they can differ. Run again after the third
review, with the explicit `''` arrays in:

- 3,110 to 3,129 decisions change per 100,000, and another 2,080 to 2,231 keep their decision with a
  different trace. (Without those arrays: 3,991 to 4,015 and 1,875 to 1,968, which the third review
  ran again and got.)
- **Every one** is in one of two families: an event of the change is in an unloaded resource, or an
  affected occurrence is among a scope's other events today, because it isn't in that scope's part of
  the affected events. The second family is the two cases above, and 550 to 682 cases per 100,000. No
  case changes outside the two.
- No selection changes, in decision or in trace.
- With the loop for everything, 3,777 more cases per 100,000 changed, every one a selection in an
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
    of the merge. The filter keeps an event that's in the resource or whose keys include `''`, the
    same condition as part 4's;
  - for step 5: the whole affected set taken out, and the splitter given the unloaded keys of the
    change, so the loop reaches them: each missing id its own scope, after the loaded ones, in the
    order the change first names them.

  By snippet the first three are 26 B more than today in premium (1,098 B to 1,124 B), against 1 B
  saved for 4a and 4b. The made-up props and the per-call splitter stay.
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
| 1 | standard 70 B more | 100 B |
| 2 | standard 28 B more (14 B for `refineProps` and `create`, 14 B for `setProp`), scheduler 12 B more | standard 30 B, scheduler 15 B. Over it in standard: `setProp`'s part waits |
| 3 | standard saved 50 B | not larger |
| 4a and 4b together, with B6's fix | standard saved 42 B, scheduler saved 1 B. Against B6's fix alone: standard saved 42 B, scheduler 1 B more | measured against a build with B6's fix alone: the two packages' gzip sizes added together not larger, and standard on its own not larger. Over it: the patch-only fallback |
| 5 | scheduler about 40 B more (not measured) | 80 B |
| 6 | standard about 30 B more (not measured) | 60 B |
| The `setResources` warning (D21), its own commit | scheduler 60 B more | 70 B, and not counted in any step above |

The limits for steps 1, 2, 3, 5 and 6 are where to stop and talk, not targets. Step 4's is a rule.
"B6's fix alone" is built first, on its own branch commit, so there's a number to compare with: by
snippet it's 2 B smaller than today.

0. **Specs only.** No source change. Ordinary `it` for what works today. `it.fails` only for what a
   later step changes, each confirmed in Chromium on 7.2.0's bundle first, but for one of B6's,
   which is the branch's own. The browser specs use
   what the suites already have: `pointForEmptyDate` and `pointForEventOnDate` for where to press,
   `pointer.press` with moves of one step, and `waitForSettle()`. What a browser can't see is
   checked in Node: the store actions a drag sends in passing, and the mirror's flag to animate
   back.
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
     and left out. An ordinary spec for an input whose `title` is a getter, added with `addEvent`:
     read once. Not through an `events` array, which the branch reads twice where 7.2.0 reads
     once (part 2). A Node spec
     through `parseDragMeta` for a `create` getter that gives `false` and then `true`: read once, no
     event.
   - B3: `it.fails` for the bold cells of B3's table and for the locked group mate. Ordinary specs for
     the other cells. `allDay` is given in each, so the dates are what's tested. One more for an
     event moved by the API and then read in another time zone.
   - B4: three `it.fails` in dayGrid, one each for `eventAllow`, `eventConstraint` and
     `eventOverlap: false`, so one refusal can't hide another. One for an event in `['zz', 'a', 'yy']`
     in a resource view, asserting the calls, their order, and that `'resource' in info` is false in
     the last two. One for the group with a mate in no resource. One for `setResources` in
     `eventDragStart`. An ordinary spec for a selection in a removed resource: no `selectAllow` call,
     and allowed. It counts the calls for the destination hit only, after zz is removed, since the
     hits before it are validated with zz still there. Ordinary specs for a blocker whose
     `resourceIds` is `['']` and `['', 'z']`: a selection and a drop in a are refused.
   - B5: `it.fails` for resting, for one more cell, for leaving, and for leaving and coming back,
     each with `setOption` during the drag. Ordinary specs for a real transfer, on another date and on
     the same date, with and without an option change in either calendar, and for going to another
     calendar and back, which ends in a local drop. One through the React component with an inline
     callback prop and a parent that re-renders. `fullcalendar-w-react`'s class only changes an
     option when told to, so it gets the `setOption` form.
   - B6: `it.fails` for a resource called `constructor`, loaded with no event, with a selection and a
     drag in dayGrid; for an event in it, rendered in a resource timeline; and for an event that
     names `toString` or `__proto__` with no such resource loaded. The first fails on the branch
     only. On 7.2.0's bundle it's read the other way: no throw, and `getResources()` without the
     resource. The other two are confirmed on 7.2.0's bundle like the rest.
   - R1: the twenty-three rows of R1's three tables. Rows 1 to 20 each as a drag and as a selection,
     asserting the events the overlap function was asked about, in order, and the decision. Rows 21
     to 23 as a drag of the group, asserting the events `eventAllow` was asked about. First run on
     7.2.0's bundle, to confirm the 7.2.0 column in a browser. Rows 1 and 8 are `it.fails` if
     question 1's answer is B or C, and row 15 if it's B. Rows 6, 11, 13, 14, 16, 20 and 21 too if
     it's C. The rest are ordinary, with the branch's answer.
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
       resources (D20). Mark the two incorrectly allowed cases as `it.fails` until step 5a;
     - `Object.isFrozen(event.extendedProps)` after parsing, and that an object inside it isn't
       frozen. `it.fails` for the same after `setExtendedProp`, after a `setProp` that follows it,
       and after reverting that `setProp`.
   - A Node spec file per part, importing source by path, with the stub context the experiments used.
   - Record the DOM-snapshot baseline.
1. **`setProp` stores what parsing stores** (B1). The `extendedProps` object a change makes is frozen.
   The unit test is the strict table: every field and value, today's `setProp` against the new one,
   warnings, throws, `eventChange` count, def and getters, with part 1's table as the only
   differences allowed; the new one against an event created with the value, with the falsy `allow`
   as the one exception; a drag validated after `setProp('allow', …)` with each of `null`,
   `undefined`, `false`, `0` and `''`, on an event whose `allow` refused; the class warning's text;
   the event in "room B" given an object constraint; and random sequences of calls. B1's specs and
   the freeze specs become `it`.
2. **Missing values** (B2), if Adam agrees, for the objects he names, with `create` as he answers.
   Before the condition changes, every refiner table is run on random inputs with and without `null`
   and `undefined`: an input without them must give the same refined result, and one with them must
   give what the same input gives with those keys deleted. Inputs with getters are in it, and each
   getter must be read once, `create` through `parseDragMeta` included. An input that isn't an
   object must still throw: `constraint: ['a']`, at creation and in `setProp`. B2's specs become
   `it`. With answer (c) to question 2, the two expectations for `create: null` and
   `create: undefined` are "creates". A CHANGE line in the changelog names every field whose result
   changes.
3. **The API doesn't ask permission** (B3, decided in D18). The comparison above, as a unit test,
   before the made-up settings are deleted. B3's specs become `it`.
4. **Validation by scope,** in two commits.
   - **4a. `membership.ts`,** with the splitter and the day table's slicing onto it, and the
     splitter's maps without a prototype. Before the old copies are deleted: on random stores and key
     sets, the same stores per key, with the same events in the same order. B6's specs become `it`.
     Nothing else may change, and the DOM snapshots say so.
   - **4b. Scopes,** with today's results and traces: unloaded resources still skipped, affected
     events still split by resource. Before `isPropsValidWithResources` is deleted, both run on the
     random cases of part 4 and must give the same decision and the same trace, with the ids as part
     4 says for the option chosen in question 1. The cases include events whose resource ids hold
     `''`. R1's rows 1, 8 and 15 become `it` with option B. Unit tests for each rule in one scope,
     for which scopes a change gets and in which order, and for the three things about the hook that
     stay.
5. **The two validation fixes:** an event in an unloaded resource is checked (B4), and the affected
   events are passed whole. B4's specs, the group's and the `setResources` one become `it`. The
   selection spec stays as it is. The comparison runs once more, with the resources at the press and
   now drawn separately, and may differ in decision or trace only in part 5's two families. If step 2
   was left out, a fixture's unassigned event leaves `resourceId` out, since `resourceId: undefined`
   is then still the resource "undefined".
**5a. Symmetric overlap checks ([D20](decisions/5-phases-1-to-4.html#D20), decided 2026-12-29).**
After step 5, change only the set of other events considered for overlap. An unassigned event
or selection checks the whole event store in store order. An assigned event checks its own
resources and unassigned events as before. Exclude all affected occurrences in either direction.
Keep a single unassigned scope for constraints, business hours and allow callbacks. Do not
duplicate the moving event into every room. Preserve normal short-circuiting on rejection.

- In ordinary `timeGridWeek` with Scheduler, promote both D20 failures to passing specs.
  With overlap disabled, refuse assigned onto unassigned, the reverse, unassigned onto
  unassigned, and same-room moves. Allow a move between times occupied by disjoint rooms.
  An unassigned selection must check assigned and unassigned meetings alike.
- With overlap callbacks, check an existing multi-room occurrence once for an unassigned
  proposal. Include missing room IDs and grouped moves. Compare against step 5, allowing
  differences only from newly considered overlap candidates and resulting short-circuits.
  Keep D19's removed-resource selection case unchanged.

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
- **The order events are asked about differs from 7.2.0's in two cases whatever is chosen,** short
  of option C: a single event added after the recurring ones were expanded, until the next
  navigation, and a source fetched again with its events in another order (R1). Both reach
  `eventOverlap` and `selectOverlap` for the other events and `eventAllow` for a group's. Only a
  function that keeps state can tell. It gets a changelog line.
- **More calls after step 5.** `eventAllow` for each unloaded resource, with no `info.resource`, and
  overlap functions for events in it. An app with events in resources that never load gets calls it
  never got, and a drag it used to get may now be refused.
- **`setProp` reads a value as parsing does.** `setProp('editable', 'false')` reads back `true` where
  it read back the text, and `setProp('color', 0)` reads back "0". What the event does is the same.
  An invalid constraint, an array of things that aren't objects, throws where it was ignored. An
  `allow` that's truthy and not a function is stored, and the next drag throws, as for an event
  created with one.
- **B2 changes what an input means.** `title: null` is an empty title, not "null". `allDay: null` is
  guessed from the dates, not `false`. `editable: null` inherits, not `false`. An array of events with
  `url: undefined` is an array source, not a feed. Someone may rely on one. A plugin's refiner no
  longer sees `null`.
- **B6 is fixed for splitting, not for the resource store.** A resource called `constructor` works in
  validation and in the timeline's split after step 4a. `getResourceById('constructor')` with no
  such resource still throws, a resource called `__proto__` still isn't stored, and a `constructor`
  resource with children still shows them with `resourcesInitiallyExpanded` off. Step 4a's specs
  must not suggest otherwise. Against 7.2.0, a resource with such an id now shows up at all: it was
  dropped there, and an app that got away with one sees a new row.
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

- B1, B3, B4, B5 and B6 fixed, and B2 if agreed, each with a spec that failed before and was
  confirmed on 7.2.0. B6 within the bounds its section gives, with its loaded-resource spec failing
  on the branch only.
- R1 answered, with all twenty-three rows pinned and the order written in the changelog.
- Every comparison of old against new passes, strictly, before the old code is deleted.
- No stored value, getter, callback, callback argument or callback order changes outside the lists in
  parts 1 to 6. No DOM snapshot changes. No render-hook count higher.
- Every step is within its limit, on its own.
- Validation's order of calls, and the drag classes' actions and callbacks, have Node tests.

## Docs and changelog owed

For `fullcalendar-evals/queues/docs-changes-big-refactor.md`, when each step lands:

- `Event::setProp`: `constraint`, `allow` and `class` take effect; a value is read as in the event's
  input, so a flag becomes a boolean and a colour a string; `null` clears a field, and any falsy
  value clears `allow`. (`docs/event-object`, `docs/Event-setProp`)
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
- `eventOverlap` and `selectOverlap`: the order the function is asked about other events, and
  `eventAllow`: the order it's asked about a group's events, as question 1 settles it.
  (`docs/eventOverlap`, `docs/selectOverlap`, `docs/eventAllow`)
- D20 changelog and overlap docs. Unassigned events and selections now check all rooms.
  Previously accepted overlaps may be refused and overlap callbacks may see additional events.
- Nothing for step 6: its visible change is a fix.

`standard/CHANGELOG.md`, under "unreleased": a FIX line each for B1, B4, B5 and B6, with step
5's two self-collisions in B4's line; a CHANGE line each for B2, B3, the frozen `extendedProps`,
`setProp`'s reading of values, and the order of R1; and a line under the internal notes for
`validationScoper`. B6's line also says that a resource called `constructor`, `toString` or
`valueOf` is kept, where 7.2.0 dropped it without a warning.

No ticket was looked up for these six. Search before writing the changelog lines, and queue replies
in `queues/ticket-updates.md`.

### D18 after release

Ship as a v7 bug fix. In the changelog, call out that API date methods can now move locked group
members too. Apps relying on the old behavior need to guard their own calls.

Once released, verify each reproduction against the published build and update each issue with
the first fixed version, a changelog link and whether its workaround can be removed.

- [ ] [#6321](https://github.com/fullcalendar/fullcalendar/issues/6321) — event-level `editable: false` blocks `setDates`.
- [ ] [#6735](https://github.com/fullcalendar/fullcalendar/issues/6735) — read-only calendars need programmatic `setStart` and `setEnd` updates.
- [ ] [#7858](https://github.com/fullcalendar/fullcalendar/issues/7858) — `durationEditable: false` blocks programmatic date changes.

## Questions for Adam

Each has a proposed answer. "Reviewed" is what the third review said.

1. **R1: the order `eventOverlap` and `selectOverlap` are asked about other events, and `eventAllow`
   about a group's events.** The branch differs from 7.2.0 in three cases. Only a function that
   keeps state between calls, or logs them, can tell. Which?
   - **A.** Leave the branch's order, and pin it. No code. All three stay.
   - **B.** A resource's events in the store's own order. Removes the one the scheduler adds (an
     occurrence in no resource asked about before the resource's own). Two stay: a single event
     added after the recurring ones were expanded, where 7.2.0's own answer changes at the next
     navigation, and a source fetched again with its events in another order, where 7.2.0 follows
     the new order and the branch keeps the first. 1 B more than A.
   - **C.** 7.2.0's order exactly. A creation number on every instance, renewed at every fetch and
     navigation, and a sort on every validation. Removes all three. Its own step, not estimated.

   Proposed: **B.** Reviewed: B, with the two that stay said.
2. **B2: is a known field given as `null` or `undefined` the same as not given?** For which objects:
   - **(a)** events only;
   - **(b)** everything an app passes (events, event sources, resources, resource sources, `select()`,
     dragged-in data), except dragged-in `create`, which keeps today's reading;
   - **(c)** everything, `create` too: `create: null` or `undefined` then adds an event and fires
     `eventReceive`, where today it adds nothing.

   Proposed: **(b).** Reviewed: (b), keeping "drop only" for a `create` given as `null` or
   `undefined`.
3. **B3, [D18](decisions/5-phases-1-to-4.html#D18), decided 2026-12-29 — A.** Keep editability
   restrictions on user gestures. API date changes apply to locked events, including group members.
4. **B4, [D19](decisions/5-phases-1-to-4.html#D19), decided 2026-12-29 — A.** Validate each
   distinct resource ID in the proposed event change, including unloaded IDs. Check each missing
   ID separately against events with that ID and unassigned events. Call `eventAllow` once per
   missing ID with `info.resource` omitted. Selections in a removed resource remain unchanged.
5. **D20, decided 2026-12-29.** For overlap checks an unassigned event spans all resources
   in either direction. Apply the same rule to unassigned selections. Keep disjoint rooms independent.
6. **[D21](decisions/5-phases-1-to-4.html#D21), decided 2026-12-29 — A.** Recommend
   `setResources` once per refused `setProp` call for either `resourceId` or `resourceIds`.
   Keep the event unchanged and fire no `eventChange`.
7. **[D22](decisions/5-phases-1-to-4.html#D22), decided 2026-12-29 — A.** Keep the drag and
   resize classes. Fix B5 by comparing `CalendarApi` references in all six identity checks.
   [Create a planning ticket](refactor-phasing.md#end-of-plan-ticket-checklist) for restructuring
   after the last decision.

Not a question any more: premium's patch of `setProp` stays. Replacing it with a plugin hook measured
about 90 B more, and the second review agreed to keep it.

## What the first review changed

The three reviews were made when the release was 7.1.5. Where these three sections name the
release, the claim was run again on 7.2.0 and the number changed to match. The places where 7.2.0
came out differently are marked, and listed in the last section.

The review's verdict was "not ready". Each finding was run again in Node before it was taken.

1. **Step 4 changes callback order and can reverse a decision. Accepted.** Reproduced: the two cases
   in part 4's table, and 385 to 1,888 different traces per 200,000 on the first prototype. The
   design changed: the resources are visited in the key order of `{ '': null, ...resourceStore }`,
   the events are split once and merged unassigned-first, and the comparison is the whole interleaved
   trace with arguments, over four id sets. Zero differences on 1,600,000. (Against the branch. The
   second review found the branch itself differs from the release: R1.)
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
   60 B.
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
   calls are documented. D19 confirms this behavior.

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

1. **The branch already differs from 7.2.0 on a decision. Accepted. It's R1.** Reproduced with
   7.2.0's own modules: `r`, then `b`, allowed there; `b` alone, refused on the branch. The first
   round's comparison gave both sides the same ids and couldn't see it. The finding named one case.
   Running twelve found a second difference, with or without the scheduler: a single event added
   after the recurring ones were expanded. 7.2.0's order, what keeping it takes, and three options
   with sizes are in R1. The plan doesn't pick silently: question 1, proposed B. All twelve rows go
   into step 0 whatever the answer. One row of the first round's table is gone with it: it called the
   branch's answer "today's", and it was the first proposal that matched 7.2.0 there.
2. **B6's fix was incomplete. Accepted.** Reproduced, and it was worse than the finding said: a
   loaded resource called `constructor` breaks every validation with no event in it. (On the
   branch. 7.2.0 drops such a resource, so there it takes an event that names one.) The splitter's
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
  commit and its own 60 B: 6 B more than the round before said, because it now names the two fields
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
  (That was the branch's copy, with 5,000 more events. 7.2.0's own calendars: about a third of a
  second, and 44 to 63 ms.)
- Two resources given `id: undefined`: 7.2.0 keeps the first, the branch the last.
- `getResourceById('constructor')` and `event.getResources()` throw for a resource that isn't loaded.
  On 7.2.0, for one that's given too.

## What the third review changed

The review's verdict was "ready with the changes listed". The steps and the scope hook stand. Of the
second review's findings, 2 to 5 are settled, and 1 and 6 in part. It had four blockers, each with
an exact correction, and this was the last full review. Each blocker was run in Node before it was
taken: on 7.2.0's modules, on the branch's, and for parts 1 and 2 on two copies of the branch's
source, one with the round's code and one with the correction.

1. **R1 understated the difference. Applied as stated.**
   - Reproduced the refetch: a function source that gives `m, r, b` and then `m, b, r`. 7.2.0 asked
     about `b` first and refused in all four fixtures. The branch asked `r`, then `b`, and allowed
     in three. Option B allowed in all four. That's rows 13 to 16. One cell isn't as the review has
     it: with `r` weekly in a and `b` weekly in none (row 15), the branch refuses too, by difference
     1. The review's "weekly did the same" holds with nothing in a resource (row 16).
   - Reproduced the group: `r` weekly and `b` single added later, in one group, `r` moved a day.
     7.2.0 asked `eventAllow` about `r`, then `b`, and allowed. The branch and option B asked about
     `b` first and refused. Rows 21 to 23.
   - Both fixtures are in step 0. R1 says A and B both keep the refetch and group differences. B is
     defined as the store's own order at that moment: single events by internal id, then occurrences
     in the order they were last put in the store, with what a partial refetch and a navigation do
     to it. C is defined as 7.2.0's order for the moving events and the others, renewed at a fetch
     and at a navigation and kept at an array reset, on a number apart from the stable ids, as its
     own step with its own estimate if chosen. The sentence that `eventAllow` isn't affected is
     corrected. Question 1 is rewritten.
   - Added, to check the review's answer 2: rows 17 to 20, two weekly sources with the first
     refetched alone. Refetching moves its occurrences last on both sides, and the next navigation
     puts them back. With array sources 7.2.0 doesn't put them back and the branch does: row 20, one
     more case of difference 3.
2. **Option B skipped a blocker with an explicit empty resource id. Applied as stated.** Reproduced
   on whole calendars for `resourceIds: ['']` and `['', 'z']`: refused on 7.2.0 and the branch,
   allowed by the round's option B, as a selection and as a drag. The split of the other events now
   sends an event to every resource of the change when `getDefResourceKeys(def).includes('')`, and
   the fallback's filter has the same condition. All four refusals are back. The generator has both
   arrays, and `['', a]` and `[b, '']` too: 800,000 cases with 0 different decisions, and 0
   different traces against 7.2.0's id rule where every single event is made before the expansion.
   The round's version on the same cases: 855 to 980 different decisions per 100,000. Sizes with
   `gzip -cn`: A 1,096 B, B 1,097 B, the review's figures. **B no longer saves bytes,** and the plan
   says so in R1, part 4, the limits and question 1.
3. **`create` was read twice, and refinement lost its presence check. Applied as stated.** Both
   lines are the review's: `create: refined.create ?? !('create' in raw)`, and
   `let val = propName in input ? input[propName] : null`. Reproduced through `parseDragMeta` with a
   getter that gives `false` and then `true`: one read and no event today, two reads and an event
   with the round's line, one read and no event now. Reproduced `constraint: ['a']`: a throw today,
   a constraint any drop passes with the round's line, a throw now. Size: 14 B more for
   `refineProps` and `create`, the review's figure. With `setProp`'s part, 28 B, where the review
   estimated 30 B: that part measures 14 B, not 16 B, with the gzip headers alike.
4. **`setProp('allow', false | 0 | '')` left a value that throws at the next drag. Applied as
   stated.** Reproduced on a copy with the round's code: `false`, `0` and `''` each stored, the
   getter `null`, and "subjectAllow is not a function" at the drag. The setter now reads a falsy
   `allow` as omitted. It's listed as the one exception to "what parsing stores", parsing isn't
   changed, and step 1's test validates a drag after each clearing value. 11 B, so step 1 is 70 B
   by snippet.

The review's implementation notes, all taken:

- **Step 0's helpers,** the count of the destination hit only after zz is removed, and Node for the
  passing store actions and the animate-back flag: in step 0.
- **`addEvent` for the title getter.** Confirmed: through `addEvent` the getter is read once, and
  through an `events` array twice, before and after, so the title there is "B" both ways. (On the
  branch. 7.2.0 reads it once through an array too: part 2.)
- **Sizes with identical gzip headers.** Every step's figure is measured again with `gzip -cn`.
  Step 1: 70 B (61 B before, which is 59 B by this measure, and 11 B for the falsy `allow`). Step 2:
  28 B and 12 B (26 B and 11 B before). Step 3: saved 50 B, unchanged. Step 4: core saved 42 B,
  unchanged, and premium saved 1 B (10 B before). The warning: 60 B (62 B before). The fallback:
  26 B more (21 B before).
- **The fallback still visits each missing id as its own scope, in the order first named.** Under
  "Alternatives considered".
- **With answer (c) to question 2,** step 2's two expectations for a nullish `create` turn. In
  step 2.

The review's answers to the plan's questions:

- **1, a browser.** Every Node row matched. 7.2.0's published bundle is step 0's.
- **2, is the order stable enough to write down.** Only as "the store's order at that moment". R1
  says what moves it, and rows 17 to 20 pin that.
- **3, newer events than the split.** The split stays fixed. One more live read was found, the
  `EventApi` an overlap function gets for another event. Part 4 lists it and keeps each lookup in
  its loop.
- **4, a loaded `constructor` resource elsewhere.** Not fine in one place: with children and
  `resourcesInitiallyExpanded` off, the children show (`premium/resource-timeline/rows.ts:94`).
  Named under B6 as not fixed here, and tracked apart. Linking parents and children worked, and
  heights are kept by index.
- **5, step 2 over its limit.** Agreed: `setProp`'s part waits, the five fields together, and step
  1's expectations and docs stay. In the limits table.

**Departed from: nothing.** All four blockers are applied as the review states them.

Found while checking, not in the review:

- Row 20 of R1, above.
- **An `allow` that's truthy and not a function,** given to `setProp`, is stored, and the next drag
  throws, as for an event created with one. Today `setProp('allow', …)` stores nothing, so it's a
  new way to reach an old throw. Left as it is: the review's correction is for falsy values, and
  refusing every value that isn't a function would be 8 B more and a second exception to parsing.
  It's in part 1 and under "Risks".
- Step 5's counts, run again with the explicit `''` arrays: part 5.

## What the run on 7.2.0 changed

7.2.0 became the release after the third review. Every claim about the release was run again on its
own modules, and the plan now says 7.2.0 wherever the claim holds. "Run again on 7.2.0", under "How
this was checked", has what was run and what wasn't. Nearly everything held: B1 to B5, R1's
twenty-three rows, `setProp`'s 372 calls, and each question's reading of today. Three things came
out differently, and none of them changes a step's code:

1. **B6 is narrower on 7.2.0.** It drops a resource called `constructor`, `toString`, `valueOf` or
   `__proto__` when it's given, without a warning, so there only an event that names one throws.
   "Breaks as soon as it's loaded" is the branch, which keeps such a resource. Changed: the summary
   row, B6's tables and its two lists, step 0's B6 specs (the loaded-resource one fails on the
   branch only), the risk, the success line and the changelog line. The fix is the same.
2. **An `events` array reads each input once on 7.2.0,** and twice on the branch. The plan said
   "twice today". Changed: part 2's paragraph, step 0, and a line under "Smaller things". Not this
   plan's to fix.
3. **Which option changes make a new options object,** for B5. On 7.2.0 an equal new `locales`
   array no longer does, and removing an option that has no default now does. 7.1.5 had those two
   the other way round. The branch agrees with 7.2.0. B5 has the table. The bug and its fix are the
   same.

Also changed: "What validation costs" says its "today" columns are the branch's copy, and gives
7.2.0's own times, which are a third of a second where the table's busy run had a second or more.
B5's gestures, which this plan had only run on the branch's class, were run on 7.2.0's.
