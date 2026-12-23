# Editing events: one field table, validation by scope, and drags in named steps (2026-12-23)

Status: proposal. Not built, not reviewed yet. "Today" means 7.1.5.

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

Reading this code and running it in Node found five bugs. Two were in the second pass's list. Three
are new. All five are in 7.1.5's code as well.

| | Bug | Where it comes from |
|---|---|---|
| B1 | `event.setProp('constraint' \| 'allow' \| 'class', …)` changes nothing | `setProp` has its own copy of how fields are stored |
| B2 | A field given as `undefined` or `null` isn't treated as missing: `title: undefined` is the title "undefined", `groupId: undefined` puts events in one group, `editable: undefined` locks the event | the refiners run on missing values |
| B3 | `event.moveDates()`, `setStart()` and the rest do nothing to an event with `editable: false` | applying a change also checks permission, and the API fakes its way past only part of it |
| B4 | With the scheduler, an event in a resource that isn't loaded is never validated: `eventAllow`, `eventConstraint` and `eventOverlap` are skipped for it | validation loops over the loaded resources, not over the change |
| B5 | An option change while the pointer rests during a drag turns the drop into a move "between calendars": `eventLeave` and `eventReceive` fire, `eventDrop` doesn't | a calendar is recognized by its context object, which is rebuilt when options change |

The proposal, one part per item:

1. **One function says what a field stores.** Parsing calls it with every field, `setProp` with one.
   Premium's patch of `EventImpl.prototype.setProp` goes.
2. **Validation checks a change in the scopes it's in.** A scope is the events to check against, the
   settings and the business hours. Without resources there is one scope. With resources there is one
   per resource the change is in, normally one or two, not one per loaded resource. The made-up view
   props go. Which resources an event is in is read in one file, which the resource day table's slicing
   and the timeline's splitter use too.
3. **A drag is a session, a proposal and a commit.** The session is what was pressed. A proposal is
   what a release over one hit would do, computed by a function without DOM. The commit fires the
   callbacks. A calendar is recognized by its `CalendarApi`.

**None of the three parts is expected to save bytes.** Prototypes of parts 1 and 2 came out about the
size of what they replace. What this phase gives is the five fixes, one place per rule, and tests in
Node for code that today can only be tested by dragging in a browser. Each part has a patch-only
fallback, listed under "Alternatives", for the case that it comes out larger.

## How this was checked

Everything below was run in Node on the branch at `54876c9e7`, with Vitest's Node environment, source
files imported by path and `react` aliased to Preact. Premium's source ran against the standard
package's built `protected-api`, as its own unit specs do. **No browser was used,** so every result is function
level. Step 0 repeats each one in Chromium, on 7.1.5's published bundle and on the branch.

"Same in 7.1.5" means the code was read at the `v7.1.5` tag and is the same. It was not run there.

The scripts were scratch files and aren't in the repo. Each step writes its comparison again as a
unit test.

## The second pass's three claims

| Claim | Result |
|---|---|
| `setProp('constraint' \| 'allow' \| 'class', …)` leaves `constraints`, `allows` and `className` unchanged, while creating an event with them sets them | **Holds.** It's B1. The full field table is there |
| A selection in one of 1,000 resources with no events makes 1,000 store merges and 1,001 validation calls, with a new `ResourceSplitter` each time | **Holds, exactly.** But it costs 2 to 3 ms, so it isn't the reason to change this code. See "What validation costs" |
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
| `className` | `ui.className`. An array becomes `''`, with a warning | `ui.className`, as given. An array is stored as an array | for a string |
| `start`, `end`, `date`, `allDay` | the dates | refused, with a warning to use a method | by design |
| `extendedProps`, an unknown field | `extendedProps` | refused, with a warning to use `setExtendedProp` | by design |
| `resourceId`, `resourceIds` (premium) | `resourceIds` | refused. The warning says "Use setExtendedProp instead", which wouldn't do it | by design, wrong advice |
| `resourceEditable` (premium) | `resourceEditable` | works, because premium replaces `EventImpl.prototype.setProp` (#5166). Read, not run | yes |
| recurrence (`daysOfWeek`, `startTime`, `rrule`, …) | `recurringDef` | refused, the same warning | decided elsewhere: a feature (#4393, #6488) |

### B2. A missing value is read as a value

`refineProps` (`options/refine.ts:22`) runs a field's refiner when the key is there, whatever the
value. `String(undefined)` is `'undefined'` and `Boolean(undefined)` is `false`.

`{ start: '2026-01-05', <field>: undefined }`, parsed in Node. `null` gives the same, with "null" for
"undefined":

| Field | Stored | What the app sees |
|---|---|---|
| `id` | `'undefined'` | `event.id` is "undefined", and `getEventById('undefined')` finds it |
| `groupId` | `'undefined'` | every such event is in one group. Dragging one moves the others. Checked: `getRelevantEvents` returns both of two such events |
| `title` | `'undefined'` | the event shows "undefined" |
| `url` | `'undefined'` | the event is a link to "undefined" |
| `allDay` | `false` | a date-only event is timed |
| `editable`, `startEditable`, `durationEditable` | `false` | the event can't be dragged, though the calendar is `editable` |
| `display`, `color`, `contrastColor` | `'undefined'` | the event's own value hides the source's and the calendar's |
| `interactive` | `false` | |
| `resourceId` (premium) | `'undefined'` | pinned as today's behaviour by a spec, see [questions-for-adam.md](questions-for-adam.md) |
| `constraint`, `overlap`, `allow`, `class`, `className`, `extendedProps`, `end` | as if absent | fine |

This is what `{ id: row.id, groupId: row.series, editable: row.locked ? false : undefined }` runs into.
Event sources and resources take the same fields through the same function. They weren't measured.
Step 0 does.

Fixing it changes what an input means, so it needs Adam's answer (question 1).

### B3. The API can't move an event that isn't editable

An event from `2026-01-05` to `2026-01-07`, then three calls in a row:

| Event given | `moveDates({ days: 1 })` | then `moveEnd({ days: 1 })` | then `setStart('2026-01-01')` |
|---|---|---|---|
| nothing | 01-06 to 01-08 | 01-06 to 01-09 | 01-01 to 01-09 |
| `editable: false` | **no change** | **no change** | **no change** |
| `startEditable: false` | **no change** | 01-05 to 01-08 | 01-01 to 01-08 |
| `durationEditable: false` | 01-06 to 01-08 | **no change** | **no change** |

`eventChange` fires for every call, moved or not. `setStart` is stopped by `durationEditable`, not by
`startEditable`.

Cause: `applyMutationToEventStore` (`events/event-mutation.ts:56`) applies a change only where the
event's compiled settings allow it. That's right for a drag. For the API, `EventImpl.mutate`
(`api/EventImpl.ts:255`) passes made-up settings, commented "HACK. always allow API to mutate events",
with no source settings ("a source's editable:false mustn't block the API"). The event's own settings
are still compiled on top, and win.

The comments say what was meant. Still a behaviour change, so it's question 2.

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
given. Resource views don't render such an event, so it can't be dragged there.

### B5. An option change during a drag makes the drop a transfer

`EventDragging` driven in Node, with the pointer and hit classes stubbed and everything else real. An
event is dragged two days later in its own calendar and released. In the second run the calendar's
view context is rebuilt between the last hit change and the release, as it is after any option change:

| | Callbacks, in order | Store actions at the release |
|---|---|---|
| No option change | `eventDragStart`, `eventDragStop`, `eventDrop`, `eventChange` | `UNSET_EVENT_DRAG`, `MERGE_EVENTS` |
| Option change while resting | `eventDragStart`, `eventDragStop`, **`eventLeave`, `eventRemove`, `eventAdd`, `drop`, `eventReceive`** | `UNSET_EVENT_DRAG` three times, `REMOVE_EVENTS`, `MERGE_EVENTS` |

The event ends up on the right day both times. But an app that saves in `eventDrop` saves nothing, and
one that creates a record in `eventReceive` creates a second one.

Cause: `handleHitUpdate` keeps `hit.context` as `this.receivingContext`. `handleDragEnd` compares it
with `this.target.context` (`EventDragging.ts:267`), which is read live and is the newest context.
`buildViewContext` is memoized on the view's options object (`calendar/CalendarInner.tsx:98`), and any
changed option gives a new one. The two contexts share `calendarApi`, `dispatch` and `emitter`.

When it happens: the option has to change after the last time the pointer entered a new cell and
before the release. A function option is "changed" whenever it's a new function
(`isInputEqual`, `util/object.ts:127`), so in React a parent that re-renders with an inline callback
does it. An `eventAllow` that sets state does it on every hover: the drag validates, the state change
re-renders, and the context kept from that hover is now the old one. Not confirmed in a browser.

`ExternalElementDragging` compares contexts too (`interactions-external/ExternalElementDragging.ts:190`),
but only to decide between clearing and
setting the same store, so nothing goes wrong there.

### Smaller things

- **A change is checked against where a group mate used to be.** Two events in one group, one in
  resource a and one in no resource, moved a day so that the first lands on the second's old day, under
  `eventOverlap: false`: refused. With both in resource a: allowed. Cause: the events being moved are
  taken out of the "others" per resource, and the one without a resource is only taken out of the
  no-resource part. Fixed by part 2.
- **A selection that has no resource isn't blocked by events that have one.** In a view without
  resources, with the scheduler plugin and `selectOverlap: false`: selecting over an event in no
  resource is refused, and over an event in resource a is allowed. Events are the same: one with a
  resource can't be dropped on one without, and the other way round it can. Without the scheduler
  plugin every one of these is refused. Maybe intended. Not changed here: question 3.
- **`extendedProps` is frozen after parsing and not after a change.** After `setExtendedProp`,
  `Object.isFrozen(event.extendedProps)` is false, so `event.extendedProps.x = 1` edits the stored
  event without `eventChange`. Fixed in step 1.
- **`toPlainObject()` leaves fields out:** `startEditable`, `durationEditable`, `constraint`,
  `overlap`, `allow`, `interactive`, and premium's `resourceIds` and `resourceEditable`. Its own TODOs
  say so. Not changed: it's public output. Question 5.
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

Time per call, against the prototype of part 2. Node, mean of 100 calls, rough:

| Resources | Events | Drag, today | Drag, prototype | Select, today | Select, prototype |
|---|---|---|---|---|---|
| 1,000 | 0 | 2.5 ms | 0.3 ms | 3.0 ms | 0.1 ms |
| 1,000 | 5,000 | 10.1 ms | 3.9 ms | 10.7 ms | 5.5 ms |
| 10,000 | 5,000 | 45.3 ms | 6.2 ms | 68.6 ms | 7.5 ms |
| 100 | 5,000 | 7.8 ms | 4.9 ms | 7.1 ms | 3.2 ms |

So it's wasteful, and only slow past a few thousand resources. Speed is not the reason for part 2.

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
5. **Which resources an event is in is read in seven files,** with two copies of "split a store by
   resource" (`ResourceSplitter.ts:91`, `resource-day-table/slicing.ts:293`).
6. **`EventDragging`'s state is seven fields that are null at different times.** `validMutation` can
   be null while `mutatedRelevantEvents` isn't (the event is back where it began). `receivingContext`
   is null both for "over nothing" and for "over a calendar that won't take it". Nothing says which
   combinations are possible.
7. **A calendar is recognized by an object that's replaced** (B5).
8. **None of it can be tested without a browser,** because the decisions are inside pointer handlers.
   The drag suites cover it well from outside (61 drag specs, 20 resize, 20 select in standard; 39, 15
   and 8 in premium), which is why they're slow to extend.

This code is old and settled. The date handling in it (`moveDate`, `joinMovedDates`,
`computeHitDelta`, the all-day and time-zone rules in `computeEventMutation`) was reworked in the date
model and has its own specs. **None of that arithmetic changes here.** Only who calls it does.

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
  joining two hits is `useHitComboRule` ([hit-system-plan.md](hit-system-plan.md)).
- **Event settings come in layers** (`EventUiBases`: calendar, section, source, a plugin's, the
  event's), ported from main in `ba62909e3`.
- **`protected-api` may break** ([refactor-roadmap.md](refactor-roadmap.md)).

## The proposed shape

### 1. Fields: `events/event-fields.ts`

One function says what the given fields store. It replaces the body of `createEventUi`, the first half
of `parseEventDef`, and `setProp`'s branches.

```ts
// what some of an event's fields store in its def
export interface EventDefPatch extends Partial<Omit<EventDef, 'ui'>> {
  ui?: Partial<EventUi>
}

/*
A UI field that isn't stored under its own name: what it stores, from its refined value, or from null
to clear it. Every other field is stored under its own name
*/
const EVENT_UI_ALIASES: { [name: string]: (val: any, context: CalendarContext) => Partial<EventUi> } = {
  editable: (val) => ({ startEditable: val, durationEditable: val }),
  constraint: (val, context) => ({ constraints: toList(normalizeConstraint(val, context)) }),
  allow: (val) => ({ allows: toList(val) }),
  class: (val) => ({ className: val || '' }),
}

/*
What the given fields store in an event's UI. A field that's there but null is cleared when `clears`,
and otherwise is as good as not given. EVENT_UI_REFINERS is in the order the fields apply: a later one
wins, so `editable` is before the two it stands for, and `className` before `class`
*/
export function buildEventUiPatch(refined: Dictionary, context: CalendarContext, clears?: boolean): Partial<EventUi> {
  let patch: Partial<EventUi> = {}

  for (let name in EVENT_UI_REFINERS) {
    let val = refined[name]

    if (val != null || (clears && name in refined)) {
      if (EVENT_UI_ALIASES[name]) {
        Object.assign(patch, EVENT_UI_ALIASES[name](val, context))
      } else {
        patch[name] = val == null || val === '' ? EMPTY_EVENT_UI[name] : val
      }
    }
  }

  return patch
}

// for sources, resources, the calendar and the selection, as today
export function createEventUi(refined: Dictionary, context: CalendarContext): EventUi {
  return { ...EMPTY_EVENT_UI, ...buildEventUiPatch(refined, context) }
}

/*
What the given fields store in an event's def: the one place that knows. `isNew` is an event being
parsed, with every field it was given. Otherwise it's `setProp`, with one field, where null clears.
Null if none of the fields is stored in the def (dates, recurrence, extendedProps, unknown ones)
*/
export function buildEventDefPatch(refined: Dictionary, isNew: boolean, context: CalendarContext): EventDefPatch | null
```

`buildEventDefPatch` does three things: `id` to `publicId` and the other four core fields under their
own names; `buildEventUiPatch`; and the plugins' adders.

**The plugin hook keeps its name and gains an argument:**

```ts
/*
What the given fields store in the def. With `isNew`, every member the plugin adds, defaults included.
Without, only the members the given fields decide
*/
export type EventDefMemberAdder = (refined: EventRefined, isNew: boolean) => Partial<EventDef>
```

Premium's becomes:

```ts
export function generateEventDefResourceMembers(refined: EventRefined, isNew: boolean): Partial<EventDef> {
  let members: Partial<EventDef> = {}

  if (isNew) { // `setProp` refuses these two. `setResources` is the way
    members.resourceIds = ensureStringArray(refined.resourceIds)
      .concat(refined.resourceId ? [refined.resourceId] : [])
  }

  if (isNew || 'resourceEditable' in refined) {
    members.resourceEditable = refined.resourceEditable
  }

  return members
}
```

and the last 18 lines of `premium/resource/api/EventApi.ts` (the `setProp` patch) are deleted.

`setProp` is then:

```ts
setProp(name: string, val: any): void {
  let context = this._context
  let refiner = buildEventRefiners(context)[name] // the plugins' too
  let patch = refiner && buildEventDefPatch({ [name]: val == null ? null : refiner(val, name) }, false, context)

  if (patch) {
    this.mutate({ standardProps: patch })
  } else if (name in EVENT_DATE_REFINERS) {
    warn(`Cannot set date-related event property \`${name}\`. Use a method instead.`)
  } else {
    warn(`Cannot set event property \`${name}\`. Use setExtendedProp instead.`)
  }
}
```

`applyMutationToEventDef` already lays `standardProps.ui` over the def's `ui`, so nothing changes
there, except that it freezes `extendedProps` and `ui.className` again, as parsing does.

**What changes for `setProp`,** from running the prototype beside today's for every field and a range
of values:

- `constraint`, `allow`, `class`: they work (B1).
- A value is refined as parsing refines it. So a `className` array is `''` with a warning, not a stored
  array, and `display: ''` is "not set".
- `null` or `undefined` clears the field. Today that's so for the fields stored under their own name
  in `ui`, and `id`, `groupId`, `title` and `url` become the text "undefined".
- Nothing else. Every other field and value stores what it stores today.

**What changes for parsing:** nothing. The prototype and today's `parseEventDef` gave the same def for
100,000 random inputs (any subset of 21 fields, in any order, with valid, empty, `null` and
`undefined` values, with and without the resource fields), and the same `EventUi` from `createEventUi`
on the raw inputs.

**B2, if Adam agrees,** is one more argument in one place: `refineEventDef` asks `refineProps` to
leave out a known field whose value is `null` or `undefined`, so it's neither refined nor an extended
prop. The same for an event source's and a resource's event settings, if step 0 finds them affected.

**B3** is the settings becoming optional:

```ts
// applies the mutation to every event in the store. With `eventUiBases`, only where each event's
// settings allow it (a drag or resize). Without, everywhere (the API)
export function applyMutationToEventStore(
  eventStore: EventStore,
  mutation: EventMutation,
  context: CalendarContext,
  eventUiBases?: EventUiBases,
  fromZone?: TimeZone,
): EventStore
```

and `EventImpl.mutate` loses its 14 lines of made-up settings.

**Size.** As isolated snippets, minified: today's code for this part is 1,860 B and the prototype
1,919 B. So about the same, before B3's deletion.

**Getters and `toPlainObject` stay written out.** They go the other way, from stored to public, with
their own rules (`display || 'auto'`, `constraints[0]`). A table that ran both ways would be bigger
than the six lines it would replace.

### 2. Validation: scopes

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
  dateSelection?: DateSpan
  interaction?: EventInteractionState // a drag, a resize, or a drop from outside
}

// the plugin hook, in place of `isPropsValid`
export type ValidationScoper = (
  dateSelection: DateSpan | null,
  interaction: EventInteractionState | null,
  data: CalendarData,
) => ScopedChange[]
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
  let scoper = context.pluginHooks.validationScoper
  let changes: ScopedChange[] = scoper
    ? scoper(dateSelection, interaction, data)
    : [{ scope: data, dateSelection, interaction }] // the calendar's data has a scope's three fields

  for (let change of changes) {
    if (
      (change.interaction && !isInteractionValidInScope(change.interaction, change.scope, context)) ||
      (change.dateSelection && !isDateSelectionValidInScope(change.dateSelection, change.scope, context))
    ) {
      return false
    }
  }

  return true
}
```

`isInteractionValidInScope` and `isDateSelectionValidInScope` are today's `isInteractionPropsValid`
and `isDateSelectionPropsValid` with `state.eventStore` read as `scope.eventStore`, and so on. **The
rules don't change:** constraint, then overlap against each other event (the other's `overlap`, the
subject's, then the `eventOverlap` or `selectOverlap` function), then each `allow`, per event of the
change, stopping at the first refusal.

`isNewPropsValid`, `isPropsValid`, the `dateSpanMeta` and `filterConfig` parameters and the two
"HACK" comments go. `SplittableProps` stays, for the timeline's splitter only.

**Premium, `premium/resource/validation.ts`:**

```ts
export function buildResourceValidationScopes(
  dateSelection: DateSpan | null,
  interaction: EventInteractionState | null,
  data: CalendarData,
): ScopedChange[] {
  let { resourceStore } = data
  let keys = new Set<string>() // the resources the change is in. '' is none
  let changes: ScopedChange[] = []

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

  function add(key: string): void {
    if (keys.delete(key)) {
      changes.push(buildScopedChange(key, resourceStore[key], dateSelection, interaction, data))
    }
  }

  add('') // today's order: no resource first, then the resources in their store's order

  for (let resourceId in resourceStore) {
    if (!keys.size) {
      break
    }
    add(resourceId)
  }

  for (let key of keys) { // B4: a resource that isn't loaded. Checked under the calendar's settings
    add(key)
  }

  return changes
}
```

`buildScopedChange` makes one scope: the events in the resource and the events in none
(`filterEventStoreByResource`), the resource's settings as the section's
(`buildSectionEventUiBases`, as today), the resource's business hours or the calendar's, and the
change's part: the selection if it's this resource's, and the interaction with only the mutated events
that are in this resource. The affected events are passed whole, which fixes the first "smaller thing".

**Compared with today's, on 200,000 random cases** (three resources with random settings, up to eight
events in none, one, two or unloaded resources, with groups, constraints of every kind, `overlap`,
`allow` functions that log their calls, and a selection, a drag with or without a resource change, or
a drop from outside):

- With the two fixes off: **the result is the same in all 200,000,** and so is the sequence of calls
  to `eventAllow` and `selectAllow`. In 367 cases the `eventOverlap` or `selectOverlap` function is
  asked about the other events in a different order, with the same result. That's because today's
  merge of two stores and one pass over the calendar's store enumerate keys differently when some ids
  look like integers.
- With the fixes on: 5,184 results differ. Every one is a case with an event in an unloaded resource
  (5,089) or a group mate without a resource (288).
- Scopes per call: one for a selection, and one per resource that an event of the change is in. Today
  it's every loaded resource plus one.

**Resource membership, `premium/resource/membership.ts`:**

```ts
// an event's resources, or [''] for none. The one place that reads `resourceIds` for this
export function getDefResourceKeys(def: EventDef): string[]

// the events in a resource, and maybe those in none
export function filterEventStoreByResource(eventStore: EventStore, key: string, withUnassigned: boolean): EventStore

// per key, its events. One in several resources is in each. Only `keys`, if given
export function splitEventStoreByResource(
  eventStore: EventStore,
  keys?: { [key: string]: unknown },
): { [key: string]: EventStore }
```

Used by validation, by `resource-day-table/slicing.ts` (its `getDefKeys` and `splitEventStore` go) and
by `ResourceSplitter.ts` (its three copies go). That's about 35 lines removed for about 30 added, so
it's tidying, not a saving. `resource-filtering.ts`, `ResourceApi.getEvents` and `view-props.ts` read
`resourceIds` for other questions and stay as they are.

`ResourceSplitter` stays, as the timeline's. Validation no longer makes one.

### 3. Drag and resize: a session, a proposal, a commit

Two new files in `interaction-plugin/interactions/`, with no DOM and no pointer, so they run in Node.

```ts
// event-change.ts: what dragging and resizing share

// the events as the mutation would leave them, or null if validation refuses
export function proposeMutation(
  relevantEvents: EventStore,
  mutation: EventMutation,
  hit: Hit,
  receiver: CalendarContext,
  fromZone?: TimeZone, // of the calendar the events come from, if another
): EventStore | null

// puts the change in the calendar and tells the app: `callbackName`, then eventChange
export function commitEventChange(
  context: CalendarContext,
  eventRange: EventRenderRange,
  relevantEvents: EventStore,
  mutatedEvents: EventStore,
  mutation: EventMutation,
  callbackName: 'eventDrop' | 'eventResize',
  info: Dictionary, // el, delta or startDelta and endDelta, jsEvent, view, and the plugins' additions
): void
```

```ts
// event-drop.ts

// an event being dragged, from the press on
export interface EventDragSession {
  calendarApi: CalendarApiImpl // the calendar it's from. Not its context, which is rebuilt when an option changes
  eventRange: EventRenderRange
  relevantEvents: EventStore // the event and its group, as the press found them
  initialHit: Hit
}

// what a release over a hit would do
export type EventDropProposal =
  | { kind: 'none' } // over nothing, or over a calendar that takes no events
  | { kind: 'refused', receiver: CalendarContext } // validation said no
  | {
    kind: 'same' | 'move' // 'same': back on its own dates in its own calendar. Shown, but a release changes nothing
    receiver: CalendarContext
    mutation: EventMutation
    mutatedEvents: EventStore
  }

export function proposeEventDrop(session: EventDragSession, origin: CalendarContext, hit: Hit | null): EventDropProposal

// SET_EVENT_DRAG and UNSET_EVENT_DRAG in the calendars the two proposals are in. Today's displayDrag and clearDrag
export function showEventDrop(
  session: EventDragSession,
  origin: CalendarContext,
  prev: EventDropProposal,
  next: EventDropProposal | null, // null: the drag is over
): void

// a 'move', in its own calendar (eventDrop, eventChange) or another's (eventLeave … eventReceive)
export function commitEventDrop(
  session: EventDragSession,
  origin: CalendarContext,
  proposal: EventDropProposal,
  ev: PointerDragEvent,
  finalHit: Hit,
): void
```

`origin` is the pressed target's context, read when the function is called. "The same calendar" is
`proposal.receiver.calendarApi === session.calendarApi`. That is B5's fix.

`EventDragging`'s seven fields become two:

| Today | Proposed |
|---|---|
| `subjectEl`, `eventRange`, `isDragging` | `press: { subjectEl, eventRange, session: EventDragSession \| null } \| null`. No session: a touch that only selects the event |
| `relevantEvents` | in the session |
| `receivingContext`, `validMutation`, `mutatedRelevantEvents` | `proposal: EventDropProposal` |

The class keeps what needs the pointer: the selector, the touch delay, selecting the event on touch,
the mirror's settings, the cursor (`refused` disables it), and the five handlers, each a few lines that
call the functions above.

`EventResizing` gets the same treatment with a smaller union (a mutation with its events, refused, or
nothing) and the two shared functions. `ExternalElementDragging` and `DateSelecting` keep their shape.
They have one calendar and one or two fields of state, and nothing to share beyond the validation
call.

**Callback order doesn't change.** For the record, today's, which step 0 pins wherever no spec does yet:

| Gesture | Order |
|---|---|
| Drag, same calendar | `unselect` (if dates were selected), `eventDragStart`; per hit change, validation's `eventAllow` and `eventOverlap` calls; at release `UNSET_EVENT_DRAG`, `eventDragStop` (the event is still on its old dates), the store change, `eventDrop`, `eventChange` |
| Drag, to another calendar | origin: `eventDragStop`, `eventLeave`, the removal, `eventRemove`. Receiver: the addition, `eventAdd`, `drop`, `eventReceive` |
| Drag that changes nothing | `eventDragStart`, `eventDragStop` |
| Resize | `unselect`, `eventResizeStart`; at release `eventResizeStop`, the store change, `eventResize`, `eventChange` |
| Drop from outside | `drop`, the addition, `eventReceive`. No `eventAdd` |
| Select | `unselect` of the previous one at the start; `select` at release |

## What stays

- `PointerDragging`, `FeaturefulElementDragging`, `ElementMirror`, `AutoScroller`, `HitDragging`, the
  hit targets and their registry.
- `computeEventMutation`, `computeMutation` (resize), `computeHitDelta`, `moveDate`, `joinMovedDates`,
  `applyMutationToEventInstance`: the date arithmetic, moved between files at most.
- `rebaseInteractionEvents`, `changeEvents`, `buildRemovalRevert`.
- `EventMutation`, with `standardProps` in stored names. Drags and `setResources` write those directly.
- The validation rules, and `validation/constraint.ts`.
- `EventUi`, `EventUiBases`, `compileEventUi` and the order of the layers.
- The plugin hooks `eventRefiners`, `eventDragMutationMassagers`, `eventDefMutationAppliers`,
  `eventDropTransformers`, `dateSelectionTransformers`, `externalDefTransforms`,
  `isDraggableTransformers`, `datePointTransforms`, `dateSpanTransforms`.
- Public options, `EventApi` and the callbacks' arguments.

**Plugin hooks that change.** `PluginInput` is a public type, though writing a plugin needs
`protected-api`, which may break. Only our resource plugin uses these two:

- `isPropsValid` is replaced by `validationScoper`. An old plugin that sets `isPropsValid` gets a type
  error, and at run time its function is no longer called.
- `eventDefMemberAdders` gets a second argument. An adder that ignores it still works for parsing. For
  `setProp` it would return members the field didn't decide, so `buildEventDefPatch` only calls adders
  for `setProp` when the field's refiner came from a plugin.

`isPropsValid` leaves `protected-api`. `ValidationScope`, `ScopedChange` and `EventDefPatch` join it.

## Alternatives considered

- **Patch only, per part.** This is the fallback for any part that comes out larger or no clearer:
  - Part 1: in `setProp`, build the UI change with `createEventUi({ [name]: val }, context)` and copy
    the stored fields the name stands for. About 10 lines. Premium's patch stays.
  - Part 2: in premium, skip the keys that have no part of the change, and check the parts whose key
    isn't loaded. About 8 lines. The made-up props stay.
  - Part 3: keep `context.calendarApi` in place of the context, in three comparisons. 3 lines.
- **A table of every field, read both ways** (parsing, `setProp`, getters, `toPlainObject`). More code
  than the aliases, for four fields that differ.
- **`setProp` parses the event again from its input.** A def doesn't keep its input.
- **Field writers per plugin field,** in place of the adder's `isNew`. `resourceIds` and `resourceId`
  combine at parsing (both given means both), which a writer per field can't say without seeing the
  other field.
- **The plugin replaces validation,** as today, calling a core function per scope. Keeps the loop and
  the short-circuit in two places.
- **One helper for the loop all four interactions repeat** ("on a new hit: propose, validate, show,
  remember"). They differ in what they show and remember, and the shared part is about ten lines each.
- **A state machine object for the gesture** (idle, pressed, dragging, released). `HitDragging` already
  is one, and its events are the transitions. What was missing is the data, which the union gives.

## Steps

Each step is a commit, is reviewed, and ends with: both suites in both runtimes, one lane after the
other; the React packages' tests; the DOM snapshots against the step before; and min+gzip size.
Baseline: scheduler 35,626 B, standard 94,563 B. No step is expected to change a DOM snapshot or a
render-hook count.

Steps 1 to 3, 4 to 5, and 6 to 7 don't depend on each other. Any group can be dropped or moved.

0. **Specs only.** No source change.
   - `it.fails`, each run in Chromium on 7.1.5's bundle first, to confirm the bug there:
     - B1: `setProp` with `constraint`, `allow`, `class`, read back and enforced on a drag.
     - B2: each field as `undefined` and as `null`, for events, event sources and resources.
     - B3: each date method on an event with `editable`, `startEditable` or `durationEditable` false.
     - B4: an event in an unloaded resource, dragged in dayGrid under `eventAllow`, `eventConstraint`
       and `eventOverlap: false`.
     - B5: `setOption` during a drag with the pointer at rest, then the release. Callback names in order.
       Also through `fullcalendar-w-react` with an `eventAllow` that sets state.
   - Pinned as today's, where no spec does yet:
     - the callback orders in the table above, with the store's contents at each callback;
     - `eventAllow`'s calls for an event in two resources, in order, with `info.resource`;
     - the selection and overlap cases between events with and without a resource, in a view without
       resources (question 3);
     - `setProp` for every field in B1's table that agrees.
   - A Node spec file per part, importing source by path, with the stub context the experiments used.
   - Record the DOM-snapshot baseline.
1. **Event fields.** `event-fields.ts`; parsing and `setProp` go through it; premium's patch goes;
   `extendedProps` frozen after a change. Before today's `createEventUi` and `parseEventDef` bodies
   are deleted, both run on random inputs and must give the same def and the same `EventUi`. B1's
   specs become `it`.
2. **Missing values** (B2), if Adam agrees. Its specs become `it`. The spec that pins
   `resourceId: undefined` as `'undefined'` is rewritten. A CHANGE line in the changelog.
3. **The API doesn't ask permission** (B3), if Adam agrees. `applyMutationToEventStore`'s settings
   become optional. Before the old signature is deleted, both run on random stores and mutations with
   settings given, and must give the same store. B3's specs become `it`.
4. **Validation by scope,** with today's results exactly: unloaded resources still skipped, affected
   events still split by resource. `membership.ts`, and slicing and the splitter onto it. Before
   `isPropsValidWithResources` is deleted, both run on random cases: the same result, and the same
   `allow` calls in the same order. Unit tests for each rule in one scope, and for which scopes a
   change gets.
5. **The two validation fixes:** an unloaded resource is checked (B4), and the affected events are
   passed whole. B4's specs become `it`. The comparison from step 4 runs once more, and may differ
   only where an event of the change is in an unloaded resource, or a group mate has no resource.
6. **A calendar is its `CalendarApi`** (B5). The three-line fix, in `EventDragging` as it is. B5's
   specs become `it`.
7. **Session, proposal, commit.** `event-change.ts`, `event-drop.ts`; `EventDragging` and
   `EventResizing` onto them. Before the old handlers are deleted, both run in Node on random gestures
   (a press, a sequence of hits in the same or another calendar, some refused, some back at the start,
   then a release or a release outside) and must give the same store actions and the same callbacks in
   the same order, with the same events in them. **Stop rule:** if min+gzip is larger than after
   step 6, or the two classes aren't shorter, this step isn't merged.

## Risks

- **Callback order and timing.** Apps depend on `eventDragStop` before `eventDrop` before
  `eventChange`, on the event still being on its old dates in `eventDragStop`, and on `eventLeave`
  before `eventReceive`. Steps 0 and 7 pin and compare them. Step 6 changes which callbacks fire in
  B5's case, on purpose.
- **How often `eventAllow` and `eventOverlap` are called.** Unchanged for `allow`. For the overlap
  functions, the other events can be asked about in a different order (step 4), and events in unloaded
  resources are asked about for the first time (step 5).
- **`info.resource` in `eventAllow` for an unloaded resource** (step 5) is `null`, since the span has a
  `resourceId` that no resource has. An `eventAllow` that reads `info.resource.id` would throw where it
  wasn't called before. The alternative is to leave the resource out of the span. See the reviewer's
  question 3.
- **B2 changes what an input means.** `title: null` is an empty title, not "null". `allDay: null` is
  guessed from the dates, not `false`. `editable: null` inherits, not `false`. Someone may rely on one.
- **B3 moves events that a call used to leave alone.** An app that calls `moveDates` on every event
  and counted on `editable: false` to hold some still would see them move.
- **`setProp` with `null`** clears `id`, `groupId`, `title` and `url`, where it stored "null".
- **The order of `EVENT_UI_REFINERS` starts to matter** (`className` before `class`). A comment and a
  unit test hold it.
- **The scheduler has no `protected-api`,** so its Node specs import source by path, as
  `resource-hierarchy.unit.ts` does, and run against the built standard package. A stale build gives a
  stale result. Check the build before each run.
- **Size.** Nothing here is expected to save bytes. The stop rule on step 7 and the patch-only
  fallbacks are the guard.

## Success

- B1 to B5 fixed (B2 and B3 if agreed), each with a spec that failed before and was confirmed on 7.1.5.
- Every comparison of old against new passes before the old code is deleted.
- No callback order changes outside B5's case. No DOM snapshot changes. No render-hook count higher.
- min+gzip not larger than the baseline, in either package.
- Premium no longer replaces a method on `EventImpl.prototype`.
- Validation and the drag decisions have Node tests.

## Docs and changelog owed

For `fullcalendar-evals/queues/docs-changes-big-refactor.md`, when each step lands:

- `Event::setProp`: `constraint`, `allow` and `class` take effect; a value is refined as in the event's
  input; `null` clears a field. (`docs/event-object`, `docs/Event-setProp`)
- Event parsing: a field given as `null` or `undefined` is the same as not given. (`docs/event-object`,
  `docs/event-parsing`; the same note for event sources and resources if step 0 finds them affected)
- `Event::setStart`, `setEnd`, `setDates`, `setAllDay`, `moveStart`, `moveEnd`, `moveDates`: they work
  whatever `editable` says. (each method's page, and `docs/editable`)
- `eventAllow`, `eventConstraint`, `eventOverlap` with the scheduler: an event whose resource isn't
  loaded is checked. (`docs/eventAllow`, `docs/resources-and-events`)
- Nothing for part 3: its one visible change is a fix.

`standard/CHANGELOG.md`, under "unreleased": a FIX line each for B1, B4 and B5, a CHANGE line each for
B2 and B3, and a line under the internal notes for the two plugin hooks.

No ticket was looked up for these five. Search before writing the changelog lines, and queue replies
in `queues/ticket-updates.md`.

## Questions for Adam

1. **B2:** should a field given as `null` or `undefined` count as not given, for events, event sources
   and resources? Proposed: yes, as a CHANGE line.
2. **B3:** should the API's date methods move an event with `editable: false`? The code's comments say
   that was the intent. Proposed: yes.
3. **In a view without resources, with the scheduler plugin:** should a selection be blocked by events
   that are in a resource, and should an event without a resource be blocked by one with? Today
   neither is. Proposed: leave it, and pin it.
4. **`setProp('resourceId' | 'resourceIds', …)`:** keep refusing, with a warning that names
   `setResources`? Or accept them as replacing the event's resources? Proposed: keep refusing.
5. **`toPlainObject()`** leaves out the resource fields and the editing settings. Leave it?
6. **Step 7** is worth its review time only for the Node tests and the readable state. If you'd rather
   stop at step 6, the bug is fixed either way.

## Questions for the reviewer

1. Is `isNew` on the member adder the right way for a plugin to take part in `setProp`, or does it hide
   a rule that should be a second hook?
2. Does `buildEventUiPatch`'s order rule hold for every caller of `createEventUi`: the calendar's
   settings (`store/derived-data.ts:28`), the selection's (`:43`), sources
   (`event-sources/event-source-parse.ts:71`) and resources (`premium/resource/resource.ts:60`)?
3. For an unloaded resource (step 5): the calendar's settings, the events in that resource and in
   none, and a span with a `resourceId` but a `null` resource. Is that the right scope, or should the
   event be checked as if it had no resource?
4. Is anything lost by building every scope before checking the first? Today a refusal in one resource
   stops before the next resource's store is merged. No app code runs while scopes are built.
5. Does `EventDropProposal` cover every state of today's `handleHitUpdate`? Look for a combination of
   `receivingContext`, `validMutation`, `mutatedRelevantEvents` and `isInvalid` that the four kinds
   don't express.
6. `commitEventChange` takes the callback's name. Is that clearer than two near-identical commits?
7. Is anything else wrong in this code that should be fixed in the same pass, or said to be left out?
