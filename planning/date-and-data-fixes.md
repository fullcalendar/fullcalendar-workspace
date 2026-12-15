# What the date and data model plans fix

Every bug and GitHub ticket that `date-model-plan.md`, `rrule-ical-time-zones.md` and `data-model-plan.md`
fix, touch or might affect. Keep it up to date as steps land: mark the commit, and correct the changelog
entry's ticket numbers.

"D3" is step 3 of the date plan, "M3" step 3 of the data model plan. Tickets are in `fullcalendar/fullcalendar`
and open unless marked. Open tickets were searched on 2026-12-13 by keyword, so one with an unusual title can
be missing. Last checked against the code, the specs, the commits and `standard/CHANGELOG.md` on 2026-12-15.

**Checked:** "7.1.5" was run on the latest stable release, "code" was only read, and "branch" was run on this
branch. "Spec" names the spec that covers it.

**Steps and their commits:** D1 `1a901376d`, D2 `c6f82cb34`, D3 `60f9f7d7f`, D4 `59ee859de`, D5 `03b817958`,
D6 `363c976bb`, D7 `f69b74a53`, D8 `99f9b6364`, `eventTimeZone` `070b8fe8d`. M1 was skipped (M5 fixes the same
bugs), M2 `f3e9fd8cb`, M3 `c545122a6`, M4 `235e932d6`, M5 `a938784e1`. Each has review-fix commits after it.
Every row below has its changelog entry, except #5878's (see "Changelog entries to check").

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
| `formatIso`'s `omitTime` keeps the time unless it's midnight | #5878 | `ad93fd26f`, after D3 | 7.1.5 and branch, also with `timeZone: 'local'`. Specs (`time-zones/named-time-zones.ts`, `daylight-saving.ts`) fail on the build before the fix |

### Recurring events (rrule)

| Bug | Tickets | Step | Checked |
|---|---|---|---|
| A named zone (`TZID`, `tzid`) is ignored: all-day events, or times that depend on the computer | #6932, #7921 | D4 | 7.1.5 |
| The same, in the tickets about missing occurrences | #6834, #7190, #6833 (closed) | D4 | 7.1.5 and branch, on each ticket's rule. In 7.1.5, #6834's and #6833's were all-day and #7190's were at 08:00 with the computer in New York and 21:00 in Tokyo, not 13:00. None was missing in the specs' weeks. Spec: `event-api/recurrence-time-zones.ts` |
| An offset in `dtstart` puts events on the wrong days or hours | #6815, #7926 (closed) | D4 | 7.1.5 |
| A `Z` on `UNTIL` or `EXDATE` moves every event of a rule with no zone | none. #8030 complains about `UNTIL` too | D4 | 7.1.5 for `UNTIL` |
| Several dates in one `EXDATE` throw an error, unless they end in `Z` | none | D4, or any time | 7.1.5 |
| A `Date` in `exdate` throws an error | #7489 | D4 | 7.1.5 throws `Cannot read properties of null (reading 'isTimeUnspecified')`, branch excludes the day. Specs: `recurrence-rrule.ts`, `recurrence-time-zones.ts` |
| A UTC rule's event is an hour early in the repeated hour | none | D4 | 7.1.5 |
| An hourly rule shows an event twice when an hour is skipped | none | D4 | 7.1.5 |

### iCalendar feeds

| Bug | Tickets | Step | Checked |
|---|---|---|---|
| A `TZID` is read in the calendar's zone, also in recurring events | #7364, #7805, #7456 (closed), #6870 (closed) | D8 | code |
| A `DURATION` is an hour too long or short across a clock change | none | D8 | ical.js 2.2.1 |
| So is a recurring event with a `DTEND` | none | D8 | ical.js 2.2.1 |
| Moving one occurrence of a recurring event also replaces another event's at that time | #7733 | D8 (`6c182ca88`) | 7.1.5 and branch, with the ticket's feed (`date-model-run-log.md`, step 8) |

### Events and the Event Object

| Bug | Tickets | Step | Checked |
|---|---|---|---|
| An external element with a `startTime`, dropped on a day, makes an all-day event with a time | #6598 | D3 | 7.1.5 |
| One with a `duration` under a day and no `startTime` makes an all-day event that ends at 2 AM. In v5 it couldn't be dropped at all | #5755 | D3 | 7.1.5 |
| `setAllDay` on one occurrence leaves the others with times | none | D3 | branch (Astra) |
| `revert()` after removing a recurring event brings back one occurrence, or none | none | M5 | branch (Astra) |
| An occurrence's object stops working after navigating | none | M2 | 7.1.5 |
| Reading an object whose event is gone can throw an error | none | M5 | 7.1.5 |
| An object kept during a `timeZone` change gives dates in the old zone | none | M5 | 7.1.5 |
| With an `id`, an event dropped after its source was fetched or given again during the drag is duplicated, or gets its earlier fields back | #7067, part of #6218 | before these plans: input processing step 5 (`46fbf5c81`) | 7.1.5 and branch, see #6218 below. Spec: `event-sources/refetch-keeps-events.ts` |

### Speed and refetching

| Problem | Tickets | Step | Checked |
|---|---|---|---|
| Changing one event in a large array parses and redraws all of them | none | M3 | 7.1.5 |
| Changing one event (`setProp`, `setExtendedProp`, a new array with one new object, a drop) calls `eventContent` for every event | part of #5594 | before these plans: the memoized `CustomContent` (`c652e34cb`), and M3 for a new array | 7.1.5 and branch, see #5594 below. Specs: `event-api/live-objects.ts`, `event-sources/changed-events.ts`, `event-drag/daygrid.ts` |
| An `eventSources` array written inline refetches on every render | #7085, in part: an inline function, also `extraParams`, still refetches | M4 | code |

## Regressions on this branch, not in any release

Both are fixed.

- Edits to nested values that Vue and Angular report weren't drawn. Fixed in M3 (events) and M4 (resources).
  Specs: `event-sources/changed-events.ts` ("edited in place, with the option named") and the scheduler's
  `resource-data/changed-resources.ts` ("with the option named"). Both passed on 2026-12-15. The run log has Vue's
  and Angular's suites passing after M3 and M4. They weren't run again.
- Dates as records made the calendar slower and larger. D1 made them numbers again: 1,669 B saved, and all Preact
  scenarios took 186 ms, against 283 with records and 217 before them (`date-model-run-log.md`, step 1). The
  script-tag bundle is still larger than 7.1.5's, for the whole branch, not the records: 93,851 B against
  92,614 B, minified and gzipped (`sizes.mjs`'s method, 2026-12-15). Speed against 7.1.5 wasn't measured.

## Tested on 2026-12-15

With the latest stable release and this branch, in Chromium through Playwright, in plain JS, and in React where the
ticket uses it. CodePen and CodeSandbox refused automated requests, so each ticket's steps were rebuilt from its
text.

- **#7070** (a React state update after unmount): **already fine in 7.1.5.** In React 17, an events function that
  settles after unmount (with a callback 500 ms later, as in the ticket, or a promise) and a JSON feed whose `fetch`
  resolves after unmount print nothing on either version. A control that sets state after unmount does print the
  warning there. The spec in `react17-tests/tests/smoke.tsx` follows the report, and it fails with the warning when
  the branch's store delivers changes after unmount (checked by editing the built bundle). The changelog's #7070
  entry claims a fix that 7.1.5 didn't need.
- **#5594** (`eventContent` called for events that didn't change): **fixed on the branch** for a change to one
  event: clicking one whose `eventClick` calls `setProp('title')`, `setProp`, `setExtendedProp`, a new array with one
  new object, and a drop. 7.1.5 called it for all 60 events each time, the branch for that one only. A new array of
  copies with the same data: 60 calls against 0. In React with every prop stable, one changed event: 60 against 1.
  **Already fine in 7.1.5:** no event remounts in any of these (the ticket's second complaint), no calls on a
  re-render with the same props, and none for other events during a drag. **Still broken on both:** a change to any
  option calls it for every event, even a handler that has nothing to do with content (`eventClick`, `dateClick`,
  `eventDidMount`: 60 calls). In React, that's every re-render of a component that passes an inline handler, as the
  ticket's does. See below.
- **#6218** (an event duplicated when `events` changes during a drag): **fixed on the branch with ids.** A function
  source refetched during the drag left the event twice in 7.1.5 (at the old and the new time), once on the branch.
  Copies with a changed title given during the drag: 7.1.5 brought back the old title. **Still broken on both
  without ids:** copies given, or refetched, during the drag leave the event twice. The same array, or a new array of
  the same objects, is fine on both. When `eventDrop` saves the drop and gives the events again, both are fine. The
  ticket's sandbox couldn't be opened, so whether its events had ids is unknown. See below.
- **#7998** (wrong dates when the calendar's zone is far behind the computer's): **already fine in 7.1.5.** With the
  browser in Asia/Kolkata and the calendar in Pacific/Honolulu or Pacific/Pago_Pago, at a moment that's already the
  next day in Kolkata, both versions show the calendar's day as today, in the title, the now indicator's column and
  height, `getDate()`, and a selection's start. So with the reverse case (Toronto and Kolkata) and the second
  report's (New York and Europe/Dublin with `firstDay: 1`: the week starts on Monday). The report was on v6 with the
  moment-timezone plugin, which v7 doesn't have: v7 knows named zones itself.
- **#7980** (`toLuxonDateTime` repeats a day where midnight is skipped): **doesn't apply to v7,** which has no
  `toLuxonDateTime`. `format-luxon3` gets moments (`date-model-run-log.md`, step 7).

## Next to this work, but not fixed by it

| What | Ticket | Why not |
|---|---|---|
| Any option change calls `eventContent`, and every other content hook, for every event | #5594 (the rest of it) | Found on 2026-12-15. `CustomContent` reads `useViewOptions()`, so a new options object re-renders it past its `memo`, and it calls the generator on every render. Smallest fix: don't call the generator again while `generator` and `renderProps` (shallowly) are the same as last time. With that in a copy of the built bundle, a new `eventClick` called it 0 times instead of 60 |
| Without ids, an event dropped after its events were given again as copies, or refetched, during the drag is there twice | #6218 (the rest of it) | Found on 2026-12-15. The copy gets new internal ids, so `rebaseInteractionEvents` doesn't find the dragged instance and keeps the store from the drag's start, and `changeEvents` merges that back beside the copy. Smallest fix: at the drop, if the instance is gone because its source's events were replaced (a revision taken at the drag's start), don't merge it back. An event removed with the API during the drag still has to come back, as a spec in `live-objects.ts` expects |
| An `exdate` that's only a date doesn't remove that day's timed occurrence | #6105 | It's what the standard and rrule.js say |
| `Date`s in an rrule default to all-day | #6689 | Keeps rrule.js's meaning |
| Setting an event's recurrence with `setProp` | #4393, #6488 | A feature |
| Replacing rrule.js | #8030 | v8: `replace-rrule-js.md` |
| Unsaved edits are undone when `events` changes | #5284 (closed), fullcalendar-react#33 | Works as in 7.1.5 |
| Dragging between calendars in different zones | fullcalendar-architecture's `bugs/drag-between-time-zones.md` | Separate, though D3 changes the same code |
| `isPast` and `isFuture` differ by view | fullcalendar-architecture's `bugs/is-past-by-view.md` | Separate, though D3 changes the same code |
| Whether `addEvent()` events survive a change to `events` | fullcalendar-architecture's `bugs/addevent-events-on-events-change.md` | v8 |
| Knowing that an event is recurring | #4753, #5262 | A feature |

## Changelog entries to check

- **#7070:** the entry claims a fix, but 7.1.5 didn't warn in any of the ticket's cases. Remove it, unless there's a
  case these runs missed.
- **PERF, "`eventContent` is called again only when its argument or the callback itself changes":** not while
  another option changes, which still calls it for every event. Its example, "dragging an event in month view no
  longer calls it for every other visible event", is right for the drop. During the drag, 7.1.5 didn't call it for
  the others either.
- **#5878** has no entry yet. **#5594** and **#6218** aren't named in any entry.

## Behavior that changes without a bug report

- One `EventApi` object per event, always up to date (M5). The one that needs care: see
  `data-model-plan.md`, "Changelog and docs".
- An event edited in place is ignored when the array also gets another event (M3).

**Tickets that stay "working as intended":** a `Z` rule keeps its UTC time when the clocks change (#5973, #5985,
#6729, #6999, #7680, all closed). **Fixed before, and kept:** static events move with `timeZone` (#5273, #7704,
#7635).
