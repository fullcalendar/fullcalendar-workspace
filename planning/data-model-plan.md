# Data model: matching, skipping and one object per event

How the calendar takes the arrays an app gives it, works out what changed, and hands out `EventApi`
objects. Covers events, resources and event sources.

**Status (2026-12-13): every decision is made by the owner, and nothing is built yet.** The steps wait for
the owner's go-ahead. This is separate from `date-model-plan.md`. They meet in a few places, listed under
"How it fits with the date model".

"7.1.5" is the latest stable release, and every result marked so was run on it. "This branch" already has
the work in `input-processing-plan.md`: one `isInputEqual` for options and parsed events, and
`keepEqualEvents` after parsing.

Every bug and ticket that the plans fix or touch is in `date-and-data-fixes.md`.

The research behind the decisions, with examples and the options not chosen, is in `decisions/` (document 1).

## The problems

An app changes one title in an array of 100 events with `events.map(…)`, so 99 objects are the same as
before:

| | Parsed | Redrawn in 7.1.5 | Redrawn on this branch |
|---|---|---|---|
| Events with an `id` | 100 | 100 | 1 |
| Events without an `id` | 100 | 100 | 100 |

1. **We parse everything,** then throw 99 results away.
2. **Without an `id`, we lose track** of which event is which, though the objects never changed.
3. **This branch is slower than 7.1.5.** Median ms in Chromium, timed events in a month view. The last two
   columns are rough prototypes:

   | | 7.1.5 | This branch | Dates as numbers | Numbers, plus skipping |
   |---|---|---|---|---|
   | First load, 5,000 events off-screen | 22 | 97 | 22 | 21 |
   | Change one title, 5,000 off-screen | 19 | 81 | 29 | 8 |
   | The same, every object rebuilt | 19 | 103 | 29 | 11 |
   | Change one title, 500 on-screen | 12 | 17 | 8 | 6 |

   The numbers are step 1 of the date model. The skipping is step 3 here. One case stays slightly slower:
   rebuilding every event with no `id` takes about 21 ms against 18. Measure the real change again.
4. **This branch misses edits to nested values** that Vue and Angular report. It's a regression from 7.1.5,
   for events and resources: `events[0].dept.name = 'NEW'`, or `tags.push(…)`, isn't drawn. **Step 3 (events)
   and step 4 (resources) have to ship in the same release as the rest of this branch.**
5. **Occurrences lose their identity.** Every navigation gives them new internal ids, so an `EventApi` object
   from before stops working: its `setProp` does nothing, and reading it then throws.
6. **Event sources refetch** when an app passes an equal `eventSources` array inline, because they match only
   by object. `id` isn't used.

## Decided with the owner (2026-12-13)

### One matching function, for three lists

Events, resources and event sources share `reconcileList`. Options stay out of it: they're matched by name
and merged in layers. Both use the same `isInputEqual`, with a starting depth.

```ts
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
  // pairs up the same objects first, for the whole list. Then what's left, by public id
  const matches = matchEntries(prev, raws, getPublicId)

  return raws.map((raw, i) => {
    const match = matches[i]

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
      rawCopy: copyRaw(raw), // a plain object is spread. Anything else is kept as is
      id,
      // still worth comparing: '10:00' and '10:00:00' are different input, but the same time
      item: match ? keepEqualItem(match.item, item, mayBeEdited) : item,
    }
  })
}
```

This is a sketch of the behavior, not of the signatures.

- **The same objects are paired first.** In one pass, a new object could take the entry of a later one with
  the same public `id`, which would then be parsed again and change identity.
- **An event's item is its def and its instance.** Each is compared on its own at `PARSED_ITEM_DEPTH`, as
  `keepEqualEvents` does. Comparing the pair as one value would start a level too high, and a change to
  one would replace both.
- **Resources are flattened first.** The list takes a resource's `children` too, each with its parent's id,
  so a nested one is also matched and skipped. `children` is left out of the comparison of its parent.
- **Event sources** then also match by `id`, so an equal inline array stops refetching, as long as its
  `events` function is the same one each time.
  - A source can also be a string, a function or an array, which `copyRaw` keeps as is.
  - `option-change-handlers.ts` pairs a replaced array with the old one if there's one of each. That stays,
    or passing a new `events` array would remove its source and add another.

### Skip parsing an event whose raw input didn't change

- **The same object:** skip, without looking inside.
- **A new object with equal values:** compare the fields, then skip.
- **Anything else:** parse that event.

The comparison uses our own shallow copy. With only a reference, an edit could hide: the app edits
`events[0].title`, then passes copies, and the remembered object says the new title too. The copy cost
nothing measurable at 5,000 events.

Anything nested inside an event is compared by object, as `keepEqualEvents` does now. An array with the same
items is equal, but `dept: { id: 1 }` written again is a change.

**What saved results depend on.** They're thrown away when one of these changes: the source's and the
calendar's `defaultAllDay`, `defaultTimedEventDuration`, `defaultAllDayEventDuration`, `forceEventDuration`,
the week's first day (`firstDay` or the locale's, which an rrule without `wkst` uses), the plugin hooks, and
for fetched events the zone the fetch asked for.
- "Thrown away" means parsed again, not forgotten. The entry keeps its `id`, `rawCopy`, `datesKey` and
  `readIn`.
  Otherwise changing `defaultAllDay` would give every event a new element, and read its times in another
  zone.
- `eventDataTransform` still runs on every event, and what it returns is compared. So an inline one costs
  nothing more.
- For events given directly, the time zone isn't on the list. See "How it fits with the date model".

**What changes from 7.1.5,** in React, plain JS and LWC:

| The app | 7.1.5 | After |
|---|---|---|
| edits an event in place, then passes `[...events]` | edit ignored | the same |
| edits an event in place, then passes `[...events, oneMore]` | edit shows | **ignored** |
| edits an event in place, then passes copies | edit shows | the same |
| edits a nested object in place, then passes shallow copies | edit shows | **ignored**, as on this branch now |

**No comparing field by field.** Refining most fields costs as much as checking them, and `start`, `end` and
`allDay` only make sense together.

### The connectors stay as they are, and core looks harder

Vue's deep watchers and Angular's `deepChangeDetection` both call `resetOptions(options, ['events'])` when
something inside `events` changed, or when the array was replaced. They don't say which. So when an option
is named (`mayBeEdited`), core compares every event with its copy, and adds one rule to `isInputEqual`:

```ts
// the app may have edited this object in place, and we have no copy from before
if (value0 === value1 && isObject(value0)) {
  return false
}
```

- The flag goes along with the action (`RESET_RAW_EVENTS`), because the list of named options is cleared
  before the event reducer could ask. It covers event sources written as objects (`{ events: […] }`) and
  resources too. Today only a bare array is handled.
- An event with plain values that didn't change is kept, and not parsed.
- An event with nested values is parsed and redrawn every time, as in 7.1.5. One with only a `class` array or
  a `Date` is parsed, but not redrawn.
- In a prototype with 100 events (60 plain, 10 with a `class` array, 10 with a `Date`, 20 with nested
  `extendedProps`), one edited title parsed 41 and redrew 21. 7.1.5 does all 100.

### An event with no `id` is matched by object, or else it's new

- There's no guessing by title and start: two "Lunch" events at noon would swap.
- A new event gets a new element. Elements stay keyed by internal id, not by position, so what an app adds in
  `eventDidMount` can't end up on another event.

### An occurrence is named by its event and its start

```ts
const instanceId = `${defId}:${startMs}` // the exact moment for a timed event, the day for an all-day one
```

An occurrence that was visible before and after a navigation stays the same object, with its element,
selection and `EventApi` object.

- Reusing internal ids by public `id` is then only for single events. Otherwise a single event could take an
  occurrence's name.
- It has to be the exact moment, not the reading: in a fold, an hourly rule has two occurrences at 1:30.
- An all-day rule that repeats within a day gives several occurrences the same name. A repeated name gets a
  number added, so each is still its own event.
- A dragged occurrence goes back to where the rule says on navigation, as today.

### Unsaved edits

**When the contents of `events` change, every unsaved edit is undone, as in 7.1.5.** An edit is a drag,
`setProp`, `addEvent()`, `remove()` and so on that the app didn't save to its array.

- An event whose raw input didn't change goes back to **its saved parse result**, not to the edited event in
  the store. So skipping the parse can't keep an edit by accident.
- "Change" means what it means today: an equal array, or a copy of the array with the same objects, keeps
  edits. So do other options and navigation.
- A prototype that works this way matched 7.1.5 in every plain JS case tried.

Two requests ask for opposite things, and stay open for their own triage: #5284 (keep them) and
fullcalendar-react#33 (never show them). Whether events from `addEvent()` survive depends on the other
sources today. That's fullcalendar-architecture's `planning/bugs/addevent-events-on-events-change.md`, for v8.

### One live `EventApi` object per event

Like the DOM's `getElementById`: the same object each time, in every method and callback, and always up to
date. `ResourceApi` and `EventSourceApi` work the same way.

`EventImpl` holds the occurrence's internal id and looks its records up on each read, with one object per
`instanceId` in a `Map`. An event without an occurrence has its object under its `defId`: `getEventById` gives
one for a recurring event, and so do inverse backgrounds.

- **`info` stays a new object on each draw,** as in 7.1.5. Apps that pass the whole `info` to a component rely
  on it.
- **Every occurrence of a recurring event has its own object,** though they share a public `id`.
- **A removed event's object keeps its last values.** Changing it does nothing, and logs a console warning.
  - It gets its last records when the event leaves the store, not when it's next read. By then they're gone.
  - If the event comes back, through `addEvent(event)` or `eventRemove`'s `revert()`, the same object is live
    again.
- **Not live:** `oldEvent` in `eventChange`, and the previews made while dragging.
- **The map forgets events that are gone,** or it would grow as the user navigates. A forgotten object stays
  as it was: if the same occurrence comes back, it gets a new one. Only `addEvent(event)` and `revert()` bring
  an old object back.
- **Objects are made when first asked for,** not for thousands of events off-screen.
- **Our own rendering can't compare the object.** `CustomContent` skips a render when the fields of
  `renderProps` are equal, and today a changed event gives a new `EventApi`. With one live object, a new title
  wouldn't be drawn, even by our default renderer. So it also compares the event's def and instance, for
  foreground and background events and everything else that passes `event` in `renderProps`.
- **Removing a recurring event and calling `revert()` brings back every occurrence.** Today it brings back one,
  or none if the object came from `getEventById`.
- **It reads the calendar's current settings.** In 7.1.5 and on this branch, an object kept during a
  `timeZone` change gives dates in the old zone.

**The known cost:** an app that passes `info.event` to a component can show old data with no error, because
the prop is the same object. I imitated this on 7.1.5 and changed a title:

| The app's card | Result |
|---|---|
| reads the fields in `eventContent` | updates |
| a Vue child component that takes `event` | **stays old** |
| a React child in `memo` that takes `event` | **stays old** |
| a React child that takes `event` | updates. **Stays old** with React Compiler, if it passes the event on |
| a component that takes the fields, or `{...event.toPlainObject()}` | updates everywhere, and skips cards that didn't change |
| the event plus a revision prop | **stays old** with React Compiler |

Of 534 React and Vue files on GitHub with a readable `eventContent`, 5 (in 4 apps) would be affected. The
owner chose this over a new object on each draw, which would be an exception to explain. The changelog and
docs carry the advice: **pass the fields your component needs, not the event.**

## How it fits with the date model

- **The zone an event was read in.** `date-model-plan.md`'s "Remembering the zone" adds `datesKey` and
  `readIn` to `Entry`.
- **Why the zone isn't in the list that saved results depend on:** after date model step 3, a timed event is
  stored as a moment and an all-day one as a day, and neither depends on the calendar's zone. Before that
  step, a saved result holds a reading in the old zone, so `rezoneEventStoreDates` has to run on the saved
  results too.
- **Occurrence names need exact starts.** Until date model step 4, a fold's second occurrence from an rrule
  resolves to the first one's moment. The added number keeps the two apart.

**The best order across both plans:** date model steps 1 and 2, then steps 2 to 4 here, then date model steps
3 and 4. Step 5 here can go anywhere after step 4, because `ResourceApi` and `EventSourceApi` objects need
its records to keep their identity too.

## Steps

Each step is verified with the full suites in both runtimes and the DOM snapshots, sized, reviewed by Sol
and Neon (high), and logged in `data-model-run-log.md`. Each works on its own.

1. **Fix the `EventApi` bugs on their own:** reading an object whose event is gone throws, and an object kept
   during a zone change uses the old zone. Step 5 fixes both, so skip this if they go in the same release.
   (7.1.5 also moves an event to the wrong time through a kept object. This branch fixed that in 46fbf5c81.)
2. **Name occurrences by event and start.**
3. **`reconcileList` for events,** comparing raw input, with the stricter rule for named options. Benchmark it
   against 7.1.5 and the table above. Specs:
   - the in-place edit table;
   - unsaved edits, each kind against each case;
   - two events with the same `id`, one of them replaced;
   - a changed `defaultAllDay` and `firstDay`;
   - nested edits through Vue, and through Angular's deep check in the connector's own tests.
4. **Resources and event sources** onto it.
5. **One live object per event,** with its changelog entry and docs. Last, because it relies on records
   keeping their identity. Specs: a recurring event from `getEventById`, a removed event read for the first
   time, `addEvent(event)` and `revert()`, a title changed with `setProp` under
   the default renderer and `eventContent`, and every place that makes an `EventImpl` (`ResourceApi.getEvents`,
   the "+more" callbacks, keyboard clicks).

## Changelog and docs

Drafts. Each changelog entry goes in with the code. The docs changes are in fullcalendar-evals'
`queues/docs-changes.md`, under "One Event Object per event, and how `events` are compared". They go live on
release day, not before. Passing the fields is fine in 7.1.5 too, so that advice could go up earlier.

### One object per event (step 5)

**This one needs the most care,** because an affected app gets no error. It goes at the top of its release:

````md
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
- FIX: Calling `revert()` after removing a recurring event brought back only one of its occurrences, or none
- FIX: Reading an `EventApi` object threw an error if you had tried to change it after its event was removed. It now keeps its last values
````

Don't suggest a revision prop or removing `memo` anywhere. Neither works with React Compiler.

### The others

| Step | Changelog |
|---|---|
| 2 | `FIX: The Event Object of a recurring event's occurrence stopped working after navigating, even if the occurrence was still on screen` |
| 3 | `CHANGE: An event that you edit in place is ignored, even if the events array also got another event. Give a new object for each changed event, and for any changed object inside it` (the unreleased changelog already says the first part, under "Options Given Again": merge the two) |
| 3 | `Changing one event in a large array is faster, because the others aren't parsed again` |
| 4 | `FIX: An eventSources array written inline refetched on every render. Sources now match by id, so it doesn't if their functions and URLs are the same` |
