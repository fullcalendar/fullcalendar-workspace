# Phases 1 to 4: what to decide

[[standalone]]

Every question the four phase plans leave to you, each with an example, what the release does, the choices, the cost and my pick. Written December 27, 2026.

## Decisions for you

[[decisions]]

**How to answer.** Tell me the answers in chat, by title or by number. "All your picks" is a fine answer for a section. I record each one here and in its plan.

**"Today" means 7.2.0,** the latest stable release. Every result marked "today" was run on it, unless the text says otherwise.

**"The branch"** is this refactor branch, including earlier phases already landed on it.

**"The review"** is the independent review each plan went through, three rounds for most.

**Sizes** are min+gzip, for the standard bundle unless a second figure is given for the bundle with the resource plugin.

| Phase | Plan | What it is |
|---|---|---|
| 1 | [event-placement-plan.md](../event-placement-plan.md) | How events are stacked and hidden behind "+more" |
| 2 | [time-axis-plan.md](../time-axis-plan.md) | The slots of Timeline and TimeGrid, and a view with no valid date |
| 3 | [event-editing-plan.md](../event-editing-plan.md) | `setProp`, the API's date methods, and validation of drags and selections |
| 4 | [data-lifecycle-plan.md](../data-lifecycle-plan.md) | Options, fetching, and errors thrown by an app's own code |

## Answer these first

These six decisions change what gets built. The other sections are confirmations and follow-up tickets, and don't hold up any work.

### Phase 2: hours past midnight at the edge of the view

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

### Phases 1 and 2: a slot bound with a `days` part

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

### Phase 3: the order the overlap and allow callbacks are asked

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

### Phase 3: a field given as `null` or `undefined`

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

### Phase 4: does `views` keep joining?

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

### Phase 4: asking again after a failed fetch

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

### The list view step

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

### A hidden event that sorts before a shown one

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

### A test of DOM that nobody sees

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

### A zero-height event removes a row's limit

That mounted-event capacity (from `dayMaxEvents: true`) is worked out by dividing the row's height by an event's height. If one event wrapper measures 0px tall, the result is `Infinity`, and because capacity never shrinks, it stays infinite. The row then mounts every event it has.

Nothing shows wrongly, because the pixel limits still apply. A row with hundreds of events gets slow. Phase 1 leaves it exactly as it is.

::: decided p1-zero-height | File a separate ticket for a 0px event removing the DayGrid mount limit? | Yes, ticket written

**Decided 2026-12-28.** It gets its own ticket and the placement step leaves the code as it is. The ticket is `planning/bugs/daygrid-zero-height-mount-limit.md` in the `fullcalendar-architecture` repository.

:::

## Phase 2: the time axis

Where today's code already gets the right result, its behaviour stays unchanged. Phase 2 fixes timeline slots that are missing, miscounted, or unclickable; a TimeGrid where `slotDuration` doesn't evenly divide the visible hours; and a view with no valid date.

Each decision changes what a calendar shows or reports. The decision on grouping and precision came after the review.

### A slot that sticks out of the view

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

### A hidden day inside a slot of several days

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

### Dates inside a month or year slot

Inside a month or year timeline slot, fractional dates are positioned as if every month had 30 days. In a year view of 1-month slots, August 31 lands 7% into September. The existing default rounds events to whole slots first. The now indicator shifts when `nowIndicatorSnap: false`. The new day and time precision modes will need real calendar boundaries before they can show detail inside these slots.

A mixed-unit `slotDuration`, such as `{ months: 1, days: 15 }`, hits that same 30-day arithmetic at every slot boundary, where it loses events: 118 of 15,653 in random test runs.

::: open p2-month-slots | Leave 30-day month/year slot positioning unfixed in phase 2? | yes, with `it.fails` tests

Two earlier attempts to fix this shifted event edges that are right today. The month-slot bug only moves the now indicator a few pixels with a non-default option, and the mixed-unit bug only affects a `slotDuration` nobody is known to use. Phase 2 does still fix clicks in a month slot clipped by the view range or `validRange`.

:::

### A click in a last slot that is cut short

```ts app TimeGrid
slotMinTime: '09:00',
slotMaxTime: '10:15',
slotDuration: '00:30',
```

::: pair

```text result
A click at 10:00 selects 10:00 to 10:30,
past the maximum.
An event at 10:00 is drawn 40px below
the 10:00 line.
```

```text wanted
A click at 10:00 selects 10:00 to 10:15.
A click on or below the 10:15 line does
nothing.
An event at 10:00 is on the 10:00 line.
```

:::

The third slot is drawn 30 minutes tall, though only its first 15 minutes are inside the maximum:

<div class="night">
<div><b>Slot</b><span class="wide">09:00</span><span class="wide">09:30</span><span class="wide">10:00</span></div>
<div><b>Real time</b><span class="wide">09:00 to 09:30</span><span class="wide">09:30 to 10:00</span><span>10:00 to 10:15</span><span class="off">past 10:15</span></div>
<div><b>A click today selects</b><span class="wide">09:00 to 09:30</span><span class="wide">09:30 to 10:00</span><span class="wide wrong">10:00 to 10:30, from either half</span></div>
<div><b>A click after selects</b><span class="wide">09:00 to 09:30</span><span class="wide">09:30 to 10:00</span><span class="ok">10:00 to 10:15</span><span class="off">nothing</span></div>
</div>

::: open p2-last-slot-click | In a cut-short final TimeGrid slot, should clicks clamp to `slotMaxTime` and ignore below it? | yes

The misplaced event is a v7 regression and is fixed either way. It doesn't require an uneven `slotMaxTime`: `slotMinTime: '07:30'` with 1-hour slots draws a 23:30 event 48px too low today.

:::

### What the API reports with no valid date

A calendar can have no date to show, for example when `validRange` holds only hidden days. Today that throws (#7930). After, the view draws its days, all disabled.

::: open p2-no-valid-date | When a view has no valid dates, what should `view.activeStart`, `view.activeEnd` and `datesSet` report? | both the current range's start

- **Both set to the view's current range start (the plan).** Because start and end are equal, the active range is empty. Public types don't change, and an app that loads data for the range loads nothing.
- **`null`.** More accurate, but it changes public types in a minor release.

:::

### A `visibleRange` of only hidden days

::: open p2-visible-range-hidden | Should a `visibleRange` of only hidden days stay an error? | yes, with a message that says so

Here the app explicitly asked for dates that can't be shown, so there is no fallback range to draw. Today it throws from deep inside with an unhelpful message. `validRange` is different: there the view still has dates to render, just none of them valid.

:::

### #7930 waits for phase 4

The fix for #7930 (a view with no valid date) is part of phase 2. Built before phase 4, a calendar that gets a valid date back through `setOption` would show no events until the next navigation, because today an option that moves the dates fetches nothing. Phase 4 fixes that.

::: open p2-7930-order | Build phase 4 before phase 2 so #7930 can refetch on `setOption`? | yes

So the build order is phase 1, phase 4, phase 2, with phase 3 at any point.

:::

## Phase 3: event editing

Six bug fixes in `setProp`, the API's date methods and validation. The first two questions are under [Answer these first](#answer-these-first).

### The API and an event that isn't editable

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

`startEditable: false` and `durationEditable: false` each block some of the calls. In a group, `moveDates` on one event leaves a locked group member behind.

::: open p3-api-moves-locked | Should the API's date methods move an event with `editable: false`? | yes, locked group members too

The code's own comment says "HACK. always allow API to mutate events". `editable` is meant to control what the user can drag, not programmatic API calls. v6.1.22 had the same bug, so fixing it is still a behaviour change.

:::

### An event in a resource that isn't loaded

With the scheduler plugin, drag validation checks an event once per resource it belongs to. If an event's resource isn't loaded, validation skips it completely.

| The event's `resourceIds` | Resources loaded | Drag result when every check refuses |
|---|---|---|
| `['a']` | a, b | refused |
| `[]` | a, b | refused |
| `['zz']` | a, b | **allowed** |

This happens in non-resource views while `resources` is still being fetched, and whenever an event references a resource ID that was never loaded.

::: open p3-unloaded-resource | How should drag validation check an event whose resource isn't loaded? | call `eventAllow` with no `info.resource`

- **Validate each unloaded resource separately, with `info.resource` left out (the plan and the review).** Uses the calendar's settings, checks overlap against events in that unloaded resource (and unassigned events), and calls `eventAllow` once per unloaded resource with no `info.resource`.
- **Check it as if it had no resource,** with no extra call.

A selection in a resource that was removed stays unchecked either way. That behaviour is pinned, not changed.

:::

### Selections and events in a view without resources

In dayGrid, timeGrid or list, with the scheduler plugin, `selectOverlap: false` and `eventOverlap: false`:

| What the user does | Onto | Today |
|---|---|---|
| selects | an event in no resource | refused |
| selects | an event in resource a | **allowed** |
| drags an event that is in resource a | an event in no resource | refused |
| drags an event that is in no resource | an event in resource a | **allowed** |

Without the scheduler plugin, all four are refused.

::: open p3-no-resource-view | Keep how non-resource views handle overlap with resource events, and pin it? | yes

It may be intended: a selection or event with no resource doesn't check against events assigned to a resource. Changing it would be a behaviour change nobody asked for.

:::

### The warning for `setProp('resourceId')`

`setProp('resourceId', …)` and `setProp('resourceIds', …)` are refused, with a warning that says to use `setExtendedProp`. The right method is `setResources`.

::: open p3-setprop-warning | Fix the `setProp('resourceId')` warning to name `setResources` (60 B more in scheduler)? | yes

One warning per refused call, for both fields, with no change event.

:::

### Drag and resize

An earlier outline restructured the drag and resize classes. The plan leaves them alone.

::: open p3-drag-resize | Leave the drag and resize classes as they are? | yes

The six bug fixes in phase 3 don't need that restructuring. Say so if you want it back.

:::

## Phase 4: the data lifecycle

`setOption` replaces earlier values. Changing an option that moves the view's dates now fetches for those dates. A calendar recovers after an app's own code throws. Two questions are under [Answer these first](#answer-these-first).

### `setOption` on a copied theme component

A theme given as a plugin keeps its values when `setOption` replaces the developer's. The shadcn and MUI components, and the React, Preact, Angular and Vue forks, pass the theme as props. The calendar can't tell those from the app's own props.

```ts app On a calendar from a copied theme component
calendar.setOption('eventClass', 'b')
```

::: pair

```text result
theme-top theme-dayGrid b
```

```text wanted
b
```

:::

Because `setOption` now replaces prop values, the theme's `theme-top` and `theme-dayGrid` classes are dropped. `setOption('views', map)` likewise replaces the whole `views` map, dropping the theme's view overrides with it.

::: open p4-theme-props | Accept that `setOption` replaces class and `views` props on copied theme components? | yes, with a docs note

- **Accept (the plan and the review).** The docs for shadcn, MUI, and forked themes explain that calling `setOption` for a class option or `views` replaces the theme's values, so pass the value as a component prop instead.
- **Hold the `setOption` change** until those components pass their theme as a plugin. Even then, that can't reach copies already in users' repositories.

:::

### A `timeZone` change and resources

Changing `timeZone` refetches events, but does not refetch resources, even though a `resources` function receives `timeZone` in its argument. Same today.

::: open p4-timezone-resources | Should a `timeZone` change refetch resources too? | yes, as its own ticket

Not in this plan. Applies to resource sources that take a date range (for example, when `refetchResourcesOnNavigate` is on).

:::

### Recurring events drawn before a fetch answers

With `progressiveEventRendering` off (the default), the view keeps drawing the events it had before a fetch started, until every source has answered. Navigation (`gotoDate`, `next`, `prev`) re-expands recurring events from scratch for only the new dates. Phase 4's date-option path (`visibleRange`, `dayCount`, etc.) adds occurrences for the new dates without clearing occurrences from earlier visits.

So when a date option returns to dates the view has shown before, and a fetch is still in flight, those cached recurring occurrences appear right away, where navigation draws nothing or fewer days until the fetch answers.

In a 3-day view, each row shows what is drawn while the last request is still in flight:

| Sequence | 7.2.0, by `gotoDate` | After, by `visibleRange` |
|---|---|---|
| A daily RRULE: June 1, June 4, June 1, June 4 | June 4 | June 4, 5, 6 |
| A recurring event beside a function source: July, August, back to July | nothing | July 1, 2, 3 |
| `refetchEvents()` in August, then to July | nothing | July 1, 2, 3 |
| July's request fails, August's fails, back to July | nothing | July 1, 2, 3 |
| July; August with `progressiveEventRendering` on, turned off while August loads; back to July | nothing | July 1, 2, 3 |

The first row, as days. The view is back on June 4 to 6 and the request for those dates hasn't answered:

<div class="night">
<div><b>Day</b><span>June 4</span><span>June 5</span><span>June 6</span></div>
<div><b>7.2.0, by <code>gotoDate</code></b><span class="event">drawn</span><span class="none">waits for the answer</span><span class="none">waits for the answer</span></div>
<div><b>After, by <code>visibleRange</code></b><span class="event">drawn</span><span class="event">drawn</span><span class="event">drawn</span></div>
</div>

Eleven sequences were tested. These five draw more, six draw the same on both, and none draws fewer. The extra days are the ones the view showed on its earlier visit to those dates, and the same days both paths draw with `progressiveEventRendering` on. Once the fetch answers, both draw the same.

::: open p4-early-occurrences | Accept recurring events showing earlier while a date-option fetch is in flight? | yes

- **Accept (0 B).** Tests put this behaviour on record.
- **Make the option path match navigation while loading.** Two ways were tried, and neither is proposed:
  - Trim cached occurrences to the last settled range when a wait starts: 70 B more (116 B with resources). **Rejected.** It hides valid occurrences 7.2.0 draws: after moving one day forward and one day back, a day is missing.
  - Re-expand held events using 7.2.0's bounds when a wait starts: 147 B more (232 B with resources). It calls recurrence plugins again just for the loading state, and was only verified for the rules tested, not arbitrary recurrence plugins.

:::

### What the third review asked for

The third review found six edge cases where an error thrown by app code (such as a fetch function or callback) can lose a source, leave `loading` stuck on, or corrupt state. Fixing all six costs 146 B more (153 B with resources). Even with them, phase 4 leaves the standard bundle 8 B smaller than before the phase, and 32 B smaller with the resource plugin.

| Fix | Size (standard / with resources) | Without it |
|---|---|---|
| Mark a source failed when its fetch function throws | 42 B / 30 B | a newly added source is lost; dates that can't be reached |
| Same guard for a `resources` function | 0 / 35 B | the same for resources |
| Mark a source settled when processing its response throws | 28 B / 20 B | `loading` stays on after `eventDataTransform` throws |
| Keep queued fetch responses when another action throws and rolls back | 26 B / 18 B | an arriving response is lost, and `loading` stays on |
| Restore the event time zone when a zone-change action throws | 16 B / 2 B | a rejected `timeZone` change still changes the times of events added after |
| Catch and keep errors from each side-effect callback (such as `loading`) | 14 B / 9 B | one callback error hides an earlier error and stops remaining effects |

The parts don't add up to 146 B / 153 B because they share code.

::: open p4-third-review | Keep all six error-recovery fixes from the third review (146 B more)? | yes

- **Keep all six (the plan).**
- **Drop the two rarest cases,** if the bytes matter more: keeping queued responses through a rolled-back action (26 B), and catching throws from a `resources` function (35 B, scheduler only).

:::

## Outside the plans

Places where earlier work on the branch already differs from 7.2.0, or adds bytes, outside the four plans. Re-checking the plans on 7.2.0 turned these up; none was a deliberate decision.

### Recurring events at the view's edge, while a request is out

When expanding a recurring event, 7.2.0 keeps extra occurrences that start just outside the view's date range (for example, a day before or after). The branch keeps only occurrences that touch the view's dates. Users only see the difference while a fetch is in flight and `progressiveEventRendering` is off.

```ts app A three-day view of June 1
// a daily 09:00 event in an array, beside a function source
calendar.gotoDate('2026-05-31')   // the function hasn't answered yet
```

Starting from a 3-day view of June 1 to 3, while the next fetch is still in flight:

| Move | 7.2.0 draws | The branch draws |
|---|---|---|
| to May 31 | May 31, June 1, 2 | June 1, 2 |
| to June 2, back to June 1 | June 1, 2, 3 | June 2, 3 |
| a daily RRULE, to June 4 | June 4 | nothing |

The first row, as days. The view moves back one day while a request is out:

<div class="night">
<div><b>Day</b><span>May 31</span><span>June 1</span><span>June 2</span><span>June 3</span></div>
<div><b>The view before</b><span class="none">&nbsp;</span><span>in view</span><span>in view</span><span>in view</span></div>
<div><b>The view after</b><span>in view</span><span>in view</span><span>in view</span><span class="none">&nbsp;</span></div>
<div><b>7.2.0 draws</b><span class="event">09:00</span><span class="event">09:00</span><span class="event">09:00</span><span class="none">&nbsp;</span></div>
<div><b>The branch draws</b><span class="wrong">missing</span><span class="event">09:00</span><span class="event">09:00</span><span class="none">&nbsp;</span></div>
</div>

Once the request answers or fails, both draw the same days.

::: open x-edge-starts | Fix missing edge recurring occurrences while a fetch is in flight? | its own ticket, before the branch lands

While a request is out, the branch draws fewer valid occurrences than 7.2.0. Your rule is that a view should never miss a valid occurrence. The cost of a fix isn't measured yet.

:::

### A negative part-day count

When adding a negative fractional day count like −0.5 or −1.5 days, 7.2.0 and the branch drop the fraction differently (for example, January 5 plus −0.5 days is January 4 on 7.2.0 and January 5 on the branch). Two places show it:

- **`slotMinTime: { days: -0.5 }` on a one-day timeline:** 48 slots starting the day before on 7.2.0, 24 on the branch. Under the one reading of [the slot bound question](#slot-bound-days), both become "12 hours before midnight" and this difference goes away.
- **Right-to-left, a pointer on the exact floating-point pixel boundary just short of a slot's edge, with a snap of part of a day:** 7.2.0 reports a day earlier than the branch (335 of 3,611,888 tested pointer hits). The branch's date matches the cell the pointer is actually in.

::: open x-negative-part-day | Keep the branch's rounding for negative fractional days? | yes

The branch's date is the right one in the second case. The first is settled: [the slot bound question](#slot-bound-days) is decided, so `{ days: -0.5 }` means 12 hours before midnight on both. The second stays possible, because v7 still accepts a fractional `snapDuration`.

:::

### `setOption(name, undefined)` on a plain option

```ts app
calendar.setOption('weekends', undefined)
calendar.setOption('firstDay', undefined)
```

| | 7.2.0 | The branch |
|---|---|---|
| `weekends` | `false` | `undefined` |
| `eventDisplay` | the string `"undefined"` | `undefined` |
| `firstDay` | throws, and the calendar stops responding | `undefined` |

Neither falls back to the option's default. That is an older ticket (`bugs/options-explicitly-undefined.md` in the architecture repo), and passing `undefined` in initial calendar options already behaves the same way on both.

::: open x-setoption-undefined | Keep how the branch handles `setOption(name, undefined)` until that ticket is done? | yes

The branch's behaviour avoids crashes and `"undefined"` strings. Falling back to the option's default is the real fix, and belongs to that ticket.

:::

### A resource named `constructor`

The ids `constructor`, `toString`, `valueOf` and `__proto__` are names every JavaScript object already has.

| | 7.2.0 | The branch |
|---|---|---|
| Such a resource is given | dropped without a warning | kept |
| An event names it | throws | throws |
| It's loaded, with no event in it | fine: it isn't there | **throws on every drag and selection** |

Phase 3 fixes the throws for `constructor`, `toString` and `valueOf`, so those resources work with their rows and events. Three bugs remain on the branch: a loaded `__proto__` resource breaks `getResources()`, `getResourceById('constructor')` throws when no such resource is loaded, and a `constructor` resource shows its children even when `resourcesInitiallyExpanded` is off.

::: open x-proto-resource | Fix the remaining `Object.prototype` resource-ID bugs before the branch lands? | yes, as its own ticket in the resource store

Rare, but a crash. Two of the three are new on the branch: the `__proto__` resource and the `constructor` resource's children. 7.2.0 drops such resources, so it never gets that far.

:::

### An `events` array is read twice

The branch reads each event object in an `events` array twice: once to parse it, and a second time to keep a copy for matching events against future `events` arrays. 7.2.0 reads each object once. Only an event input with a getter can tell: a `title` getter that returns `"A"` on the first read and `"B"` on the second produces `"A"` on 7.2.0 and `"B"` on the branch.

::: open x-events-read-twice | Leave `events` arrays reading each event input twice? | yes

No real app is known to pass stateful getters on event inputs.

:::

### Preact 10 code in the vanilla bundle

Since 7.2.0 the vanilla bundle ships Preact 11, while the Preact packages accept Preact 10 or 11. The branch's small React-API compatibility module now carries code for both. About 400 B of it, by estimate, is for Preact 10 only and never runs in the vanilla bundle.

::: open x-preact10-switch | Add a build-time switch to drop Preact 10 code from the vanilla bundle? | yes, if the estimate holds once built

- **Yes.** Set one build-time constant for the vanilla build so the Preact 10 branches are removed. The Preact packages keep both.
- **No.** One build path, about 400 B more in the vanilla bundle.

:::
