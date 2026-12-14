# What the date and data model plans fix

Every bug and GitHub ticket that `date-model-plan.md`, `rrule-ical-time-zones.md` and `data-model-plan.md`
fix, touch or might affect. Keep it up to date as steps land: mark the commit, and correct the changelog
entry's ticket numbers.

"D3" is step 3 of the date plan, "M3" step 3 of the data model plan. Tickets are in `fullcalendar/fullcalendar`
and open unless marked. Open tickets were searched on 2026-12-13 by keyword, so one with an unusual title can
be missing.

**Checked:** "7.1.5" was run on the latest stable release, "code" was only read, and "branch" was run on this
branch.

## Fixed

### Time zones and daylight saving

| Bug | Tickets | Step | Checked |
|---|---|---|---|
| After a `timeZone` change, changing one event moved the others | none | D3 | 7.1.5 |
| After a `timeZone` change, a recurring event that belongs in the view is missing until you navigate | none | D3 | branch (Astra) |
| After a `timeZone` change and a navigation, all-day recurring events are on another day | none | D4 | 7.1.5 |
| An event in the skipped hour is drawn at a time that doesn't exist | none | D3 | code |
| Moving an event to another resource in the repeated hour changes its time | none | D3 | code |
| Events in the repeated hour are in the wrong order | none | D3 | code |
| An all-day event dropped on the second of two repeated hours lands on the first | none | D3 | code |
| An event with no `end`, or a recurring one with a `duration`, is an hour too long or short across a clock change | none | D3, D4 | 7.1.5 for `duration` |
| `formatIso` gives the wrong offset in the second of two repeated hours | none | D3 | branch (Astra) |

### Recurring events (rrule)

| Bug | Tickets | Step | Checked |
|---|---|---|---|
| A named zone (`TZID`, `tzid`) is ignored: all-day events, or times that depend on the computer | #6932, #7921 | D4 | 7.1.5 |
| Rules with `TZID` and no `UNTIL` miss occurrences | #6834, #7190, #6833 (closed) | D4 | not yet: probably the same cause. Specs first |
| An offset in `dtstart` puts events on the wrong days or hours | #6815, #7926 (closed) | D4 | 7.1.5 |
| A `Z` on `UNTIL` or `EXDATE` moves every event of a rule with no zone | none. #8030 complains about `UNTIL` too | D4 | 7.1.5 for `UNTIL` |
| Several dates in one `EXDATE` throw an error, unless they end in `Z` | none | D4, or any time | 7.1.5 |
| A UTC rule's event is an hour early in the repeated hour | none | D4 | 7.1.5 |
| An hourly rule shows an event twice when an hour is skipped | none | D4 | 7.1.5 |

### iCalendar feeds

| Bug | Tickets | Step | Checked |
|---|---|---|---|
| A `TZID` is read in the calendar's zone, also in recurring events | #7364, #7805, #7456 (closed), #6870 (closed) | D8 | code |
| A `DURATION` is an hour too long or short across a clock change | none | D8 | ical.js 2.2.1 |
| So is a recurring event with a `DTEND` | none | D8 | ical.js 2.2.1 |

### Events and the Event Object

| Bug | Tickets | Step | Checked |
|---|---|---|---|
| An external element with a `startTime`, dropped on a day, makes an all-day event with a time | #6598 | D3 | 7.1.5 |
| One with a `duration` under a day and no `startTime` makes an all-day event that ends at 2 AM. In v5 it couldn't be dropped at all | #5755 | D3 | 7.1.5 |
| `setAllDay` on one occurrence leaves the others with times | none | D3 | branch (Astra) |
| `revert()` after removing a recurring event brings back one occurrence, or none | none | M5 | branch (Astra) |
| An occurrence's object stops working after navigating | none | M2 | 7.1.5 |
| Reading an object whose event is gone can throw an error | none | M1 or M5 | 7.1.5 |
| An object kept during a `timeZone` change gives dates in the old zone | none | M1 or M5 | 7.1.5 |

### Speed and refetching

| Problem | Tickets | Step | Checked |
|---|---|---|---|
| Changing one event in a large array parses and redraws all of them | none | M3 | 7.1.5 |
| An `eventSources` array written inline refetches on every render | #7085, in part: an inline function, also `extraParams`, still refetches | M4 | code |

## Regressions on this branch, not in any release

- Edits to nested values that Vue and Angular report aren't drawn (M3, M4).
- Dates as records made the calendar slower and larger (D1).

## Already fixed on this branch, not in the changelog

- #7489: a `Date` in `exdate` throws an error in 7.1.5. The date library work fixed it. Still needed: a spec and
  a changelog entry.

## To test again, might be helped

- #5594: `eventContent` is called for events that didn't change (M3).
- #6218: an event is duplicated when `events` changes during a drag. The unreleased changelog's #7067 entry
  probably covers it. Try its CodePen.
- #7733: an iCalendar event with a `RECURRENCE-ID` shows twice (D8 works in the same file).
- #7980: `toLuxonDateTime` repeats a day where midnight is skipped, as in Santiago (D7 checks this connector).
- #7998: the wrong date when the calendar's zone is far from the computer's. Reported on v6.

## Next to this work, but not fixed by it

| What | Ticket | Why not |
|---|---|---|
| `formatIso`'s `omitTime` keeps the time | #5878. Still so in 7.1.5 | Small, and D3 changes the same function. Worth doing then |
| An `exdate` that's only a date doesn't remove that day's timed occurrence | #6105 | It's what the standard and rrule.js say |
| `Date`s in an rrule default to all-day | #6689 | Keeps rrule.js's meaning |
| Setting an event's recurrence with `setProp` | #4393, #6488 | A feature |
| Replacing rrule.js | #8030 | v8: `replace-rrule-js.md` |
| Unsaved edits are undone when `events` changes | #5284 (closed), fullcalendar-react#33 | Works as in 7.1.5 |
| Dragging between calendars in different zones | fullcalendar-architecture's `bugs/drag-between-time-zones.md` | Separate, though D3 changes the same code |
| `isPast` and `isFuture` differ by view | fullcalendar-architecture's `bugs/is-past-by-view.md` | Separate, though D3 changes the same code |
| Whether `addEvent()` events survive a change to `events` | fullcalendar-architecture's `bugs/addevent-events-on-events-change.md` | v8 |
| Knowing that an event is recurring | #4753, #5262 | A feature |

## Behavior that changes without a bug report

- One `EventApi` object per event, always up to date (M5). The one that needs care: see
  `data-model-plan.md`, "Changelog and docs".
- An event edited in place is ignored when the array also gets another event (M3).

**Tickets that stay "working as intended":** a `Z` rule keeps its UTC time when the clocks change (#5973, #5985,
#6729, #6999, #7680, all closed). **Fixed before, and kept:** static events move with `timeZone` (#5273, #7704,
#7635).
