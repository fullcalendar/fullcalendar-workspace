# Phases 1 to 4: what to decide

[[standalone]]

[[pager]]

## Decisions for you

**After the last decision**, review the [end-of-plan ticket checklist](../refactor-phasing.md#end-of-plan-ticket-checklist) and record the outcome for each follow-up.

Use **Previous** and **Next** or the arrow keys to move through open questions. The menu at the top also lists recorded decisions. Reply in chat with the permanent ID and a choice letter, for example D18 A. Each answer goes here and in its plan.

The calendar examples illustrate the behavior under discussion. **Today** means FullCalendar 7.2.0. **The branch** means the refactor, including changes already made. **The review** refers to independent reviews of the plans. Bundle sizes are minified and gzipped.

| Phase | Plan | What it is |
|---|---|---|
| 1 | [event-placement-plan.md](../event-placement-plan.md) | How events are stacked and hidden behind "+more" |
| 2 | [time-axis-plan.md](../time-axis-plan.md) | The slots of Timeline and TimeGrid, and a view with no valid date |
| 3 | [event-editing-plan.md](../event-editing-plan.md) | `setProp`, the API's date methods, and validation of drags and selections |
| 4 | [data-lifecycle-plan.md](../data-lifecycle-plan.md) | Options, fetching, and errors thrown by an app's own code |

## Answer these first

These six decisions change what gets built. The other sections are confirmations and follow-up tickets, and don't hold up any work.

### D01 · Phase 2: hours past midnight at the edge of the view

`slotMinTime` and `slotMaxTime` may go below 00:00 or above 24:00, so that a day's column or row runs into the next morning or starts the evening before. That part works. The question is what happens when those extra hours fall **outside the dates the view is allowed to show**. There are two forms.

#### The first form: extra hours past the end of `validRange`

```ts app A timeline of January 5
slotMaxTime: '26:00',                  // each day runs on to 02:00 the next morning
validRange: { end: '2026-01-06' },     // nothing from January 6 on is valid
events: [
  { title: 'E', start: '2026-01-06T01:00', end: '2026-01-06T02:00' },
]
```

Every box is a stretch of real time. The first is all of January 5, and the others are one hour each.

<div class="night">
<div><b>Real time</b><span class="x3">January 5, 00:00 to 24:00</span><span>Jan 6, 00:00</span><span>Jan 6, 01:00</span><span>Jan 6, 02:00</span></div>
<div><b>The view's slots</b><span class="x3">00:00 … 23:00</span><span>"24:00"</span><span>"25:00"</span><span class="none">not in the view</span></div>
<div><b><code>validRange</code></b><span class="x3 ok">valid</span><span class="off">not valid</span><span class="off">not valid</span><span class="off">not valid</span></div>
<div><b>The event</b><span class="x3 none">&nbsp;</span><span class="none">&nbsp;</span><span class="event">E</span><span class="none">&nbsp;</span></div>
</div>

<div class="night">
<div><b>Drawn today</b><span class="x3">slots as usual</span><span class="off">disabled</span><span class="wrong">disabled, with E in it</span><span class="none">&nbsp;</span></div>
<div><b>If "empty"</b><span class="x3">slots as usual</span><span class="off">disabled</span><span class="off">disabled</span><span class="none">&nbsp;</span></div>
</div>

So today an event shows inside a slot the user can't click, select or drop on. Without the `validRange`, both extra slots are ordinary slots and E belongs there: nothing is in question.

The mirror image does the same: `slotMinTime: '-02:00'` with `validRange: { start: '2026-01-05' }` draws an event from 23:00 on January 4.

#### The second form: the day before a view of week slots

```ts app A timeline of April 2026
slotDuration: { weeks: 1 },
slotMinTime: '-02:00',
events: [
  { title: 'E', start: '2026-03-31T12:00', end: '2026-03-31T13:00' },
]
```

April 1 is a Wednesday, so April's first week slot starts on Sunday, March 29. Every box is a day of that slot.

<div class="night">
<div><b>The first week slot</b><span>Sun, Mar 29</span><span>Mon, Mar 30</span><span>Tue, Mar 31</span><span>Wed, Apr 1</span><span>Thu, Apr 2</span><span>Fri, Apr 3</span><span>Sat, Apr 4</span></div>
<div><b>In April?</b><span class="off">no</span><span class="off">no</span><span class="off">no</span><span class="ok">yes</span><span class="ok">yes</span><span class="ok">yes</span><span class="ok">yes</span></div>
<div><b>The view's range, with <code>-02:00</code></b><span class="none">&nbsp;</span><span class="none">&nbsp;</span><span class="twice">from 22:00</span><span class="ok">in</span><span class="ok">in</span><span class="ok">in</span><span class="ok">in</span></div>
<div><b>The event</b><span class="none">&nbsp;</span><span class="none">&nbsp;</span><span class="event">E, at noon</span><span class="none">&nbsp;</span><span class="none">&nbsp;</span><span class="none">&nbsp;</span><span class="none">&nbsp;</span></div>
</div>

<div class="night">
<div><b>Drawn today</b><span class="x7 wrong">E, as a bar across the whole week slot</span></div>
<div><b>If "empty"</b><span class="x7 none">no bar</span></div>
</div>

The `-02:00` pulls the view's range back to 22:00 on March 31. An event anywhere on March 31 then counts as touching the view. On a week axis an event is rounded out to its whole slot, so it fills April's first week. Without `slotMinTime`, it isn't drawn.

At the end of the month this doesn't happen today, and phase 2 makes sure it still won't.

::: decided p2-edge-hours | Do a day's extra hours past midnight belong to that day, for `validRange` and for the view's edge? | yes: they are live and show events when their own day is valid

**The rule (decided December 27, 2026).** `slotMinTime` and `slotMaxTime` extend a day. The extra hours belong to the day whose column or row they are in, not to the calendar date they fall on.

- **A valid day's extra hours are live.** In the first form above, the "24:00" and "25:00" slots of January 5 are not greyed out, can be clicked and dropped on, and E is drawn. Today they are greyed out and E is drawn anyway.
- **An invalid day's extra hours are dead,** though they fall on a valid date. With `validRange: { start: '2026-01-05' }` and `slotMaxTime: '26:00'`, January 4's column is greyed out all the way down, and an event at 01:00 on January 5 shows in January 5's own column only.
- **The second form follows from the same rule.** With `slotMinTime: '-02:00'`, the hours from 22:00 on March 31 belong to April 1. An event at 23:00 on March 31 is in the view. The event at noon is not, so its bar goes away.

**Why.** `validRange` is always whole days: a start or end given with a time of day is rounded outward to the day (run on the branch, and the same code is in 7.2.0). So "which days are valid" is a clean question, and each day keeps all of its hours. People who extend a day past midnight describe it that way: #7826 ("events between 00:00 and 02:00 would appear on the current day's calendar, not the next day's"), #2806, #6394 and #7934, where business hours past midnight were fixed in 6.1.19 on the same reading.

**What was considered.** Leaving today's behaviour (greyed out, with the event), and the strict reading (greyed out and empty), which takes away events that night-time calendars show today.

**Still to do.** The time axis plan doesn't have this step yet. It touches three things: which slots are greyed out, which hits are accepted, and the validation of a drag or selection, which today compares against `validRange` by calendar date. Its size isn't measured. It gets written into the plan and reviewed before it's built.

:::

### D02 · Phases 1 and 2: a slot bound with a `days` part

`slotMinTime` and `slotMaxTime` (slot bounds) each take a duration. Three pieces of code turn that duration into a time of day, and they disagree whenever it has a `days` part:

| Reader | `{ days: 0.5 }` | `{ days: 1, hours: 2 }` |
|---|---|---|
| Column dates, slot labels, and click times | midnight | 02:00 the next day |
| Slot count, and where events are positioned | noon | 26 hours |
| Range that events are clipped to | midnight | 04:00 the same day |

They agree for `'09:00'`, `'26:00'`, `'-02:00'` and `{ hours: 26 }`, which is how the docs write a bound.

```ts app
slotMinTime: { days: 0.5 },
events: [
  { title: 'A', start: '2026-01-05T09:00', end: '2026-01-05T10:00' },
]
```

::: pair

```text result TimeGrid
24 slots, labeled 00:00 to 11:30.
The event area plots noon to midnight.
A is kept and drawn on the top line:
no height on the first paint, then 15px.
A click in the first slot reports midnight.
```

```text wanted TimeGrid
24 slots, labeled 12:00 to 23:30.
A isn't in the view.
A click in the first slot reports 12:00.
```

:::

The 24 slots of that TimeGrid, six to a box. Today the label on a slot and the time drawn in it are 12 hours apart:

<div class="night">
<div><b>Slots</b><span>1 to 6</span><span>7 to 12</span><span>13 to 18</span><span>19 to 24</span></div>
<div><b>Label, and a click's time</b><span>00:00 … 02:30</span><span>03:00 … 05:30</span><span>06:00 … 08:30</span><span>09:00 … 11:30</span></div>
<div><b>Where events are drawn</b><span class="twice">12:00 … 14:30</span><span class="twice">15:00 … 17:30</span><span class="twice">18:00 … 20:30</span><span class="twice">21:00 … 23:30</span></div>
<div><b>A, 09:00 to 10:00</b><span class="wrong">drawn here, on the top edge</span><span class="none">&nbsp;</span><span class="none">&nbsp;</span><span class="none">(the 09:00 label is here)</span></div>
</div>

<div class="night">
<div><b>After: label, click and drawing</b><span class="ok">12:00 … 14:30</span><span class="ok">15:00 … 17:30</span><span class="ok">18:00 … 20:30</span><span class="ok">21:00 … 23:30</span></div>
<div><b>A</b><span class="x7 none">not in the view: it's before noon</span></div>
</div>

On a timeline, the same option draws **no slots at all** today. After, it draws 12.

The zero-height event also breaks stacking. With six events in a certain order and `slotEventOverlap: false`, two of them are drawn over each other for an hour today.

#### What the docs say about fractions

Nothing. [duration-object.md](https://fullcalendar.io/docs/duration-object) lists the keys and never says whether a value may be a fraction. No page in the docs gives a fractional duration, and no test does for a day or longer. The only fraction in the tests is `{ seconds: 1.001 }`, for a rounding fix.

What the page does say: the Duration the API **emits** has `years`, `months`, `days` and `milliseconds`, each marked "(integer)". That isn't true today: the parser keeps `{ days: 0.5 }` as `days: 0.5`.

What the parser does today:

| Input | Result |
|---|---|
| `{ hours: 1.5 }`, `{ minutes: 0.5 }`, `{ seconds: 1.001 }` | turned into whole milliseconds. Exact, and nothing downstream sees a fraction |
| `{ days: 0.5 }`, `{ months: 0.5 }`, `{ years: 0.5 }` | kept as a fraction, which the three readers above then disagree about |
| `{ weeks: 0.5 }` | `days: 3.5` |
| `'1.02:00'` | one day and two hours. That string format only matches whole numbers |

And Temporal, run on `temporal-polyfill`:

| Input | `Temporal.Duration.from` |
|---|---|
| `{ days: 0.5 }` | throws: "Non-integer days: 0.5" |
| `{ hours: 1.5 }` | throws: "Non-integer hours: 1.5" |
| `'P0.5D'` | throws |
| `'PT1.5H'`, `'PT0.5S'` | accepted. A string may have a fraction on its last time unit only |
| `{ days: 1, hours: 2 }` | accepted |
| `{ days: 1, hours: -2 }` | throws: signs can't be mixed |

So Temporal refuses any duration object with a fraction, including `hours`.

#### What refusing fractions settles, and what it doesn't

**It doesn't replace the fix.** A bound with a whole `days` part is read three ways too: the second column of the first table, `{ days: 1, hours: 2 }`, has no fraction, and neither has `'1.02:00'`. Temporal accepts both. So "one reading" is still needed.

**It does remove these:**

- `{ days: 0.5 }` as a slot bound: the TimeGrid example above, and the timeline with no slots.
- A slot of part days, such as `slotDuration: { days: 2.5 }`. Today its slots step two days at a time while positions divide by 2.5, losing 943 of 30,570 events in a test of 1,500 random axes. Phase 2 leaves that alone.
- Both cases of [a negative part-day count](#x-negative-part-day), further down.
- The only realistic way for an app to give TimeGrid a zero-height event. (Only an extreme floating-point rounding case remains, like a 1 ms event across millions of days, which nobody would configure.)

**The risk is in the time units.** `{ hours: 1.5 }` works correctly today and an app may well use it. A fraction of a day or more is undocumented and already broken.

::: decided slot-bound-days | What should a slot bound with a `days` part mean, and are fractions allowed? | one reading in every reader: days × 24 hours from the day's midnight; nothing is refused in v7

**The rule (decided December 27, 2026).** A slot bound is turned into one number once, where the option is read: milliseconds after the day's midnight, as days × 24 hours plus the time part. Every reader then computes "this day's midnight plus that number".

| Input | Means |
|---|---|
| `{ days: 1, hours: 2 }`, `'1.02:00'` | `'26:00'` |
| `{ days: -1, hours: 22 }` | `'-02:00'` |
| `{ days: 0.5 }` | `'12:00'` |
| `'09:00'`, `'26:00'`, `'-02:00'`, `{ hours: 26 }` | the same as today |

**How the three readers differ today,** for a day D:

| Reader | What it computes | `{ days: 1, hours: 2 }` | `{ days: 0.5 }` |
|---|---|---|---|
| Column dates, slot labels, click times | D 00:00 plus whole days plus the time part. A fraction of a day is dropped | D+1 02:00 | D 00:00 |
| Slot count, where events are positioned | days × 24 hours plus the time part, against the time since D 00:00 | D+1 02:00 | D 12:00 |
| Range that events are clipped to | the view's edge plus the time part only. The days are ignored | D 04:00 | D 00:00 |

The first two already agree for whole days. The third is wrong: it ignores the days, and it adds the time to an edge that was already widened for it, so `'26:00'` clips events at 04:00 the next day. That is the same line as [the first question's bug](#p2-edge-hours). The third reader becomes "midnight plus the offset" for each day, like the others, so the two fixes are one.

**What is accepted in v7.** Everything that is accepted today. The option is meant to be a time, so `days`, `weeks`, `months` and `years` are not documented, but they are not refused, because apps may rely on them. Months and years count as 30 and 365 days, silently. No fraction is refused anywhere in v7.

**For v8,** as tickets in the architecture repo's `planning/features/`:

- `time-only-slot-bounds.md`: these two options take a time, not a duration.
- `integer-duration-input.md`: duration inputs refuse fractions, as Temporal does.

**Not checked:** days × 24 hours is exact on a TimeGrid column, which has no daylight-saving hours. The timeline's timed axis on a daylight-saving day hasn't been run with a `days` bound.

:::

### D03 · Phase 3: the order the overlap and allow callbacks are asked

Before a drag or a selection is accepted, the calendar asks the app's callbacks about it:

- `eventOverlap` or `selectOverlap` is called once for each event already on the calendar that the drag or selection would land on. With three events underneath, that's three calls.
- `eventAllow` is called once for each event that moves. That's more than one call when the dragged event is in a group, because the whole group moves.

The question is the order of those calls. **The branch already calls them in a different order from 7.2.0,** even before phase 3 starts. If a callback only inspects its arguments, the final allow/refuse decision is always the same. Only a callback that keeps state between calls, or logs call order, can tell.

Why this happens: 7.2.0 gives every event instance a fresh numeric counter as its ID on every fetch and navigation, and walks instances in numeric order. The branch keeps an event's internal ID across fetches so its `EventApi` object survives. For recurring occurrences, that ID is no longer a plain number (it combines the event ID and start time), which changes JavaScript object key iteration order.

Three differences come from that. In each example, `m` is the event being dragged, `r` is a weekly event, and `b` is a background event. The callback refuses only if the first event it's asked about is `b`.

| | Example | 7.2.0 asks | The branch asks |
|---|---|---|---|
| 1 | `r` weekly in resource a, `b` weekly in no resource. Scheduler only | `r`, `b` | `b` first |
| 2 | `r` weekly. Then `addEvent(b)`, a single event | `r`, `b`. After `next()` and `prev()`: `b` first | `b` first, before and after |
| 3 | A function source gives `m, r, b`, and on `refetchEvents()` gives `m, b, r` | `b`, `r`: the feed's new order | `r`, `b`: the first order |

::: decided p3-callback-order | Which call order should overlap and allow callbacks use? | B: whatever order the calendar's events are in, with a short changelog note

- **A. Leave the branch's order, and pin it.** No code changes. All three differences stay.
- **B. Walk a resource's events in the calendar's event order (the plan's proposal).** Matches the order used without the scheduler and removes difference 1 (the scheduler-only one): 0 different calls in 400,000 random cases. Differences 2 and 3 stay. 1 B more than A.
- **C. Match 7.2.0's order exactly.** Track a creation number on every instance (renewed on every fetch and navigation) and sort before every validation. Removes all three differences. Needs its own implementation step; bundle size not estimated.

Why B: difference 2 is an order 7.2.0 itself drops at the next navigation. Difference 3 is the price of events keeping their identity across fetches, which the branch chose on purpose. Against B: an app whose feed changes order between fetches, and whose callback depends on which event is asked first, would need C.

**Decided December 27, 2026.** The order of these calls was never specified, and an app that depends on it is relying on undefined behaviour. So take a simple route and note it. A and B are equally simple: both are a choice inside a step that is built anyway, and B is 1 B more. B is picked over A because it gives one order to describe, with the scheduler plugin or without. C is a whole extra step and is out. The changelog gets one short line that the order of `eventOverlap`, `selectOverlap` and `eventAllow` calls changed and is not guaranteed. Differences 2 and 3 stay, and are not tracked further.

Whatever you pick, tests will pin all 23 test cases from the plan, and the changelog will document the order.

:::

### D04 · Phase 3: a field given as `null` or `undefined`

A field's parser runs whenever the key is present, whatever the value. `String(undefined)` is `'undefined'` and `Boolean(undefined)` is `false`.

```ts app What an app writes
{
  id: row.id,               // undefined for a new row
  groupId: row.series,      // undefined when it isn't in a series
  editable: row.locked ? false : undefined,
}
```

```text result
id        'undefined'   getEventById('undefined') finds it
groupId   'undefined'   every such event is in one group: dragging one moves the others
editable  false         the event can't be dragged, though the calendar is editable
```

Other fields do the same: `title` and `url` become `"undefined"`, `allDay: undefined` makes a date-only event timed, and `color` or `display` becomes `"undefined"`, overriding the calendar's `eventColor` or `eventDisplay`. `null` gives the same with `"null"`.

Other objects an app passes have the same bug:

| Object | Given | Today |
|---|---|---|
| Event source | `{ events: [], url: undefined }` | a JSON feed that fetches `"undefined"`. The array is ignored |
| Event source | `{ url: '/feed', method: undefined }` | the request method is `"UNDEFINED"` |
| Resource | two resources with `id: undefined` | both get the id `"undefined"`, and one replaces the other |
| Resource | `eventEditable: undefined` | its events can't be edited |
| External drag data (`Draggable`) | `create: undefined` or `null` | no event is created |

::: decided p3-null-fields | Is a known field given as `null` or `undefined` the same as not given? For which objects? | Yes, for every known field of every input, `create` included

**Decided 2026-12-28.** One rule for all input parsing: a known field given as `null` or `undefined` is treated as not given, whatever type the field accepts. It applies to events, event sources, resources, resource sources, `select()`, and dragged-in data.

There is no exception for `create` on dragged-in data. Today `create: null` or `create: undefined` adds no event, because the value goes through `Boolean()` before the default applies. The docs say `create` is "`true` by default" and that `eventReceive` fires when it "is not `false`", so today's behaviour contradicts them and is treated as a bug.

```ts app
new Draggable(el, {
  eventData: {
    title: 'my event',
    create: options.shouldCreate, // undefined if never set
  },
})
```

| `eventData` contains | Event added today | Event added after |
|---|---|---|
| no `create` key | yes | yes |
| `create: true` | yes | yes |
| `create: false` | no | no |
| `create: undefined` or `null` | no | **yes**, and `eventReceive` fires |

What follows:

- The plan's special-case line for `create` goes away; the line is `refined.create ?? true`.
- The changelog gets a line for the `create` change.
- A plugin's refiner is no longer called with `null` or `undefined`.
- Calendar options are not covered by this rule. See "`setOption(name, undefined)`" below.

:::

### D05 · Phase 4: does `views` keep joining?

You decided that `setOption` replaces earlier values, and that joining (combining class names, content, or lifecycle hooks instead of replacing them) is only for merging plugin defaults with developer options. By that same rule, a `views` entry would replace the root value, as in v6. Today it joins with the root value for class, content, and lifecycle options.

Copied theme components (shadcn, MUI, and forked theme components) depend on that. They pass the theme as props, not as a plugin, and each theme sets some class options both at the root and inside `views`:

```tsx app A copied theme component, in outline
<FullCalendar
  listItemEventClass='theme-top'
  views={{
    dayGrid: { listItemEventClass: 'theme-dayGrid' },
  }}
/>
```

::: pair

```text result An event in dayGrid, with joining
theme-top theme-dayGrid
```

```text wanted With views replacing
theme-dayGrid
```

:::

If `views` replaces instead of joining, the theme's root class silently disappears from that view. Each of the five themes has 6 to 9 class options set at both levels.

::: decided p4-views-join | Does a `views` entry keep joining the root value? | Yes, and by design, not as a stopgap

**Decided 2026-12-28.** A `views` entry joins the root value for the options that join. This is the intended design and not an exception waiting for v8: a view's settings add to the calendar's the way a plugin's do. Replacing in `views` is not planned for any version.

The rule as it now stands:

- **Joins:** a plugin's value, the calendar's own defaults, the developer's root value, and the developer's `views` entries.
- **Replaces:** `setOption`. `setOption('eventClass', 'b')` replaces the developer's value, at the root and inside `views`.

Copied theme components already in an app's repository keep working unchanged.

:::

### D06 · Phase 4: asking again after a failed fetch

With `lazyFetching` on (the default), an event source remembers the date range it last asked for, and moving to dates inside that range asks the server nothing. Today a failed request still counts as having asked:

1. The month view asks for June. The request fails, and no events show.
2. The user switches to the week view of June 8–14.
3. That week is inside June, so nothing is asked. The week is empty too.
4. The same goes for any move inside June, even once the server is healthy again.

Today the only ways out are `refetchEvents()`, or navigating outside June.

::: decided p4-failed-fetch | After a failed fetch, should moving inside that failed date range retry fetching? | Yes

**Decided 2026-12-28.** A failed request doesn't count as having asked. After a failure the source remembers no range, so the next navigation or date-option change asks again. In the example, step 2 sends a request for the week. This is a bug fix. 12 B more.

- **Nothing retries by itself.** A request is sent only when the user navigates, a date option changes, or the app refetches.
- **Nothing changes when requests succeed.**
- **One side effect:** after a failure, navigating to the dates already in view (`gotoDate` with the current date, say) asks again, where it normally asks nothing.

In 100 random test runs with simulated fetch failures, 5 differ from today, each by asking again for dates whose last fetch failed.

:::

## Phase 1: event placement

The stacking algorithm stays as it is. The plan adds tests, simplifies TimeGrid's placement adapter while keeping identical output, and consolidates a DayGrid row's placement into one function.

### D07 · The list view step

An earlier draft of the plan optimized the list view by bucketing events directly into each day, instead of testing every event against every day as today.

| Days | Events | Now | Direct |
|---|---|---|---|
| 7 | 1,000 | 0.16 ms | 0.22 ms |
| 31 | 1,000 | 0.37 ms | 0.10 ms |
| 365 | 1,000 | 1.09 ms | 0.07 ms |
| 365 | 10,000 | 12.2 ms | 0.71 ms |

::: decided p1-list-view | Drop the list-view speed optimization? | Yes, drop it

**Decided 2026-12-28.** The optimization is not built.

It saves about 1 ms in the largest ordinary case (1,000 events across a year), is no easier to read, and has nothing to do with event placement. Your rule is that a speed-only change needs to improve readability too. The review agrees.

:::

### D08 · A hidden event that sorts before a shown one

A DayGrid week row with room for one event row and the "+more" link. Four events in title order, over two days:

<div class="night">
<div><b>&nbsp;</b><span>Day 1</span><span>Day 2</span></div>
<div><b>A, day 1 only</b><span class="event">A</span><span class="none">&nbsp;</span></div>
<div><b>B, both days</b><span class="off">hidden</span><span class="off">hidden</span></div>
<div><b>C, both days</b><span class="off">hidden</span><span class="event">C</span></div>
<div><b>D, both days</b><span class="off">hidden</span><span class="off">hidden</span></div>
<div><b>The link</b><span>+3 more</span><span>+2 more</span></div>
</div>

On day 2, C shows while B, which sorts before it, is hidden. A took the only visible row on day 1, and when A ends, the free space on day 2 goes to C's second day. Because `eventOrderStrict` is `false` by default, this is allowed.

::: decided p1-hidden-order | Is a hidden event sorting before a shown DayGrid event a bug to ticket? | No. Keep it and keep the test

**Decided 2026-12-28.** Not a bug and no ticket. A new unit test pins the behaviour so the refactor doesn't change it by accident.

Why C wins: C takes the free space on day 2 first. Then the "+more" links, first day 1's and then day 2's, push B out of the bottom row.

It is common, not a corner case. Over 20,000 random week rows (3 to 14 events, room for 1 to 4 event rows plus the link), 12,182 had a link, and 5,694 of those had a day where a hidden event sorts before a shown one. Filling gaps with whatever fits is what non-strict order does.

A fix was tried on a copy of the placement code: an event about to be hidden on some days takes the place of a later-sorted event showing on those days. About 25 lines.

| Over the 20,000 rows | Today | With the fix |
|---|---|---|
| Rows with a hidden-before-shown day | 5,694 | 408 |
| Rows whose layout changed | | 6,409 |
| Events cut into pieces | 25,702 | 34,072 |
| Events drawn on two different rows in one week | 563 | 2,924 |
| Events with at least some part showing | 137,301 | 135,986 |

The fix chops whole bars to show one-day pieces of earlier events, changes half of all rows with a link, and still leaves 408 rows with the inversion. One fix design was tried, on random data. Re-running placement once the link positions are known was not tried.

:::

### D09 · A test of DOM that nobody sees

A DayGrid row with `dayMaxEvents: true` mounts extra events invisibly in the DOM to measure their height. How many it mounts follows its own rule: it starts at 8, grows when the row has room, and never shrinks again when the row shrinks.

```text result The new browser test
dayGridWeek, 14 events on one day, dayMaxEvents: true
  800px container            14 show
  shrunk to 200px            fewer show, 14 still mounted
  dayMaxEvents: 3            3 mounted
  back to true, still 200px  14 mounted
```

::: decided p1-wrapper-test | Keep a browser test that counts hidden DayGrid event wrappers? | Yes, keep it

**Decided 2026-12-28.** The test stays. Hidden wrappers are an implementation detail, but counting them is the stable form of a performance test.

A DayGrid row mounts a fixed number of event wrappers before it measures anything: 8 to start, more when the row's height suggests more will fit, and never fewer afterwards. The number isn't taken from the events' measured heights, because that would be a feedback loop. The count can go wrong in two directions, and both are performance problems that no user-visible assertion catches:

- **Too many:** a row with hundreds of events mounts them all. Nothing looks wrong, but it is slow.
- **Too few:** the row mounts a few, measures, finds space, mounts more, and measures again. The result looks right, but it takes several passes.

A timing test for either would be flaky. The wrapper count is exact and gives the same answer on every run, so it stands in for one.

:::

### D10 · A zero-height event removes a row's limit

That mounted-event capacity (from `dayMaxEvents: true`) is worked out by dividing the row's height by an event's height. If one event wrapper measures 0px tall, the result is `Infinity`, and because capacity never shrinks, it stays infinite. The row then mounts every event it has.

Nothing shows wrongly, because the pixel limits still apply. A row with hundreds of events gets slow. Phase 1 leaves it exactly as it is.

::: decided p1-zero-height | File a separate ticket for a 0px event removing the DayGrid mount limit? | Yes, ticket written

**Decided 2026-12-28.** It gets its own ticket and the placement step leaves the code as it is. The ticket is `planning/bugs/daygrid-zero-height-mount-limit.md` in the `fullcalendar-architecture` repository.

:::

## Phase 2: the time axis

Where today's code already gets the right result, its behaviour stays unchanged. Phase 2 fixes timeline slots that are missing, miscounted, or unclickable; a TimeGrid where `slotDuration` doesn't evenly divide the visible hours; and a view with no valid date.

Each decision changes what a calendar shows or reports. The decision on grouping and precision came after the review.

### D11 · A slot that sticks out of the view

```ts app A timeline of March 2026
slotDuration: { weeks: 1 },
events: [
  { title: 'A', start: '2026-03-30' },
]
```

::: pair

```text result
4 slots, ending March 29.
A isn't drawn.
```

```text wanted
5 slots. The last is March 29 to April 4,
drawn whole.
A is drawn.
Only March 29, 30 and 31 can be clicked.
```

:::

March 1, 2026 is a Sunday, so the week slots line up with the month's start and not with its end:

<div class="night">
<div><b>Week slots</b><span>Mar 1 to 7</span><span>Mar 8 to 14</span><span>Mar 15 to 21</span><span>Mar 22 to 28</span><span>Mar 29 to Apr 4</span></div>
<div><b>Today</b><span class="ok">drawn</span><span class="ok">drawn</span><span class="ok">drawn</span><span class="ok">drawn</span><span class="wrong">no slot. A is lost</span></div>
<div><b>After</b><span class="ok">drawn</span><span class="ok">drawn</span><span class="ok">drawn</span><span class="ok">drawn</span><span class="ok">drawn whole, with A</span></div>
</div>

Inside that last slot, after:

<div class="night">
<div><b>Day</b><span>Mar 29</span><span>Mar 30</span><span>Mar 31</span><span>Apr 1</span><span>Apr 2</span><span>Apr 3</span><span>Apr 4</span></div>
<div><b>Click, select, drop</b><span class="ok">yes</span><span class="ok">yes</span><span class="ok">yes</span><span class="off">no</span><span class="off">no</span><span class="off">no</span><span class="off">no</span></div>
</div>

Other slot sizes hit the same bug today: a 10-week timeline starting January 11 with 1-month slots draws only January and February, leaving out March 1 to 21. And in January with 7-day slots, the last slot is January 29 to February 5, and nothing in it can be clicked, selected, or dropped on.

::: decided p2-cut-slots | When a timeline slot sticks past the view's end, draw it whole and keep the view's dates? | Yes

**Decided 2026-12-28.** The slot is drawn whole and the view's dates stay as they are. `datesSet`, the fetch range, the title, and navigation don't move. The first week slot of a month already works this way.

Two existing `it.fails` tests expect the other fix (growing the view to the slots, so March becomes March 1 to April 5). They are replaced.

:::

### D12 · A hidden day inside a slot of several days

```ts app A timeline of two weeks from Monday, January 5, 2026
slotDuration: { days: 2 },
weekends: false,
```

Today the calendar keeps Friday and Saturday because Friday is visible. It drops Sunday and Monday because Sunday is hidden. Saturday’s event can appear and Monday’s can disappear. Changing only `snapDuration` can change the drawing.

::: decided p2-shared-slot | How should Timeline group days when weekends are hidden? | Count visible days. In v7, keep calendar spans for multiples of seven.

**Decided 2026-12-28.** Pair Friday with Monday. Ten weekdays fill five equal columns. A hidden day takes no width. Keeping the old pairs would either double the width of Friday and Monday or leave a weekend gap.

<div class="night">
<div><b>Slot starts</b><span>Mon 5</span><span>Wed 7</span><span>Fri 9</span><span>Tue 13</span><span>Thu 15</span></div>
<div><b>Days shown</b><span>5 + 6</span><span>7 + 8</span><span class="ok">9 + 12</span><span>13 + 14</span><span>15 + 16</span></div>
</div>

- **v7** keeps `{ days: 7 }`, `{ days: 14 }` and other positive multiples of seven anchored to the view start. Each seven calendar days contributes five weekdays here, as expected in [#6925](https://github.com/fullcalendar/fullcalendar/issues/6925).
- **v8** counts visible days for every `{ days: N }`. Seven visible days run January 5–9 and 12–13. Column two starts Wednesday the 14th.
- **Both versions** align `{ weeks: 1 }` to `firstDay`. Use it with `slotPrecision: 'day'` for weekly columns with one-day bars. Changing `snapDuration` changes interaction steps only.

#### Display precision

Timeline, Resource Timeline and TimeGrid get `slotPrecision` in v7. It controls event bars and the now indicator. The stored dates stay the same.

| Value | Drawing |
|---|---|
| `'auto'` (default in v7 and v8) | Exact on timed axes. Otherwise use the named unit. A two-day slot retains day detail, a week rounds to weeks. |
| `'slot'` | Round outward to whole slots. |
| `'day'` | Round outward to days on day or larger axes. Keep timed axes precise. |
| `'time'` | Position at actual times, including within a day. |

**v7** deprecates `nowIndicatorSnap` and keeps its default of `'auto'`. When both options are automatic, preserve the current indicator and timer. With explicit precision, an automatic indicator follows it. Explicit `true` or `false` retains the legacy override.

**v8** removes `nowIndicatorSnap`. The line always follows display precision. Use the actual clock for past and future status independently of drawing. With one-hour Timeline slots at 10:35, the default line stays at 10:00 in v7 and moves to 10:35 in v8.

[Calendar examples](../timeline-hidden-days.html) · [Implementation plan](../time-axis-plan.md#slot-precision-and-day-grouping)

:::

### D13 · Why August 31 can land in September

It’s August 31. Your Timeline shows one column per month, starting in January. You’ve set `nowIndicatorSnap: false` so the red line shows where you are within the month. In 7.2.0 the line has already crossed into September.

[[example]]

The calendar estimates each month at 30 days when positioning dates inside a column. The error accumulates across the year. Event bars still line up by default because the calendar rounds them to whole months first. With an unusual slot like **one month plus 15 days**, the same calculation can hide entire events.

The [new precision modes](#p2-shared-slot) for days and times need the same real calendar boundaries. The existing indicator and initial scroll position will use them too.

[[details]]

The example uses a 2026 year view with `slotDuration: { months: 1 }`. August 31 starts 242 days after January 1. Dividing by 30 gives 8.067 columns. The correct position is 7 full months plus 30/31 of August. A view starting at January 31 can also scroll to February by mistake.

With `slotDuration: { months: 1, days: 15 }` and a view beginning January 10, 2027, the March 30, 2028 event disappears. In the randomized comparison, 118 of 15,653 mixed-unit events still disappeared after the proposed changes. No app is known to use this combination.

Phase 2 separately fixes clicks inside clipped month and year slots. See [the time-axis plan](../time-axis-plan.md#b6-timeline-a-date-inside-a-month-or-year-slot-is-placed-by-30-day-months).

::: decided p2-month-slots | Should Phase 2 also replace the existing 30-day estimate? | Yes. Fix month, year and mixed calendar slots in Phase 2.

**Decided 2026-12-29.** August 31 belongs inside August. Correct the unsnapped indicator, the initial scroll position and missing events in mixed calendar slots. Keep the existing rules for rounding event bars.

Two earlier attempts moved event edges that were already correct. [Phase 2](../time-axis-plan.md#b6-timeline-a-date-inside-a-month-or-year-slot-is-placed-by-30-day-months) will isolate this calculation and check those layouts for regressions.

:::

### D14 · A calendar that closes halfway through a row

A clinic opens at 9 am and closes at 10:15. TimeGrid uses 30-minute rows. **The 10:00 row stays full height** in 7.2.0 and in Phase 2. Closing time falls halfway down that row. There’s no visible cutoff at 10:15.

Monday’s **Checkup** runs 9:30–10:00 and fills one row. **Review** runs 10:00–10:15 and ends exactly at closing. Tuesday’s **Consult** runs 10:00–10:30, so only its first 15 minutes are visible.

[[example]]

The two blue bars look equally long because they show the same 15 minutes. Consult still ends at 10:30 in the event data. An event starting at 10:15 would be entirely outside the view.

**Click behavior.** In 7.2.0 a click anywhere in the last row selects 10:00–10:30. Phase 2 limits that range to 10:00–10:15. A click at 10:15 or later does nothing.

[[details]]

```ts app TimeGrid
slotMinTime: '09:00',
slotMaxTime: '10:15',
slotDuration: '00:30',
```

With 15-minute snaps, clicking the lower half currently selects 10:15–10:30, entirely outside the allowed hours.

A separate v7 regression places a 10:00 event 40 px too low when each row is 100 px tall. The same calculation affects the now indicator and initial scroll. With a 07:30 start and hourly rows, a 23:30 event can appear 48 px too low.

::: decided p2-last-slot-click | How should TimeGrid handle a closing time partway through a row? | Keep the full row. Stop event bars and selections at `slotMaxTime`.

**Decided 2026-12-29.** The time label can determine the row’s minimum height, so a half-height row can’t be guaranteed. Keep the normal scale and leave the unused portion blank. Events and selection highlights stop at 10:15 in this example. The lower half accepts no clicks, selections or drop targets.

**[For final triage](../refactor-phasing.md#end-of-plan-ticket-checklist).** Consider graying out the unused area so it looks unavailable. Decide at the end of planning whether to file a styling ticket.

:::

### D15 · What an empty week reports to the app

A Monday-first week view covers January 5–11, 2026. Only Saturday and Sunday fall inside `validRange`. With weekends shown, those two days are enabled and the five weekdays are disabled. Hiding weekends removes the two enabled columns. FullCalendar 7.2.0 crashes here ([#7930](https://github.com/fullcalendar/fullcalendar/issues/7930)).

[[example]]

An app might use `view.activeStart` and `view.activeEnd`, or the range in `datesSet`, to load events. It needs a way to tell that this week has no usable dates.

[[details]]

Internally, the date profile already types `activeRange` as `DateRange | null`, and MultiMonth uses `null` for months outside `validRange` (#8134). Publicly, `view.activeStart`, `view.activeEnd`, and `datesSet` report `Date` instances and formatted strings.

::: decided p2-no-valid-date | How should the API represent an empty range? | Use the current range’s start for both endpoints.

**Decided 2026-12-29.** Keep the five disabled weekdays. In this example, `view.activeStart` and `view.activeEnd` both report January 5 at midnight. The `datesSet` callback reports that same instant for `start` and `end`, with matching `startStr` and `endStr`.

The end is exclusive, so equal endpoints cover zero days. Apps can keep using the existing public types without adding null checks.

:::

### D16 · When the app hides every date it asks to show

The app requests a weekend view for January 10–11 and also sets `weekends: false`. FullCalendar 7.2.0 crashes inside the code that removes hidden days. The error gives the developer little clue which options conflict.

[[example]]

`visibleRange` determines **which columns exist**. By contrast, `validRange` limits which dates can be used. If only the allowed dates are hidden, the calendar can still draw disabled weekdays. Here there are no columns at all.

[[details]]

```ts app Two-day weekend view
visibleRange: { start: '2026-01-10', end: '2026-01-12' },
weekends: false,
```

The current error occurs when `trimHiddenDays` receives `null`.

::: decided p2-visible-range-hidden | How should the calendar handle this configuration? | Keep throwing and explain which options conflict.

**Decided 2026-12-29.** Throw a configuration error when every date in `visibleRange` is hidden. Unlike [D15](#D15), there are no visible dates left to render.

> Every day in visibleRange is hidden. Check weekends and hiddenDays.

:::

### D17 · Getting events back after dates become valid

A calendar starts with every date disabled. The app opens up weekdays by calling `setOption('validRange', …)`. Phase 2 fixes the [initial crash](https://github.com/fullcalendar/fullcalendar/issues/7930), but 7.2.0 also has a fetching bug. Changing this option can bring the dates back without asking the server for events.

[[example]]

Phase 4 makes date changes through options fetch events and expand recurring meetings. The order matters if we want to test the whole recovery as soon as the empty view works.

[[details]]

The [time-axis plan](../time-axis-plan.md) clears pending requests for dated sources when the active range becomes empty. This prevents old replies from filling the wrong dates. The [data lifecycle plan](../data-lifecycle-plan.md) handles fetching and repeating events when a date option changes the active range.

::: decided p2-7930-order | Should we build the fetching fix before the empty-view fix? | Yes. Build Phase 1 → 4 → 2 → 3.

**Decided 2026-12-29.** Start with placement tests so we can spot unintended layout changes. Then fix fetching in Phase 4 before adding the empty view in Phase 2. Test that restoring valid dates brings events back without navigation and that late replies from the old range are ignored.

Only Phase 2’s empty-view step depends on Phase 4. Event editing (Phase 3) is independent and can move earlier if needed. See the [implementation order](../refactor-phasing.md#implementation-order).

:::

## Phase 3: event editing

Six bug fixes in `setProp`, the API's date methods and validation. The first two questions are under [Answer these first](#answer-these-first).

### D18 · Can app code move a locked meeting?

A team schedules **Prep on Monday** and **Review on Wednesday**. Both meetings have the same `groupId`, which tells FullCalendar to move them together. Review has `editable: false` so users can’t drag or resize it. Prep is editable.

The app calls `prep.moveDates({ days: 1 })`. Nobody is dragging anything. Should Review move too?

[[example]]

Now imagine Review has no group at all. If the app calls `review.moveDates({ days: 1 })` directly, 7.2.0 leaves Review on Wednesday but still fires `eventChange`. With option A, Review moves to Thursday. Either way, users still can’t drag Review by hand.

[[details]]

```ts app
// an all-day event, January 5 to 7, with editable: false
event.moveDates({ days: 1 })
event.setStart('2026-01-04')
event.setEnd('2026-01-09')
```

```text result
No change, for all three. eventChange fires anyway.
setEnd(null), setAllDay(false), setProp and setExtendedProp do work.
```

`startEditable: false` blocks `moveDates`, `setStart(..., { maintainDuration: true })`, and same-duration `setDates`. `durationEditable: false` blocks `moveStart`, `moveEnd`, plain `setStart`, `setEnd`, and duration-changing `setDates`. `EventImpl.mutate` passes synthetic overrides commented `"HACK. always allow API to mutate events"`, trying to bypass calendar and source lock flags, yet the event's own settings still compile on top and win. Removing those permission checks saved about 50 B in an isolated comparison.

::: decided p3-api-moves-locked | What should `editable: false` prevent? | A. Only user drags and resizes.

**Decided 2026-12-29.** App code can move Review directly or along with Prep. The meetings stay two days apart. Document the v7 change for apps that relied on the lock to block their own API calls.

[Post-release GitHub checklist](../event-editing-plan.md#d18-after-release)

:::

### D19 · Dragging an event before its room has loaded

The app uses **ordinary `timeGridWeek` with Scheduler installed**. Each column is a day. The 9 am booking has loaded and appears in its day column. Its only assignment is `resourceId: 'zz'`, but the resource list contains only rooms A and B.

The developer enables dragging with `editable: true` and writes `eventAllow: () => false` to reject every drop. Drag the booking to 10 am. In 7.2.0 Scheduler skips the callback for this booking, so the move succeeds.

[[example]]

**Why the view matters.** In `resourceTimeGridWeek`, a booking assigned only to ZZ has no room column and ordinarily won’t appear. A booking assigned to both A and ZZ can appear in A’s column. Scheduler checks A but skips ZZ.

The missing ID can be temporary while resources load, or permanent if the server never returns ZZ.

[[details]]

The [recorded test](../event-editing-plan.md#b4-an-event-in-a-resource-that-isnt-loaded-skips-validation) called Scheduler’s validator directly with a one-day move and a constraint that rejects every move. The 9 am example illustrates the same skipped check using a callback.

| The event's `resourceIds` | Resources loaded | Drag result when every check refuses |
|---|---|---|
| `['a']` | a, b | refused |
| `[]` | a, b | refused |
| `['zz']` | a, b | **allowed** |

A selection started in a resource that is removed mid-selection stays unvalidated either way and is pinned as-is, because validating it would pass `resource: null` to `selectAllow`, a shape no `selectAllow` callback receives today.

::: decided p3-unloaded-resource | How should Scheduler validate a drag when a room is missing? | A. Check each missing room by ID.

**Decided 2026-12-29.** Use each distinct resource ID in the proposed change even when its resource data hasn’t loaded. Check bookings in the same room and unassigned events for conflicts. Use calendar settings and business hours together with any source and event overrides.

Call `eventAllow` once per missing ID after checking loaded resources. Omit `info.resource` for those calls. In the example above, the callback now rejects the move and the booking stays at 9 am.

:::

### D20 · Selecting time over a meeting with a room

In ordinary `timeGridWeek` with Scheduler installed, a user tries to select the 9 am hour over an existing meeting. The app sets `selectable: true`, `selectOverlap: false` and `eventOverlap: false`. There are no room columns, so the user can’t see whether the meeting has a room assignment. That invisible difference changes whether the selection succeeds.

[[example]]

In 7.2.0 and on the branch, a selection without a room checks only unassigned events. A booking with a room checks both that room and unassigned events. Without Scheduler, both selections above are refused.

[[details]]

| What the user does | Onto | Today |
|---|---|---|
| selects | an event in no resource | refused |
| selects | an event in resource a | **allowed** |
| drags an event that is in resource a | an event in no resource | refused |
| drags an event that is in no resource | an event in resource a | **allowed** |

Today the unassigned group sees only unassigned events. Each room sees its own events plus unassigned events. That makes the result depend on which event the user moves.

::: decided p3-no-resource-view | Which events should an unassigned event or selection check for overlap? | Treat unassigned events and selections as spanning every resource for overlap checks.

**Decided 2026-12-29.** With overlap disabled, moving a Room A meeting onto an unassigned meeting is refused. Moving the unassigned meeting onto Room A must also be refused. An unassigned selection over either meeting is refused too.

Keep separate rooms independent. Room A and Room B can still use the same time. The rule changes overlap checks only. It leaves resource assignments and rendering alone.

:::

### D21 · A warning that sends developers to the wrong method

In Scheduler’s `resourceTimeGridDay`, a meeting appears in Room A’s column. A developer wants it in Room B and calls `event.setProp('resourceId', 'b')`. FullCalendar rejects the call and suggests `setExtendedProp`. Following that advice changes a custom field and leaves the meeting in Room A.

[[example]]

Both options keep rejecting `setProp` for `resourceId` and `resourceIds`. The difference is the advice in the console. The developer still needs to call `event.setResources(['b'])` to move the meeting.

[[details]]

The plan calls for one warning per refused call, no `eventChange` and a separate commit with a 70 B limit. The 60 B estimate comes from an isolated code comparison.

::: decided p3-setprop-warning | Is the corrected warning worth the extra Scheduler code? | A. Recommend `setResources` in the warning.

**Decided 2026-12-29.** Keep rejecting `setProp` for both `resourceId` and `resourceIds`. Warn once per call, direct developers to `setResources` and fire no `eventChange`. The estimated cost is 60 compressed bytes in Scheduler only.

:::

### D22 · How much drag and resize code to change

A user drags Review from Monday to Wednesday in the same calendar. While the pointer rests over Wednesday, the app updates `eventColor`. On release, 7.2.0 reports a transfer between calendars. An app that saves moves in `eventDrop` can miss the change entirely.

[[example]]

Phase 3 checks the calendar’s identity in six places so an option update no longer makes it look like a different calendar. An earlier proposal also reorganized the classes that track gestures, preview changes and commit them. All the Phase 3 fixes work without that rewrite.

[[details]]

Review also uncovered state subtleties the proposed rewrite missed, including resizes that leave and return, differing `SET_EVENT_DRAG` and `UNSET_EVENT_DRAG` sequences for local drops versus transfers, plugin `eventDrop` fields computed after store updates, and differing times when drags and resizes snapshot group members. The existing handlers can already be driven directly in Node tests. A future rewrite would make sense if a second caller needs drop logic without a pointer (such as keyboard dragging or FullGrid's pointer layer).

::: decided p3-drag-resize | Should Phase 3 also rewrite the drag and resize classes? | A. Fix the bugs in the existing classes.

**Decided 2026-12-29.** Use the stable `CalendarApi` reference in all six calendar identity checks. Changing an option during a drag must keep a local drop local. Preserve the existing gesture handling, callback timing and animations. Revisit restructuring when a concrete feature needs it.

**[End-of-plan follow-up](../refactor-phasing.md#end-of-plan-ticket-checklist).** Create a planning ticket for the broader rewrite even if there is no immediate need to implement it.

:::

## Phase 4: the data lifecycle

`setOption` replaces earlier values. Changing an option that moves the view's dates now fetches for those dates. A calendar recovers after an app's own code throws. Two questions are under [Answer these first](#answer-these-first).

### D23 · When a theme loses styles after an option change

A React developer forks a theme by copying its component files into the app and uses the component in `dayGridMonth`. The component passes event CSS classes as props. The app calls `calendar.setOption('eventClass', 'b')`. In 7.2.0 the theme classes remain alongside `b`. Under the Phase 4 replacement rule, only `b` remains.

[[example]]

Copied components pass theme settings as ordinary props. FullCalendar can’t distinguish them from the app’s own values. Replacing the entire `views` map can also remove the theme’s view overrides. Themes registered as plugins keep their defaults.

[[details]]

Vanilla theme forks are unaffected because they register as plugin modules with `optionDefaults` and `views`. Changing framework theme generators to pass themes as plugins would still miss copies already committed in users' repositories, and would also alter how app props override theme props and icon defaults.

::: decided p4-theme-props | Should the replacement rule also apply to copied components? | A. Replace the supplied option and document the behavior.

**Decided 2026-12-29.** Developers own the fork. Edit internal styles and class hooks directly in the copied theme files. A caller can still style the outer calendar through the existing `className` and `scopeClass` merges. Keep those exceptions narrow.

Document that `setOption` replaces the supplied class option, and setting `views` replaces the whole map. The existing root-to-view merging rule stays intact.

:::

### D24 · Changing time zones while rooms are loaded

A Resource Timeline uses a `resources` function with `refetchResourcesOnNavigate: true`. The server uses the requested dates and time zone to decide which rooms to list. The app changes `timeZone` from New York to Paris. In 7.2.0 events reload, but the room rows still show the New York results.

[[example]]

A `resources` function that depends on the date range receives the time zone too. Its answer can change when local midnight moves, even if the calendar displays the same date labels.

[[details]]

This gap also showed up in Phase 4's randomized lifecycle tests as the only failing resource-freshness check after a `timeZone` change. It sits outside Phase 4's current scope and applies only to resource sources that take a date range (such as when `refetchResourcesOnNavigate` is enabled).

::: decided p4-timezone-resources | Should a time-zone change also refresh rooms for the visible dates? | A. Defer automatic resource refetching to a future planning ticket.

**Decided 2026-12-29.** Phase 4 keeps the current behavior. Changing `timeZone` refetches events. Apps that also need fresh resources can call `refetchResources()`.

**[End-of-plan follow-up](../refactor-phasing.md#end-of-plan-ticket-checklist).** Create a ticket for automatically refetching date-dependent resources when the time zone changes.

:::

### D25 · Showing familiar meetings while the calendar reloads

A three-day calendar shows a daily recurring meeting. With `progressiveEventRendering` off, the app visits June 1–3, then June 4–6, and repeats the sequence. On the last visit a server request is slow. Should changing `visibleRange` show meetings from the earlier visit while `gotoDate` still leaves some days blank?

[[example]]

Navigation rebuilds recurring meetings for the new dates. The proposed `visibleRange` change keeps meetings from earlier visits. Both paths show the same events after loading. In 11 tested sequences, the new path showed more occurrences in five and the same number in six.

[[details]]

With `progressiveEventRendering` off (the default), the calendar holds the previous events until every source answers. The comparison changes dates through `gotoDate` in 7.2.0 and through `visibleRange` in the proposed Phase 4 code.

| Sequence | 7.2.0, by `gotoDate` | After, by `visibleRange` |
|---|---|---|
| A daily RRULE, moving June 1, June 4, June 1, June 4 | June 4 | June 4, 5, 6 |
| A recurring event beside a function source, moving July, August, back to July | nothing | July 1, 2, 3 |
| `refetchEvents()` in August, then moving to July | nothing | July 1, 2, 3 |
| July's request fails, August's fails, then moving back to July | nothing | July 1, 2, 3 |
| July, then August with `progressiveEventRendering` on and turned off while August loads, then back to July | nothing | July 1, 2, 3 |

Across 11 tested sequences, these 5 draw more recurring days while loading, 6 draw the exact same days, and none draws fewer. Every extra day shown matches what the view displayed on its earlier visit to those dates and what both paths draw when `progressiveEventRendering` is on.

Two ways to match `gotoDate` while loading were prototyped and dropped. Trimming cached occurrences to the last settled range when a wait starts added 70 B (116 B with resources) and hid valid occurrences that 7.2.0 draws after moving one day forward and one day back. Re-expanding held events with 7.2.0's bounds added 147 B (232 B with resources), called recurrence plugins again solely for the loading state, created a new store object in 13 of 100 navigation runs, and was verified only for built-in and RRULE rules.

::: open p4-early-occurrences | Is it OK for an option change to show cached meetings sooner than navigation? | A

[[A]] Show cached meetings immediately

Cover the difference with tests. Users see known bookings sooner, with no extra code. Two ways of visiting the same dates can look different while loading.

[[B]] Match navigation while loading

Run recurrence calculations again just for the loading state. The prototype added 147 compressed bytes, or 232 with resources.

:::

### D26 · When an app error leaves the calendar loading forever

An app shows a spinner until FullCalendar calls `loading(false)`. The server returns events, but the app’s `eventDataTransform` throws while processing one of them. Even with the basic Phase 4 fix for calendar freezes, the spinner can stay on forever.

[[example]]

The third review found six cases like this. A thrown error can also lose a data source, discard another request’s reply or leave later events in the wrong time zone. Together the safeguards cost 146 compressed bytes, or 153 with resources.

[[details]]

| Fix | Size (standard / with resources) | Without it |
|---|---|---|
| Mark a source failed when its fetch function throws | 42 B / 30 B | a newly added source is lost, or dates become unreachable |
| Same guard for a `resources` function | 0 / 35 B | the same for resources |
| Mark a source settled when processing its response throws | 28 B / 20 B | `loading` stays on after `eventDataTransform` throws |
| Keep queued fetch responses when another action throws and rolls back | 26 B / 18 B | an arriving response is lost and `loading` stays on |
| Restore the event time zone when a zone-change action throws | 16 B / 2 B | a rejected `timeZone` change still alters the times of events added later |
| Catch and keep errors from each side-effect callback (such as `loading`) | 14 B / 9 B | one callback error hides an earlier error and stops remaining effects |

The individual estimates differ from the combined cost because the guards share code.

::: open p4-third-review | Should Phase 4 include all six fixes? | A

[[A]] Keep all six safeguards

Including the agreed retry change and other Phase 4 savings, the standard bundle is projected to grow by 4 bytes and the resource build to shrink by 12.

[[B]] Drop the two rarest safeguards

Save about 26 bytes on queued replies and 35 in Scheduler on resource errors. A failed update could still lose a reply, and a throwing resource function could still lose its source.

:::

## Outside the plans

Places where earlier work on the branch already differs from 7.2.0, or adds bytes, outside the four plans. Re-checking the plans on 7.2.0 turned these up. None was a deliberate decision.

### D27 · A meeting disappears when you go back one day

A three-day calendar shows a daily 9 am meeting from a local array. A second event source fetches data from a slow server. With `progressiveEventRendering` off, the app calls `gotoDate('2026-05-31')` from June 1–3. On the refactor branch May 31 looks free until the server responds, even though the daily meeting is already known.

[[example]]

FullCalendar 7.2.0 keeps some occurrences just outside the previous view. The branch keeps only those touching the previous dates. The difference disappears when the request finishes or fails, but someone could try to book that hour in the meantime.

[[details]]

This happens with `progressiveEventRendering: false`, the default. It comes from earlier changes on the branch. The [Phase 4 caching question](#p4-early-occurrences) covers a different case where the proposed code shows extra valid occurrences sooner.

```ts app A three-day view of June 1
// a daily 09:00 event in an array, beside a function source
calendar.gotoDate('2026-05-31')   // the function hasn't answered yet
```

Starting from a 3-day view of June 1 to 3, while the next fetch is still in flight, here is what each version draws.

| Move | 7.2.0 draws | The branch draws |
|---|---|---|
| to May 31 | May 31, June 1, 2 | June 1, 2 |
| to June 2, back to June 1 | June 1, 2, 3 | June 2, 3 |
| a daily RRULE, to June 4 | June 4 | nothing |

::: open x-edge-starts | Should the branch wait for a fix for these missing meetings? | A

[[A]] Fix missing meetings before landing the branch

Open a separate ticket to keep every valid occurrence 7.2.0 already shows, including while loading. The size of the fix is still unknown.

[[B]] Accept the temporary gap

Keep the simpler calculation and allow a brief blank day on slow connections.

:::

### D28 · A click on the edge of a right-to-left slot

A right-to-left Timeline uses `slotDuration: { days: 1.5 }`. The user clicks just inside the August 12 slot, almost exactly on its edge. FullCalendar 7.2.0 reports August 11. The branch reports August 12. This happened at 335 of 3,611,888 tested pointer positions.

[[example]]

The pixel calculation can land a tiny fraction below zero. The calendar then subtracts a fractional number of days. In 7.2.0 it drops the fraction after adding to the date. The branch drops the fraction first. For example, subtracting half a day from August 12 gives August 11 in 7.2.0 and August 12 on the branch.

[[details]]

The measured example used a 34-day view from July 24, 2024 and 33.3 px per slot. A fractional `slotDuration` or `snapDuration` could expose the issue. Phase 2 falls back to a whole slot for a fractional-day snap. The slot itself can still span a fractional number of days.

Previously `slotMinTime: { days: -0.5 }` produced 48 slots in one version and 24 in the other. The [slot bound decision](#slot-bound-days) already settles that case. Both will use 12 hours before midnight.

::: open x-negative-part-day | Which rounding rule should we keep? | A

[[A]] Keep the branch’s rounding

A click at this boundary reports the date of the slot under the pointer.

[[B]] Restore 7.2.0 rounding

Preserve the old arithmetic, including the one-day error at these boundaries.

:::

### D29 · Clearing an option with `undefined`

An app sets Monday as the first day of the week in `dayGridMonth`. Later it calls `calendar.setOption('firstDay', undefined)` expecting to restore the locale’s default. Neither version restores it. In 7.2.0 the call can leave the whole calendar unresponsive.

[[example]]

In 7.2.0 the conversion depends on the option. For example, `weekends` becomes `false` and `eventDisplay` becomes the string `"undefined"`. The branch stores the value directly, just as both versions do for initial options.

[[details]]

```ts app
calendar.setOption('weekends', undefined)
calendar.setOption('firstDay', undefined)
```

| Option | 7.2.0 | The branch |
|---|---|---|
| `weekends` | `false` | `undefined` |
| `eventDisplay` | the string `"undefined"` | `undefined` |
| `firstDay` | throws, and the calendar stops responding | `undefined` |

Passing `undefined` in initial calendar options already stores `undefined` on both 7.2.0 and the branch. Falling back to each option's default is tracked separately in the architecture repo ticket `bugs/options-explicitly-undefined.md`.

::: open x-setoption-undefined | What should happen until the default-reset fix is ready? | A

[[A]] Store undefined directly for now

Avoid the crash and accidental conversions. Apps still need to supply the desired default explicitly.

[[B]] Restore the old conversions

Retain compatibility for apps relying on them, including the risk of a crash.

[[C]] Restore option defaults now

Address both initial and updated options together, bringing a separate ticket into this release.

:::

### D30 · When a room ID is also a JavaScript property

A Resource Timeline lists workshops with their benches nested underneath. The app sets `resourcesInitiallyExpanded: false` so only workshops appear at first. One workshop has the ID `constructor`, a property ordinary JavaScript objects inherit. FullCalendar 7.2.0 drops the workshop as a duplicate. The branch keeps it but shows its benches immediately.

[[example]]

Phase 3 fixes crashes during dragging and selection. Three issues remain. The tree can open unexpectedly, looking up an absent `constructor` can throw, and a loaded `__proto__` can break `getResources()`.

[[details]]

The following comparison is before Phase 3 for IDs such as `constructor`, `toString` and `valueOf`.

| Scenario | 7.2.0 | The branch |
|---|---|---|
| Such a resource is given | dropped without a warning | kept |
| An event names it | throws | throws |
| It is loaded, with no event in it | fine, since it was dropped | **throws on every drag and selection** |

Three bugs remain on the branch after Phase 3.

- Loading a `__proto__` resource corrupts the resource store's prototype, exposes internal field names as resources, and makes `getResources()` throw.
- Calling `getResourceById('constructor')` (or `event.getResources()` for an event naming it) throws when no such resource is loaded.
- A loaded `constructor` resource with children displays them expanded even when `resourcesInitiallyExpanded` is `false`, because row expansion lookups use a plain object.

Two of those three bugs (the `__proto__` crash and the auto-expanded `constructor` children) are new on the branch because 7.2.0 dropped those resources before they reached the store.

::: open x-proto-resource | Should all three resource lookup bugs be fixed before the branch lands? | A

[[A]] Fix all three lookups before landing the branch

Open a separate resource-store ticket. Use lookups that separate room IDs from inherited properties. This also covers two regressions exposed by keeping these rooms.

[[B]] Defer the lookup fixes

Land the editing changes sooner. Apps using these uncommon IDs can still encounter crashes.

:::

### D31 · Reading an event title twice

An app passes an `events` array with one meeting. Its `title` is a JavaScript getter, so reading it runs code. In this deliberately unusual example the first read returns “Draft” and the second returns “Final”. Which title appears depends on how often FullCalendar reads the object.

[[example]]

The branch reads each event once to parse it and again to match it against future `events` arrays. That lets the calendar preserve event identity between updates. Ordinary data like `{ title: 'Review' }` gives the same result either way.

[[details]]

This double read comes from `data-sources/reconcile.ts` in an earlier phase on the branch, which lets events keep their internal identity and `EventApi` instances across updated `events` arrays. Only an event input with a side-effecting or stateful getter can observe the difference.

::: open x-events-read-twice | Should we change the array handling to guarantee one read? | A

[[A]] Keep reading each event twice

No known app depends on a getter that changes its answer between reads.

[[B]] Read each event once

Restore 7.2.0 behavior for changing getters. This requires changing the code that matches events across updates.

:::

### D32 · Preact 10 code in the vanilla download

A site loads the vanilla `fullcalendar` bundle, which includes Preact 11. Other apps import the Preact packages and supply their own Preact 10 or 11. The refactor shares compatibility code across both builds, so vanilla users download Preact 10 code they can never run.

[[example]]

A build-time switch would let the bundler remove the unused code from vanilla. The estimated saving is **about 400 compressed bytes**. It hasn’t been measured in a real build yet.

::: open x-preact10-switch | Should the vanilla build strip out the Preact 10 code? | A

[[A]] Add the switch if a build confirms the saving

Reduce the vanilla download. Test both builds to make sure the standalone packages still support Preact 10 and 11.

[[B]] Keep one build path

Avoid an extra build setting and accept the unused bytes in vanilla.

:::
