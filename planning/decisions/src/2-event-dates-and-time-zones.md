# Event dates and time zones

How an event's start, end, length, all-day setting and time zone depend on each other, and what should happen when one of them changes.

This builds on [the first document](1-data-model.html), which covers how we notice that an event changed at all. Daylight saving has [its own document](4-daylight-saving.html).

## Decisions for you

[[decisions]]

All three are decided. In short: **an event keeps its moment when the calendar's zone changes.** A later version may avoid the question by [requiring a zone on every timed event](#later-require-a-zone).

**"Today" means 7.1.5,** the latest stable release (November 12). I ran this document's results on it, on `main` and on this branch, and all three agree. The code samples are from this branch.

## Two ways to write a time

Everything here depends on this difference:

::: pair

```ts app A wall-clock time
start: '2026-06-10T09:00:00'

// "9:00 on the clock"
// Doesn't say which clock.
```

```ts app An exact time
start: '2026-06-10T13:00:00Z'
start: '2026-06-10T09:00:00-04:00'
start: new Date(1781096400000)

// One moment, the same everywhere.
```

:::

A wall-clock time needs a zone before it means a moment. We use the calendar's `timeZone`:

```text
'2026-06-10T09:00:00'  read in New York      is 13:00 UTC
'2026-06-10T09:00:00'  read in Los Angeles   is 16:00 UTC
```

The hard question is what happens to a wall-clock time **after** we've read it once, when the calendar's zone changes.

## What an event's dates are made of

Four inputs produce three stored values. `allDay` and `end` are both optional, and we fill them in:

```ts app
{ start, end, allDay }   // from the event
timeZone                 // from the calendar
```

The rules, with the second half written more simply than the real code:

```ts today standard/packages/preact/src/events/event-parse.ts
// is it all-day? If it doesn't say, we look at how the dates are written
if (allDay == null) {
  allDay = (!startMeta || startMeta.isTimeUnspecified) &&
    (!endMeta || endMeta.isTimeUnspecified)
}

// an all-day event has no time of day
if (allDay) {
  start = startOfDay(start)
}

// does it have an end? If not, or if the end isn't after the start, we make one up
if (end && end > start) {
  hasEnd = true
} else {
  hasEnd = options.forceEventDuration
  end = start + (allDay ? options.defaultAllDayEventDuration : options.defaultTimedEventDuration)
}
```

So:

| The app gives | All-day? | Length |
|---|---|---|
| `start: '2026-06-10'` | yes | 1 day, made up |
| `start: '2026-06-10T09:00:00'` | no | 1 hour, made up |
| `start: '…T09:00:00'`, `end: '…T11:00:00'` | no | 2 hours |
| `start: '…T12:00:00'`, `end: '…T10:00:00'` | no | 1 hour, made up, because the end is before the start |

`hasEnd` remembers whether the end is real. A made-up end isn't shown to the app: `event.end` is `null`.

## How they change together

Changing one value often has to change another. This is what happens today. I ran each of these on an event from **10:00 to 12:00**:

| Call | Result | What else changed |
|---|---|---|
| `setStart('11:00')` | 11:00–12:00 | the length |
| `setStart('11:00', { maintainDuration: true })` | 11:00–13:00 | the end |
| `setStart('13:00')` | 13:00–14:00 | the end was before the new start, so it's made up |
| `setEnd(null)` | 10:00, no end | the length is made up |
| `setAllDay(true)` | all day June 10, no end | both times are gone |
| `setAllDay(true)`, then `setAllDay(false)` | **0:00**, no end | the times don't come back |

These follow from the rules above, and I don't propose changing any of them. The last one may look surprising, but an all-day event has no times to give back. `maintainDuration` and `allDayMaintainDuration` exist for keeping the length.

## What happens when the zone changes

### It depends on where the event came from

Start in New York with a 9:00 event, then switch the calendar to Los Angeles:

| The event | Shows in Los Angeles | Why |
|---|---|---|
| `'…T13:00:00Z'` (exact) | 6:00 | it's the same moment |
| `'…T09:00:00'` in an array | 6:00 | we keep the moment we worked out in New York |
| a recurring rule at 09:00 | 6:00 | the rule remembers New York |
| `'…T09:00:00'` from a function or JSON feed | 9:00, if the server sends the same text again | we fetch again and tell the server the new zone |

The second and third rows were requested by users. [#5273](https://github.com/fullcalendar/fullcalendar/issues/5273), [#7635](https://github.com/fullcalendar/fullcalendar/issues/7635) and [#7704](https://github.com/fullcalendar/fullcalendar/issues/7704) all say, in effect, "I changed the time zone and my events didn't move". They were fixed in v6.1.6 and v6.1.17.

The last row is the server's job. We send it the new zone, and it answers with times for that zone.

### The drift

Keeping the moment doesn't last, though. The next time the app gives us its array, for any reason, we parse every event again, this time in the new zone:

```ts app
const calendar = new Calendar(el, {
  timeZone: 'America/New_York',
  events: [
    { id: 'a', title: 'Standup', start: '2026-06-10T09:00:00' },
    { id: 'b', title: 'Lunch', start: '2026-06-10T12:00:00' },
  ],
})

calendar.setOption('timeZone', 'America/Los_Angeles')
calendar.setOption('events', /* the same events, but with b's title changed */)
calendar.setOption('timeZone', 'America/New_York')
```

```text result Standup
in New York                       9:00 AM
switch to Los Angeles             6:00 AM    the moment is kept
change the title of Lunch         9:00 AM    Standup moves 3 hours!
switch back to New York          12:00 PM    the 9 AM standup is now at noon
```

That's a bug under any rule you choose. A title change on one event must not move another one. [Skipping events whose input didn't change](1-data-model.html#skip-parsing) stops this example, because Standup isn't parsed again. But a new title on Standup itself would still move it, so we need a rule.

## The question (decided: option 1)

When the calendar's zone changes, what does `'2026-06-10T09:00:00'` mean?

::: pair

```ts app Reading 1: it was a moment
// "The standup is at 9:00 New York time.
//  What time is that in Los Angeles?"

timeZone: 'America/New_York'     // 9:00
timeZone: 'America/Los_Angeles'  // 6:00
```

```ts app Reading 2: it's a label
// "The text says 9:00, so show 9:00,
//  whatever zone I pick."

timeZone: 'America/New_York'     // 9:00
timeZone: 'America/Los_Angeles'  // 9:00
```

:::

Reading 1 suits meetings, calls and broadcasts. Reading 2 suits things tied to a place, like opening hours or a hotel check-in. The text doesn't say which one the app means, so we have to pick a default.

## Option 1: keep the moment (chosen)

**The rule: an event keeps its moment until its own date inputs change.**

Each event remembers its raw dates and the zone we read them in. When it's given again, we compare its dates with those:

```ts proposed
function chooseZone(prev: EventEntry | undefined, raw: EventInput, currentZone: TimeZone) {
  const sameDates = prev &&
    isInputEqual(prev.rawCopy.start, raw.start) &&
    isInputEqual(prev.rawCopy.end, raw.end) &&
    prev.rawCopy.allDay === raw.allDay

  return sameDates
    ? prev.readIn      // the dates didn't change, so neither does the moment
    : currentZone      // new dates are read in the zone the user sees now
}
```

This is simpler and safer than the version I described in our chat, which compared the resulting moments. That one could misfire after a drag.

```text wanted Standup, with option 1
in New York                       9:00 AM
switch to Los Angeles             6:00 AM
change the title of Lunch         6:00 AM    doesn't move
switch back to New York           9:00 AM    back where it started
```

And when the app really does change the time, it's read in the zone on screen:

```ts app The calendar is in Los Angeles now
{ id: 'a', start: '2026-06-10T10:00:00' }   // was 09:00. Shows 10:00 in Los Angeles
```

**What's good about it**

- It matches what users asked for, and what v6 and v7 do right after a zone change.
- Switching zones back and forth always returns to where you started.
- It makes the stored data simpler. [More on that below](#what-this-means-for-the-stored-data).

**What's awkward about it**

Two events with the same text can show different times, if one was added after the switch:

```ts app Started in New York, now in Los Angeles
{ id: 'a', start: '2026-06-10T09:00:00' }   // given in New York:  shows 6:00
{ id: 'c', start: '2026-06-10T09:00:00' }   // added just now:     shows 9:00
```

If the user reloads the page in Los Angeles, both show 9:00, because then both are read there. An app avoids this by giving exact times.

## Option 2: read it again (not chosen)

**The rule: a wall-clock time always means the calendar's current zone.**

Nothing is remembered. What you see depends only on the array and the zone:

```ts proposed
const shown = read(raw.start, currentZone)
```

```text wanted Standup, with option 2
in New York                       9:00 AM
switch to Los Angeles             9:00 AM
change the title of Lunch         9:00 AM
switch back to New York           9:00 AM
```

**What's good about it**

- It's easy to explain, and it has no hidden state. The same input always gives the same result, also after a reload.
- It's right for opening hours and other events tied to a place.

**What's awkward about it**

- Wall-clock events ignore the zone switch. That's what the three issues above reported as a bug, so it undoes those fixes.
- A calendar with both kinds of time gets mixed results. The events with `Z` move and the others don't.
- Apps that rely on today's behavior have to send exact times instead, so it's a breaking change.

## Side by side

| | Today | Option 1 | Option 2 |
|---|---|---|---|
| Wall-clock event, zone changes | moves with the moment | moves with the moment | stays at 9:00 |
| Then another event's title changes | **jumps to 9:00** | doesn't move | doesn't move |
| Switch there and back | can end up wrong | back to the start | back to the start |
| The same text, added later | 9:00 in the new zone | 9:00 in the new zone | 9:00 in the new zone |
| Same result after a page reload | no | no | yes |
| Recurring rules | keep their zone | keep their zone | follow the calendar |
| Exact times (`Z`, offset, `Date`) | move with the moment | the same | the same |
| Breaking change | | no, it fixes a bug | yes |

::: decided zone-change | When the zone changes, what happens to events with wall-clock times? | option 1, they keep their moment

Both options fix the drift. Option 1 wins because users asked for that behavior three times, it isn't a breaking change, and it makes the data model simpler. Its weak spot, the same text showing different times, only appears when an app switches zones **and** adds wall-clock events afterwards.

Option 2 was a sound design too, but it would have needed a major version.

:::

### Two details of option 1

::: decided fetched-times | Should fetched events always be read in the zone we asked for? | yes, always

We tell the server which zone we want, so its answer is already for that zone. Remembering an older zone would be wrong:

```ts app
events: ({ timeZone }, success) => {
  // timeZone is 'America/Los_Angeles' now, and the server answers for it
  success([{ id: 'a', start: '2026-06-10T06:00:00' }])
}
```

So only events the app gives directly (an array, or `addEvent`) remember their zone. This is how it works today.

:::

::: decided unmatched-events | Is it OK that events we can't match are read in the current zone? | yes, there's no alternative

If an app builds every event object again and doesn't give any `id`, we can't tell which event is which. Those events will still jump on the next change, as they do today. The fix for the app is to add an `id`.

With [matching by object](1-data-model.html#events-without-id), `events.map(…)` is safe even without an `id`, so this would be rare.

:::

## What this means for the stored data

The planned date model stores each time as one number, of one of two kinds:

```ts proposed
type PlainMs = number & { readonly [plainBrand]: true }   // a reading on a clock: "9:00"
type ZonedMs = number & { readonly [zonedBrand]: true }   // a moment: "13:00 UTC"
```

TypeScript refuses to mix them up. With option 1, a timed event is always a moment:

::: pair

```ts proposed Option 1 (chosen)
// a timed event is always a moment
type EventDates =
  | { allDay: true, start: PlainMs, end: PlainMs }
  | { allDay: false, start: ZonedMs, end: ZonedMs }
```

```ts proposed Option 2 (not chosen)
// a timed event is whichever the app wrote
type EventDates =
  | { allDay: true, start: PlainMs, end: PlainMs }
  | { allDay: false, kind: 'plain',
      start: PlainMs, end: PlainMs }
  | { allDay: false, kind: 'zoned',
      start: ZonedMs, end: ZonedMs }
```

:::

Option 1 has two cases, and `allDay` already tells them apart. Option 2 would have had three, so dragging, resizing and comparing events would each need an extra rule. For example, what happens when you drag a "plain" event to an exact moment? The current plan has a table of rules for that. The half of it about timed "plain" events goes away.

### What this means for skipping

[The first document](1-data-model.html#skipping-what-didnt-change) says we skip parsing an event whose raw input didn't change, even after a zone change. Now you can see why it's safe:

- **Timed events** are stored as a moment, which doesn't depend on the zone on screen.
- **All-day events** are just dates.

So a zone change never needs a fresh parse of events the app gave us directly. Fetched events are fetched again, and their times are read in the zone we asked for. Today it does extra work instead, rewriting every timed event in the store:

```ts today standard/packages/preact/src/store/reducers/event-store.ts
export function rezoneEventStoreDates(eventStore, oldDateEnv, newDateEnv) {
  let instances = mapHash(eventStore.instances, (instance) => {
    // ... works out each event's reading in the new zone
  })
  return { defs, instances }
}
```

That whole function goes away.

## Later: require a zone

**Your idea: sidestep the whole problem.** An event with a time would have to say which zone that time is in, so there's nothing to guess and nothing to remember:

```ts app
start: '2026-06-10T13:00:00Z'                        // fine
start: '2026-06-10T09:00:00-04:00'                   // fine
start: '2026-06-10T09:00:00[America/New_York]'       // fine, once we can read it
start: new Date(…)                                   // fine, a Date is always one moment
start: '2026-06-10'                                  // fine, an all-day event is just a date

start: '2026-06-10T09:00:00'                         // a warning in v7, and maybe rejected in v8
```

This isn't part of the current plan. It gets its own ticket, and the plan above doesn't get in its way.

**You liked two ideas below, and the ticket should lead with them:** [warn only when the zone changes](#what-the-ticket-has-to-work-out), and an `eventTimeZone` option. Neither is decided yet.

### What the ticket has to work out

**1. Most apps would see the warning.** In the [GitHub survey](1-data-model.html#how-many-real-apps-would-this-hit), 71 files have an event with a time written out in the code. **65 of them leave off the zone.** Another 300 or so build their times like `${date}T${time}`, also without one. And most of them work fine, because the calendar's zone never changes: only 7 of 3,607 files call `setOption('timeZone', …)`. (That misses apps that change it through a React prop or similar.)

**Leading idea:** keep accepting these times, and warn only at the moment it can go wrong:

| When to warn | Who sees it |
|---|---|
| on every timed event without a zone | most apps, including ones with no problem |
| **when `timeZone` changes, and there are events without a zone** | **only apps that can show a wrong time** |

**2. People need a way to write the zone first.** An offset like `-04:00` is hard to write by hand, because it changes with daylight saving. A zone name is easier, but 7.1.5 can't read `'2026-06-10T09:00:00[America/New_York]'`: the event doesn't appear at all. So reading zone names comes before any warning.

**3. There may be an easier way to say it. Leading idea:** an `eventTimeZone` option. Most apps have all their times in one zone, so they could say it once, and not on every event:

```ts app An idea for the ticket. The option doesn't exist
timeZone: 'America/Los_Angeles',          // what the user sees
eventTimeZone: 'America/New_York',        // how to read times that don't name a zone
```

It removes the ambiguity just as well, and no app has to change its data. v8 could then reject times without a zone only if this option isn't set.

**4. Some times are wall-clock times on purpose.** `businessHours`, `startTime` in a recurring event, and rrules with no zone all need a rule of their own. [The recurrence document](3-recurrence.html) covers the last one, and has [its own ticket for stricter rules](3-recurrence.html#later-be-stricter-about-rules).

### The ticket

To be created [when the plan is ported](#how-decisions-get-recorded), in fullcalendar-architecture's `planning/features/`:

````md draft planning/features/require-event-time-zone.md
# Timed events should say which time zone they're in

**Status:** open
**Found in:** deciding the date model (document 2 of `planning/decisions/`)

`start: '2026-06-10T09:00:00'` doesn't say which zone it means. We read it in the calendar's
`timeZone`, and remember that zone in case the calendar's changes. If the app always said the
zone, there'd be nothing to guess or remember.

## The two leading ideas

Adam likes both. They work together, and neither is decided.

### 1. Keep accepting these times, and warn only when `timeZone` changes

A time without a zone is harmless while the calendar stays in one zone. So v7 warns only when
`timeZone` changes and there are events without a zone. Those are the apps that can show a
wrong time.

Warning on every such event would hit most apps: in a GitHub survey, 65 of 71 files with a
timed event written out have no zone, and only 7 of 3,607 files call `setOption('timeZone')`.

### 2. An `eventTimeZone` option

Says once how to read every time that doesn't name a zone:

```js
timeZone: 'America/Los_Angeles',    // what the user sees
eventTimeZone: 'America/New_York',  // how to read times that don't name a zone
```

Apps don't have to change their data, and setting it is the simplest way to fix the warning
from idea 1. v8 could reject times without a zone only when this option isn't set.

## To decide

- Is the option for the whole calendar, or can an event source have its own?
- Without the option, does v8 reject these events, or keep reading them in the calendar's zone?
- What about `businessHours`, `startTime` and floating rrules? They're wall-clock times on purpose.

Offsets and `Date` objects in an rrule have their own ticket: `stricter-rrule-input.md`.

## Also needed

- Read zone names in strings: `2026-06-10T09:00:00[America/New_York]`. In 7.1.5 the event
  doesn't appear.
- Docs: show a zone in every example that has a time, or set `eventTimeZone`.
````

## Changelog and docs

Drafts, to use when option 1 is built.

**The changelog:**

````md draft the changelog
- FIX: After a `timeZone` change, changing one event in the `events` array moved others. An event whose time has no zone or offset (`2026-06-10T09:00:00`) is read in the calendar's time zone when you first give it, and now stays at that moment until you change its `start`, `end` or `allDay`
````

**The docs.** Paths are in fullcalendar-site's `docs/content/`:

| Page | Change |
|---|---|
| `time-zone/timeZone.md` | A new part, "Changing the time zone". An event with a time but no zone is read in the zone the calendar has at that point, and keeps that moment afterwards. If your calendar can change zones, give a `Z` or an offset. |
| `event-model/event-parsing.md`, at `start` and `end` | The same advice in one sentence, with a link. |
| `event-source/events-function.md` and `events-json-feed.md` | Times without a zone are read in the `timeZone` we sent with the request. |

## What can start now

Nothing in this document holds up the date model any more:

1. the number types and the `TimeZone` object;
2. moving the date math onto them;
3. changing how events are stored, which was waiting for this decision.

The plan file has been rewritten for option 1.
