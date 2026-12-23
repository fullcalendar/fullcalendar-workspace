# Editing events: `setProp` through parsing, validation by scope, and one calendar identity (2026-12-23)

Status: proposal, revised after its first review. Not built. "Today" means 7.1.5.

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
| B6 | With the scheduler, an event whose resource id is `constructor` or `toString` throws, in the timeline and in every drag and selection | events are split by resource into a plain object |

**The first proposal was too big, and the first review showed it.** It had a field table that parsing
and `setProp` would both read, a scope list for validation, and a rewrite of the drag classes. Compared
strictly, the field table changed what ordinary events store, the scope list changed the order
callbacks are called in, and nobody could show the drag rewrite would be smaller. This revision keeps
each fix and drops what wasn't needed for it:

1. **`setProp` asks parsing.** A UI field is stored as `createEventUi` stores it, which is the function
   parsing uses. Parsing isn't touched. Premium's patch of `EventImpl.prototype.setProp` stays: a
   plugin hook to replace it was measured at about 90 B more.
2. **Validation checks a change in the scopes it's in.** The scheduler finds the resources the change
   is in, splits the events once, and checks each of those resources in the order and with the events
   it does today. It no longer visits every loaded resource. The made-up view props go. Which
   resources an event is in is read in one file, which the day table's slicing and the timeline's
   splitter use too.
3. **A calendar is recognized by its `CalendarApi`,** in all six places `EventDragging` compares
   calendars. The drag classes are not restructured.

**Size.** By isolated snippets (not builds), the six fixes together come to roughly 55 B more in
standard and 40 to 95 B more in the scheduler. The one refactor that isn't a fix, validation by
scope, measured about 30 B smaller across the two. Each step has a ceiling, and is measured on its own.

## How this was checked

Everything below was run in Node, with Vitest's Node environment, source files imported by path and
`react` aliased to Preact. Premium's source ran against the standard package's built `protected-api`,
as its own unit specs do. The source is as it was at `54876c9e7`. **No browser was used,** so every
result is function level. Step 0 repeats each one in Chromium, on 7.1.5's published bundle and on the
branch.

"Same in 7.1.5" means the code was read at the `v7.1.5` tag and is the same. In review, B1 to B5 were
run again on the source extracted from that tag, and reproduced.

Sizes are min+gzip of a snippet holding only the code that changes, before and after. They show
direction. A build decides.

The scripts were scratch files and aren't in the repo. Each step writes its comparison again as a
unit test.

## The second pass's three claims

| Claim | Result |
|---|---|
| `setProp('constraint' \| 'allow' \| 'class', …)` leaves `constraints`, `allows` and `className` unchanged, while creating an event with them sets them | **Holds.** It's B1. The full field table is there |
| A selection in one of 1,000 resources with no events makes 1,000 store merges and 1,001 validation calls, with a new `ResourceSplitter` each time | **Holds, exactly.** But it costs 1 to 3 ms, so it isn't the reason to change this code. See "What validation costs" |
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
| Resource | two resources with `id: undefined` | both get the id "undefined", so one replaces the other |
| Resource | `parentId: undefined`, `title: undefined` | parent "undefined", title "undefined" |
| Resource | `eventOverlap: undefined`, `eventEditable: undefined` | its events can't overlap and can't be edited |

`select()`'s input, the data of an element dragged in from outside, and resource sources use it too.
They weren't measured. Step 0 does.

Fixing it changes what an input means, so it needs Adam's answer (question 1).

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
change, so it's question 2.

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

One event with `resourceId: 'constructor'`, `'toString'` or `'__proto__'`, whether or not that
resource is loaded:

| | Result |
|---|---|
| `ResourceSplitter.splitProps`, which the resource timeline renders through | throws "Cannot set properties of undefined" |
| Premium's validation of any drag or selection | throws the same |
| The same with `resourceId: 'a'` | fine |

Cause: `splitEventStore` (`premium/resource/ResourceSplitter.ts:91`) collects stores in a plain
object, and `splitStores['constructor']` is already something. Validation splits the whole calendar's
events on every call, so one such event breaks every drag and selection. The day table's slicing
already uses `Object.create(null)` for this, with the comment "resource ids are user data".

Rare, but a crash. Fixed by the shared file in step 4a.

### Smaller things

- **A change is checked against where a group mate used to be.** Two events in one group, one in
  resource a and one in no resource, moved a day so that the first lands on the second's old day, under
  `eventOverlap: false`: refused. With both in resource a: allowed. Cause: the events being moved are
  taken out of the "others" per resource, and the one without a resource is only taken out of the
  no-resource part. Fixed in step 5.
- **A selection that has no resource isn't blocked by events that have one.** In a view without
  resources, with the scheduler plugin and `selectOverlap: false`: selecting over an event in no
  resource is refused, and over an event in resource a is allowed. Events are the same: one with a
  resource can't be dropped on one without, and the other way round it can. Without the scheduler
  plugin every one of these is refused. Maybe intended. Not changed here, and pinned: question 4.
- **`extendedProps` is frozen after parsing and not after a change.** After `setExtendedProp`,
  `Object.isFrozen(event.extendedProps)` is false, so `event.extendedProps.x = 1` edits the stored
  event without `eventChange`. Fixed in step 1.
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

Time per call, against the prototype of part 2. Node, mean of 50 calls, on a busy machine, so rough:

| Resources | Events | Drag, today | Drag, prototype | Select, today | Select, prototype |
|---|---|---|---|---|---|
| 1,000 | 0 | 1.3 ms | 0.3 ms | 1.3 ms | 0.3 ms |
| 1,000 | 5,000 | 4.8 ms | 1.6 ms | 4.6 ms | 1.5 ms |
| 10,000 | 5,000 | 28.2 ms | 5.3 ms | 28.3 ms | 5.5 ms |
| 100 | 5,000 | 5.2 ms | 1.6 ms | 4.8 ms | 1.6 ms |
| 1,000 | 5,000, and the dragged event is in every resource | 9.4 ms | 5.6 ms | | |

So it's wasteful, and only slow past a few thousand resources. Speed is not the reason for part 2.

The last row is there because the first proposal got it badly wrong. It filtered the calendar's events
once per scope, and took 1,794 ms there.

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
   in the code says so.
6. **Which resources an event is in is read in seven files,** with two copies of "split a store by
   resource" (`ResourceSplitter.ts:91`, `resource-day-table/slicing.ts:293`), one of which throws on
   some ids (B6).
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
that field decides.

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
  let patch: EventMutation['standardProps']

  if (name in EVENT_NON_DATE_REFINERS) {
    patch = { [name === 'id' ? 'publicId' : name]: EVENT_NON_DATE_REFINERS[name](val) }
  } else if (name in EVENT_UI_REFINERS) {
    // what an event given only this field has. Null or undefined: what one never given it has
    let source = createEventUi(val == null ? {} : { [name]: EVENT_UI_REFINERS[name](val, name) }, this._context)
    let ui: Partial<EventUi> = {}

    for (let member of EVENT_UI_MEMBERS[name] || [name]) {
      ui[member] = source[member]
    }

    patch = { ui }
  }

  if (patch) {
    this.mutate({ standardProps: patch })
  } else {
    warn(
      name in EVENT_DATE_REFINERS
        ? `Cannot set date-related event property \`${name}\`. Use a method instead.`
        : `Cannot set event property \`${name}\`. Use setExtendedProp instead.`,
    )
  }
}
```

`applyMutationToEventDef` already lays `standardProps.ui` over the def's `ui`. It gains one line:
`extendedProps` is frozen after a change, as after parsing.

**What changes,** from running this beside today's `setProp` for 21 fields and every value in the
table's pools (strings, `''`, `false`, `0`, arrays, functions, `undefined`, `null`), comparing the
stored def and every getter strictly:

| Call | Today | After |
|---|---|---|
| `setProp('constraint' \| 'allow' \| 'class', value)` | nothing | stored as parsing stores it (B1) |
| `setProp('constraint' \| 'allow' \| 'class', null)` | nothing | cleared: `event.constraint` and `event.allow` are `null`, `event.className` is `''` |
| `setProp('className', false \| 0)` | `event.className` is `false` or `0` | `''`, as parsing |
| `setProp('className', ['a'])` | `event.className` is the array | `''` and a warning, as parsing |
| `setProp('display', '')` | stored `''`, which hides the source's and the calendar's `eventDisplay` | stored `null`, which doesn't, as parsing. `event.display` is "auto" both ways |
| `setProp('display', undefined)` | stored `undefined` | stored `null`. Nothing reads the difference |
| `setProp('color' \| 'contrastColor' \| 'className', null)`, or `undefined` | the getter gives `null` or `undefined` | the getter gives `''`, as on an event never given one |
| `setProp('startEditable' \| 'durationEditable' \| 'editable', null)` | the getters give `null` | they give `undefined`, as on an event never given one |
| `setProp('overlap', undefined)` | the getter gives `undefined` | `null`, as on an event never given one |
| `event.extendedProps.x = 1` after any change | edits the stored event | does nothing, or throws in strict mode, as before any change |
| Everything else, including `id`, `groupId`, `title`, `url` and `interactive` given `null` | | the same |

For every value that isn't `null` or `undefined`, the def after `setProp(name, value)` equals, in the
members the field decides, the def of an event created with that value. By construction: it's the
same function.

**Premium's patch stays,** with nothing added. `setProp('resourceId' | 'resourceIds')` keeps being
refused. The warning's advice stays wrong unless Adam wants it fixed for 55 B (question 6).

**Size:** 65 B more by snippet (710 B to 775 B). The fix has to add the member list and the call.

### 2. Missing values, if Adam agrees

One condition, where the bug is:

```ts
// options/refine.ts
for (let propName in refiners) {
  if (input[propName] != null) { // given as null or undefined is not given
    refined[propName] = refiners[propName](input[propName], propName)
  }
}
```

A known field that's `null` or `undefined` is then neither refined nor an extended prop. A field the
calendar doesn't know is kept with its value, as today, so `custom: undefined` still shows in
`extendedProps`.

It covers all six callers: events, event sources, resources, resource sources, `select()`'s input and
the data of an element dragged in. That's every row of B2's two tables. Whether sources and resources
are in is question 1. If they're not, `refineEventDef` passes a flag and the others keep today's.

`setProp` follows: `null` or `undefined` for `id`, `groupId`, `title` or `url` stores `''`, and for
`interactive` nothing, where today they store the text "null" and `false`. Premium's
`setProp('resourceEditable', null)` stores nothing too.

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

**Premium, `premium/resource/validation.ts`:**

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

  // split once, for those resources only
  let eventStores = splitEventStoreByResource(data.eventStore, new Set(keys).add(''))
  let mutatedStores = interaction && splitEventStoreByResource(interaction.mutatedEvents)
  let affectedStores = interaction && splitEventStoreByResource(interaction.affectedEvents) // step 5 removes this
  let unassigned = eventStores[''] || EMPTY_EVENT_STORE

  function isValidIn(key: string, resource: Resource | undefined): boolean {
    return isValidInScope({
      scope: {
        // the events in no resource, then the resource's: the order overlap functions are asked in
        eventStore: key ? mergeEventStores(unassigned, eventStores[key] || EMPTY_EVENT_STORE) : unassigned,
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

A scope is built when it's reached, so a refusal in one resource still stops before the next
resource's events are merged, as today.

**Compared with today's, on 1,600,000 random cases:** eight sets of 200,000. Resource ids `a, b, c`;
`1, 2, 3`; `2, 1, a`; and `b, 10, 9`. Each with and without second occurrences whose ids aren't
numbers, as a recurring event's are. Every case has three resources with random settings, up to eight
events in none, one, two or three resources or an unloaded one, with groups, constraints of every
kind, `overlap`, and `allow`, `eventOverlap` and `selectOverlap` functions that log each call with its
arguments (the span's dates and `allDay`, whether it has a `resource`, the event, its occurrence and
its dates). The change is a selection, a drag with or without a resource change, or a drop from
outside.

- **The result is the same in all 1,600,000, and so is the whole trace of calls.**
- The first proposal's prototype, run on the same cases, had the same results and 385 to 1,888
  different traces per 200,000. With ids `a, b, c` only overlap calls moved. With the other id sets
  `allow` calls moved too, up to 1,100 per 200,000.
- The two cases from review, run directly:

| Case | Today | First proposal | This one |
|---|---|---|---|
| A group: one event in resources `2, 1, a`, one in none. `eventAllow` is called for | 1, 2, none, a | none, 1, 2, a | 1, 2, none, a |
| The same, and `eventAllow` refuses in resource 1 | one call | two calls | one call |
| In a, an event dragged onto a day with `r` (in a) and `b` (in none), stored in that order. `eventOverlap` refuses only if it's asked about `b` first | asked about `b`: refused | asked about `r`, then `b`: **allowed** | asked about `b`: refused |

**What this prototype is not:** it calls today's `isPropsValid` once per scope. It tests the scoping,
the order and the events of each scope. It doesn't test the new hook or the renamed inner functions.
Step 4b's committed comparison runs the real implementation against the old one before the old one is
deleted.

**Resource membership, `premium/resource/membership.ts`:**

```ts
// an event's resources, or [''] for none. The one place that reads `resourceIds` for this
export function getDefResourceKeys(def: EventDef): string[]

/*
Per resource, its events. One in several resources is in each. Only `keys`, if given. A resource with
no events has no entry. The result has no prototype: resource ids are user data
*/
export function splitEventStoreByResource(eventStore: EventStore, keys?: Set<string>): { [key: string]: EventStore }
```

Used by validation, by `ResourceSplitter.ts` (its three copies go) and by
`resource-day-table/slicing.ts` (its `getDefKeys` and `splitEventStore` go; it keeps giving every
key of its model a store, an empty one where there are no events). `resource-filtering.ts`,
`ResourceApi.getEvents` and `view-props.ts` read `resourceIds` for other questions and stay as they
are.

`ResourceSplitter` stays, as the timeline's. Validation no longer makes one.

**Size:** by snippet, premium 12 B more (1,117 B to 1,129 B) and core saved 42 B (296 B to 254 B).

### 5. The two validation fixes

Both in `isChangeValidInResources`:

```ts
// a resource that isn't loaded: the calendar's settings, and no `resource` in what `allow` gets
for (let key of keys) {
  if (!isValidIn(key, undefined)) {
    return false
  }
}
```

after the loop over the loaded ones, with `spanProps` left out when there's no resource. And
`affectedEvents: interaction.affectedEvents`, whole, in place of the per-resource part.

**What an unloaded resource's scope is:** the events in that resource and in none; the calendar's
settings and business hours, with the source's and the event's own on top as always; a constraint to
events of another resource still can't pass. Two unloaded ids are two scopes, in the order the event
lists them.

**What the app sees:** `eventAllow` is called once more per unloaded resource the event is in, after
the calls for the loaded ones. In that call `info.resource` is absent, not `null`, as it is for an
event in no resource. `premium/ambient.ts` types it as optional. An `eventAllow` that reads
`info.resource.id` without a check throws there, as it already does for an event with no resource.
Overlap functions are asked about events in the unloaded resource, which they never were.

On the same 1,600,000 cases, with both fixes on: 5,215 to 6,973 decisions change per 200,000, and
another 2,501 to 3,473 keep their decision with a different trace. **Every one** has an event of the
change in an unloaded resource, or a moving event in no resource beside one in a resource. No other
case changes in result or trace.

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
| To another calendar, with an option change in the receiver, in the origin, or in the origin before coming back | the copy's trace is today's: the transfer callbacks, as they should be |

In all eight gestures with an option change, the copy's trace is exactly today's trace for the same
gesture without the option change.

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
  `isValidInScope` with a scope where it called `isPropsValid` with props.
- `eventDefMemberAdders` doesn't change, and still runs only when an event is parsed. The first
  proposal ran it for `setProp` too. See "What the first review changed", 3.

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
  `getResources` and `setResources`, so the practice wouldn't end with it. Not done. Question 5.
- **Member adders with an `isNew` argument,** run for `setProp` too. The first proposal. An adder
  written for parsing that returns `{ room: refined.room || 'A' }` then resets room B to A on any
  plugin field's `setProp`. And `setProp('daysOfWeek', [1])`, refused today, went through as an empty
  change with `eventChange` and no warning. Both run and seen.
- **Building every scope before checking the first,** or **filtering the calendar's events per
  scope.** The first proposal. The order of the other events differs from today's merge, and one
  event in 1,000 resources took 1.8 s per hit change.
- **Patch only, for part 4.** In premium's loop, skip the keys the change isn't in. For step 5, take
  the whole affected set out and add the unloaded keys to the loop. About 15 lines. The made-up props
  and the per-call splitter stay. This is the fallback if steps 4a and 4b together come out larger.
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

| Step | Expected, by snippet | Ceiling. Over it, the step stops and is discussed |
|---|---|---|
| 1 | standard 65 B more | 100 B |
| 2 | about 10 B more | 30 B |
| 3 | standard saved 50 B | not larger |
| 4a and 4b together | standard saved 42 B, scheduler 12 B more | the two packages' sum not larger. Over it: the patch-only fallback |
| 5 | scheduler about 40 B more (not measured) | 80 B |
| 6 | standard about 30 B more (not measured) | 60 B |

0. **Specs only.** No source change. Ordinary `it` for what works today. `it.fails` only for what a
   later step changes, each confirmed in Chromium on 7.1.5's bundle first.
   - B1: `it.fails` for `constraint`, `allow` and `class`, read back and enforced on a drag. Ordinary
     specs for every field and value that agrees today, getters included.
   - B2: `it.fails` for each affected field of an event, as `undefined` and as `null`. Ordinary specs
     for the fields that already read as left out, and for `custom: undefined` staying an extended
     prop. The same per-field table, measured first, for event sources, resources, resource sources,
     `select()` and dragged-in data. A spec for two resources with `id: undefined`. No spec pins the
     resource id "undefined" today.
   - B3: `it.fails` for the bold cells of B3's table and for the locked group mate. Ordinary specs for
     the other cells. `allDay` is given in each, so the dates are what's tested. One more for an
     event moved by the API and then read in another time zone.
   - B4: three `it.fails` in dayGrid, one each for `eventAllow`, `eventConstraint` and
     `eventOverlap: false`, so one refusal can't hide another. One for an event in `['a', 'zz']` in a
     resource view, asserting the calls and that `'resource' in info` is false in the second. One for
     the group with a mate in no resource.
   - B5: `it.fails` for resting, for one more cell, for leaving, and for leaving and coming back,
     each with `setOption` during the drag. Ordinary specs for a real transfer, on another date and on
     the same date, with and without an option change in either calendar. One through the React
     component with an inline callback prop and a parent that re-renders. `fullcalendar-w-react`'s
     class only changes an option when told to, so it gets the `setOption` form.
   - B6: `it.fails` for an event with `resourceId: 'constructor'`, rendered in a resource timeline and
     dragged in dayGrid.
   - Pinned as today's, where no spec does yet, in both runtimes:
     - the callback orders in the table above. Values are recorded **inside** each callback: the
       event's dates, the store's events, and whether the `EventApi` is the same object as before;
     - `revert()` called inside `eventDrop` and inside `eventResize`: the new dates there, the old
       ones in the `eventChange` that follows;
     - `resourceEditable` changed in `eventDragStop`;
     - a press that's cancelled, a touch that only selects, a hit that's refused, a release outside,
       and a drop after a refetch of events with ids;
     - `eventAllow`'s calls for an event in resources `2, 1, a` in a group with one in none: the order
       and `info.resource`;
     - the selection and overlap cases between events with and without a resource, in a view without
       resources (question 4);
     - an `eventOverlap` that depends on which event it's asked about first.
   - A Node spec file per part, importing source by path, with the stub context the experiments used.
   - Record the DOM-snapshot baseline.
1. **`setProp` stores what parsing stores** (B1). `extendedProps` frozen after a change. The unit test
   is the strict table: every field and value, today's `setProp` against the new one, def and getters,
   with the differences listed above as the only ones allowed; the new one against an event created
   with the value; and random sequences of calls. B1's specs become `it`.
2. **Missing values** (B2), if Adam agrees, for the objects he names. Before the condition changes,
   every refiner table is run on random inputs with and without `null` and `undefined`: an input
   without them must give the same result, and one with them must give what the same input gives
   with those keys deleted. B2's specs become `it`. A CHANGE line in the changelog names every field
   whose result changes.
3. **The API doesn't ask permission** (B3), if Adam agrees. The comparison above, as a unit test,
   before the made-up settings are deleted. B3's specs become `it`.
4. **Validation by scope,** in two commits.
   - **4a. `membership.ts`,** with the splitter and the day table's slicing onto it. Before the old
     copies are deleted: on random stores and key sets, the same stores per key, with the same events
     in the same order. B6's specs become `it`. Nothing else may change, and the DOM snapshots say so.
   - **4b. Scopes,** with today's results and traces exactly: unloaded resources still skipped,
     affected events still split by resource. Before `isPropsValidWithResources` is deleted, both run
     on the random cases described above, and must give the same result and the same trace. Unit
     tests for each rule in one scope, and for which scopes a change gets, in which order.
5. **The two validation fixes:** an unloaded resource is checked (B4), and the affected events are
   passed whole. B4's specs and the group's become `it`. The comparison runs once more, and may differ
   in result or trace only where an event of the change is in an unloaded resource, or a moving event
   in no resource is beside one in a resource. If step 2 was left out, a fixture's unassigned event
   leaves `resourceId` out, since `resourceId: undefined` is then still the resource "undefined".
6. **A calendar is its `CalendarApi`** (B5), in the six comparisons. The twelve gestures above become
   a Node test that drives the real class. B5's specs become `it`.

## Risks

- **Callback order and timing.** Apps depend on `eventDragStop` before `eventDrop` before
  `eventChange`, on the event still being on its old dates in `eventDragStop`, and on `eventLeave`
  before `eventReceive`. No step changes a handler's order of work. Step 6 changes which callbacks
  fire in B5's cases, on purpose.
- **The order `eventAllow` and the overlap functions are called in** now has a test, where it was an
  accident of key order. It's kept exactly, so a resource with id `10` is still checked before `''`
  and before `b`. Odd, but observable, and not ours to change here.
- **More calls after step 5.** `eventAllow` for each unloaded resource, with no `info.resource`, and
  overlap functions for events in it. An app with events in resources that never load gets calls it
  never got.
- **B2 changes what an input means.** `title: null` is an empty title, not "null". `allDay: null` is
  guessed from the dates, not `false`. `editable: null` inherits, not `false`. An array of events with
  `url: undefined` is an array source, not a feed. Someone may rely on one.
- **B3 moves events that a call used to leave alone,** locked group mates too. An app that calls
  `moveDates` on every event and counted on `editable: false` to hold some still would see them move.
- **`extendedProps` frozen after a change.** Code that edits it in place after `setExtendedProp`
  stops working, and throws in strict mode. It never fired `eventChange`.
- **The scheduler has no `protected-api`,** so its Node specs import source by path, as
  `resource-hierarchy.unit.ts` does, and run against the built standard package. A stale build gives a
  stale result. Check the build before each run.
- **The sizes here are snippets.** A build can come out either side of them. The ceilings are the
  guard.

## Success

- B1, B4, B5 and B6 fixed, and B2 and B3 if agreed, each with a spec that failed before and was
  confirmed on 7.1.5.
- Every comparison of old against new passes, strictly, before the old code is deleted.
- No stored value, getter, callback, callback argument or callback order changes outside the lists in
  parts 1 to 6. No DOM snapshot changes. No render-hook count higher.
- Every step is within its ceiling, on its own.
- Validation's order of calls, and the drag classes' actions and callbacks, have Node tests.

## Docs and changelog owed

For `fullcalendar-evals/queues/docs-changes-big-refactor.md`, when each step lands:

- `Event::setProp`: `constraint`, `allow` and `class` take effect; a value is read as in the event's
  input; `null` clears a field. (`docs/event-object`, `docs/Event-setProp`)
- `event.extendedProps` can't be edited in place. Use `setExtendedProp`. (`docs/event-object`,
  `docs/Event-setExtendedProp`)
- A field given as `null` or `undefined` is the same as not given, for each kind of object that's
  agreed. (`docs/event-object`, `docs/event-parsing`, `docs/event-source-object`,
  `docs/resource-object`)
- `Event::setStart`, `setEnd`, `setDates`, `moveStart`, `moveEnd`, `moveDates`: they work whatever
  `editable` says, on the event and its group. (each method's page, and `docs/editable`)
- `eventAllow`, `eventConstraint`, `eventOverlap`, `selectOverlap` with the scheduler: an event whose
  resource isn't loaded is checked, and `info.resource` is absent in that call. (`docs/eventAllow`,
  `docs/resources-and-events`)
- Nothing for step 6: its visible change is a fix.

`standard/CHANGELOG.md`, under "unreleased": a FIX line each for B1, B4, B5 and B6, a CHANGE line each
for B2, B3 and the frozen `extendedProps`, and a line under the internal notes for `validationScoper`.

No ticket was looked up for these six. Search before writing the changelog lines, and queue replies
in `queues/ticket-updates.md`.

## Questions for Adam

1. **B2: is a known field given as `null` or `undefined` the same as not given?** And for which
   objects: (a) events only, or (b) everything an app passes, which adds event sources, resources,
   resource sources, `select()` and dragged-in data? Proposed: (b). It's one condition and one
   sentence of docs. Reviewed: yes for events and their settings, with the source and resource
   fields named first. They're in B2's second table.
2. **B3: should the API's date methods move an event with `editable: false`,** and a locked event in
   its group? Proposed: yes. Reviewed: yes, as a documented change.
3. **B4: for an event in a resource that isn't loaded, call `eventAllow` with no `info.resource`?**
   Proposed: yes. The other choice is to check it as if it had no resource, with no extra call.
4. **In a view without resources, with the scheduler plugin,** a selection isn't blocked by events
   that are in a resource, and an event in no resource isn't blocked by one in a resource. Leave it,
   and pin it? Proposed: yes.
5. **Premium's patch of `setProp`:** replace it with a plugin hook for about 90 B more? Proposed: no.
6. **The warning for `setProp('resourceId')`** says to use `setExtendedProp`. Name `setResources` in
   it, for 55 B more in the scheduler? Proposed: yes.
7. **Drag and resize are not restructured.** Say so if you want that step back.

## Questions for the reviewer

1. The validation hook now drives the loop and calls back per scope. That's the alternative the first
   proposal turned down for keeping the loop in two places. It keeps the early exit and the order in
   the one place that knows them. Is anything lost?
2. Is `refineProps` the right place for B2? Is there a refiner in any of the six tables that has to
   see `null`? Events were measured field by field. The other five tables weren't, beyond B2's rows.
3. A cleared UI field reads as on an event never given it, which makes `startEditable` `undefined`
   where today's `setProp(…, null)` leaves `null`. Keep to parsing, or keep to today's `setProp`?
4. An unloaded resource's scope: its events and the unassigned ones, the calendar's settings, no
   `resource` for `allow`. And one scope per unloaded id. Right?
5. Are the ceilings right, and is "the two packages' sum" the right measure for step 4?
6. Is a pin missing that steps 1 to 6 need? The timing pins against pointerup, the mirror and paint
   were left out, since no handler's order of work changes.
7. Is the twelve-gesture trace enough for step 6, or should it be random sequences of hits and option
   changes?

## What the first review changed

The review's verdict was "not ready". Each finding was run again in Node before it was taken.

1. **Step 4 changes callback order and can reverse a decision. Accepted.** Reproduced: the two cases
   in part 4's table, and 385 to 1,888 different traces per 200,000 on the first prototype. The
   design changed: the resources are visited in the key order of `{ '': null, ...resourceStore }`,
   the events are split once and merged unassigned-first, and the comparison is the whole interleaved
   trace with arguments, over four id sets. Zero differences on 1,600,000.
2. **Step 1 changes public getters. Accepted, with a different fix.** Reproduced: 66,402 of 100,000
   defs differ strictly (the review's pools gave 63,925). The review proposed patching the field
   table. The table is dropped: parsing isn't touched, and `setProp` calls `createEventUi`. Clearing
   with `null` is defined apart from parsing, for UI fields in step 1 and for the rest in step 2, and
   every getter that changes is listed.
3. **Parse-time adders must never run on `setProp`. Accepted. The setter hook: not taken.**
   Reproduced: the room reset from B to A, and `setProp('daysOfWeek', [1])` accepted. No adder runs
   for `setProp` now, because nothing calls one. The opt-in setter keyed by field was written and
   measured at about 90 B more than the fix alone, so premium's patch stays (question 5). One
   `setResources` warning for both id fields, with no change event: 55 B, question 6.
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
   calls are documented, and question 3 asks Adam.

On the review's other notes:

- **Building every scope first loses the early exit.** Accepted, and it was worse than said: 1.8 s per
  call for one event in 1,000 resources. Scopes are built as they're reached.
- **The day table needs a store for every key.** Accepted, in `membership.ts`'s contract.
- **Events with no instance; `create: false`.** Accepted. Both are named as unchanged.
- **Steps 2 and 3 skippable on their own; each part measured without borrowing; what the fallbacks
  must include.** Accepted. See the table of ceilings, step 5's note on fixtures, and the fallback
  for part 4.
- **Stop at step 6.** Accepted.

Found while checking, not in the review: B6; an array of events with `url: undefined` becoming a JSON
feed; and that any fix for B1 adds bytes, the smallest about 65.
