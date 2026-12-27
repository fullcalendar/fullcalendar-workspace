# Phases 1 to 4: what to decide

[[standalone]]

Every question the four phase plans leave to you, each with an example, what the release does, the choices, the cost and my pick. Written December 27, 2026.

## Decisions for you

[[decisions]]

**How to answer.** Tell me the answers in chat, by title or by number. "All your picks" is a fine answer for a section. I record each one here and in its plan.

**"Today" means 7.2.0,** the latest stable release. Every result marked "today" was run on it, unless the text says otherwise.

**"The review"** is the independent review each plan went through, three rounds for most.

**Sizes** are min+gzip, for the standard bundle unless a second figure is given for the bundle with the resource plugin.

| Phase | Plan | What it is |
|---|---|---|
| 1 | [event-placement-plan.md](../event-placement-plan.md) | How events are stacked and hidden behind "+more" |
| 2 | [time-axis-plan.md](../time-axis-plan.md) | The slots of Timeline and TimeGrid, and a view with no valid date |
| 3 | [event-editing-plan.md](../event-editing-plan.md) | `setProp`, the API's date methods, and validation of drags and selections |
| 4 | [data-lifecycle-plan.md](../data-lifecycle-plan.md) | Options, fetching, and errors thrown by an app's own code |

## Answer these first

These six change what a step builds. The other sections are confirmations and tickets, and don't hold up any work.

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

The `-02:00` pulls the view's range back to 22:00 on March 31. An event anywhere on March 31 then counts as touching the view, and on a week axis an event is rounded out to its whole slot. So an event at noon on the day before the month fills April's first week. Without the `slotMinTime`, it isn't drawn.

At the far end of the month this doesn't happen today, and phase 2 keeps it from starting to.

::: open p2-edge-hours | Should those hours be empty? | leave them in this phase, and decide "empty" as its own later step

- **Leave both (the plan's proposal).** Nothing changes. Two `it.fails` tests put them on record. First slots that this phase brings back get the second form too.
- **Make them empty.** A step of its own after step 6: events are cut at the valid range and at the view's first day. The review favours this, and also agrees it doesn't belong in this phase.

Neither loses an event that belongs in the view. The question is whether an event from outside the valid range, or from the day before the view, should show.

:::

### Phases 1 and 2: a slot bound with a `days` part

A slot bound is a duration. Three pieces of code turn it into a time of day, and they disagree when it has a `days` part:

| Reader | `{ days: 0.5 }` | `{ days: 1, hours: 2 }` |
|---|---|---|
| The column's dates, the slot labels, a click's time | midnight | 02:00 the next day |
| The slot count, where a time is drawn | noon | 26 hours |
| What events are cut to | midnight | 04:00 the same day |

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
The canvas draws noon to midnight.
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
| `'1.02:00'` | one day and two hours. Whole numbers only, by its pattern |

And Temporal, run on `temporal-polyfill`:

| Input | `Temporal.Duration.from` |
|---|---|
| `{ days: 0.5 }` | throws: "Non-integer days: 0.5" |
| `{ hours: 1.5 }` | throws: "Non-integer hours: 1.5" |
| `'P0.5D'` | throws |
| `'PT1.5H'`, `'PT0.5S'` | accepted. A string may have a fraction on its last time unit only |
| `{ days: 1, hours: 2 }` | accepted |
| `{ days: 1, hours: -2 }` | throws: signs can't be mixed |

So an object with any fraction is refused by Temporal, hours included.

#### What refusing fractions settles, and what it doesn't

**It doesn't replace the fix.** A bound with a whole `days` part is read three ways too: the second column of the first table, `{ days: 1, hours: 2 }`, has no fraction, and neither has `'1.02:00'`. Temporal accepts both. So "one reading" is still needed.

**It does remove these:**

- `{ days: 0.5 }` as a slot bound: the example above, and the timeline with no slots.
- A slot of part days, such as `slotDuration: { days: 2.5 }`. Today its slots step two days at a time while positions divide by 2.5, and it loses 943 of 30,570 events in the comparison. Phase 2 leaves that alone.
- Both cases of [a negative part-day count](#x-negative-part-day), further down.
- The one way found for an app to give TimeGrid a zero-height event. A rounding case nobody would configure is left.

**The risk is in the time units.** `{ hours: 1.5 }` works correctly today and an app may well have it. A fraction of a day or more is undocumented and already broken.

::: open slot-bound-days | What should a slot bound with a `days` part mean, and are fractions allowed? | one reading now; refuse fractions of a day or more now; refuse the rest in v8

Two parts.

**One reading for a bound.** `{ days: 1, hours: 2 }` is 26 hours everywhere, as `'26:00'` is. The option getters and a custom view's `info.dateProfile` still return the bound as it was written. Both plans and both reviews say yes. No documented form changes.

**Fractions.**

- **Refuse a fraction in `years`, `months`, `weeks` and `days` now, and in the time units in v8 (my pick).** The first group has no working use to break. The second does, so it waits for the move to Temporal's parsing, with a changelog note.
- **Refuse every fraction now (your inclination, taken literally).** Matches Temporal at once. `{ hours: 1.5 }` stops working in a minor release.
- **Refuse none.** Then `{ days: 0.5 }` becomes noon under the one reading, and the other three items above stay as they are.

Not settled by this: **how** a fraction is refused. A warning and the option's default, or an error. I'd decide that when writing the step, after checking what an unparseable string does to each option today. Dropping the fraction silently is not an option: `{ weeks: 0.5 }` would become a slot of no length.

The size of refusing isn't measured. It's a check in one function.

:::

### Phase 3: the order the overlap and allow callbacks are asked

Before a drag or a selection is accepted, the calendar asks the app's callbacks about it:

- `eventOverlap` or `selectOverlap` is called once for each event already on the calendar that the drag or selection would land on. With three events underneath, that's three calls.
- `eventAllow` is called once for each event that moves. That's more than one call when the dragged event is in a group, because the whole group moves.

The question is the order of those calls. **The branch already calls them in a different order from 7.2.0,** before any step of this phase. The decision is always the same for a function that looks only at its arguments. Only a function that keeps state between calls, or logs them, can tell.

The cause: 7.2.0 gives every instance a counter as its id, new at every fetch and every navigation, and walks them in number order. The branch keeps an event's id across fetches, so that its `EventApi` object survives, and that id isn't a number for an occurrence.

Three differences come from that. In each example `r` is a weekly event and `b` is a background event, and the callback refuses only if the first event it's asked about is `b`.

| | Example | 7.2.0 asks | The branch asks |
|---|---|---|---|
| 1 | `r` weekly in resource a, `b` weekly in no resource. Scheduler only | `r`, `b` | `b` first |
| 2 | `r` weekly. Then `addEvent(b)`, a single event | `r`, `b`. After `next()` and `prev()`: `b` first | `b` first, before and after |
| 3 | A function source gives `m, r, b`, and on `refetchEvents()` gives `m, b, r` | `b`, `r`: the feed's new order | `r`, `b`: the first order |

::: open p3-callback-order | Which order? | B

- **A. Leave the branch's order, and pin it.** No code. All three stay.
- **B. A resource's events in the store's own order (the plan's proposal).** Removes difference 1, the one the scheduler adds: 0 different calls in 400,000 random cases. Differences 2 and 3 stay. 1 B more than A.
- **C. 7.2.0's order exactly.** A creation number on every instance, renewed at every fetch and every navigation, and a sort on every validation. Removes all three. Its own step, not estimated.

Why B: difference 2 is an order 7.2.0 itself drops at the next navigation. Difference 3 is the price of events keeping their identity across fetches, which the branch chose on purpose. Against B: an app whose feed changes order between fetches, and whose callback depends on who is asked first, would need C.

Whatever you pick, the tests pin all 23 cases, and the changelog says what the order is.

:::

### Phase 3: a field given as `null` or `undefined`

A field's parser runs whenever the key is there, whatever the value. `String(undefined)` is `'undefined'` and `Boolean(undefined)` is `false`.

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

Other fields do the same: `title` and `url` become "undefined", `allDay: undefined` makes a date-only event timed, and `color` and `display` hide the calendar's value. `null` gives the same with "null".

The other objects an app passes have it too:

| Object | Given | Today |
|---|---|---|
| Event source | `{ events: [], url: undefined }` | a JSON feed that fetches "undefined". The array is ignored |
| Event source | `{ url: '/feed', method: undefined }` | the request method is "UNDEFINED" |
| Resource | two resources with `id: undefined` | both get the id "undefined", and one replaces the other |
| Resource | `eventEditable: undefined` | its events can't be edited |
| Dragged-in data | `create: undefined` or `null` | no event is created |

::: open p3-null-fields | Is a known field given as `null` or `undefined` the same as not given? For which objects? | (b)

- **(a) Events only.**
- **(b) Everything an app passes, except dragged-in `create` (the plan's proposal).** Events, event sources, resources, resource sources, `select()` and dragged-in data.
- **(c) Everything, `create` too.** Then `create: null` or `undefined` adds an event and fires `eventReceive`, where today it adds nothing.

Why `create` is apart: every other fix turns a wrong value into a missing one. That one would turn "no event" into "an event".

:::

### Phase 4: does `views` keep joining?

You decided that `setOption` replaces, and that joining is for plugins against the developer's options. By the same logic a `views` entry would replace the root value, as in v6. Today it joins, for class, content and lifecycle options.

Copied theme components depend on that. They pass the theme as props, not as a plugin, and each theme sets some class options both at the root and in a view:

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

The theme's root class is gone from that view, with no error. Each of the five themes has 6 to 9 class options set at both levels.

::: open p4-views-join | Does a `views` entry keep joining the root value in v7? | yes

- **Yes (the plan and the review).** An exception with a reason. `setOption` still replaces: `setOption('eventClass', 'b')` replaces the developer's value at the root and in `views`.
- **No, replace in v7.** Breaks every copied theme component already in an app's repository. It would need the fork tool to be able to rewrite an existing fork first, so it's a v8 change or an opt-in.

Nothing else in the plan depends on this.

:::

### Phase 4: asking again after a failed fetch

A source remembers the dates of its last answer, and a failure counts as an answer.

```ts app
// lazyFetching is on, which is the default
// 1. the month view asks for June, and the request fails
// 2. the user switches to a week inside June
calendar.changeView('dayGridWeek')
```

```text result
Nothing is asked. The week has no events.
refetchEvents() is the only retry.
```

::: open p4-failed-fetch | After a failed fetch, should a move to dates inside the ones that failed ask again? | yes

- **Yes (step 8, 12 B).** A failure leaves nothing asked. The next navigation or option change asks, a `gotoDate` to the date already in view included. Nothing retries by itself: a failure moves no dates.
- **No.** Step 8 is dropped. A move inside dates that failed doesn't ask, by navigation as today and by an option alike.

This is the one step that changes what navigation requests. In random runs that fail fetches on purpose, 5 of 100 differ from today, each by a request for dates whose last fetch failed.

:::

## Phase 1: event placement

The stacking algorithm stays as it is. The plan adds tests, replaces TimeGrid's adapter with one that gives the same result, and makes a DayGrid row's placement one function.

### The list view step

The plan first had a step that builds each day's events directly in the list view, where today each event is tested against each day.

| Days | Events | Now | Direct |
|---|---|---|---|
| 7 | 1,000 | 0.16 ms | 0.22 ms |
| 31 | 1,000 | 0.37 ms | 0.10 ms |
| 365 | 1,000 | 1.09 ms | 0.07 ms |
| 365 | 10,000 | 12.2 ms | 0.71 ms |

::: open p1-list-view | Drop that step? | yes, drop it

It saves a millisecond in the largest ordinary case, it's no easier to read, and it has nothing to do with placement. Your rule is that a speed-only change needs to improve readability too. The review agrees.

:::

### A hidden event that sorts before a shown one

A DayGrid row with room for one row of events and the "+more" link. Four events in title order, over two days:

<div class="night">
<div><b>&nbsp;</b><span>Day 1</span><span>Day 2</span></div>
<div><b>A, day 1 only</b><span class="event">A</span><span class="none">&nbsp;</span></div>
<div><b>B, both days</b><span class="off">hidden</span><span class="off">hidden</span></div>
<div><b>C, both days</b><span class="off">hidden</span><span class="event">C</span></div>
<div><b>D, both days</b><span class="off">hidden</span><span class="off">hidden</span></div>
<div><b>The link</b><span>+3 more</span><span>+2 more</span></div>
</div>

On day 2, C shows while B, which comes before it, is hidden. A took the only row on day 1, and when A ends, the free space on day 2 goes to C's second day. Order isn't strict by default (`eventOrderStrict`), so this is allowed.

::: open p1-hidden-order | Is that a bug to ticket? | no, keep it and keep the test

A new test (U2) pins this result so that no step changes it by accident. The review sees no ticket in it. Say if you do.

:::

### A test of DOM that nobody sees

A DayGrid row with `dayMaxEvents: true` mounts some events invisibly, to measure them. How many is a rule of its own: it starts at 8, grows when the row has room, and doesn't shrink again when the row does.

```text result The new browser test (B2)
dayGridWeek, 14 events on one day, dayMaxEvents: true
  800px container            14 show
  shrunk to 200px            fewer show, 14 still mounted
  dayMaxEvents: 3            3 mounted
  back to true, still 200px  14 mounted
```

::: open p1-wrapper-test | Keep a test that counts hidden wrappers? | yes, keep it

- **Keep (the plan).** It's the rule itself, and step 3 moves the code around it.
- **Drop it.** The rule then rests on the code comment alone.

:::

### A zero-height event removes a row's limit

That same count is worked out by dividing the row's height by an event's height. If one event wrapper measures 0px tall, the result is infinite, and it stays so. The row then mounts every event it has.

Nothing shows wrongly, because the pixel limits still apply. A row with hundreds of events gets slow. Phase 1 leaves it exactly as it is.

::: open p1-zero-height | File it as its own ticket? | yes

:::

## Phase 2: the time axis

Today's code keeps running where today is right. The plan fixes slots that are missing, miscounted or can't be clicked on a timeline, a TimeGrid whose slots don't divide its hours, and a view with no valid date.

Every item here is proposed by the plan and agreed by the review. They are yours because each changes what a calendar shows.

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

The same today: ten weeks from January 11 in month slots draws January and February, and March 1 to 21 isn't drawn. And in January with 7-day slots, the last slot is January 29 to February 5 and nothing in it can be clicked, selected or dropped on.

::: open p2-cut-slots | Draw the slot whole, and leave the view's dates alone? | yes

- **Yes (the plan).** `datesSet`, the fetch range, the title and navigation don't move. The first week slot of a month already works this way.
- **Grow the view to the slots.** March becomes March 1 to April 5. That changes all four, and neighboring pages overlap. Two existing `it.fails` tests expect this fix. They would be replaced.

:::

### A hidden day inside a slot of several days

```ts app A timeline of two weeks from a Monday
slotDuration: { days: 2 },
weekends: false,
```

::: pair

```text result
Friday is drawn in the first half of its
Friday-and-Saturday slot.
The other half is empty.
```

```text wanted
Friday fills the slot.
```

:::

The first week's three slots. Saturday is hidden, but today it still takes half of its slot:

<div class="night">
<div><b>Slot</b><span class="wide">Monday and Tuesday</span><span class="wide">Wednesday and Thursday</span><span class="wide">Friday and Saturday</span></div>
<div><b>Today</b><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span class="wrong">empty</span></div>
<div><b>After</b><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span class="wide ok">Fri</span></div>
</div>

With a `snapDuration` it's worse today, and it's the bug in #6925, open since 2022: the slots are miscounted, days land in the wrong slot, and a click can report the hidden day.

::: open p2-shared-slot | Should a slot be shared by its shown days, with a `snapDuration` or without? | yes

One rule is simpler than two, and it's what #6925 asks for. It changes how such a calendar looks without a snap, where nothing is broken today. An event only on the hidden day is no longer drawn in the empty half.

:::

### Dates inside a month or year slot

A date inside a month slot is placed as if every month had 30 days. In a year of month slots, August 31 is placed 7% into September. Events aren't affected, because they're rounded to whole slots first. The now indicator is, with `nowIndicatorSnap: false`.

A `slotDuration` of mixed units, such as `{ months: 1, days: 15 }`, has the same arithmetic at every boundary, and there it loses events: 118 of 15,653 in the comparison.

::: open p2-month-slots | Leave this unfixed in phase 2? | yes, with `it.fails` tests

Two versions of the plan tried to fix it and both moved edges that are right today. One case is a line a few pixels off with a non-default option. The other loses events, on a `slotDuration` nobody is known to use. What phase 2 does fix: a month slot that the range cuts can be clicked.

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

::: open p2-last-slot-click | Is that the right result for a click? | yes

The misplaced event is a v7 regression and is fixed either way. It doesn't need an odd maximum: `slotMinTime: '07:30'` with one-hour slots draws a 23:30 event 48px low.

:::

### What the API reports with no valid date

A calendar can have no date to show, for example when `validRange` holds only hidden days. Today that throws (#7930). After, the view draws its days, all disabled.

::: open p2-no-valid-date | What should `view.activeStart`, `view.activeEnd` and `datesSet` report then? | both the current range's start

- **Both the current range's start (the plan).** The range is empty. The types don't change, and an app that loads data for the range loads nothing.
- **`null`.** Truer, but it changes public types in a minor release.

:::

### A `visibleRange` of only hidden days

::: open p2-visible-range-hidden | Should that stay an error? | yes, with a message that says so

The app asked for dates that can't be shown, and there's no range to fall back on. Today it throws from deep inside with an unhelpful message. `validRange` is different: there the view has dates and none of them is valid.

:::

### #7930 waits for phase 4

The fix for a view with no valid date is phase 2's last step. Fixed alone, a calendar that gets a valid date back through `setOption` would show no events until the next navigation, because today an option that moves the dates fetches nothing. Phase 4 fixes that.

::: open p2-7930-order | Build phase 4's fix first? | yes

So the order I'd build in is phase 1, phase 4, phase 2, with phase 3 at any point.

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

The code's own comment says "HACK. always allow API to mutate events". `editable` is about what the user can drag. It's the same in v6.1.22, so it's old, and still a behaviour change.

:::

### An event in a resource that isn't loaded

With the scheduler, a drag is checked once per resource. An event whose resource isn't in the store is never checked.

| The event's `resourceIds` | Resources loaded | A drag that every check refuses |
|---|---|---|
| `['a']` | a, b | refused |
| `[]` | a, b | refused |
| `['zz']` | a, b | **allowed** |

It shows in a view without resources while `resources` is still being fetched, and for events whose resource was never given.

::: open p3-unloaded-resource | How should such an event be checked? | call `eventAllow` with no `info.resource`

- **Call the callbacks for it, with the `resource` property left out (the plan and the review).**
- **Check it as if it had no resource,** with no extra call.

A selection in a resource that was removed stays unchecked either way. That one is pinned, not changed.

:::

### Selections and events in a view without resources

In dayGrid, timeGrid or list, with the scheduler plugin and `selectOverlap: false`:

| Selecting over | Today |
|---|---|
| an event in no resource | refused |
| an event in resource a | **allowed** |

Events are the same: one with a resource can't be dropped on one without, and the other way round it can. Without the scheduler plugin every one of these is refused.

::: open p3-no-resource-view | Leave that, and pin it? | yes

It may be intended: something with no resource doesn't collide with something in one. Changing it is a behaviour change nobody asked for.

:::

### The warning for `setProp('resourceId')`

`setProp('resourceId', …)` and `setProp('resourceIds', …)` are refused, with a warning that says to use `setExtendedProp`. The right method is `setResources`.

::: open p3-setprop-warning | Name `setResources` in the warning, for 60 B more in the scheduler? | yes

One warning per refused call, for both fields, with no change event.

:::

### Drag and resize

An earlier outline restructured the drag and resize classes. The plan leaves them alone.

::: open p3-drag-resize | Leave the drag and resize classes as they are? | yes

The six fixes don't need it. Say so if you want that step back.

:::

## Phase 4: the data lifecycle

`setOption` replaces. An option that moves the dates fetches for them. A calendar recovers after an app's own code throws. Two questions are under [Answer these first](#answer-these-first).

### `setOption` on a copied theme component

A theme given as a plugin keeps its values when `setOption` replaces the developer's. The shadcn and MUI components, and the React, Preact, Angular and Vue forks, pass the theme as props. The calendar can't tell those from the app's own.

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

`setOption('views', map)` likewise replaces the whole map, the theme's part with it.

::: open p4-theme-props | Accept that? | yes, with a docs note

- **Accept (the plan and the review).** The docs for the shadcn, MUI and fork pages say: a `setOption` for a class option, or for `views`, replaces the theme's values for it, so pass the value as a prop to the component.
- **Hold the `setOption` change** until those components pass their theme as a plugin. That can't reach copies that already exist.

:::

### A `timeZone` change and resources

A `timeZone` change fetches events again. It doesn't fetch resources, though a `resources` function is given the zone. Same today.

::: open p4-timezone-resources | Should it fetch resources again? | yes, as its own ticket

Not in this plan. For sources that take a range.

:::

### Recurring events drawn before a fetch answers

With `progressiveEventRendering` off, which is the default, the view keeps drawing what it drew before, until every source has answered. After phase 4, an option that moves the dates can draw a recurring event's occurrences on the new dates before the answer, where navigation draws nothing or fewer. It happens when the view goes back to dates it has shown.

Each row is what is drawn while the last request is out:

| Sequence | 7.2.0, by `gotoDate` | After, by `visibleRange` |
|---|---|---|
| A daily RRULE: June 1, June 4, June 1, June 4 | June 4 | June 4, 5, 6 |
| A recurring event beside a function source: July, August, back to July | nothing | July 1, 2, 3 |
| `refetchEvents()` in August, then to July | nothing | July 1, 2, 3 |
| July's request fails, August's fails, back to July | nothing | July 1, 2, 3 |

Six more sequences draw the same on both. None draws fewer. The extra days are the ones the view showed the last time it was on those dates, and the ones both draw with progressive rendering on. After the answer, both draw the same.

::: open p4-early-occurrences | Accept it? | yes

- **Accept (0 B).** Tests put it on record.
- **Make the option's path match navigation.** Two ways were tried:
  - A limit on what the view keeps drawing: 70 B (116 B). **Rejected.** It hides occurrences the release draws: after one day forward and one back, a day is missing.
  - Expanding again when a wait starts: 147 B (232 B). It calls the recurrence plugins again for a store that is only being held, and was shown for the rules probed, not for any recurrence plugin. Not proposed.

:::

### What the third review asked for

The third review found ways to lose a source, or leave `loading` on, after an app's own code throws. Its fixes are 146 B (153 B). With them the standard bundle still ends 8 B smaller than before the phase, and 32 B smaller with the resource plugin.

| Part | Size | Without it |
|---|---|---|
| A source whose fetch function throws has failed | 42 B / 30 B | a source lost when added; dates that can't be reached |
| The same for a `resources` function | 0 / 35 B | the same |
| A failed answer's source is settled | 28 B / 20 B | `loading` stays on after `eventDataTransform` throws |
| Answers are kept through a dropped action | 26 B / 18 B | an answer is lost, and `loading` stays on |
| The events' zone is put back | 16 B / 2 B | a rejected zone change still changes the times of events added after |
| Errors thrown by effects are kept | 14 B / 9 B | one error hides an earlier one |

The parts don't add up exactly, because they share code.

::: open p4-third-review | Keep all of it? | yes

- **Keep all (the plan).**
- **Drop the two that guard the rarest cases,** if the bytes matter more: answers kept through a dropped action (26 B), and the `resources` function (35 B, scheduler only).

:::

## Outside the plans

Places where the branch already differs from 7.2.0, or already costs bytes, from earlier phases. Running the plans again on 7.2.0 found them. Nobody chose them.

### Recurring events at the view's edge, while a request is out

7.2.0 keeps a recurring event's starts from just outside the dates it expanded for. The branch keeps only the occurrences that touch the dates. It shows only while a request is out, with progressive rendering off.

```ts app A three-day view of June 1
// a daily 09:00 event in an array, beside a function source
calendar.gotoDate('2026-05-31')   // the function hasn't answered yet
```

| | 7.2.0 draws | The branch draws |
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

::: open x-edge-starts | What to do about it? | its own ticket, before the branch lands

The branch draws fewer correct occurrences than the release, for the length of a request. Your rule is that a view never misses a correct one. The cost of a fix isn't measured.

:::

### A negative part-day count

The branch's date code and 7.2.0's round a count like −1.5 days differently. Two places show it:

- **`slotMinTime: { days: -0.5 }` on a one-day timeline:** 48 slots from the day before on 7.2.0, 24 on the branch. Under the one reading of [the slot bound question](#slot-bound-days), both become "12 hours before midnight" and this one goes away.
- **Right-to-left, a pointer one bit short of a slot's edge, with a snap of part of a day:** 7.2.0 reports a day earlier than the branch. 335 of 3,611,888 hits. The branch's date is the cell's own slot.

::: open x-negative-part-day | Keep the branch's rounding? | yes

The branch's answer is the better one in the second case, and the first is settled by the other question. If fractions of a day are refused, neither case can be given, and this question is closed.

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

Neither falls back to the option's default. That is an older ticket (`bugs/options-explicitly-undefined.md` in the architecture repo), and it's the same at creation on both.

::: open x-setoption-undefined | Keep the branch's behaviour until that ticket is done? | yes

The branch's is the harmless one of the two. The right fix is the default, and belongs to that ticket.

:::

### A resource named `constructor`

The ids `constructor`, `toString`, `valueOf` and `__proto__` are names every JavaScript object already has.

| | 7.2.0 | The branch |
|---|---|---|
| Such a resource is given | dropped without a warning | kept |
| An event names it | throws | throws |
| It's loaded, with no event in it | fine: it isn't there | **throws on every drag and selection** |

Phase 3 fixes the throws for `constructor`, `toString` and `valueOf`, so those resources work, with their rows and events. Left over, on the branch: a loaded `__proto__` resource breaks `getResources()`, `getResourceById('constructor')` throws when no such resource is loaded, and a `constructor` resource's children show when `resourcesInitiallyExpanded` is off.

::: open x-proto-resource | Fix the rest before the branch lands? | yes, as its own ticket in the resource store

Rare, but a crash, and one of the three is new on the branch.

:::

### An `events` array is read twice

The branch reads each event input a second time, for the copy it keeps to match later arrays. 7.2.0 reads it once. Only an input with a getter can tell: a `title` getter that gives "A" and then "B" is the event "A" on 7.2.0 and "B" on the branch.

::: open x-events-read-twice | Leave it? | yes

No real app is known to do this.

:::

### Preact 10 code in the vanilla bundle

Since 7.2.0 the vanilla bundle ships Preact 11, and the Preact packages accept 10 or 11. The branch's small React-API module now carries code for both. About 400 B of it, by estimate, is for Preact 10 only and never runs in the vanilla bundle.

::: open x-preact10-switch | Add a build-time switch that drops it from the vanilla bundle? | yes, if the estimate holds once built

- **Yes.** One constant that the vanilla build sets, so the Preact 10 branches are removed. The Preact packages keep both.
- **No.** One build path, about 400 B more in the vanilla bundle.

:::
