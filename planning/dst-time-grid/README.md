# DST in the time grid: what others do

Competitive analysis for the time grid's DST look. Recorded 2026-12-11. **Decided the same day:**
FullCalendar's time grid keeps its plain 24-hour axis, like these products (`date-model-plan.md`,
"Decided with the owner").

## Summary

Every product checked draws a fixed 24-hour wall-clock axis and places events by wall-clock time. None
repeats the fall-back hour or removes the spring-forward hour, not even in a one-day view, where
doing so would cause no layout problem. So there's a clear consensus, and it's the simple path:
ignore the transition on the axis.

What that costs, in all of them:
- **Fall back:** an event from the first `1:30` to the second `1:30` (one real hour) draws with
  almost no height. An event in the second `1:00` hour draws over the first one, so it looks like
  it overlaps events that ended before it began.
- **Spring forward:** an event across the skipped hour draws an hour too tall. `1:30 EST`–`3:30 EDT`
  is one real hour but takes two rows.

## Products

All in New York, with the browser in New York time, for the weeks of Sun Mar 8 and Sun Nov 1,
2026, and for those two days alone.

| Product | Week view | Day view |
|---|---|---|
| Schedule-X 4.9.1 | 24 even hour rows, both weeks | Same 24 rows; overlapping fold events pile into one block |
| Bryntum Calendar 7.3.7 (trial) | Same half-hour rows both weeks | Same |
| Mobiscroll (its demo site, `Eventcalendar` with `dayjsTimezone`) | 24 even rows | Same |
| Google Calendar (checked by the owner, 2026-12-11) | Wall-clock axis, no extra or missing hour | Same. Dragging an event across the gap shortens it; a time in the repeated hour lands on the first occurrence |
| Google Calendar and Apple Calendar on macOS (tested in #3887, 2017) | 24 hours only; Google's editor can't enter the second `1 AM` | Not tested |

Apple Calendar wasn't rechecked: the consensus was already clear.

![Week views, cropped to midnight to 3 AM](week-compare.png)

Test events (exact UTC moments; titles say the real times):
- Fall, Nov 1, 2026: A `00:30–01:30 EDT`; B `01:30 EDT`–`01:30 EST`; C `01:00–02:00 EST`
  (the second `1 AM`); D Monday `01:30–02:30`; E Saturday `01:00–03:00`.
- Spring, Mar 8, 2026: P `01:30 EST`–`03:30 EDT` (1 hour); Q `00:30–04:30` (3 hours); R Monday
  `02:00–03:00`.

## FullCalendar's own history

- **#656 (2010):** events dropped into the spring gap snapped and changed length, confusing users.
- **#3887 (2017, 30 comments):** a user asked for 23- and 25-hour days, with the skipped hour grayed
  out or the repeated hour squeezed into one slot. acerix suggested 25 rows every day, the last one
  empty on most days. arshaw: one 25-hour day in a week view "would be a little weird", and asked
  what Google, Apple and Outlook do. Answer: Google and Apple show 24 hours and can't tell the
  two `1:30`s apart.
- **#7620 (2024):** asked to disable the skipped hour. acerix suggested removing the `2 AM` slot in
  spring and adding one in fall. Implemented for (resource-)timeline in v7.1.0; a commenter asked
  for the time grid too.

So FullCalendar's timeline already goes further than any product checked.

## Reproducing

The files here are the test pages and scripts. They need the benchmarks project's packages
(`~/Code/fullcalendar-benchmarks`): link `@schedule-x/calendar`, `@schedule-x/theme-default`,
`@schedule-x/shared`, `temporal-polyfill`, `preact` and `@preact/signals` from
`packages/schedule-x/node_modules` (or the root), and `@bryntum/calendar`, into a local
`node_modules`. Then:

```sh
~/Code/fullcalendar-benchmarks/node_modules/.bin/vite build --config vite.config.mjs
node shoot.mjs sx:fall sx:spring bry:fall bry:spring   # week views
node day.mjs                                          # day views, with hour labels read from the DOM
node mobi2.mjs                                        # Mobiscroll week views, on its demo site
node compose.mjs                                      # week-compare.png
```

Chromium needs to run outside the sandbox. `dst-test-events.ics` holds the same events for importing
into Google or Apple Calendar (into a new, empty calendar, so they're easy to delete).
