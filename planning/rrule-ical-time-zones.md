# rrule and iCalendar time zones: roundup and path

The rrule and iCalendar plugins' time-zone bugs, why the code is the way it is, and a path that
fits `date-model-plan.md`. Issues are on `fullcalendar/fullcalendar`; open ones are marked.

**Status (2026-12-14): everything here is built,** on the branch `t3/component-data-architecture-review`. rrule's part
was step 4 of `date-model-plan.md`, and iCalendar's was step 8. What was done differently is in
`date-model-run-log.md`. "7.1.5" below is the latest stable release.
The research behind the decisions, with examples, is in `decisions/` (document 3).

## Decided with the owner (2026-12-13)

The goal is to do exactly what the iCalendar standard (RFC 5545) says: **a rule is worked out on a wall
clock, and the start says whose clock.** Each result then becomes a real moment, with that zone's daylight
saving rules.

| How `dtstart` is written | The rule's clock | 7.1.5 |
|---|---|---|
| `Z` | UTC. "Every day at 13:30Z" moves by an hour on a New York clock when daylight saving changes | right, except in a fold's second hour |
| a zone: `TZID=` in a string, `tzid` in an object | that zone | wrong, and depends on the computer's zone |
| an offset, in an object | the offset's own, which never changes for daylight saving | on UTC's clock |
| an offset, in a string | invalid, as in the standard. We give a clearer error | throws `Invalid UNTIL value` |
| nothing ("floating") | the calendar's, remembered from when the rule was given | right, unless `UNTIL` or `EXDATE` has a `Z` |
| a `Date`, in an object | the same as nothing: its UTC fields are the reading | the same, and guesses all-day |

- **Offsets aren't promoted.** The standard has forbidden them since 1998 (RFC 2445), because an offset
  doesn't say when the clocks change. We fix them in objects only because apps use them (#6815, #7926).
  The docs say to give a zone with `tzid`.
- **`Date`s keep rrule.js's meaning,** because the plugin is a connector that hands the rule to that
  library. They also keep today's all-day guess (#6689 stays a feature request).
- **rrule.js stays** for this v7 minor release. It only has to expand a rule on a plain clock, which it does
  correctly. Its part of our code is one function, from a rule to plain readings, so it's easy to swap.
- **iCalendar feeds respect `TZID`.** It moves events in existing calendars to their right times, so it's a
  bug fix that some users will notice.

**Left for v8,** with tickets in fullcalendar-architecture's `planning/features/`: `stricter-rrule-input.md`
(stop accepting offsets and `Date`s in an rrule object) and `replace-rrule-js.md`.

### Checked against another library

Expanding on a plain clock with rrule.js and then applying the rule's zone was compared with rrule-temporal
2.3.1, which does its own zone math: 1,500 random daily, weekly, monthly and yearly rules in five zones. 1,457
finished in both, and 1,451 gave the same moments. The 6 others are the first case below.

- **A time that daylight saving skips:** "daily at 2:30" in New York shows at 3:30 on March 8, 2026, as in
  7.1.5. RFC 5545 contradicts itself here, and its verified erratum 4271 settles it this way. rrule-temporal
  leaves that day out.
- **Rules that repeat by the hour** use hours on the clock: "every 6 hours" is 0:00, 6:00, 12:00, also on
  the day of a change. The standard doesn't say whether it means clock hours or real ones.
  - Bug to fix: on March 8, "every hour" shows 3:00 twice in 7.1.5. Two readings that resolve to the same
    moment are one occurrence.

## Why the code is the way it is

1. **Core had nowhere to keep a moment.** Until August 2026, a marker was only a wall-clock
   reading. Every timed value, single events included, was turned into a reading in the calendar's
   zone, so a fold's second hour was lost everywhere. `7bfd9d638` (2026-08-02) added
   `instantStartMs`/`instantEndMs` to single events. `RecurringType.expand` still returns readings
   only, so rrule's exact occurrences still collapse into a fold's first hour. An oversight, not a
   choice.
2. **rrule.js has no real time-zone support.** It expands "UTC-fielded" dates: the UTC fields are
   the reading. So the plugin allowed only `Z` (the comment says "only Z allowed"):
   - an exact `dtstart` (with `Z` or an offset) is turned into a UTC instant
     (`metaToRRuleDate`), so the rule is expanded on the UTC clock;
   - a floating `dtstart` is expanded on its own reading.
   - rrule.js does accept `TZID`, but its results depend on the computer's own zone. Checked with
     rrule 2.8.1 in Node: `DTSTART;TZID=America/New_York:20261030T013000` gives `05:30Z` with the
     system zone UTC, and `22:30Z` the day before with the system zone Los Angeles.
3. **The plugin doesn't recognize `TZID`.** `analyzeRRuleString` (`recurring-type.ts`) matches
   `DTSTART:` only, so `DTSTART;TZID=…:` counts as no time and no zone. The event is guessed
   all-day, and rrule.js's machine-dependent results are then treated as floating readings. The
   same regexes miss `;VALUE=DATE:`, `RDATE` and comma-separated `EXDATE`s. The last one
   throws a `TypeError`, unless the dates end in `Z`.
   - An object's `tzid` goes to rrule.js untouched, with the same machine-dependent results. "Mondays at
     9 PM" in a New York calendar is right on a New York computer, and Tuesdays at 10 AM on a Tokyo one.
   - The rule's zone mode is `isTimeZoneSpecified` OR'd across `dtstart`, `until`, `exdate` and
     `exrule`, so a `Z` on `UNTIL` alone makes a floating rule exact.
4. **Floating rules remember the zone they were created in.** Deliberate: `abeab6f37` (April
   2025, v6.1.17) fixed #5273, #7704 and #7635, where users switched `timeZone` and expected static
   recurring events to move with it, as static single events had since v6.1.6.
5. **The iCalendar plugin drops `TZID`.** It passes `startDate.toString()` on (to reuse core's
   all-day guess), and ical.js's `Time.toString()` adds `Z` for UTC and nothing for any other zone.
   A `TZID` time is read as a wall-clock time in the calendar's zone. An accident.
   - ical.js 2.2.1 does resolve `VTIMEZONE`s defined in the file (`getTimeZoneByID`), so its own
     recurrence expansion is right for those. A bare IANA `TZID` with no `VTIMEZONE` falls back to
     the machine's local zone.
   - `IcalExpander.js` reads only the first value of each `EXDATE` property.

## The issues, by cause

| Cause | Issues | Today |
|---|---|---|
| A `Z` rule keeps its UTC time of day across DST | #5973, #5985, #6729, #6999, #7680 | Intended (arshaw in #6999 and #7680). Not a bug |
| An offset `dtstart` is expanded on the UTC clock, so any day, month or hour in the rule can be wrong. Reported as the wrong weekday | #6815 (open), #7926 | Still present |
| `TZID` unrecognized: all-day guess, machine-dependent times | #6932 (open), #7921 (open) | Still present |
| `TZID` rules missing occurrences (no `UNTIL`, `COUNT`) | #6834 (open), #6833, #7190 (open) | Likely the same cause plus rrule.js's own `TZID` path. To confirm with specs |
| iCalendar `TZID` read as wall-clock | #7364 (open), #7456, #7805 (open), #6870 | Still present |
| A `UNTIL` in UTC with a `TZID` start drops the last occurrence | #7805 (open) | Still present (follows from `TZID` dropped) |
| Static events didn't move on a `timeZone` change | #5273, #7704, #7635 | Fixed in v6.1.6 and v6.1.17 by keeping the moment |
| A fold's second hour lost for exact occurrences | none filed | Still present |
| All-day recurring events move to another day after a `timeZone` change and a navigation | none filed | Still present. Fixed in core (plan, "Recurrence") |
| `Date` inputs in rrule options | #4955 (fixed), #6689 (open: `Date`s default to all-day) | Feature request; out of scope. `allDay: false` solves it |
| `DTSTART=` instead of `DTSTART:` | #7628 | Not supported by rrule.js; out of scope |

## What an offset does today

All with a start ending in `-04:00`, run on 7.1.5's rrule plugin:

| Rule | 7.1.5 shows | Right |
|---|---|---|
| Daily or weekly, with no days named | right | |
| Mondays, 9 PM | Sundays | Mondays |
| The 1st of the month, 9 PM | the last day of the month | the 1st |
| Monthly, starting April 30, 9 PM | April 30, then May 31 | April 30, then May 30 |
| Daily, only in June, 9 PM | skips June 30, shows May 31 | all of June |
| Daily, `byhour: [9, 17]` | 5 AM and 1 PM | 9 AM and 5 PM |

Reading the whole rule on the offset's clock fixes every row. Rules that are right today don't change. An
app that worked around the bug, for example by writing `byhour` in UTC, has to undo that.

## Floating rules and zone changes

A floating rule keeps the clock it was first read on, so its events keep their moments when the calendar's
zone changes, as other events do (`date-model-plan.md`, "Remembering the zone"). Users asked for that:
- #5273's title is "Change timezone doesn't affect recurring event start/end time": users read an
  unchanged wall-clock time as the zone switch doing nothing;
- #7635 and #7704 expect New York `10:30` to show as `09:30` after switching to Chicago;
- #6870 reports iCalendar recurring events not shifting "while singular events do".

The exception is iCalendar's **floating** times (no `Z`, no `TZID`). RFC 5545 defines them as the
same wall-clock time in every zone, and the feed is reparsed on a zone change, so they're re-read.
That's correct and stays.

## Path

Each rule is expanded on its own clock, as RFC 5545 says, and core gets exact moments wherever the
input named one.

1. **rrule: one clock per rule** (with plan step 4, the recurrence contract).
   - `Z`: the UTC clock, as today.
   - `TZID=X` (string form) or `tzid: 'X'` (object form): the plugin removes the `TZID` before
     rrule.js sees it, expands the floating reading, and resolves each result with core's
     `TimeZone` for `X`: a fold gives the first occurrence, a gap moves forward, as RFC 5545 says.
     Needs the facade to hand out a `TimeZone` for any IANA id or fixed offset.
   - A fixed offset in an object (`'2022-04-14T01:30:00+02:00'`): that offset's clock, with no DST. Temporal
     accepts `+02:00` as a zone id, so it takes the same path as a named zone. Fixes #6815 and #7926.
   - An offset in a string (`DTSTART:20221019T210000-0400`): an error that names the problem and suggests
     `TZID`.
   - A `Date`: its UTC fields are the reading, rrule.js's own convention (`Date.UTC(…)`), so it's
     floating, as today.
   - Floating: the calendar's clock, as today.
   - `expand` returns tagged starts: exact moments for `Z`, `TZID` and offsets, readings for
     floating rules and `Date`s. Starts that resolve to the same moment are one occurrence.
   - **Ends:** the `duration` is added to each start's moment, hours as real time and days on the rule's
     clock, as RFC 5545 says. See the plan's "Ends".
   - **`dtstart` alone sets the rule's clock.** A `Z` on `UNTIL` or `EXDATE` no longer changes it.
   - **Exact `UNTIL` and `EXDATE` are applied after resolving**, in epoch milliseconds: rrule.js
     gets `UNTIL` on the rule's clock, padded by a day, and the plugin filters the resolved
     occurrences. So a `Z` `UNTIL` with a `TZID` start keeps its last occurrence (#7805's pattern), also
     in a fold. For a floating rule, "resolved" means on the clock it remembers, so a zone change doesn't
     change which occurrences are left.
   - **An exact `RDATE`** (string form) stays an exact moment, whatever the rule's clock.
   - **Order:** each `RRULE` is expanded and cut off at its own `UNTIL`. Then come the `RDATE`s, which an `UNTIL`
     never cuts off. Doubles are dropped, and last the `EXDATE`s and `EXRULE`s are taken away, compared as
     moments. An `EXRULE` runs on the clock of its own `dtstart`.
   - **A real line parser replaces `analyzeRRuleString`'s regexes:** `DTSTART;TZID=…:`,
     `;VALUE=DATE:`, `RDATE`, and repeated or comma-separated `EXDATE`s. A `TZID` rule with a time
     is then timed (#6932).
   - **Simple recurrence** (core) converts its framing range to the rule's clock when that differs
     from the calendar's, so occurrences near the view's edges aren't missed after a zone change
     (Neon's finding; to confirm with a spec). See the plan's "Recurrence".
2. **iCalendar: keep each time's zone** (plan step 8).
   - `TZID`s defined by a `VTIMEZONE` already resolve in ical.js. A bare IANA `TZID` resolves
     through a small `ICAL.Timezone` adapter over core's `TimeZone`, instead of the machine's
     zone.
     - **As built:** a name like `Europe/Berlin` always resolves with core's data, also if the feed has a `VTIMEZONE`
       for it. Feeds often describe only a few years. The reasons are in `date-model-run-log.md`, step 8.
   - Pass each time on by its kind, with `allDay` from `isDate` instead of string guessing: UTC
     and zoned times as exact epoch milliseconds (`toUnixTime() * 1000`), floating as wall-clock,
     `DATE` as a date.
   - A `TZID` that resolves neither way falls back to wall-clock, as today.
   - **Ends:** ical.js adds a `DURATION` to the clock reading, so `PT8H` from 10 PM ends at 6 AM on the night
     New York repeats an hour. The connector works the end out itself instead, from the resolved start, for
     single events and occurrences, and also uses it to pick the events in range.
     - A single event's `DTEND` is its own moment.
     - For a recurring event with a `DTEND`, the standard gives every occurrence the first one's real length:
       "the same exact duration will apply to all the members of the generated recurrence set" (3.8.5.3, no
       errata). It gives no example with a clock change.
       **Decided (2026-12-13):** follow the standard, so a 10 PM–6 AM shift ends at 5 AM that night. Simple
       recurrence's `endTime` is different: it stays a clock time (the date plan's "Ends").
       - ical.js 2.2.1 takes the first one's real length too, but adds it to the clock reading, which gives 6 AM
         (run in Node).
       - So a series that **starts** on that night is wrong from its first event: it ends at 7 AM, though its
         `DTEND` says 6 AM. After, the first ends at 6 AM. Its real length is 9 hours, so the later ones end at
         7 AM, as they do now. That's what the standard says, and it's rare. Add a spec for it.
   - `IcalExpander.js` reads every `EXDATE` value and compares in epoch milliseconds.
   - Later, optional: on a `timeZone` change, re-expand the parsed file instead of downloading it
     again, which removes #7364's flicker.
3. **Specs first.** Each issue above that's still present gets a spec before its fix: #6815,
   #6833/#6834, #6932, #7190, #7364, #7456, #7805, #7921, and the fold's second hour. Most of them
   need the CI runs in more than one system zone, or a fixed `TZ`, because rrule.js's `TZID` bug
   depends on the machine's zone.

## What breaks

All of these change output from wrong to right, so they're bug fixes in the changelog ("Changelog and docs"
below):
- `TZID` rules: correct times and weekdays on every machine, instead of machine-dependent ones, and
  timed instead of all-day;
- offset rules: days, months and hours on the offset's clock, instead of UTC's;
- iCalendar `TZID` times: the right moment instead of the wall-clock reading in the calendar's zone;
- exact occurrences in a fold's second hour: drawn there, instead of an hour early;
- events that run through a clock change: an rrule's `duration`, and a feed's `DURATION` or recurring `DTEND`,
  are real time, so the end moves by an hour on that night only.

What doesn't change: `Z` rules keep their UTC time of day; floating rules keep the calendar's clock;
`Date` inputs keep today's all-day guess (#6689 stays a feature request).

## Changelog and docs

Drafts. The docs changes are in fullcalendar-evals' `queues/docs-changes.md`, under "Dates, time zones and
recurrence", and go live on release day.

rrule, with plan step 4:

```md
- FIX: A time zone in an rrule, either `DTSTART;TZID=America/New_York:…` in a string or `tzid` in an object, is now respected. Events showed as all-day, or at times that depended on the computer's own time zone (#6932, #7921)
- FIX: When an rrule object's `dtstart` has an offset, the rule's days, months and hours are now read in that offset instead of in UTC. If you adjusted a rule to work around this, such as writing `byhour` in UTC, undo that adjustment (#6815, #7926)
- FIX: A `Z` on an rrule's `UNTIL` or `EXDATE` moved every event of a rule whose `DTSTART` has no time zone
- FIX: An rrule string with several dates in one `EXDATE` threw an error if they had no `Z`
- FIX: An rrule event in UTC showed an hour early during the hour repeated by daylight saving
- FIX: An hourly rrule showed an event twice when daylight saving skips an hour
```

#6833, #6834 and #7190 (`TZID` rules missing occurrences) join the first entry if their specs pass.

iCalendar, with plan step 8:

```md
- FIX: iCalendar events with a `TZID` now show at their correct time. They were read in the calendar's time zone (#7364, #7456, #7805, #6870)
- FIX: A recurring iCalendar event, or one with a `DURATION`, lasted an hour too long or too short if daylight saving changed during it
```

## Neon's review

Neon (high) reached the same causes and path independently, and recommends keeping the moment on a
zone change for static events, with JSON feeds left to the server and iCalendar floating times
re-read per RFC 5545. Its extra findings are folded in above. One disagreement:

- **`Date` inputs.** Neon proposes treating a `Date` `dtstart` as an exact UTC moment and timed
  (fixing #6689). This plan keeps today's floating reading: rrule.js's own convention is
  `datetime(…)`/`Date.UTC(…)` Dates whose UTC fields are the reading, and this repo's specs pass
  them that way, so the change would shift every such rule by the calendar's offset. The owner decided
  to keep rrule.js's meaning.
