# Data model and change detection

How the calendar takes the arrays an app gives it, works out what changed, and hands out objects like `EventApi`.

This document is about events, resources and event sources in general. What dates and time zones add is in [the second document](2-event-dates-and-time-zones.html).

**"Today" means 7.1.5,** the latest stable release (November 12). I ran the results in this document on 7.1.5, on `main` and on this branch. All three agree unless I say otherwise.

**Code labels.** "Output today" is what happened when I ran it, with notes added. Code marked "today" is from this branch, shortened. It's often laid out differently from 7.1.5, even where it does the same thing. "Proposed sketch" is an idea and isn't written yet, so "Output after" is what I expect, not something I ran.

## Decisions for you

[[decisions]]

None of these need the date model. They can be built before it, after it, or not at all. One thing needs both: [matching the speed of 7.1.5](#what-the-parsing-costs).

## The problem in one example

An app changes one title, the normal React way:

```tsx app
setEvents(events.map((event) => (
  event.id === '5' ? { ...event, title: 'New title' } : event
)))
```

99 of these 100 events are still the **same objects** as before. Only one is new. Here's what the calendar does:

```text result 100 events, one title changed
                     parsed        re-rendered
                                7.1.5   this branch
events with an id       100       100             1
events without an id    100       100           100
```

So this branch already fixes part of it, for events that have an `id`.

There are two separate problems here:

1. **We parse everything.** We parse all 100 events, then compare the results and throw 99 of them away.
2. **Without an `id`, we lose track.** We can't tell which event is which, so every event counts as new, even though 99 of the objects never changed.

The first costs time and creates odd behavior, like the [time-zone drift](2-event-dates-and-time-zones.html#the-drift) in the next document. The second re-renders everything and breaks any `EventApi` object the app was holding.

**What we decided:** remember each event's raw input, and [compare that before parsing](#skip-parsing). An event whose input didn't change isn't parsed or redrawn.

### What the parsing costs

::: bug This branch is slower than 7.1.5 (fix decided, not built yet)

```text result median ms in Chromium, timed events in a month view
                                           7.1.5   this branch
first load, 5,000 events off-screen           22            97
change one title, 5,000 events off-screen     19            81
the same, but every object is rebuilt         19           103
change one title, 500 events on-screen        12            17
```

There are two causes, about equal in an update. Only the first affects the first load:

1. **Dates.** Each date is now a Temporal record. In Chromium, every parse, comparison and "add a day" goes through the browser's own Temporal, at around a microsecond or more each. 7.1.5 used plain `Date`s.
2. **Comparing.** We compare every parsed event with the old one, to redraw fewer of them. 7.1.5 doesn't.

**The fix is two changes:**

1. **Store dates as plain numbers.** That's step 1 of the date model plan, and it waits on none of these decisions.
2. **Compare the raw event before parsing,** so unchanged events aren't parsed or compared afterwards. That's [the matching function](#one-function-for-every-list) below.

:::

I tried both in a copy of the build:

```text wanted median ms, rough prototypes
                                           7.1.5   numbers   numbers + skipping
first load, 5,000 events off-screen           22        22                   21
change one title, 5,000 events off-screen     19        29                    8
the same, but every object is rebuilt         19        29                   11
change one title, 500 events on-screen        12         8                    6
```

So the two together resolve it, and updates end up faster than in 7.1.5. One case stays slightly slower: an app that rebuilds every event and gives no `id`. We can't match those, so they take about 21 ms against 18.

The prototypes only had to draw a month view, and drew it the same as this branch. The real change has to be measured again.

## How it works today

### An event becomes two records

The raw event is split into a **def** (what it is) and one or more **instances** (when it happens). A recurring event has one def and many instances.

::: pair

```ts app What the app gives
{
  id: 'a',
  title: 'Standup',
  start: '2026-06-10T09:00:00',
  room: 'Blue',
}
```

```ts today What the store keeps
defs['12'] = {
  defId: '12',       // ours
  publicId: 'a',     // the app's
  title: 'Standup',
  extendedProps: { room: 'Blue' },
  // ...
}
instances['13'] = {
  instanceId: '13',  // ours
  defId: '12',
  range: { start, end },
}
```

:::

So there are two kinds of ID. The **public ID** belongs to the app. It's optional, and two events can share one. The **internal IDs** are ours, and every event always has them.

### A new array goes through four steps

```ts today standard/packages/preact/src/store/reducers/event-store.ts
function replaceSourceEvents(existingEventStore, eventSource, rawEvents, /* ... */) {
  // 1. which internal ids did each public id have?
  const { defIdMap, instanceIdMap } = buildPublicIdMaps(/* this source's events */)

  // 2. parse ALL the raw events, reusing those ids
  let newEventStore = parseEvents(rawEvents, /* ... */ defIdMap, instanceIdMap)

  // 3. make the occurrences of recurring events
  newEventStore = expandRecurring(newEventStore, expandRange, context)

  // 4. where a new record equals the old one, keep the old object
  return keepEqualEvents(existingEventStore, /* ... */ newEventStore)
}
```

Step 4 is recent work on this branch. It's why only one event re-renders in the example above. 7.1.5 does steps 1 to 3, then draws every event again.

With [the decision to compare raw input](#skip-parsing), matching and comparing move to the front, and only what changed goes through steps 2 to 4.

### One rule for "equal"

On this branch, `isInputEqual` decides whether two values are the same input. The options, events and resources all use it. 7.1.5 has its own rules for 11 options, and none for events or resources.

| Value | Equal when |
|---|---|
| String, number, function, class instance | it's the same value or the same object |
| `Date` | it has the same time |
| Array | each item is the same object, or an equal `Date` |
| Plain object | each value is equal by this same table, a few levels deep |

This branch compares events after parsing them. The plan is to [compare their raw input first](#skip-parsing), by the same rule.

For events we stop sooner. Anything nested inside one belongs to the app, so we only check whether it's the same object:

```ts app Is the second event "changed"?
{ id: 'a', title: 'A', start, tags: ['x'] }
{ id: 'a', title: 'A', start, tags: ['x'] }          // equal: an array with the same items

{ id: 'a', title: 'A', start, dept: { id: 1 } }
{ id: 'a', title: 'A', start, dept: { id: 1 } }      // changed: `dept` is a new object
```

I'd keep this rule. Looking deeper would be slower, and it could merge two objects the app means to keep separate.

### Each kind of list matches old to new its own way

| | Matched by | If nothing matches |
|---|---|---|
| **Events** | public `id`, in order | a new event |
| **Resources** | `id` | a new resource. One without an `id` is always new |
| **Event sources** | the same raw object | the source is removed, added again, and **fetched again** |
| **Recurring occurrences** | not matched | always new, even when you only navigate |

Event sources have an `id` option too, but it isn't used for matching. So an inline array in React refetches on every render:

::: pair

```tsx app
<FullCalendar
  eventSources={[
    { id: 'team', events: fetchTeam },
  ]}
/>
```

```text result
after the first render and
3 re-renders that change nothing:

4 fetches
```

:::

## The pattern I'd use

### Flatten, then key

The store is already a set of flat tables, and that's the right shape for this. Nested input gets flattened, and records point to each other by ID. Resources do it today:

::: pair

```ts app Nested input
[
  {
    id: 'building-a',
    children: [
      { id: 'room-1' },
      { id: 'room-2' },
    ],
  },
]
```

```ts today Flat table
{
  'building-a': { id: 'building-a', parentId: '' },
  'room-1': { id: 'room-1', parentId: 'building-a' },
  'room-2': { id: 'room-2', parentId: 'building-a' },
}
```

:::

Once everything is a flat table, we never compare trees. We only ask one question about each row: is it the same one as before, and did it change? That's why I'd avoid a general engine for diffing nested objects. We have nothing for it to do.

### One function for every list

All three lists will share one small function. It remembers the raw input each record came from:

```ts proposed
interface Entry<Raw, Item> {
  raw: Raw      // the object the app gave us
  rawCopy: Raw  // a shallow copy of it, in case the app edits its object later
  id: string    // our internal id
  item: Item    // what we parsed from it
}

function reconcileList<Raw, Item>(
  prev: Entry<Raw, Item>[],
  raws: Raw[],
  getPublicId: (raw: Raw) => string | undefined,
  parse: (raw: Raw, id: string) => Item,
  mayBeEdited: boolean, // Vue or Angular reported an in-place edit
): Entry<Raw, Item>[] {
  const matcher = createMatcher(prev, getPublicId)

  return raws.map((raw) => {
    // the same object, or else the next unused entry with the same public id
    const match = matcher.take(raw)

    // the same object, or equal input: don't parse
    if (match && (
      (match.raw === raw && !mayBeEdited) ||
      isInputEqual(match.rawCopy, raw, RAW_ITEM_DEPTH, mayBeEdited)
    )) {
      return { ...match, raw }
    }

    const id = match ? match.id : guid()      // same event: keep our id
    const item = parse(raw, id)

    return {
      raw,
      rawCopy: { ...raw },
      id,
      // still worth comparing: '10:00' and '10:00:00' are different input, but the same time
      item: match && isInputEqual(match.item, item, PARSED_ITEM_DEPTH, mayBeEdited) ? match.item : item,
    }
  })
}
```

With it, the first example becomes:

```text wanted 100 events, one title changed
                     parsed    re-rendered
events with an id         1              1
events without an id      1              1
```

The `id`-less events improve because 99 of the objects are still the same objects. That's a match we don't use today.

::: decided shared-function | Should events, resources and event sources share one matching function? | yes, for these three lists only

- **Yes:** one rule to learn and one place to fix. Event sources would also match by `id`, so the inline array above would stop refetching. That needs `fetchTeam` to be the same function each time. One written inline is a new function on every render, so it would still refetch, as today.
- **No:** fix each list on its own. There's less to change at once, but the rules stay different.

The options object stays out of it. Options are matched by name and merged in layers, which is a different job.

**Both use the same `isInputEqual` to compare.** The options already do today, and `reconcileList` calls the same function. Only the matching is separate. `isInputEqual` takes a starting depth, so that events and resources stop sooner than options, as described in [One rule for "equal"](#one-rule-for-equal).

The two also hand off to each other. For an `events` or `eventSources` option, `isInputEqual` only answers "is this the same list?". It treats a list of new objects as changed, and `reconcileList` then works out which items did.

:::

## Skipping what didn't change

If an event's raw input didn't change, can we skip parsing it? Almost always. Two things get in the way.

::: decided skip-parsing | Should we skip parsing an event whose raw input didn't change? | yes, whether it's the same object or a new one with equal values

- **The same object:** the app reused it, as `events.map(…)` does. We don't look inside.
- **A new object with equal values:** the app rebuilt or fetched its events again. We compare the few fields it gave us.
- **Anything else:** we parse that event.

When Vue or Angular reports an in-place edit, the first check proves nothing, so we use only the second, [with a stricter rule](#connectors).

**The comparison uses our own shallow copy of the input.** With only a reference, an edit could hide:

```ts app
events[0].title = 'NEW'                                        // edits the object we remembered
calendar.setOption('events', events.map((e) => ({ ...e })))    // then passes copies
```

The old object now says `'NEW'` too, so old and new would look equal. I tried it both ways: with a reference the old title stays on screen, and with a copy the new one shows. The copy made no difference I could measure at 5,000 events.

**Who would notice a change from 7.1.5**, in React, plain JS or LWC:

| The app | 7.1.5 | After |
|---|---|---|
| edits an event in place, then passes `[...events]` | edit ignored | the same |
| edits an event in place, then passes `[...events, oneMore]` | edit shows | **ignored** |
| edits an event in place, then passes copies | edit shows | the same |
| edits a nested object in place, then passes shallow copies | edit shows | **ignored**, as on this branch now |

(Angular names `events` even when the array was only replaced, so nothing changes for Angular apps.)

React tells apps to treat state as read-only, so most should already give a new object. Nothing enforces that, though, and I have no numbers. Some state libraries, such as MobX, are built around editing in place. So this goes in the changelog as a behavior change, and the React docs need the rule that the Angular docs already have: give a new object for each changed event, and for any changed object inside it.

:::

### Something else the parsing depends on changed

Parsing reads more than the raw event. If any of these change, the saved results have to be thrown away:

```ts proposed
// the saved entries are only good while all of these are the same
const parsedWith = [
  source.defaultAllDay,
  options.defaultAllDay,
  options.defaultTimedEventDuration,
  options.defaultAllDayEventDuration,
  options.forceEventDuration,
  pluginHooks,
]
```

`eventDataTransform` isn't on the list, because we'd still run it on every event, as today, and compare what it returns. So an app that passes an inline one, which is a new function on every React render, still gets the benefit.

**For fetched events, the zone we asked for is on the list too.** If a server sends the same text for a new zone, it means a different moment, so we have to read it again.

**For events the app gives directly, the time zone isn't on the list, on purpose.** With the planned date model, what we store for an event doesn't depend on the calendar's current zone. [The next document](2-event-dates-and-time-zones.html#what-this-means-for-skipping) explains why.

### The app changed the object in place

```ts app
events[0].title = 'Changed'                 // the same object, edited
calendar.setOption('events', [...events])   // a new array
```

Today this works only by luck:

```text result
[...events]              the title is still the old one
[...events, oneMore]     now the edit shows up
```

The edit appears only if something **else** in the array changed too, because that's what makes us parse everything. Once we skip unchanged objects, the edit won't appear in either case, which is at least consistent.

### Vue and Angular can look for in-place edits

| | Looks for edits inside `events`, `eventSources` and `resources` |
|---|---|
| **Vue** | always, with deep watchers |
| **Angular** | only when the app sets `deepChangeDetection="true"`. It's off by default |
| **React, plain JS, LWC** | never |

The [Angular docs](https://fullcalendar.io/docs/angular) already give the rule we want: copy the object, change the copy, and reassign it. If you don't want to, turn on `deepChangeDetection`.

**How Vue does it.** An app's options are usually reactive, which means Vue wraps every nested object in a proxy that sees each write. Our wrapper has a deep watcher on `options.events`, and others for `eventSources`, `resources` and the toolbars:

```ts today standard/packages/vue3/src/FullCalendar.ts
watch(
  () => props.options?.[complexOptionName],     // 'events', for example
  (val) => {
    calendar.resetOptions({ [complexOptionName]: toRaw(val) }, [complexOptionName])
  },
  { deep: true }
)
```

Vue calls it for `events[0].title = …`, for `events[0].dept.name = …`, for `events.push(…)`, and also when the whole array is replaced. It doesn't say which of those happened, or to which event.

**How Angular does it.** Angular has no proxies. `ngDoCheck` runs on every round of change detection, which can be after any click, timer or response. It compares the options with what it saw last time:

```ts today standard/packages/angular/lib/src/full-calendar.component.ts
if (deepChangeDetection && OPTION_IS_DEEP[optionName]) {   // events, resources, …
  if (!deepEqual(optionSnapshot[optionName], optionVal)) {
    optionSnapshot[optionName] = deepCopy(optionVal)       // remember a full copy
    changedOptionNames.push(optionName)
  }
} else if (optionSnapshot[optionName] !== optionVal) {     // only: is it the same object?
  optionSnapshot[optionName] = optionVal
  changedOptionNames.push(optionName)
}
```

Both end up telling the calendar the same thing, `resetOptions(options, ['events'])`: "something in `events` changed". Both also say it when the app did the right thing and simply replaced the array. In 7.1.5, the calendar then redoes every event.

That second argument, `['events']`, is already a "look harder at this" flag, and both connectors already send it.

::: decided connectors | How should we handle edits that Vue and Angular report? | leave the connectors alone, and have core look harder

Core keeps [its own shallow copy](#skip-parsing) of each event's raw input. So when an option is named, core compares every event with its copy, and an edited title shows up as different.

What it can't check is a nested object. The copy points to the same one, so comparing it with itself always says "equal". The safe rule is to treat it as changed:

```ts proposed isInputEqual, when the option was named
// the app may have edited this object in place, and we have no copy from before
if (value0 === value1 && isObject(value0)) {
  return false
}
```

```text wanted An app edits events[0], and the connector says "events changed"
                                  7.1.5    after
events[0]                        redrawn   redrawn
other events with plain values   redrawn   kept, and not parsed
other events with nested values  redrawn   redrawn
```

I tried this in a copy of the build, with 100 events: 60 plain, 10 with a `class` array, 10 with a `Date`, and 20 with nested `extendedProps`. One edited title parsed 41 events and redrew 21, where 7.1.5 parses and redraws all 100. Edited titles, edited nested values and added events all showed.

The `class` and `Date` ones are parsed, but the result is compared too, so they aren't redrawn. Recurring events and events with a `constraint` object are always redrawn, which is extra work but not wrong.

- **The connectors don't change at all.** Vue keeps its one deep watcher per option, and Angular keeps `deepChangeDetection`.
- **The cost:** events with nested values are still parsed and redrawn every time, as in 7.1.5.

**Why Angular can't just pass `deepChangeDetection` on to core.** Nothing tells Angular that an event was edited. Its comparison is what finds out. Without it, the connector would have to call the calendar after every click and timer, and core would need a full copy of every event to compare with. That moves the code into core, where React and plain JS apps would load it too.

**Does that look through the events twice?** Partly, and only after an edit. Angular's deep check runs on every round of change detection, and usually finds nothing and stops there. When it does find an edit, core compares the events with its copies. Core's comparison stops at the first nested object, so only Angular ever looks deep.

**Left for a future major version, if ever:** connectors that say exactly which events were edited. In Vue that needs a watcher per event, which is a memory risk with many events. In Angular it means changing code that a lot of bug fixes went into.

:::

::: bug This branch misses edits to nested values (fix decided, not built yet)

We already parse again when an option is named. But then we compare the result with the old one, and a nested object edited in place is the same object, so it looks unchanged and isn't drawn:

```ts app
events[0].dept.name = 'NEW'                   // nested inside the event
calendar.resetOptions({ events }, ['events'])   // what Vue, or Angular's deep check, does
```

```text result what eventContent drew
                           7.1.5   this branch
events[0].title = 'NEW'    NEW     NEW
events[0].dept.name = …    NEW     old
events[0].tags.push(…)     NEW     old
```

Resources have the same bug. [The stricter rule above](#connectors) fixes both, and it has to ship together with comparing raw input.

:::

### Why we don't check field by field

When an event's input changed, we parse all of it: every field we know that's present goes through its refiner, and the rest go into `extendedProps` untouched. Nothing remembers the previous value of each field, as the options do.

I'd leave it that way for now:

- **Refining is cheap.** Most of it is `String(title)` or `Boolean(allDay)`. Checking whether a field changed costs about as much as refining it again.
- **The fields that cost more depend on each other.** `start`, `end` and `allDay` are worked out together, so they can only be skipped as a group.

The useful groups are bigger than a field. Dates are already separate: on this branch, a new title makes a new def, but the instance (with the dates) stays the same object. With signals, each event would be one signal, and a computed value like `event.title` would stop the update when the title is the same. That works on the parsed result, so the refiners could stay as they are.

## Events without an id

::: decided events-without-id | How should we match events that have no id? | by object, else treat them as new

- **By object, else new:** `events.map(…)` works well, as shown above. An app that builds every object again, for example from a fetch, still gets all-new events. Comparing raw input doesn't help there, because we don't know which old event to compare with.
- **Also guess by title and start:** it would match more often, but a wrong guess is worse than no match. Two "Lunch" events at noon would swap.

The docs would then give a simple rule: if you rebuild your events, give them an `id`.

**A new event gets a new element.** The virtual DOM doesn't reuse the old one, because each event's element is keyed by its internal ID. I rebuilt three events with the same values, on 7.1.5 and on this branch:

```text result
               same element?   eventDidMount called again
with an id     yes             0 times
without an id  no              3 times
```

I'd keep it that way. If elements were reused by position, anything an app added in `eventDidMount` could end up on a different event.

:::

## Recurring events

### A bug: the occurrence objects break when you navigate

Each time the visible range changes, we throw away every occurrence and make new ones with new internal IDs. An `EventApi` object from before then points at nothing:

```ts app
const meeting = calendar.getEvents()[0]   // an occurrence of a weekly event

calendar.next()
calendar.prev()                           // back where we started

meeting.setProp('title', 'Renamed')
meeting.title
```

```text result
setProp:   no error, and no change to the calendar
           (but eventChange still fires)
.title:    TypeError: Cannot read properties of undefined (reading 'title')
```

The same thing happens to an event without an `id` after a new `events` array. 7.1.5 does all of this too.

```ts today standard/packages/preact/src/events/recurring-event.ts
// remove existing recurring instances
// TODO: bad. always expand events as a second step
instances = filterHash(instances, (instance) => !defs[instance.defId].recurringDef)

for (let start of starts) {
  // a new random id for every occurrence, every time
  let instance = createEventInstance(defId, { start, end: dateEnv.add(start, duration) })
  instances[instance.instanceId] = instance
}
```

### The fix: name an occurrence by its event and its start

```ts proposed
// startMs is the exact moment for a timed event, and the day for an all-day one
const instanceId = `${defId}:${startMs}`
const existing = instances[instanceId]

nextInstances[instanceId] = existing && isInputEqual(existing.range, range)
  ? existing
  : { instanceId, defId, range }
```

An occurrence visible before and after would then stay the same object. Its element, its selection and its `EventApi` object would all carry over.

Three details need care:

- **Rules that repeat within a day are fine,** because the name uses milliseconds, not days.
- **It has to be the exact moment, not the time on the clock.** When the clock goes back in fall, an hourly rule has two occurrences that both read 1:30 AM.
- **All-day events from a rule that repeats within a day would share a name,** because each one is moved to the start of its day. Today each is its own event, so a repeated name gets a number added.

An occurrence the user dragged has moved away from its own name. Today, navigating puts it back where the rule says, and this would too.

::: decided occurrence-ids | Should an occurrence keep its identity when you navigate? | yes, named by its event and start

It fixes the bug above and avoids re-rendering recurring events that stay on screen. Separately, I'd make every `EventApi` method do nothing, with a console warning, if its event is gone. Today it breaks the object.

:::

## Edits the app didn't save

A user drags an event, or code calls `setProp`. The calendar changes, but the app's array doesn't. Then the app gives us an array again, for an unrelated reason:

```ts app
calendar.getEventById('a').setProp('title', 'Edited')

calendar.setOption('events', [
  { id: 'a', title: 'Standup', start },   // the app never saved the edit
  { id: 'b', title: 'Lunch!', start },    // it only changed this one
])

calendar.getEventById('a').title
```

```text result
"Standup"
```

The edit is gone.

### What 7.1.5 does

**The rule: an unsaved edit lasts until the contents of `events` change. Then every unsaved edit is undone at once.**

To check this, I changed an event without saving it to the app's array. Then I did one more thing, from the tables below, and looked at whether the first change was still there. I tried a drag, `setProp`, `setExtendedProp`, `remove()` and `addEvent()`, and all five gave the same results.

This is the published 7.1.5, with the real React and Vue packages. This branch does the same in plain JS, which is the only place I compared it.

**Plain JS:**

| What the app does after the unsaved edit | The edit is |
|---|---|
| passes the same array again | kept |
| passes a copy of the array with the same event objects, `[...events]` | kept |
| passes an array where a **different** event changed, or one was added | **undone** |
| passes an array where every event is a new object, with the same values | **undone** |
| changes some other option, such as `weekends` or `timeZone` | kept |
| calls `next()`, `prev()` or `refetchEvents()` | kept |

**React:**

| What the app does after the unsaved edit | The edit is |
|---|---|
| re-renders for an unrelated reason, with `events` kept in state | kept |
| re-renders for an unrelated reason, with `events={[…]}` written inline | **undone** |
| calls `setEvents([...events])` | kept |
| calls `setEvents(…)` with a different event changed | **undone** |

**Vue:**

| What the app does after the unsaved edit | The edit is |
|---|---|
| changes some other option | kept |
| edits a different event in place, or calls `events.push(…)` | **undone** |
| sets `events` to `[...events]` | **undone**, unlike React |

A few more things to know about it:

- **It happens silently.** Only `eventsSet` fires. There's no `eventChange` for the event that jumps back.
- **Events added with `addEvent()` disappear too,** and ones taken out with `remove()` come back. The exception is a calendar with several event sources, where `addEvent()` events stay.
- **With a function or JSON feed,** every fetch undoes unsaved edits, so `next()` and `prev()` do too.
- **A moved occurrence** of a recurring event goes back on any navigation.
- **Angular** makes the same call as Vue when it sees a change, so I expect the same result. I haven't run it.

### What users have asked for

They've asked for opposite things:

- [#5284](https://github.com/fullcalendar/fullcalendar/issues/5284): someone drags an event, then adds another one, and the drag is undone. They want unsaved edits **kept**.
- [fullcalendar-react#33](https://github.com/fullcalendar/fullcalendar-react/issues/33): a dragged event moves even if the app doesn't change its state. They want unsaved edits **never shown**.

Your own answer in 2020 ([fullcalendar-react#65](https://github.com/fullcalendar/fullcalendar-react/issues/65)) was that one side should own the events. Either the app does, and saves each change to its state, or the calendar does, with a feed or `addEvent()`. Most people who commented wanted the app to own them. Unsaved edits only cause trouble when the two are mixed.

### What breaks if we undo, keep or never show them

[Skipping events whose input didn't change](#skip-parsing) made us choose on purpose, because any of these would be easy:

| The app | 7.1.5 | Undo, as today | Keep | Never show |
|---|---|---|---|---|
| saves every edit to its array | works | the same | the same | the same |
| never saves edits, and then adds an event | edits undone | the same | **edits stay** | **edits never stay** |
| never saves edits, and never changes `events` | edits stay | the same | the same | **edits undone on any re-render** |
| calls `addEvent()`, then also puts the event in its array | one event | the same | **two events** | the same |
| rebuilds its array to reset a drag the server refused | drag undone | the same | **drag stays** | the same |
| has a function or JSON feed, and refetches to reset a drag | drag undone | the same | **drag stays** | the same |

Bold is a change from 7.1.5. The first two columns are what I ran. The "Keep" and "Never show" columns are what follows from the rule, not something I ran.

::: decided unsaved-edits | When the contents of `events` change, should unsaved edits be undone? | yes, all of them, as in 7.1.5

Nothing changes for apps. An event whose raw input didn't change goes back to **the saved result of parsing that input**, not to the edited event in the store. So skipping the parsing doesn't keep an edit by accident. I ran the plain JS cases above on a prototype that works this way, and every result matched 7.1.5.

The docs should explain the rule, and that an app can undo a single edit with `revert()` from `eventDrop` or `eventChange`.

**Not chosen:**

- **Keep an edit while that event's raw input is the same** (what #5284 asks for). It's a breaking change, and an event added with `addEvent()` and then saved to the array would show twice.
- **Never show an unsaved edit** (what #33 asks for). It breaks every app that lets the calendar hold its edits.

**Later:** the two requests conflict, so they need their own triage. This decision doesn't settle them. If either is ever built, it would have to be a setting or wait for a major version.

:::

## Stable API objects

When an app asks for an event, it gets an `EventApi` object. The same goes for callbacks like `eventClick` and `eventContent`, which receive one as `info.event`:

```ts app
const event = calendar.getEventById('a')

event.title                        // read from it
event.setProp('title', 'Lunch')    // or change the event through it
```

**The question in this section: when an app asks for the same event twice, should it get the same object twice?** Today it doesn't.

### Today, every call makes a new object

```ts app
const first = calendar.getEventById('a')
const second = calendar.getEventById('a')

first === second    // false in 7.1.5, even though nothing changed in between
```

`getEvents()` does this too, and so do the callbacks. Each click passes `eventClick` a new object, and each render passes `eventContent` a new one.

There are only two places where 7.1.5 does share an object:

- Within one render of one event, `eventContent`, `eventClass` and `eventDidMount` all get the same object.
- If you change an event with `event.setProp(…)`, the `eventChange` callback gets that same `event` object back.

### Why that's a problem in React

React skips work by asking "is this the same object as last time?". Here, an app wraps its event card in `memo`, which tells React to skip the card if its `event` is the same object:

```tsx app
const EventCard = memo(({ event }: { event: EventApi }) => {
  return <b>{event.title}</b>
})

<FullCalendar
  events={events}
  eventContent={(info) => <EventCard event={info.event} />}
/>
```

Every time `eventContent` runs, `info.event` is a new object, so `memo` never gets to skip. I tried this with two events on the calendar, in 7.1.5:

| What happened | Cards that needed to render | Cards that did render |
|---|---|---|
| The app re-rendered for a reason that has nothing to do with the calendar | 0 | **2** |
| The title of one event changed | 1 | **2** |

`useMemo` and `useEffect` have the same problem if they list an event as a dependency.

### Today, an object you hold on to gets out of date

An app can keep an `EventApi` object in a variable, for example while an "edit event" dialog is open. The object shows the event as it was at that moment. If the event then changes some other way, the object doesn't follow:

```ts app
const kept = calendar.getEventById('a')                // the title is 'Lunch'

calendar.getEventById('a').setProp('title', 'Dinner')  // changed through a different object

kept.title                                             // still 'Lunch'
```

It's the same if the new title comes from a new `events` array.

**It catches up once you change the event through it,** even if you change something unrelated:

```ts app
kept.setProp('color', 'red')    // works: the real event turns red

kept.title                      // now 'Dinner'
```

**If the event has been removed,** the object breaks, but only after you try to change it:

```ts app
const kept = calendar.getEventById('a')
calendar.getEventById('a').remove()

kept.title                      // 'Lunch'. Reading still works
kept.setProp('color', 'red')    // does nothing, and gives no error
kept.title                      // throws "Cannot read properties of undefined"
```

::: bug A kept object can move the event to the wrong time (7.1.5 only, already fixed on this branch)

```ts app
const kept = calendar.getEventById('a')                       // starts at 10:00

// something else moves the event to 10:30
calendar.getEventById('a').setStart('2026-06-10T10:30:00')

// now move it to 9:00 through the kept object
kept.setStart('2026-06-10T09:00:00')

calendar.getEventById('a').start                              // 9:30, not 9:00
```

The kept object still thinks the event starts at 10:00. So it works out "9:00 is one hour earlier" and moves the real event back an hour, from 10:30 to 9:30.

`setEnd` and `setDates` go wrong the same way. On this branch, all three look up the event's current time first, and give the right answer.

:::

::: bug A kept object uses the old time zone (7.1.5 and this branch)

```ts app
const kept = calendar.getEventById('a')                 // 9:00 in New York, which is 13:00Z
calendar.setOption('timeZone', 'America/Los_Angeles')   // now shown as 6:00, the same moment

kept.setProp('title', 'Dinner')                         // makes the kept object catch up

calendar.getEventById('a').start.toISOString()          // 13:00Z, which is right
kept.start.toISOString()                                // 10:00Z, which is 3 hours off
```

After catching up, the kept object knows the event is at 6:00, but it still thinks that means 6:00 in New York.

:::

**I'd fix what's left of these bugs whatever you decide below.** A kept object should use the calendar's current settings, and reading it shouldn't throw when its event is gone.

### What "stable" could mean

There are three ways to do it. They differ in what happens **after the event changes**. In each example, the title goes from 'Lunch' to 'Dinner' in between.

```ts proposed A. Always live, one object forever
const before = calendar.getEventById('a')
changeTheTitle()
const after = calendar.getEventById('a')

before === after   // true
before.title       // 'Dinner'
```

```ts proposed B. The same until it changes
const before = calendar.getEventById('a')
changeTheTitle()
const after = calendar.getEventById('a')

before === after   // false
before.title       // 'Lunch'. An old object keeps the old values
```

```ts proposed C. Always live, but rendering gets a new object after a change
const before = calendar.getEventById('a')
changeTheTitle()
const after = calendar.getEventById('a')

before === after   // true, as in A
before.title       // 'Dinner', as in A

// but in eventContent, and the other callbacks that draw an event:
info.event         // a new object, only because the title changed. It's live too
```

**A and C work like the DOM's `getElementById`.** You get the same element every time, and it always shows the current state. Most of the problems above go away by themselves: if an object never gets out of date, it can't move an event to the wrong time or use an old time zone.

### The risk with A: some cards stop updating

React, Vue and similar frameworks decide whether to update a component by asking "did I get a different object?". With A, the answer is always no. So this Vue code would show the old title forever:

```html app
<FullCalendar :options="options">
  <template #eventContent="info">
    <EventCard :event="info.event" />
  </template>
</FullCalendar>
```

I imitated A and C on top of 7.1.5, changed an event's title, and looked at the card. I changed it once through a new `events` array and once with `setProp`, and both gave the same results:

| How the app draws its event card | 7.1.5 | A | C |
|---|---|---|---|
| **Vue:** a child component that takes `event`, as above | updates | **stays old** | updates |
| **React:** a plain child component that takes `event` | updates | updates | updates |
| **React:** the same, wrapped in `memo` | updates | **stays old** | updates |
| **React with React Compiler:** a plain component that passes `event` on to another | updates | **stays old** | updates |
| **React:** `useEffect(…, [event])` in the card | runs | **doesn't run** | runs |

React Compiler adds `memo`-like caching by itself, so those apps break without having written `memo` anywhere. React's docs [warn about libraries built like A](https://react.dev/reference/eslint-plugin-react-hooks/lints/incompatible-library), naming TanStack Table and MobX, because React "only checks if you gave it a different box, not what's inside".

I haven't run Angular. I'd expect components that use `OnPush` to have the same problem.

**C avoids this with one exception to the rule.** Callbacks that draw an event (`eventContent`, `eventClass`, `eventDidMount` and so on) get a new object when that event changed, and otherwise the same one as last time. Everywhere else, you always get the one object.

**Keeping events in a store doesn't avoid it.** When the store changes, the calendar calls `eventContent` again, and `info.event` is what the app gets to draw from. If it goes into a child component, the store has the new title and the calendar shows the old one, with no error.

### How many real apps would this hit?

**About 1 in 100 of the files that draw their own events.** The `upgrade-to-v7` research has the source of 12,212 files from GitHub that style FullCalendar v5 or v6. I parsed the ones with an `eventContent` function or slot that I could read, and looked at what each does with the event:

| What the app does with `info.event` | React | Vue | With A |
|---|---|---|---|
| reads the fields right there, or in a plain function it calls | 386 | 103 | fine |
| passes the whole `info` to a component | 32 | 3 | fine |
| passes the event itself to a component | 6 | 4 | **Vue: stays old. React: only with `memo` or React Compiler** |
| **Total files** | **424** | **110** | |

Of the 6 React files, one uses `memo` ([this one](https://github.com/FESI06-project-FitMon/frontend/blob/07b895315538ab373c791dbc18bc7c59b6fa76ea/src/pages/mypage/components/calendar/Calendar.tsx)), and none of those apps has React Compiler. So 5 of these 534 files, from 4 apps, could show an old card: that one and the 4 Vue files.

Some limits: the files were picked for their custom CSS, public repos lean toward demos and student projects, and I left out 17 React files whose handler is somewhere else, and Angular. React Compiler will also matter more over time. Of the 2,753 React apps in the research, 41 list it today.

### With A, how does an app keep a memoized card up to date?

I tried each way on the imitation of A, by changing one event's title:

| What the app passes | React with `memo` | React Compiler | Vue | Skips cards that didn't change |
|---|---|---|---|---|
| `event={info.event}` | **stays old** | **stays old** | **stays old** | |
| `event={info.event}`, without `memo` | updates | **stays old** | | no |
| `event={info.event} revision={…}` | updates | **stays old** | updates | yes |
| `info={info}` | updates | updates, unless the card passes `info.event` further down | updates | no |
| `key={revision}` | updates | updates | | yes, but it rebuilds the card and loses its state |
| **the fields, one by one** | updates | updates | updates | **yes** |
| **`{...info.event.toPlainObject()}`** | updates | updates | updates | **yes** |

(React Compiler was tried on cards that pass the event to another component. Empty cells weren't tried.)

**The rule for the docs would be: pass the fields your card needs, not the event.**

```tsx app
const EventCard = memo(({ title, location }: EventCardProps) => (
  <div><b>{title}</b> {location}</div>
))

eventContent={(info) => (
  <EventCard
    title={info.event.title}
    location={info.event.extendedProps.location}
  />
)}
```

This is also what React recommends in general, and it skips more than the other ways: if only the event's color changes, this card doesn't render at all.

**If a card needs many fields, it can spread them:**

```tsx app
<EventCard {...info.event.toPlainObject()} />     // title, start, end, extendedProps, …
```

It has to be `toPlainObject()`. Plain `{...info.event}` gives the card no title, because the fields are getters on the class and spreading skips those. Also, `start` and `end` come out as strings there.

**Why not a revision number?** It works with `memo`, but not with React Compiler. The compiler sees that the card never uses `revision`, so it ignores it. It's also one more thing in the API, and easy to forget.

**Why not "don't use `memo`"?** React Compiler adds the caching anyway, and Vue always does it.

### What C would look like in an app (not chosen)

**In handlers, which is the usual case, there's nothing to know.** The store drives everything, and A and C are the same:

```tsx app
const [events, setEvents] = useState([
  { id: 'lunch', title: 'Lunch', start: '2026-06-10T12:00:00' },
  { id: 'gym', title: 'Gym', start: '2026-06-10T17:00:00' },
])

<FullCalendar
  events={events}
  eventClick={(info) => {
    const title = prompt('New title', info.event.title)
    setEvents(events.map((e) => e.id === info.event.id ? { ...e, title } : e))
  }}
/>
```

**When `eventContent` reads the fields itself, there's nothing to know either.** A and C are the same here too:

```tsx app
eventContent={(info) => <b>{info.event.title}</b>}
```

**When the event goes into a component, C keeps it working:**

```tsx app
const EventCard = memo(({ event }: { event: EventApi }) => <b>{event.title}</b>)

eventContent={(info) => <EventCard event={info.event} />}
```

Say the store changes Lunch to Dinner. These are the objects the app gets:

| | First draw | After the change | So the card |
|---|---|---|---|
| `info.event` for Lunch, in `eventContent` | object 1 | **object 2** | updates |
| `info.event` for Gym, in `eventContent` | object 3 | object 3 | is skipped |
| `getEventById('lunch')`, or `info.event` in `eventClick` | object 4 | object 4 | |

With A, Lunch would get the same object in both draws, so `memo` would skip it and the card would still say "Lunch". With 7.1.5, Gym would get a new object too, so its card would render for nothing.

All four objects are live. If you kept object 1, its `title` would also say "Dinner". The new object is only a signal to the framework that something changed.

**The one place C could surprise someone** is comparing a clicked event with the one being drawn:

```tsx app
const [selected, setSelected] = useState<EventApi | null>(null)

<FullCalendar
  eventClick={(info) => setSelected(info.event)}
  eventContent={(info) => (
    <b className={selected === info.event ? 'selected' : ''}>  {/* always false with C */}
      {info.event.title}
    </b>
  )}
/>
```

It should compare `selected?.id === info.event.id`. That's also the only way that works in 7.1.5. With A, the `===` version would work. For a recurring event, every occurrence has the same `id`, so the app would have to compare `start` as well.

### What would break for apps

These are the other situations I can think of where an app could notice. The 7.1.5 results are what I ran. The others are what I expect. A and C give the same result in all three.

**1. An app keeps an object to compare with later.**

```ts app
const before = calendar.getEventById('a')       // 'Lunch'
calendar.setOption('events', newEvents)         // the title is now 'Dinner'

if (before.title !== calendar.getEventById('a').title) {
  showMessage('The title changed')
}
```

| 7.1.5 | A and C | B |
|---|---|---|
| shows the message | **never shows it,** because `before` changed too | shows the message |

**2. An app gets the same event twice, then edits it through one of the two objects.**

```ts app
const before = calendar.getEventById('a')       // 'Lunch'
const event = calendar.getEventById('a')

event.setProp('title', 'Dinner')

before.title
```

| 7.1.5 | A and C | B |
|---|---|---|
| 'Lunch' | **'Dinner'** | **'Dinner'** |

**3. An app keeps the clicked event in state, for a dialog.**

```tsx app
<FullCalendar eventClick={(info) => setClicked(info.event)} />

{clicked && <Dialog title={clicked.title} />}
```

Suppose the title changes while the dialog is open:

| 7.1.5 | A and C | B |
|---|---|---|
| the dialog keeps the old title | **the new title appears, the next time the app renders** | the dialog keeps the old title |

In 1 and 2, the app wanted a copy of the old values and got one by accident. The proper ways are `event.toPlainObject()`, or `oldEvent` in the `eventChange` callback. Situation 3 gets better. So I'd put these in the changelog as behavior changes.

The [changelog and docs](#changelog-and-docs) section has the wording.

::: decided stable-api | Which kind of stable should EventApi be? | A, always live, one object everywhere

It works like the DOM's `getElementById`: the same object each time, and always up to date.

The risk is an app that passes `info.event` to a component, whose card can then silently stay old. That's [about 1 in 100 files](#how-many-real-apps-would-this-hit). The fix is to pass the fields instead, and we tell people so in the [changelog and docs](#changelog-and-docs).

**Not chosen:**

- **B, the same until it changes:** works with React, but objects that an app keeps still get out of date.
- **C, live, but a new object when drawing:** no card stays old. But it's an exception to explain, and `selected === info.event` doesn't work in `eventContent`. We could still add it later if people run into trouble.
- **Neither:** nothing breaks, but kept objects still get out of date, and React apps can't skip work.

:::

### How it could work

Behind each `EventApi` object is an `EventImpl`. Today it holds two internal records: the event's definition (`def`, which has the title) and one occurrence of it (`instance`, which has the dates). Instead, it would hold only the occurrence's internal ID, and look the records up on each read.

```ts proposed
// the one object per event, for every method and callback
const eventObjects = new Map<string, EventImpl>()    // by instanceId
```

Details to keep:

- **"The same event" means what our matching says.** An event keeps its object if it's matched by `id`, or if the app reuses its raw object. An event with no `id` that the app rebuilds is a new event, so it gets a new object.
- **`info` has to be a new object each time we draw an event,** as it is in 7.1.5. Apps that pass the whole `info` to a component rely on it.
- **Every occurrence of a recurring event has its own object,** even though they share one public `id`.
- **A removed event's object keeps its last values,** like an element taken out of the page. Reading still works. Changing it does nothing to the calendar, and logs a warning in the console.
- **Some objects must not be live:** `oldEvent` in `eventChange`, and the previews made while dragging. They describe an event as it was, or as it might be.
- **The map has to forget events that are gone,** or it would grow as the user navigates.

`ResourceApi` and `EventSourceApi` would work the same way.

## Changelog and docs

What to tell people about the decisions in this document. Everything here is a draft to use when each part is built. Nothing has been published.

### One live object per event

**This one needs the most care.** An app that passes `info.event` to a component can show old data with no error, so nobody will find the cause unless we tell them.

**The message is the same everywhere: pass the fields your component needs, not the event.** We shouldn't also suggest a revision prop or removing `memo`, since [neither works with React Compiler](#with-a-how-does-an-app-keep-a-memoized-card-up-to-date).

**The changelog entry,** at the top of its release:

````md draft the changelog
### One Object per Event

- CHANGE: Each event now has one `EventApi` object, and it always shows the event's current data. `getEventById`, `getEvents` and every callback give you the same object each time, like the DOM's `getElementById`. Before, you got a new object each time, with the data from that moment. `ResourceApi` and `EventSourceApi` objects work the same way

  **Check your code for these two things:**

  - **Do you pass an event to your own component?** Pass the fields it needs instead. Vue, React's `memo` and React Compiler skip a component when its props are the same objects as before, so it would keep showing the old data:

    ```jsx
    // before
    eventContent={(info) => <EventCard event={info.event} />}

    // after
    eventContent={(info) => <EventCard title={info.event.title} />}

    // or, if it needs many fields
    eventContent={(info) => <EventCard {...info.event.toPlainObject()} />}
    ```

  - **Do you keep an event to compare with later?** It now changes along with the event. Keep `event.toPlainObject()` instead, or use `oldEvent` in `eventChange`

- FIX: An `EventApi` object kept during a `timeZone` change gave dates in the old time zone
- FIX: Reading an `EventApi` object threw an error if you had tried to change it after its event was removed. It now keeps its last values
````

**The docs pages to change.** Paths are in fullcalendar-site's `docs/content/`:

| Page | Change |
|---|---|
| `event-model/event-object.md` | A new section, "One object per event": you always get the same object, it's always up to date, and `toPlainObject()` gives you a copy that stays as it is. Link to the sections below. |
| `react/react.md`, "Content Injection" | A new part, "Using your own component", drafted below. |
| `vue/vue.md`, "Content Injection" | The same, for Vue. It matters most here, because **every** Vue child component is affected, not only memoized ones. |
| `angular/angular.md`, "Content Injection" | The same, for components that use `OnPush`. **Test this first,** since I haven't run Angular. |
| `event-display/event-render-hooks.md` | One sentence at `event` in the list of arguments: "If you pass this to your own component, pass its fields instead", with links to the framework pages. |
| `event-model/Event-toPlainObject.md` | Say what it's good for: keeping old values, and giving a component all the fields at once. Say that `start` and `end` are strings. |
| `event-model/Calendar-getEventById.md` | One sentence: calling it again gives the same object. |
| `event-model/eventChange.md` | At `oldEvent`: it's a copy, so it doesn't change. |
| `resource-data/resource-object.md`, `event-source/event-source-object.md` | The same short section as the event page. |

**Draft for the React page:**

````md draft the React page
### Using your own component

Pass your component the fields it needs, not the whole event:

```jsx
const EventCard = memo(function EventCard({ title, location }) {
  return <div><b>{title}</b> {location}</div>;
});

function renderEventContent(info) {
  return (
    <EventCard
      title={info.event.title}
      location={info.event.extendedProps.location}
    />
  );
}
```

Don't write `<EventCard event={info.event} />`. An event always has the same [Event Object](event-object), even after its data changes. So `memo` and React Compiler would see the same prop and skip the update.

If your component needs many fields, spread a plain copy: `<EventCard {...info.event.toPlainObject()} />`. Its `start` and `end` are strings. Don't spread `info.event` itself, because its fields won't come along.
````

**Draft for the Vue page:**

````md draft the Vue page
### Using your own component

Pass your component the fields it needs, not the whole event:

```html
<FullCalendar :options="calendarOptions">
  <template v-slot:eventContent="info">
    <EventCard
      :title="info.event.title"
      :location="info.event.extendedProps.location"
    />
  </template>
</FullCalendar>
```

Don't write `<EventCard :event="info.event" />`. An event always has the same [Event Object](event-object), even after its data changes. So Vue would see the same prop and skip the update.
````

**Two more places:**

- **The `upgrade-to-v7` skill** should look for components that receive an event, and change them to take fields. People who come from v6 won't read this release's changelog.
- **Our own examples** already read the fields directly, so they don't need a change. Adding a small `EventCard` to the React and Vue ones would show the right way to people who copy them.

### The other decisions here

| Decision | Changelog | Docs |
|---|---|---|
| [Skipping events that didn't change](#skip-parsing) | CHANGE: an event edited in place is ignored, even if the array also got another event. Give a new object for it. The same goes for an object inside it. (The unreleased changelog already says the first part, under "Options Given Again".) | `react/react.md`, "Modifying Props": the rule that the Angular page already has. Make a copy, change the copy, and pass that. |
| [Events with no id](#events-without-id) | Nothing breaks, so only mention it with the speedup. | `react/react.md`, and `event-model/event-parsing.md` at `id`: if you rebuild your events, for example from a fetch, give them an `id`. Otherwise they count as new events each time. |
| [Unsaved edits](#unsaved-edits) | Nothing. It works as before. | `event-model/event-object.md`: a change made through the object lasts until the contents of `events` change, so save it in your own data too. To undo one, call `revert()` from `eventDrop` or `eventChange`. |
| [Occurrences keep their identity](#occurrence-ids) | FIX: an occurrence's Event Object stopped working after navigating, even if it was still on screen. | Nothing. |

### When to do this

1. **When the plan is ported,** this section goes with it, and the docs changes go into `queues/docs-changes.md` in fullcalendar-evals.
2. **In the same commit as the code,** add the changelog entry.
3. **On the day of the release, not before,** publish the docs. Passing the fields is fine in 7.1.5 too, so that part could go up earlier.

## A possible order

Each step works on its own, so you can stop after any of them.

1. **Fix the `EventApi` bugs:** old objects that break when their event is gone, or keep old settings. (Moving an event to the wrong time is already fixed on this branch.) Step 5 fixes these too, so skip this step if both would go into the same release.
2. **Name occurrences by event and start.**
3. **Add the shared matching function** for events, comparing raw input. This also fixes the nested edits that Vue and Angular report. Together with step 1 of the date model plan, it resolves [the slowdown](#what-the-parsing-costs).
4. **Move resources and event sources** onto the matching function. This fixes the nested edits in resources.
5. **One live object per event,** with its [changelog entry and docs](#changelog-and-docs). This comes last because it relies on our records staying the same.

Steps 1 and 2 help even without the rest.
