# Recurrence: rrule and iCalendar

How repeating events and `.ics` feeds deal with time zones, what's wrong today, and one set of rules that fixes most of the open tickets.

**Start with [how the standard works](#how-the-standard-works).** It answers whether "every Monday at 9 PM" stays at 9 PM, and shows that your original approach was the right one.

## Decisions for you

[[decisions]]

**Your goal is to give exactly what the standard gives.** That settles two of the questions: rules run on the clock their start names, and iCalendar feeds respect `TZID`. The other three are about things the standard doesn't cover: offsets, `Date` objects, and which library to use.

**"Today" means 7.1.5,** the latest stable release (November 12). I ran the rrule results on it, on `main` and on this branch, and all three agree. The iCalendar results are from ical.js on its own. The code samples are from this branch.

## How the standard works

The standard is [RFC 5545](https://icalendar.org/iCalendar-RFC-5545/3-8-5-3-recurrence-rule.html), the iCalendar spec. Its main idea is short:

**A rule is worked out on a wall clock, and the start (`DTSTART`) says whose clock.** Each result then becomes a real moment, using that zone's daylight saving rules.

### Your question: 9 PM every Monday

Does it stay at 9 PM, or does it shift? **It depends on how the start is written.** Daylight saving ends in New York on November 1:

| How the start is written | Oct 26 | Nov 2 | |
|---|---|---|---|
| `DTSTART;TZID=America/New_York:20261019T210000` | 9 PM | 9 PM | **stays,** because it's 9 PM on New York's clock |
| `DTSTART:20261020T010000Z` (the same moment, in UTC, with `BYDAY=TU`) | 9 PM | **8 PM** | **shifts,** because it's 1:00 on UTC's clock, which has no daylight saving |
| `DTSTART:20261019T210000` | 9 PM | 9 PM | **stays,** on the clock of whoever is looking |
| `2026-10-19T21:00:00-04:00` | | | **not allowed by the standard** |

Times are as seen in New York. What the standard says about each:

- **With a zone name:** use this form "to make sure all the recurrence instances start at the same local time regardless of time zone changes". Its own example runs from September to December 1997, and lists "9:00 AM EDT" and then "9:00 AM EST".
- **In UTC:** it's "absolute time". The standard doesn't spell out what repeats do, but UTC has no other clock to follow.
- **With an offset:** "The form of date and time with UTC offset MUST NOT be used." That sentence is in the [2009 standard](https://www.rfc-editor.org/rfc/rfc5545.txt), and also in [the first version from 1998](https://www.rfc-editor.org/rfc/rfc2445.txt). An offset like `-04:00` doesn't say which zone it came from, so nobody can know when its daylight saving starts. We accept it anyway, so [we have to pick a rule](#what-about-offsets).

### What 7.1.5 does with that example

The calendar is in New York, and the rule is "every Monday at 9 PM":

| How the start is written | 7.1.5 shows |
|---|---|
| with a zone name | **an all-day event** on Mondays |
| with a zone name, plus `allDay: false` | Mondays at 9 PM, if the computer is in New York. **On a computer in Tokyo: Tuesdays at 10 AM** |
| in UTC | 9 PM, then 8 PM, which is right |
| with an offset | **Sundays** at 9 PM, then 8 PM |
| with nothing | Mondays at 9 PM, which is right |

### Your approach was right

You remembered the code stripping the zone, expanding the rule in a made-up zone with no daylight saving, and applying the zone afterwards. **That's what the standard describes,** and it's what the code does for rules with no zone.

Only one thing has to change: **apply the rule's own zone afterwards, not always the calendar's.** The code goes wrong where it leaves that path:

- **A zone name** isn't recognized, so it's never stripped. rrule.js then applies it with its own broken math.
- **An offset** is turned into UTC first, so "Monday" means Monday in UTC. 9 PM Monday in New York is already Tuesday there.

I checked the approach against rrule-temporal, a library that does its own time-zone math. I ran 1,500 random daily, weekly, monthly and yearly rules in five zones. 1,457 finished in both, and 1,451 of those gave exactly the same moments. All 6 others had a start time that daylight saving skipped, which is the first of these two special cases:

**1. A time that doesn't exist.** Clocks in New York jump from 2:00 to 3:00 on March 8. When is "daily at 2:30" that day? **The standard says 3:30,** which is what we'd show, and what 7.1.5 shows with no zone.

| | March 7 | March 8 | March 9 |
|---|---|---|---|
| ours | 2:30 | **3:30** | 2:30 |
| rrule-temporal | 2:30 | skipped | 2:30 |

The original text contradicts itself here: one sentence says such times "MUST be ignored", and another says to read them with the offset from before the jump. A verified correction, [erratum 4271](https://errata.rfc-editor.org/rfc5545), settles it in favor of the second. It notes that Google Calendar and Apple's Calendar already do that.

**2. Rules that repeat by the hour.** "Every 6 hours" can mean 6 hours on the clock or 6 real hours, and those differ on the day of a change. Stripping the zone gives hours on the clock: 0:00, 6:00, 12:00. rrule-temporal gives real hours: 0:00, 5:00, 11:00. The standard doesn't say which it means. These rules are rare in a calendar, so I'd keep clock hours, as today. One small bug to fix: on March 8, "every hour" shows 3:00 twice in 7.1.5, so we have to drop the duplicate.

## Five ways to write a start

Apps can also pass a `Date`, so we have five forms to handle. Each one names a different clock:

```ts app
// 1. UTC
rrule: 'DTSTART:20261025T133000Z\nRRULE:FREQ=DAILY'

// 2. a named zone
rrule: 'DTSTART;TZID=America/New_York:20261025T093000\nRRULE:FREQ=DAILY'

// 3. a fixed offset
rrule: { freq: 'daily', dtstart: '2026-10-25T09:30:00-04:00' }

// 4. nothing, so the calendar's clock. RFC 5545 calls this "floating"
rrule: 'DTSTART:20261025T093000\nRRULE:FREQ=DAILY'

// 5. a Date object
rrule: { freq: 'daily', dtstart: new Date(Date.UTC(2026, 9, 25, 9, 30)) }
```

Today only 1 and 4 work properly.

| | Clock it should use | Today |
|---|---|---|
| 1. `Z` | UTC | Right, except in [one hour a year](#z-rules-are-an-hour-early-once-a-year) |
| 2. `TZID` | that zone | [Wrong](#tzid-isnt-recognized) |
| 3. Offset | [the offset's own](#what-about-offsets) (objects only) | [Repeats on UTC's clock](#offset-rules-repeat-on-utcs-clock) |
| 4. Floating | the calendar's | Right, unless [`UNTIL` has a `Z`](#a-z-in-the-wrong-place-moves-the-whole-rule) |
| 5. `Date` | [the calendar's](#date-objects), reading its UTC fields | reads its UTC fields, and guesses all-day |

## Why the code is like this

This isn't sloppy design. Two limits shaped it:

**rrule.js has no real time-zone support.** It does all its math on the UTC fields of a `Date`. `TZID` looks supported, but its results depend on the computer's own zone:

```text result rrule 2.8.1 alone, DTSTART;TZID=America/New_York:20261030T013000
on a computer set to UTC            2026-10-30 05:30Z    right
on a computer set to Los Angeles    2026-10-29 22:30Z    wrong, and the day before
```

**Our core had nowhere to put an exact moment.** Until August 2026, every event time was only a reading on the calendar's clock. Single events can now hold an exact moment, but a recurrence plugin still can't return one:

```ts today standard/packages/preact/src/events/recurring-event.ts
export interface RecurringType<RecurringData> {
  expand: (typeData: any, framingRange: DateRange, dateEnv: DateEnv) => DateMarker[]
  //                                              only readings like "1:30" ^^^^^^^^^^
}
```

## What goes wrong today

I ran each of these on the built package, with the calendar in New York unless it says otherwise.

### TZID isn't recognized

```ts app
{ title: 'Standup', rrule: 'DTSTART;TZID=America/New_York:20261025T093000\nRRULE:FREQ=DAILY' }
```

::: pair

```text result
2026-11-01   all day
2026-11-02   all day
2026-11-03   all day
```

```text wanted
2026-11-01   9:30 AM
2026-11-02   9:30 AM
2026-11-03   9:30 AM
```

:::

The plugin looks for the exact text `DTSTART:`. With `;TZID=…` in between, it finds no start, so it decides there's no time of day:

```ts today standard/packages/rrule/src/recurring-type.ts
str.replace(/\b(DTSTART:)([^\n]*)/, processMatch)   // misses DTSTART;TZID=…:
str.replace(/\b(EXDATE:)([^\n]*)/, processMatch)    // misses EXDATE;TZID=…:
str.replace(/\b(UNTIL=)([^;\n]*)/, processMatch)
```

Setting `allDay: false` gets the time back, but it's rrule.js's time, which depends on the computer.

**Objects have the same problem.** There, rrule.js's `tzid` option names the zone:

```ts app
rrule: { freq: 'weekly', byweekday: ['mo'], dtstart: '2026-10-19T21:00:00', tzid: 'America/New_York' }
```

| In a calendar set to New York | 7.1.5 shows |
|---|---|
| on a computer in New York | Mondays, 9 PM (right) |
| on a computer in Tokyo | Tuesdays, 10 AM |

The fix below covers both forms.

### Offset rules repeat on UTC's clock

So anything in the rule that names a day, a month or an hour can come out wrong. One example:

```ts app The calendar is in Paris
{ rrule: { freq: 'weekly', byweekday: ['mo'], dtstart: '2026-06-01T01:30:00+02:00' } }
```

::: pair

```text result
Tuesday, June 9, 1:30 AM
```

```text wanted
Monday, June 8, 1:30 AM
```

:::

1:30 AM Monday in Paris is still Sunday in UTC. We turn the start into UTC before applying the rule, so rrule.js looks for Mondays **in UTC**.

### A Z in the wrong place moves the whole rule

The rule is floating, at 9:30. Only its end date has a `Z`:

```ts app
{ rrule: 'DTSTART:20261025T093000\nRRULE:FREQ=DAILY;UNTIL=20261104T140000Z' }
```

::: pair

```text result
Oct 31   5:30 AM
Nov 1    4:30 AM
Nov 2    4:30 AM
```

```text wanted
Oct 31   9:30 AM
Nov 1    9:30 AM
Nov 2    9:30 AM
```

:::

We check whether **any** date in the rule names a zone, and then treat them all that way:

```ts today standard/packages/rrule/src/recurring-type.ts
isTimeZoneSpecified = isTimeZoneSpecified || result.instantMs !== undefined
```

Strictly, RFC 5545 doesn't allow this mix. But apps write it, and moving every event by 4 or 5 hours is a bad way to say so.

### Several EXDATEs on one line throw an error

```ts app Valid iCalendar text
{ rrule: 'DTSTART:20261025T093000\nRRULE:FREQ=DAILY\nEXDATE:20261102T093000,20261103T093000' }
```

```text result
TypeError: Cannot read properties of null (reading 'timeZoneOffset')
```

### Z rules are an hour early once a year

This rule happens at 06:30 UTC every day. On November 1 in New York, 1:30 AM happens twice, and 06:30 UTC is the **second** one:

```ts app
{ rrule: 'DTSTART:20261025T063000Z\nRRULE:FREQ=DAILY' }
```

::: pair

```text result
Oct 31   2:30 AM EDT   06:30Z
Nov 1    1:30 AM EDT   05:30Z   an hour early
Nov 2    1:30 AM EST   06:30Z
```

```text wanted
Oct 31   2:30 AM EDT   06:30Z
Nov 1    1:30 AM EST   06:30Z
Nov 2    1:30 AM EST   06:30Z
```

:::

The plugin has the right moment, but it can only hand us "1:30", so we pick the first one.

### iCalendar feeds lose their zone

```ini app Three kinds of time in an .ics file
DTSTART:20260610T160000Z
DTSTART;TZID=America/Los_Angeles:20260610T090000
DTSTART:20260610T090000
```

We pass each time on as text, and ical.js leaves the zone out of it:

```text result event.startDate.toString()
2026-06-10T16:00:00Z
2026-06-10T09:00:00       the zone is gone
2026-06-10T09:00:00       so it looks the same as this one
```

A 9:00 AM Los Angeles meeting then shows at 9:00 AM in New York. It should show at noon.

```ts today standard/packages/icalendar/src/event-source-def.ts
expanded.push({
  ...buildNonDateProps(iCalEvent),
  start: iCalEvent.startDate.toString(),
})
```

## The rules I'd use

### rrule: each rule runs on its own clock

1. **Find the rule's clock from `dtstart` alone.** A `Z` on `UNTIL` or `EXDATE` no longer affects it.
2. **Let rrule.js do the part it's good at.** Take the zone off and give it plain clock readings.
3. **Turn the results into moments ourselves**, using the same `TimeZone` object as the rest of the calendar.

```ts proposed
function expandRule(rule: ParsedRule, range: PlainRange): RecurringStart[] {
  const readings = rule.rruleSet.between(/* plain clock readings */)

  if (!rule.clock) {
    return readings.map((start) => ({ kind: 'plain', start }))   // floating: the calendar decides
  }

  return readings
    .map((reading) => rule.clock.toZoned(reading))   // 9:30 in New York is this moment
    .filter((start) => (
      (rule.until == null || start <= rule.until) && // exact limits are compared as moments
      !rule.exdates.includes(start)
    ))
    .map((start) => ({ kind: 'zoned', start }))
}
```

`rule.clock` is UTC, a named zone or a fixed offset. One path handles all of them, and the result never depends on the computer's zone.

Core's side changes so that a plugin can return a moment:

```ts proposed
type RecurringStart =
  | { kind: 'plain', start: PlainMs }   // "9:30"
  | { kind: 'zoned', start: ZonedMs }   // "13:30 UTC"

expand: (typeData, framingRange, timeZone) => RecurringStart[]
```

A small line parser replaces the three regexes. It would handle `;TZID=…`, `;VALUE=DATE`, `RDATE`, and `EXDATE` with several values.

::: decided rrule-path | Should each rrule run on the clock its dtstart names? | yes, it's what the standard says

**Plain-clock math first, then the rule's own zone.** It's your original approach, with the rule's zone in place of the calendar's. This fixes all five rrule problems above. The output changes only where it's wrong today, so I'd call them bug fixes in the changelog. `Z` rules keep their UTC time of day, and floating rules keep the calendar's clock.

:::

### What about offsets?

```ts app
rrule: { freq: 'weekly', byweekday: ['mo'], dtstart: '2026-10-19T21:00:00-04:00' }
```

The standard has never allowed this. **Do we support it? Partly, and more by accident than by design:**

- **As an object, like above:** accepted since v4, because `dtstart` takes any date FullCalendar can read. 7.1.5 reads the whole rule on UTC's clock, where 9 PM in New York is already 1 AM the next day. The table below shows what goes wrong.
- **As a string,** `DTSTART:20261019T210000-0400`: never worked properly. 7.1.5 throws `Invalid UNTIL value`, which comes from rrule.js.
- **In the docs and tests:** neither mentions an offset in a rule. A comment in the code says "only Z allowed".
- **People use it:** [#6815](https://github.com/fullcalendar/fullcalendar/issues/6815) (confirmed, still open) and [#7926](https://github.com/fullcalendar/fullcalendar/issues/7926) both report the wrong weekday.

**The weekday is only the part people reported.** The real problem is the clock the rule is read on. These all have a start ending in `-04:00`:

| Rule | 7.1.5 shows | Should show |
|---|---|---|
| Daily or weekly, with no days named | correct | |
| Mondays, 9 PM | Sundays, 9 PM | Mondays, 9 PM |
| The 1st of the month, 9 PM | the last day of the month, 9 PM | the 1st, 9 PM |
| Monthly, starting April 30, 9 PM | April 30, then **May 31** | April 30, then May 30 |
| Daily, only in June, 9 PM | skips June 30 and shows May 31 | all of June |
| Daily, `byhour: [9, 17]` | 5 AM and 1 PM | 9 AM and 5 PM |

Reading the whole rule on the offset's own clock fixes every row. I ran these on 7.1.5's rrule plugin.

The clock has also changed over time. From reading the old code: v4 and early v5 turned the start into the calendar's time and repeated from there, so 9 PM stayed at 9 PM. They did the same with `Z`, which doesn't match the standard. Since v5.4.0 (November 2020), both repeat on UTC's clock.

| | Oct 26 | Nov 2 |
|---|---|---|
| 7.1.5 | **Sunday** 9 PM | **Sunday** 8 PM |
| **The offset's own clock:** always `-04:00`, like a small zone with no daylight saving | Monday 9 PM | Monday 8 PM |
| **The calendar's clock:** the offset only sets the first one | Monday 9 PM | Monday 9 PM |
| **Reject it** | no event | no event |

::: decided offset-clock | What should we do with an offset in a rule? | the offset's own clock, for objects only

**The standard can't decide this,** because it forbids offsets. But of the options that keep these events, the one we chose is the closest to it: the standard does allow a custom zone that always has the same offset, and this gives the same result.

- **The offset's own clock, for objects only:** it fixes every row in the table above, and rules that show correctly today stay the same. An app that worked around the bug, for example by writing its `byhour` in UTC, would have to undo that. It needs no extra code, because Temporal accepts `-04:00` as the name of a zone. We won't promote it. The docs will say to give a zone name, with `tzid`.
- **Not chosen, the calendar's clock:** often what the author meant. But it moves events in existing apps by an hour for half the year, and the same rule would give different moments in calendars with different zones.
- **Not chosen for v7, rejecting it:** the closest to the standard. But apps whose rules work today would lose their events, so it has to wait for v8. It's in the ticket drafted under [Later: be stricter about rules](#later-be-stricter-about-rules).

Strings with an offset stay invalid, as in the standard. We'll only give a clearer error.

**Changelog (draft):** FIX: When an rrule object's `dtstart` has an offset, the rule's days, months and hours are now read in that offset instead of in UTC. If you adjusted a rule to work around this, such as writing `byhour` in UTC, undo that adjustment (#6815, #7926)

:::

### iCalendar: say what each time is

Instead of text, pass on what ical.js already knows:

```ts proposed
function readIcalTime(time: ICAL.Time) {
  if (time.isDate) {
    return { date: time.toString(), allDay: true }       // a date
  }
  if (isFloating(time)) {
    return { date: time.toString(), allDay: false }      // the calendar's clock
  }
  return { date: time.toUnixTime() * 1000, allDay: false }   // an exact moment
}
```

Files usually include a definition of each zone they use, and ical.js reads those correctly. When a file only gives a name like `America/New_York`, ical.js falls back to the computer's zone, so we'd look the name up with our own `TimeZone`. If the name means nothing to us, we'd read the time as floating, as today.

::: decided ical-tzid | Should iCalendar feeds respect TZID? | yes, it's what the standard says

It moves events in existing calendars to their correct times, so some users will see a change. It has some of the most-reported tickets in this area. We'd fix it as a bug.

:::

## Date objects

```ts app
rrule: { freq: 'daily', dtstart: new Date(Date.UTC(2026, 9, 25, 9, 30)) }
```

A `Date` normally means an exact moment. But rrule.js has its own convention: the **UTC fields are the clock reading**, so this means "9:30", not "09:30 UTC". Its docs tell people to write it this way.

| With `allDay: false` | The example shows in New York as |
|---|---|
| **As today:** the UTC fields are a reading | 9:30 AM |
| **As a moment:** like any other `Date` | 5:30 AM in summer |

::: decided date-dtstart | How should a Date in an rrule be read? | as today, the UTC fields are a reading

**Your reason:** our plugin more or less advertises that it hands the rule to rrule.js. So a `Date` should mean what it means there.

- **As today:** follows rrule.js's documentation, and nobody's events move.
- **Not chosen, as a moment:** consistent with the rest of FullCalendar, but it shifts every rule written this way by the calendar's offset.

**The standard can't decide this either.** It only describes text, and has no `Date` objects.

Neon preferred the second, but it would break correct code.

We may stop accepting `Date` objects here one day. See [Later: be stricter about rules](#later-be-stricter-about-rules).

The related complaint, that these rules are guessed to be all-day ([#6689](https://github.com/fullcalendar/fullcalendar/issues/6689)), is a separate feature request. Adding `allDay: false` already solves it.

:::

## Which library?

You asked whether rrule.js is defunct. **Nearly: it's in maintenance mode.** Its last release was in November 2023. Since November 23, 2026, [its README](https://github.com/jkbrzt/rrule) says "No new features are planned, and pull requests and issues may not be reviewed", and tells new projects to use rrule-temporal.

| | rrule.js 2.8.1 | [rrule-temporal](https://github.com/ggaabe/rrule-temporal) 2.3.1 |
|---|---|---|
| Last release | November 2023 | December 4, 2026 |
| Downloads a week | 6.0 million | 4.9 million |
| Size, min+gzip | **13.6 KB** | **53.6 KB** |
| Time zones | broken, so we strip them first | right, but with its own copy of the math |
| Temporal | not used | uses the browser's, or else **its own built-in copy of temporal-polyfill** |
| Who maintains it | no new features, and bugs may not get fixed | mostly one person, since April 2025 |
| Switching | | a rewrite for us, and apps have to install a different package |

**Our approach doesn't need a library that knows time zones.** It only needs one that can expand "every Monday at 9 PM" on a plain clock, and rrule.js does that correctly: that's what the 1,451 matching rules show. So we also avoid having the time-zone math twice, which you were worried about.

rrule-temporal would work the same way: we'd give it plain times in UTC, and never use its zone code. But apps would download 40 KB more.

**About 19 KB of that is a second temporal-polyfill.** It's not a peer dependency: the package has a copy built in, and uses it when the browser has no `Temporal` of its own. FullCalendar already has temporal-polyfill as a peer dependency, so apps would carry both. The copy is part of rrule-temporal's one file, so a bundler can't remove it, even for apps that only target new browsers.

::: decided rrule-library | Should we replace rrule.js? | not now. This v7 minor release keeps it, and a ticket covers replacing it later

**Both can follow the standard,** so this is about size and upkeep. rrule.js's README names one real difference: it leaves out a start that doesn't fit its own rule, such as a Wednesday start for "every Monday". The standard calls that result "undefined", and rrule-temporal and ical.js leave it out too.

- **Keeping rrule.js for now:** it's small, it's right for the part we use, and apps already have it installed. The risk is that a new bug in it may never get fixed. Its part of our code would be one function that takes a rule and gives plain clock times, so it's easy to swap.
- **Not chosen, moving to rrule-temporal now:** it's actively maintained. It isn't perfect either: it skips the 2:30 above, where the standard says 3:30. And it adds 40 KB, and every app that uses the plugin has to change its install. That's a breaking change, so it belongs in v8.
- **Not chosen, writing our own:** no dependency, and it could be smaller than either. But it's a lot of rules to get right and to maintain.

:::

The ticket, to be created [when the plan is ported](2-event-dates-and-time-zones.html#how-decisions-get-recorded):

````md draft planning/features/replace-rrule-js.md
# Replace rrule.js in the rrule plugin?

**Status:** open. The next v7 minor release keeps rrule.js. Nothing is decided after that.
**Found in:** deciding recurrence (document 3 of `planning/decisions/`)
**Related:** `stricter-rrule-input.md`

rrule.js is in maintenance mode. Its last release was in November 2023, and since November 2026
its README says issues may not be reviewed, and points new projects to rrule-temporal.

We kept it because it's small, and correct for the one thing we use it for: expanding a rule on
a plain clock. Our own code does the time zones.

## Options (measured December 2026)

| | Size, min+gzip | Notes |
|---|---|---|
| rrule.js 2.8.1 | 13.6 KB | a new bug may never get fixed |
| rrule-temporal 2.3.1 | 53.6 KB | about 19 KB is its own copy of temporal-polyfill, which a bundler can't remove |
| our own | not known | no dependency, but many rules to get right and maintain |

## What would make us switch

- A bug in rrule.js that affects our users and won't get fixed.
- rrule-temporal dropping its built-in polyfill, or getting much smaller.

## What to watch out for

- **It's a breaking change.** Apps install the rrule library themselves, so it belongs in a major
  release.
- **`Date` objects in a rule follow rrule.js's convention** (the UTC fields are a clock reading).
  Another library may read them differently. See `stricter-rrule-input.md`.
- **Times skipped by daylight saving:** rrule-temporal 2.3.1 leaves out a 2:30 AM that doesn't
  exist that day. The standard says 3:30. Giving it plain times in UTC, as we do with rrule.js,
  avoids this.
````

## Later: be stricter about rules

Two kinds of start stay accepted in v7, but are easy to get wrong. v8 might reject both:

| In an rrule object | What's wrong with it | What to write instead |
|---|---|---|
| **An offset,** `'…T21:00:00-04:00'` | It doesn't say when the clocks change. The standard forbids it. | a zone name, with `tzid` |
| **A `Date` object** | It means a clock reading here, and an exact moment everywhere else in FullCalendar | a string |

This isn't part of the current plan. The ticket below is created [when the plan is ported](2-event-dates-and-time-zones.html#how-decisions-get-recorded), next to the one about [requiring a zone on events](2-event-dates-and-time-zones.html#later-require-a-zone).

````md draft planning/features/stricter-rrule-input.md
# Be stricter about the dates in an rrule

**Status:** open. Nothing here is decided, and rejecting anything has to wait for v8.
**Found in:** deciding recurrence (document 3 of `planning/decisions/`)
**Related:** `require-event-time-zone.md`, the same idea for ordinary events

v7 accepts two kinds of `dtstart` and `until` that are easy to get wrong. We may want to stop
accepting them in rrule objects.

## 1. Offsets

```js
rrule: { freq: 'weekly', byweekday: ['mo'], dtstart: '2026-10-19T21:00:00-04:00' }
```

An offset doesn't say when the clocks change, so this shows at 9 PM in summer and 8 PM in winter.
The iCalendar standard forbids it (RFC 5545, and RFC 2445 before it). Offsets in rrule strings
are already invalid.

v7 reads the whole rule on the offset's own clock. The docs recommend a zone name instead.

## 2. Date objects

```js
rrule: { freq: 'daily', dtstart: new Date(Date.UTC(2026, 9, 25, 9, 30)) }
```

rrule.js reads the UTC fields as a clock reading, so this means "9:30", not "09:30 UTC".
Everywhere else in FullCalendar, a `Date` is an exact moment. v7 keeps rrule.js's meaning,
because our plugin hands the rule to that library.

The same clock reading as a string is `'2026-10-25T09:30:00'`.

This meaning belongs to rrule.js. If we ever switch to another library, we'd have to imitate it
or drop it, so decide this together with that.

## To decide

- Reject them in v8, or only warn?
- Should v7 warn first? Both work in existing apps.
- Does the same apply to `exdate`?

## Needed first

- The `tzid` option has to work, since it's what we'd tell people to use instead of an offset:
  `{ dtstart: '2026-10-19T21:00:00', tzid: 'America/New_York' }`. In 7.1.5 the result depends on
  the computer's own zone. The recurrence plan fixes that.
````

## How this connects to the other documents

- **Zone changes.** Floating rules, and simple rules such as `daysOfWeek`, remember the zone they were made in. That matches [what's decided for other events](2-event-dates-and-time-zones.html#zone-change): they keep their moment.
- **Floating times in an `.ics` file** are the exception. RFC 5545 says they show the same clock time in every zone, so they'd always be read in the current zone.
- **Occurrence identity.** [Occurrences get new internal IDs whenever you navigate](1-data-model.html#recurring-events), which breaks `EventApi` objects. That fix doesn't depend on anything here.
- **Order.** The rrule part needs the new date types, so it comes after step 3 of the date model. The iCalendar part comes after that. The `EXDATE` error could be fixed on its own at any time.

## The tickets

"Present" means the cause is still in the code. I haven't reproduced every ticket. Each one gets a failing test before its fix.

| Cause | Tickets | Status |
|---|---|---|
| `TZID` not recognized | [#6932](https://github.com/fullcalendar/fullcalendar/issues/6932), [#7921](https://github.com/fullcalendar/fullcalendar/issues/7921) (both open) | Present |
| `TZID` rules missing occurrences | [#6834](https://github.com/fullcalendar/fullcalendar/issues/6834), [#7190](https://github.com/fullcalendar/fullcalendar/issues/7190) (both open), [#6833](https://github.com/fullcalendar/fullcalendar/issues/6833) | Probably the same cause, not confirmed |
| Offset rules repeat on UTC's clock (reported as the wrong weekday) | [#6815](https://github.com/fullcalendar/fullcalendar/issues/6815) (open), [#7926](https://github.com/fullcalendar/fullcalendar/issues/7926) | Present |
| iCalendar `TZID` lost | [#7364](https://github.com/fullcalendar/fullcalendar/issues/7364), [#7805](https://github.com/fullcalendar/fullcalendar/issues/7805) (both open), [#7456](https://github.com/fullcalendar/fullcalendar/issues/7456), [#6870](https://github.com/fullcalendar/fullcalendar/issues/6870) | Present |
| UTC `UNTIL` drops the last occurrence | [#7805](https://github.com/fullcalendar/fullcalendar/issues/7805) (open) | Present |
| Recurring events ignored a zone change | [#5273](https://github.com/fullcalendar/fullcalendar/issues/5273), [#7704](https://github.com/fullcalendar/fullcalendar/issues/7704), [#7635](https://github.com/fullcalendar/fullcalendar/issues/7635) | Fixed |
| `Z` rules keep their UTC time across daylight saving | [#5973](https://github.com/fullcalendar/fullcalendar/issues/5973), [#5985](https://github.com/fullcalendar/fullcalendar/issues/5985), [#6729](https://github.com/fullcalendar/fullcalendar/issues/6729), [#6999](https://github.com/fullcalendar/fullcalendar/issues/6999), [#7680](https://github.com/fullcalendar/fullcalendar/issues/7680) | Intended |

The longer technical version, with Neon's review, is in [`planning/rrule-ical-time-zones.md`](../rrule-ical-time-zones.md).
