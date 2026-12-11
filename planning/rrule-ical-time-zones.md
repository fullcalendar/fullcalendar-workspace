# rrule and iCalendar time zones: roundup and path

The rrule and iCalendar plugins' time-zone bugs, why the code is the way it is, and a path that
fits `date-model-plan.md`. Issues are on `fullcalendar/fullcalendar`; open ones are marked.

## Why the code is the way it is

1. **Core had nowhere to keep a moment.** Until August 2026, a marker was only a wall-clock
   reading. Every timed value, single events included, was turned into a reading in the calendar's
   zone, so a fold's second hour was lost everywhere. `7bfd9d638` (2026-08-02) added
   `instantStartMs`/`instantEndMs` to single events. `RecurringType.expand` still returns readings
   only, so rrule's exact occurrences still collapse into a fold's first hour (plan default 4). An
   oversight, not a choice.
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
   same regexes miss `;VALUE=DATE:`, `RDATE` and comma-separated `EXDATE`s (Neon reports the last
   one throws).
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
| An offset `dtstart` is expanded on the UTC clock, so weekdays shift | #6815 (open), #7926 | Still present |
| `TZID` unrecognized: all-day guess, machine-dependent times | #6932 (open), #7921 (open) | Still present |
| `TZID` rules missing occurrences (no `UNTIL`, `COUNT`) | #6834 (open), #6833, #7190 (open) | Likely the same cause plus rrule.js's own `TZID` path. To confirm with specs |
| iCalendar `TZID` read as wall-clock | #7364 (open), #7456, #7805 (open), #6870 | Still present |
| A `UNTIL` in UTC with a `TZID` start drops the last occurrence | #7805 (open) | Still present (follows from `TZID` dropped) |
| Static events didn't move on a `timeZone` change | #5273, #7704, #7635 | Fixed in v6.1.6 and v6.1.17 by keeping the moment |
| A fold's second hour lost for exact occurrences | none filed | Still present (plan default 4) |
| `Date` inputs in rrule options | #4955 (fixed), #6689 (open: `Date`s default to all-day) | Feature request; out of scope |
| `DTSTART=` instead of `DTSTART:` | #7628 | Not supported by rrule.js; out of scope |

## A decision to revisit: plan decision 3

The owner chose (plan, "A time-zone change re-reads wall-clock input") that a wall-clock event shows
at the same wall-clock time after `timeZone` changes. That was based on my claim that remote sources
already behave that way. **The claim was wrong.** JSON feeds are refetched with the new `timeZone`
sent as a parameter, so the server returns times for the new zone and the moment holds. The issue
history points the same way:
- #5273's title is "Change timezone doesn't affect recurring event start/end time": users read an
  unchanged wall-clock time as the zone switch doing nothing;
- #7635 and #7704 expect New York `10:30` to show as `09:30` after switching to Chicago;
- #6870 reports iCalendar recurring events not shifting "while singular events do".

Re-reading would undo the v6.1.6 and v6.1.17 fixes. The fold bug that started this (06:30 UTC
landing on the first `01:30`) is fixed by keeping the moment instead, which was the plan's original
default 3.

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
     Needs the facade to hand out a `TimeZone` for any IANA id.
   - A fixed offset (`'2022-04-14T01:30:00+02:00'`): that offset's clock, with no DST. Fixes the
     weekday in #6815 and #7926.
   - A `Date`: its UTC fields are the reading, rrule.js's own convention (`Date.UTC(…)`), so it's
     floating, as today.
   - Floating: the calendar's clock, as today.
   - `expand` returns tagged starts: exact moments for `Z`, `TZID` and offsets, readings for
     floating rules and `Date`s (default 4).
   - **`dtstart` alone sets the rule's clock.** A `Z` on `UNTIL` or `EXDATE` no longer changes it.
   - **Exact `UNTIL` and `EXDATE` are applied after resolving**, in epoch milliseconds: rrule.js
     gets `UNTIL` padded by a day, and the plugin filters the resolved occurrences. So a `Z`
     `UNTIL` with a `TZID` start keeps its last occurrence (#7805's pattern), also in a fold.
   - **A real line parser replaces `analyzeRRuleString`'s regexes:** `DTSTART;TZID=…:`,
     `;VALUE=DATE:`, `RDATE`, and repeated or comma-separated `EXDATE`s. A `TZID` rule with a time
     is then timed (#6932).
   - **Simple recurrence** (core) widens its framing range by a day when the rule's zone differs
     from the calendar's, so occurrences near the view's edges aren't missed after a zone change
     (Neon's finding; to confirm with a spec).
2. **iCalendar: keep each time's zone** (its own step after step 4).
   - `TZID`s defined by a `VTIMEZONE` already resolve in ical.js. A bare IANA `TZID` resolves
     through a small `ICAL.Timezone` adapter over core's `TimeZone`, instead of the machine's
     zone.
   - Pass each time on by its kind, with `allDay` from `isDate` instead of string guessing: UTC
     and zoned times as exact epoch milliseconds (`toUnixTime() * 1000`), floating as wall-clock,
     `DATE` as a date.
   - A `TZID` that resolves neither way falls back to wall-clock, as today.
   - `IcalExpander.js` reads every `EXDATE` value and compares in epoch milliseconds.
   - Later, optional: on a `timeZone` change, re-expand the parsed file instead of downloading it
     again, which removes #7364's flicker.
3. **Specs first.** Each issue above that's still present gets a spec before its fix: #6815,
   #6833/#6834, #6932, #7190, #7364, #7456, #7805, #7921, and the fold's second hour. Most of them
   need the CI runs in more than one system zone, or a fixed `TZ`, because rrule.js's `TZID` bug
   depends on the machine's zone.

## What breaks

All of these change output from wrong to right, so they're bug fixes in the changelog:
- `TZID` rules: correct times and weekdays on every machine, instead of machine-dependent ones, and
  timed instead of all-day;
- offset rules: weekdays and times on the offset's clock, instead of UTC's;
- iCalendar `TZID` times: the right moment instead of the wall-clock reading in the calendar's zone;
- exact occurrences in a fold's second hour: drawn there, instead of an hour early.

What doesn't change: `Z` rules keep their UTC time of day; floating rules keep the calendar's clock;
`Date` inputs keep today's all-day guess (#6689 stays a feature request).

## Neon's review

Neon (high) reached the same causes and path independently, and recommends keeping the moment on a
zone change for static events, with JSON feeds left to the server and iCalendar floating times
re-read per RFC 5545. Its extra findings are folded in above. One disagreement:

- **`Date` inputs.** Neon proposes treating a `Date` `dtstart` as an exact UTC moment and timed
  (fixing #6689). This plan keeps today's floating reading: rrule.js's own convention is
  `datetime(…)`/`Date.UTC(…)` Dates whose UTC fields are the reading, and this repo's specs pass
  them that way, so the change would shift every such rule by the calendar's offset. If wanted,
  it's an opt-in (`tzid: 'UTC'`), not a default.
