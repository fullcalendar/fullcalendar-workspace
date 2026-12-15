# Date model: run log

What was built for `date-model-plan.md`, step by step: what differs from the plan, what was found, sizes
and timings. Sizes are the script-tag bundles, minified and gzipped (`scripts/bin/perf/sizes.mjs`).

Before step 1: `fullcalendar` 93,748 B, `fullcalendar-scheduler` 35,794 B.

## Step 1: numbers and the `TimeZone` object

- `core-types` declares `PlainMs` and `ZonedMs`. `DateMarker` and `DateTimeMarker` are gone, and `DayMarker` is
  a `PlainMs` at a day's start. "Marker" stays the word for a plain value in names (`createMarker`,
  `addMs(marker, …)`).
- `datelib/time-zone.ts`: `TimeZone` has `offsetAt`, `toPlain` and `toZoned`. `occurrences`, `nearest` and
  `nextTransition` come with their callers in step 2.
  - `getTimeZone(id)` gives one object per zone, so calendars share its memos, and the same zone is the same
    object, which step 3's memo inputs need.
  - `'UTC'` isn't memoized: its offset is always 0.
- `compareMarkers`, `markersEqual`, `wallClockMs`, `markerFromWallClockMs` and `isMarker` are gone: callers use
  `<`, `===` and the number. A script using the TypeScript parser rewrote them.
- **The brands don't stop `<`.** TypeScript refuses to pass, assign or `===` the two kinds, but allows
  `plain < zoned` and `plain - zoned`, as for any two numbers. Step 3's comparisons can't rely on the compiler
  for those.
- **The truthiness audit** used the type checker, in strict mode, to list every date in a boolean position, in
  both packages. 30 places now test for null. Raw inputs also take `0` as a date (`validRange: { start: 0 }`,
  `select({ start: 0 })`).
- **`isHiddenDay` takes only a date.** The plan made it two functions, but nothing asks about a weekday by its
  index. A custom `DateProfileGenerator` that does can read `isHiddenDayHash`.
- **One behavior change:** in the `local` time zone, a time without an offset keeps its milliseconds
  (`arrayToLocalDate` dropped them, in 7.1.5 too). Changelog.
- Adding a negative fraction of a day truncates toward zero, as adding a positive one does. Before,
  `add` and `subtract` of 1.5 days moved by 1 and 2 days.
- Specs: `datelib/time-zone.unit.ts` checks six zones against `Intl` around their clock changes (Lord Howe's half
  hour, Havana's midnight, Apia's skipped day). `time-zones/epoch.ts` and the scheduler's
  `resource-render/epoch.ts` render every view around 1970-01-01 and 1981-01-01, and expect the same DOM.
- Two frozen specs' call counts went down, because equal dates are now the same value and memos see that: a
  rejected `prev()` calls `validRange` once (it was 4), and a clock change during the day doesn't call it
  (it was 3).

**Verified:** all suites pass in both runtimes. DOM snapshots identical (176 fixtures), with the same hook
calls.

**Sizes:** `fullcalendar` 92,079 B (saved 1,669 B), scheduler 35,723 B (saved 71 B).

**Timings** (`scripts/bin/perf/bench.spec.ts`, which now has cases in `'local'` and New York too). Median ms
inside the call, over three interleaved runs:

| Scenario | Before 4c | Records | Step 1 |
|---|---|---|---|
| Preact, all scenarios | 217 | 283 | 186 |
| React, all scenarios | 493 | 612 | 463 |
| Preact, `dayGridMonth` next/prev | 15.4 | 21.2 | 14.1 |
| Preact, `resourceTimelineWeek` next/prev | 24.7 | 33.9 | 24.2 |
| the same, `'local'` | 25.0 | 35.1 | 25.0 |
| the same, New York | 36.9 | 43.0 | 24.6 |
| Preact, `timeGridWeek` refetch of new instants, New York | 11.8 | 14.7 | 9.2 |

**Review fixes:**
- An invalid date (`initialDate`, `gotoDate`, `changeView`, `formatIso`) became 1970, since `null` counts as 0 in
  arithmetic. The records threw. The first three are now ignored, and `formatIso` throws, as `formatDate` does.
- Durations are rounded to whole milliseconds when parsed. `{ seconds: 1.001 }` lost one once `addMs` truncated
  what it adds.
- `formatTimeZoneOffset` rounds before splitting, so an old offset with seconds can't give `-09:60`.
- `changeView(type, 0)`, and `now: 0`.
- Left as is: `startRecur: 0` alone doesn't make an event recurring. `exdate: 0` and other numbers in rrule input
  belong to step 4's rrule part.

## Step 2: callers move to the conversions

- `TimeZone` gains `occurrences`, `nearest` and `nextTransition`. `toZoned` is now the first of `occurrences`.
- The now timer and the timeline's axis lose their own versions, and `DateEnv.offsetForMarker` is gone.
- **The timeline resolves every slot with `occurrences`,** which returns early when the offsets a day before and
  after are equal.
- The now timer searches for a clock change within a day, not two: it never waits longer than a day.
- `formatting-interface.ts` still subtracts an instant from its marker: it has no time zone, only the pair.
  Step 3 changes the pair.
- `timestampToMarker` stays until step 3, for the instants that are still typed as plain `number`s.
- `now-indicator/timer.unit.ts` checks when the now timer wakes around clock changes, which nothing did.

**Verified:** all suites pass in both runtimes. DOM snapshots identical.

**Sizes:** `fullcalendar` 92,105 B (26 B more), scheduler 35,620 B (saved 103 B).

**Timings:** the same as step 1's (181 ms over all Preact scenarios, against 218 before 4c).

## Step 3: one kind per stored value

- A timed event is stored as moments and an all-day one as readings. Nothing keeps both any more:
  `EventInstanceRange`, `EventRangeEdge`, the `instant*Ms` fields on spans and mutations, and the dozen helpers
  that kept them in step are gone. `datelib/date-value.ts` has the two kinds and what goes between them.
- A view slices to a framing range of its axis's kind: moments for a timeline with times, readings for the rest.
  The timeline no longer has its own intersecting and slicing of selections.
- **`datesKey` and `readIn` are on the event def,** not on the entry as planned, so that an event added with
  `addEvent` and then given in `events` is covered too. The comparison with the store ignores them.
- **Only events given directly remember their zone.** Fetched ones are read in the zone the fetch asked for, as
  before.
- A selection follows the gap rule too. One from 02:30 to 03:30 on a spring-forward day had no length.
- **A simple recurring rule can still miss an occurrence after a zone change.** Both stores are expanded again
  right away, but the rule's days come from the calendar's clock until step 4. Its changelog entry moved there.
- Two drafted changelog entries were narrower than written: the resource move only went wrong in Resource
  TimeGrid, and the all-day drop only from another calendar. The specs for both fail on the previous commit,
  as do 13 others.
- `premium/CHANGELOG.md` only points to the standard one, so everything went there.

**Verified:** all suites pass in both runtimes (standard 2,357, scheduler 968; React 2,370 and 980). DOM snapshots
identical (176 fixtures), with the same hook calls. Vue and Angular pass.

**Sizes:** `fullcalendar` 92,513 B (saved 361 B), scheduler 35,951 B (saved 54 B).

**Timings,** median ms inside the call, two interleaved runs each:

| Scenario | Before 4c | Data step 4 | Step 3 |
|---|---|---|---|
| Preact, all scenarios | 197–202 | 168–169 | 160–170 |
| React, all scenarios | 474 | 450–465 | 441–449 |
| Preact, `resourceTimelineWeek` next/prev | 25.2 | 24.7 | 23.4 |
| the same, `'local'` | 25.7 | 25.2 | 23.4 |
| the same, New York | 38.1 | 24.5 | 23.0 |

### Review fixes

Two reviews. Both found the first one:

- **An all-day event that stays all-day moves on the clock,** also in a timeline and with the API. 23 real hours from
  a noon to the next moved its end a day and its start not at all. The plan's table for elapsed deltas on all-day
  edges only matters for groups that mix both kinds now.
- A timed event dragged from a DayGrid to a timeline is measured from its moment, not its reading.
- An `EventApi` object from before a time zone change read new dates in the old zone. Its strings still show that
  zone until it's used to change the event (data step 5).
- A selection's mirror event has the selection's own moments where the view doesn't clip it.
- A timeline's "+more" popover is a hit with times, as TimeGrid's is. In 7.1.5 an event dragged out of it loses its
  end.
- A change that isn't to its dates leaves an event's instance object as it was. After a zone change, the two event
  stores stay one object if they were.

Not done:

- A recurring event's other occurrences, which become all-day with the one that's dragged, aren't checked against
  `eventOverlap` and constraints. They aren't in 7.1.5 either.
- An event from 01:45 to 01:15 in the repeated hour, moved a day, gets the default length. As before.
- **For the owner:** an event dragged after a zone change, to exactly the clock time it was first given with, and
  then given again with that text, goes back to its old moment: the text alone can't tell the two apart.
- Moved to step 4: occurrences keep their names when their event becomes all-day, so a late revert can't double
  them; a recurring event given again after a zone change is read in its first zone.

**Verified:** all suites pass in both runtimes (standard 2,360, scheduler 970; React 2,373 and 982). DOM snapshots
identical.

**Sizes:** `fullcalendar` 92,646 B (133 B more), scheduler 35,962 B (11 B more).

## Step 4: recurrence

- A recurring def remembers its rule's clock. `expand` gets a range on that clock and returns readings of it, or
  moments if the rule named the clock. Core does the rest: resolving, the end, what touches the view.
- **An occurrence is named by the start its rule gives,** not by where it ended up. So the name survives the event
  becoming all-day, two occurrences on one all-day day need no counter, and a fold's two hours can't swap.
- **Occurrences that don't touch the view are dropped, also for rrules.** The plan kept the rrule plugin's extra
  day on each side in the store. With the range now on the right clock, `getEvents()` would have had more of them
  than before in some time zones, and an existing spec said so. `getEvents()` has a changelog entry.
- **When occurrences become timed, they get their times from the rule.** They went to midnight until the next
  navigation, for example after a late `revert()`.
- rrule: each rule is expanded on its clock by rrule.js, without its `UNTIL`, `RDATE`s and `EXDATE`s, which are
  compared as moments afterwards. rrule.js still gets an `UNTIL` a day late, to know where to stop.
  - The time zone of a day (`tzid` with `dtstart: '2026-01-05'`) is ignored: a day is the same everywhere.
  - A `Date` in an `until` is a moment if `dtstart` has an offset, as in 7.1.5. Otherwise it's a reading. The same
    goes for one in `exdate`, which threw an error in 7.1.5.
  - An `exrule` with no `dtstart` uses the rule's. It used to start now.
  - `DTSTART=` works, which wasn't planned (#7628): it only had to be read like the others.
  - The all-day guess is as before: timed if `dtstart`, `until`, or a date in `exdate` or `exrule` has a time. The
    standard would only look at `DTSTART`.
- The facade has `getTimeZone`. The function that adds a duration can wait for the connector that needs it (step 8).
- The business hours specs the plan asks for are in the scheduler's `resource-columns.ts`.
- `TEST_TZ` runs the specs as another system time zone.

**Verified:** 29 of the 37 new specs fail on the previous commit. They pass with the system in New York, Tokyo,
Honolulu and UTC. All suites pass in both runtimes (standard 2,397, scheduler 971; React 2,410 and 983). DOM
snapshots identical.

**Sizes:** `fullcalendar` 92,858 B (212 B more), scheduler 35,962 B (the same).

**Timings:** the same as step 3's (Preact 181 ms over all scenarios, React 434–450).

### Review fixes

- **Two occurrences could have the same id:** a start read on the calendar's clock, and an `RDATE` at a moment that
  reads the same in UTC. The id now has the date's kind in it.
- **A rule of days ignores the time zones of its other dates.** `UNTIL=20260110T235959Z` had an extra day in
  calendars east of UTC, and `EXDATE:20260107T000000Z` or `EXDATE;TZID=…:20260107` excluded nothing in most zones.
  They now mean the day they read.
- A recurring constraint was looked up with the dragged event's readings, so it wasn't found in the second of two
  repeated hours. `expandRecurring` now takes a range of either kind.
- An occurrence a month long could be missing at the end of its month: subtracting a month isn't the reverse of
  adding one. The range starts three days earlier.
- Going back to timed adds the occurrence that starts the night before the view.
- Apia's skipped day kept only one of two all-day occurrences. The rrule plugin no longer drops starts at the same
  moment. Core does, for timed events.
- **The specs have type errors no more.** Vitest doesn't check types, and steps 1 to 4 left errors in the two test
  packages. Their type check is now part of the verification.
- Not changed: `startRecur: 0` alone doesn't make an event recurring (as in 7.1.5), and a rule of days with `byhour`
  and a `tzid`, which the standard doesn't allow, runs on the calendar's clock.

**Verified:** 17 of the new specs fail on the previous commit (16 standard, 1 scheduler). The full run had 4 failures,
none from this change: `lifecycle.tsx` (React) failed whenever it ran in the last second of a minute, since the
now-indicator's timer was then too short to count, and one count in `day-table-identity.ts` was an extra body render,
which fits a minute tick during the spec. Both now have a fixed `now`. `lifecycle.tsx` was checked at four points in
the minute. The rest passed: standard 2,425 and 13 skipped, scheduler 972 and 13 skipped, React 2,439 and 984 with 1
skipped. DOM snapshots identical in both runtimes.

**Sizes:** `fullcalendar` 92,925 B (67 B more), scheduler 35,962 B (the same).

## Step 5: the timeline's slots

- A timeline's `tDateProfile` has one list, `slots`: each has its date, its key, and on an axis with times, its real
  range. Four arrays are gone, and with them `applyExactSlotMeta`. Positions, event coverage and the virtual
  scrolling all search the same list.
- `buildTimeAxis` gets each day's window as moments and divides it by real time. A window that a clock change skips
  whole gives no slots. **That fixes a bug:** in `Pacific/Apia`, the day that Samoa skipped (December 30, 2011)
  had the next day's slots, so they were there twice.
- Different from the plan: `isEnd` still asks whether the last millisecond of the event is in a slot. Containment and
  a day check give the same answer with more code.
- Whole days still compare readings to know what's past. On the day that Havana repeats midnight, comparing moments
  would show today as past.

## Step 6: the two 1 ms comparisons

- Whether a month's name is shown compares the end with the start of the next month, from the calendar system. The
  Hebrew leap year is in `calendar-systems.unit.ts`.
- Whether an event ends on a later day rounds both ends up to a midnight.

**Verified, both steps together:** all suites pass in both runtimes (standard 2,467 and 13 skipped, scheduler 1,017
and 13; React 2,480, and 1,029 and 1), and Vue's and Angular's. DOM snapshots identical.

**Sizes:** `fullcalendar` 93,460 B (28 B saved), scheduler 35,909 B (284 B saved).

**Timings:** the same as before (median of 3 runs over all Preact scenarios: 191 ms, against 194). Navigating the
timeline in React measured 8 ms slower (90 against 82), but not for users: React's development build logs the props
that changed for the browser's profiler, going through the objects in them. With that off, it's 33 ms before and
after, and all React scenarios take 267 ms. React's numbers above in this log include it.

## Step 7: independent parts

- `datelib/week-rules.ts` has the week rules and their math, which needs nothing else. The options refiner memoizes
  them on their own inputs, and `DateEnv` takes the formatting and the week rules.
- The calendar math stays as methods of `DateEnv`. Passing each caller the parts it needs is more code at every call,
  for no gain.
- The plugins' interface already came with steps 3 and 4. The connectors use only that.
- #7980 (a day repeated in Santiago) is about `toLuxonDateTime`, which v7 doesn't have. `format-luxon3` gets moments.

## Step 8: iCalendar's time zones

- `icalendar/src/feed.ts` replaces the copy of `ical-expander`. ical.js still parses the feed and repeats the rules.
  Each date gets a time zone whose offsets come from us, and then everything ical.js compares is right: `UNTIL`,
  `EXDATE`, `RDATE` and `RECURRENCE-ID`.
- **Different from the plan: for a name like `Europe/Berlin`, our own data comes before the feed's `VTIMEZONE`.**
  Feeds often describe only a few years, so a rule's later events would be an hour off, and ical.js reads a
  description with `RDATE`s wrong (0 for the first years). The feed's description is used for other names:
  `Eastern Standard Time`, and also `EST`, which browsers know as a zone without daylight saving.
- **Different from the plan: times are passed on as UTC strings** (`…Z`), not numbers, since `eventDataTransform`
  gets them, and floating times too, already read on the calendar's clock. A new time zone fetches the feed again, so
  they're read again.
- ical.js gives the offset from after a clock change for a reading that's repeated or skipped. The standard wants the
  one from before, so `getFeedZoneOffset` asks about an earlier reading.
- **Other bugs fixed on the way,** each with a spec:
  - a moved occurrence replaced one of any event at that time, not only of its own (`UID`);
  - an occurrence moved from after the view into it wasn't shown;
  - an event with `RDATE`s and no rule was missing its first date;
  - one invalid `EXDATE` stopped the whole feed.
- Four existing specs had a Zurich event's reading as if in UTC. They now expect the moment.
- **No limit on the occurrences** (added later, on the owner's rule that a view never misses a correct occurrence).
  Each event was repeated at most 1,000 times, the default of the `ical-expander` we had copied, so a daily event from
  three years ago was missing. ical.js and rrule.js can both only go through the occurrences from the first one.
  Neither keeps a list of those before the view, and now our loop doesn't either.
  - ical.js does remember the weekday of each date it has worked out, for all events together: 11,265 numbers for a
    daily event since 1996. It's static, so it stays until the page closes. Ours to accept, or theirs to fix.
  - 50 daily events since 2016 take 1.5 to 1.9 s per navigation. Before, they took 0.6 s and showed nothing. Newer
    events are a bit faster than before: 230 to 300 ms for 50 since 2025, from 340 to 380.
  - The first version passed over occurrences too early to reach the view, by the longest length of the event and its
    exceptions. It was faster (1 s), but the review found that it could miss an occurrence that its time zone makes
    days longer, kept too many starts when one exception was very long, and lost the event when an exception's end was
    invalid. Now each occurrence's own end is checked.
  - An exception in a time zone that the feed describes wrongly is left out, and the original occurrence shows.
  - **Decided against:** giving the libraries a later start, calculated from the rule. It was 100 times faster and gave
    the same results, but it's their job, and too easy to get wrong.
  - Without a limit, a feed with an old event that repeats every second can freeze the page. The rrule plugin never had
    a limit either.
  - **Left to ical.js,** which repeats some rare rules wrongly, compared with rrule.js: `FREQ=MONTHLY` with `BYMONTH`
    misses or adds months, and with the months out of order, the results are too, so our
    loop can stop before one in the view. `FREQ=YEARLY` with `BYMONTHDAY` but no
    `BYMONTH` only gives one month, and with `BYHOUR` only one hour. Plain daily, weekly, monthly and yearly rules,
    `WEEKLY` with `BYDAY`, and `MONTHLY` with `BYDAY` or `BYMONTHDAY` are right.
- ical.js knows no clock changes after 2035 for time zones that only the feed describes.
- #7733 (an event shows twice) is fixed by the `UID` check. With its feed, 7.1.5 shows Test2 twice on July 28, 2024, and
  this branch Test2 and Test3.

**Verified, steps 7 and 8 and the data model's review fixes together:** 22 of the new iCalendar specs, and the four
corrected ones, fail on data model step 5. They also pass with the system in Tokyo and Los Angeles. All suites pass
in both runtimes (standard 2,514 and 13 skipped, scheduler 1,023 and 13; React 2,527, and 1,035 and 1), and Vue's and
Angular's. DOM snapshots identical.

**Sizes:** `fullcalendar` 93,397 B (63 B saved), scheduler 35,888 B (21 B saved).

**Timings:** the same (Preact 194 ms, against 196 before step 5; React 271, against 268, without the profiler's part).

**Review fixes, steps 5 to 8** (nothing was found in steps 5 and 6):
- **One bad event could stop the whole feed again,** which step 8 had broken: one without `DTSTART`, or with a bad
  `DURATION`. Those are now left out when the feed is parsed, and an event that ical.js can't repeat is caught by
  itself. An exception with bad dates is left out alone, so the original occurrence shows.
- **`RANGE=THISANDFUTURE`:** later occurrences that it moves into the view show again (broken by step 8), and they
  move on the event's own clock, also when the exception is in UTC (wrong before too).
- **An `RDATE` before `DTSTART` shows again** when `DTSTART` is after the view (broken by step 8).
- `RDATE;VALUE=PERIOD` works, with its own length. It stopped the feed before too.
- From a re-check of these fixes:
  - checking each event made ical.js remember an exception's moment before its time zone was set, so earlier
    occurrences moved too. The check doesn't make an `ICAL.Event` anymore;
  - a bad `RECURRENCE-ID` stopped the feed, as before. Only that exception is left out now;
  - an `RDATE` with its own length also moves with a `THISANDFUTURE`;
  - a `THISANDFUTURE` from all-day to timed, or back, changes all that follow. Only the first one changed before.
- `EXDATE`s are only compared here now. ical.js gave up after 500 in a row.
- A `VTIMEZONE` with nothing in it counts as no description, so its events stay on the calendar's clock.
- Left:
  - an invalid `RRULE` still stops the feed, since ical.js refuses to parse it, as before;
  - a `VTIMEZONE` that's cut short is followed as it is, so dates outside of it can be off;
  - with ical.js 2.0, an hourly event that crosses a skipped hour is left out (2.1 and later are right);
  - `UNTIL` with only a date leaves out that day's timed occurrence, as before. The standard doesn't allow it;
  - an exception with `STATUS:CANCELLED` still shows, as before;
  - `weekNumberCalculation` functions get another `this`, which was internal and not documented.

**Verified:** 13 of the first new iCalendar specs fail on step 8, and all 90 pass, also with the system in Tokyo and Los
Angeles. The suites were run together with the data model's review fixes, see its log.

## Review of everything, both models

Seven findings. Fixed, each with a spec that fails before:

- **iCalendar:** when a `THISANDFUTURE` exception in UTC is right after a clock change, the later occurrences were an
  hour off. `getReading` now tries the offsets from before and after the change.
- **iCalendar:** a feed was requested again at the next navigation if its source had been given again as an equal
  object, since what was fetched is kept in the source's `meta`.
- **Event sources:** a source given again as an equal object, together with a new `timeZone`, kept its earlier
  object. So an `extraParams` that was then edited in place wasn't sent.
- **rrule strings:** a `DTSTART` inside an `EXRULE` or a second `RRULE` replaced the string's first one, for all rules.
  The first one counts, as in rrule.js.
- **`formatIso(date, true)`** gave the wrong offset in the second of two repeated hours, and a nonexistent time in a
  skipped one. The same in 7.1.5.
- **`eventDrop`** gave an `oldResource` and `newResource` that weren't applied, if the event stopped being
  resource-editable during the drag.

Not fixed:

- **A resource's `businessHours` after a `timeZone` change,** as in 7.1.5. It's a ticket now:
  `bugs/resource-business-hours-time-zone.md`.
- **`dayHeaderContent` in an open popover** doesn't get `revision`. It's drawn again anyway, since `textParts` is new
  each time. There's a spec now.

**Verified:** all suites pass in both runtimes (standard 2,565 and 13 skipped, scheduler 1,026 and 13; React 2,578, and
1,038 and 1). DOM snapshots identical. React's two suites needed a second run, since both stalled at the same time
in the first.

**Sizes:** `fullcalendar` 93,489 B (19 B more), scheduler 35,890 B (the same).

## After step 8: `eventTimeZone`

Decided December 14. It replaces the rule from December 13 that an event keeps the zone it was first read in while its
text is the same. That rule undid a drag to exactly the clock time the event was first given with, read the same text
in two zones, and needed ids. The design and the reasons are in fullcalendar-architecture's
`planning/features/require-event-time-zone.md`.

- **A time without an offset is read in `eventTimeZone`.** Without the option, that's the `timeZone` when it's first
  needed, which the calendar's API object remembers (`_eventTimeZone`). Fetched events use the current `timeZone` then,
  and so do iCalendar times without a zone.
- "Needed" is when an event is timed and has a time without an offset, or is all-day and has a moment, whose day
  depends on the zone. For a recurring one, also when the rule says when it starts or ends with a moment
  (`hasMoments` of a recurring type).
- Business hours and constraints stay on the calendar's clock.
- **When the option changes, given events are read again from what they were given** (`zonelessInput`,
  `rereadEvents`), also those from `addEvent`. A single event that was moved stays where it is. A recurring event's
  changed occurrences go back to the rule. One that can't be read anymore, as when its plugin was removed, is removed.
  **Fetched events are fetched again,** as for a `timeZone` change.
- After the option is removed, the last zone stays in use for given events, so nothing moves.
- `datesKey`, `readIn` and the recurring types' `inputs` are gone.
- A recurring event's changed occurrence that's still in the view after a `timeZone` change stays, also when its
  rule's start isn't in the view anymore. Before, it disappeared.

Reviewed. Fixed from the review: a source kept events read in an older zone when given again; `setStart` after
`setDates` read in the wrong zone; rereading kept an end that was now invalid, or a recurring event's cleared end;
rereading crashed when a plugin was removed at the same time; all-day recurring events with a moment were skipped;
a change to a removed event, or one that changed nothing, decided the zone; fetched events stayed in a removed
option's zone; an event in a group that couldn't move stopped being read again; iCalendar times ignored the option.

Left, as too unlikely to be worth the code (each was reproduced by a reviewer):

- `revert()` from before an `eventTimeZone` change puts the event back in the old zone.
- An abandoned React render with the first event can decide the zone.
- An event whose `Date` the app changes in place afterwards is read with the new value, or removed if invalid.
- `setDates` into the hour daylight saving skips, when `eventTimeZone` differs from `timeZone`, gives an hour long
  event. Moving by days across a clock change depends on the shown zone.
- A default duration in days, with `forceEventDuration`, isn't read again.
- A move by zero stops the event from being read again.

**Verified:** all suites pass in both runtimes (standard 2,593 and 13 skipped, scheduler 1,026 and 13; React 2,606, and
1,038 and 1). DOM snapshots and call counts identical.

**Sizes:** `fullcalendar` 93,870 B (381 B more than before `eventTimeZone`, 47 B more than before the review fixes),
scheduler 35,890 B (the same).
