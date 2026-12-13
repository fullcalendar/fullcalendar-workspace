# Daylight saving

What happens on the two nights a year when the clock jumps. Everything here is decided.

## Decisions for you

[[decisions]]

Both are small bug fixes in the same one hour of the year, and you approved both.

**"Today" means 7.1.5,** the latest stable release (November 12). The list order and both time-grid drawings are the same there as on this branch. I haven't tried the two drags on 7.1.5: the all-day drop, and the move to another resource.

## The two nights

Here they are for New York in 2026. Each row lines up by real time, and every box is one real hour.

**Spring, Sunday, March 8.** The clock goes from 1:59 straight to 3:00. 2:30 AM never happens. This is called a **gap**.

<div class="night">
<div><b>Real hours (UTC)</b><span>05:00</span><span>06:00</span><span>07:00</span><span>08:00</span></div>
<div><b>Clock</b><span>12 AM</span><span>1 AM</span><span>3 AM</span><span>4 AM</span></div>
</div>

**Fall, Sunday, November 1.** The clock goes from 1:59 back to 1:00. 1:30 AM happens twice, first in EDT (summer time), then in EST (winter time). This is called a **fold**.

<div class="night">
<div><b>Real hours (UTC)</b><span>04:00</span><span>05:00</span><span>06:00</span><span>07:00</span></div>
<div><b>Clock</b><span>12 AM</span><span class="twice">1 AM EDT</span><span class="twice">1 AM EST</span><span>2 AM</span></div>
</div>

So a clock reading can mean zero, one or two moments. That's the whole source of trouble:

```ts proposed
const ny = createTimeZone('America/New_York')

ny.occurrences(plain('2026-06-10T01:30'))   // [05:30Z]          a normal day
ny.occurrences(plain('2026-03-08T02:30'))   // []                it was skipped
ny.occurrences(plain('2026-11-01T01:30'))   // [05:30Z, 06:30Z]  it happened twice

// when we need exactly one moment
ny.toZoned(plain('2026-11-01T01:30'))       // 05:30Z, the first one
ny.toZoned(plain('2026-03-08T02:30'))       // 07:30Z, which is 3:30 AM: moved past the gap
```

## Two bug fixes

### Sorting in the repeated hour

```ts app
{ title: 'A', start: '2026-11-01T01:30:00-04:00' }   // 1:30 EDT, 05:30Z
{ title: 'B', start: '2026-11-01T01:00:00-05:00' }   // 1:00 EST, 06:00Z, half an hour later
```

::: pair

```text result A list view
1:00 – 1:15am   B   1:00 EST
1:30 – 1:45am   A   1:30 EDT
```

```text wanted
1:30 – 1:45am   A   1:30 EDT
1:00 – 1:15am   B   1:00 EST
```

:::

::: decided sort-order | Should events sort by when they really happen? | yes

Today we compare the clock readings, 1:00 and 1:30, so B comes first although it happens later. Sorting by the real time fixes it. The list then shows "1:30" above "1:00", which looks odd but is the true order.

:::

### Dropping an all-day event on the second 1 AM

The timeline with hourly slots shows both 1 AM hours as separate slots, so you can drop something on the second one:

<div class="night">
<div><b>Timeline slots</b><span>12 AM</span><span class="twice">1 AM</span><span class="twice">1 AM</span><span>2 AM</span></div>
<div><b>You drop here</b><span class="none">&nbsp;</span><span class="none">&nbsp;</span><span class="twice">dropped</span><span class="none">&nbsp;</span></div>
<div><b>Today</b><span class="none">&nbsp;</span><span class="twice">lands</span><span class="none">&nbsp;</span><span class="none">&nbsp;</span></div>
<div><b>After the fix</b><span class="none">&nbsp;</span><span class="none">&nbsp;</span><span class="twice">lands</span><span class="none">&nbsp;</span></div>
</div>

An all-day event has no moment, so today the drop is worked out as "add 1 hour on the clock", which finds the first 1 AM.

```ts proposed
// an all-day event dropped on a slot that is an exact moment
const start = timeZone.toZoned(event.start)   // midnight, as a moment
const delta = slot.start - start              // 2 real hours, not "1 hour on the clock"
```

::: decided all-day-drop | Should an all-day event land in the slot you drop it on? | yes

It's a plain bug. It affects only the timeline with time slots, because the time grid doesn't have a second 1 AM row.

:::

## Decided earlier

### The time grid keeps its 24 plain rows

::: decided The time grid ignores daylight saving on its axis, like every competitor

Every day has the same rows from 12 AM to 11 PM. No hour is repeated in fall or removed in spring.

:::

I checked Schedule-X, Bryntum and Mobiscroll in week and day views, and you checked Google Calendar. All four do this, even when showing a single day.

![Week views of the competitors around 1 AM, all with the same fixed rows](../dst-time-grid/week-compare.png)

We still do two things beyond that:

- **An event that crosses the repeated hour keeps its real length.** From 1:30 EDT to 1:30 EST is one hour. They draw a sliver, because it starts and ends at "1:30". We draw it from 1:30 to 2:30.
- **The timeline does show both 1 AM hours** when it has time slots. I didn't look at their timeline products, only their week and day views.

The slot-header hooks keep getting what they get now: `date` is January 1, 1970 at the row's clock time, and `time` is the same as a duration. No time zone changes its clock on that day, so every row is always there.

### A start inside the skipped hour moves forward

::: decided A time that doesn't exist moves past the gap, and we draw it there

```ts app
{ title: 'Deploy', start: '2026-03-08T02:15:00', end: '2026-03-08T04:00:00' }
```

```text result
event.startStr              2026-03-08T03:15:00-04:00
the text on the event       3:15 – 4:00
where it's drawn            2:15 to 4:00
```

So it says 3:15 but is drawn from 2:15, a time that didn't exist. After the change, it's drawn from 3:15 too.

If moving the start would put it at or after the end, the event keeps its length:

```ts proposed
// 2:30–3:00 on the gap day
// the start moves to 3:30, after the end, so it becomes 3:30–4:00
```

:::

### A change that doesn't touch the time keeps the exact moment

::: decided Moving an event to another resource doesn't change its time

An event in the second 1:30 AM, dragged sideways to another room's column at the same time, currently falls back into the **first** 1:30. The drag adds "0 hours on the clock", and that loses track of which 1:30 it was.

```ts proposed
if (isZeroDelta(delta)) {
  return event.dates   // untouched
}
```

:::

## Fixed by the other documents

- **A `Z` rule in the second 1:30 AM** is drawn an hour early. It's fixed with [the recurrence work](3-recurrence.html#z-rules-are-an-hour-early-once-a-year).
- **Events that jump when the zone changes** have nothing to do with daylight saving, though they look similar. See [event dates and time zones](2-event-dates-and-time-zones.html#the-drift).

## Dates for testing

| Year | Spring, the skipped hour | Fall, the repeated hour |
|---|---|---|
| 2026 | Sunday, March 8 | Sunday, November 1 |
| 2027 | Sunday, March 14 | Sunday, November 7 |

These are for most of the United States. The test events are in [`dst-test-events.ics`](../dst-time-grid/dst-test-events.ics), ready to import into Google or Apple Calendar. The full comparison with the competitors is in [`planning/dst-time-grid/README.md`](../dst-time-grid/README.md).
