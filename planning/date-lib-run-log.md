# Date library plan: run log (2026-12-11)

The steps of `date-lib-plan.md`. Decisions and open questions first; then what each step did. Sizes
are min+gzip of `all/global.js` (`scripts/bin/perf/sizes.mjs`), against the step before.

## Status (2026-12-11, morning)

Steps 1, 2, 3, 4a, 4b and 4c are done, verified (full suites in both runtimes, DOM snapshots) and
reviewed by Sol and Neon. 4d, 4e and 4f were decided against for now, with reasons (questions 2 and
6, and "Steps 4d, 4e and 4f"); the closing benchmark is under "Benchmark". Nothing is pushed.

Open for you, in order of weight:

1. **Protected-API change (4c):** markers in `calendar.getCurrentData()` and in custom
   `DateProfileGenerator` subclasses are Temporal records now, not Dates (details below). Public
   callbacks, info objects, custom views and formatting functions still get Dates. **Approved by
   Adam (2026-12-11).**
2. **4d: should `'2018-02-30'` be rejected?** Not done: parsing still rolls it over to March 2, as
   today. Temporal's `create` rejects it; the plan meant to switch. Rejecting drops events that show
   today, which a non-breaking release shouldn't do; I'd make it a v8 change.
3. **`calendar: 'gregory'` for `Intl`** (4b): kept the locale's default calendar (`th`, `fa`).
4. **Custom views' `eventStore`, `businessHours`, `eventDrag`, `eventResize`** hold records now
   (4c); converting them per render was left out for cost.
5. **Speed (4c):** with records, the calendar's synchronous work is 20 to 60% slower in the
   benchmark (`scripts/bin/perf/bench.spec.ts`; table under "Benchmark"). Initial renders of the
   month view and the resource timeline now cross one more frame before settling (32 to 48 ms, 96 to
   113 ms); navigation and updates mostly settle in the same frame. The plan put speed after the rest,
   but this is the one place it showed. Profiled: the cost is spread over every marker operation, not
   one hot spot ("Where the time goes", under "Benchmark").
6. **4e and 4f weren't done; decided against for now** (details below). Durations can't be
   Temporal `Duration`s as they are: FullCalendar's mix signs (a drag delta of "1 day, -1 hour", from
   `diffDayAndTime`), which Temporal rejects, and balancing them into "23 hours" changes what a
   delta does across a DST change. Instants as `Instant` records (4f) would change only the
   representation of numbers that native Temporal takes as they are (`fromEpochMilliseconds`), in
   the DST-fold code. Worth deciding whether either is still wanted.

## For your review

- **Size (step 2): `fullcalendar` +583 B gzipped, though only +21 B minified.** The date code used to
  sit in one block (the bundled package); now its modules are spread through the bundle where they're
  first imported, which compresses worse. Importing the date modules first in `public-api.ts` didn't
  help (6 B). Left as is: step 4 rewrites this code. The plugins' script-tag bundles got smaller
  (rrule saved 610 B, icalendar saved 89 B).
- **Fixed in passing (step 2): an rrule `exdate` given as a `Date` threw** (it went through the
  string parser). It's now passed to rrule as is, as a `Date` `dtstart` or `until` already is. Step
  2 first parsed it as an exact instant, which made a floating rule zoned and shifted its events
  (Sol's review); the review fixes pass it through instead. Specs in `event-api/recurrence-rrule.ts`.
- **Decided (step 3): `DateFormatting` is its own object, but reached through `dateEnv.formatting`, not
  as a second context value.** The plan had two context values. The call sites format with
  `dateEnv.formatToParts(...)`, which turns the date into an instant (time zone) and passes the week
  rules for week numbers; with two values each of the 24 calls would need both. So `DateEnv` takes
  the formatting (and its time zone and calendar from it, so the two always agree) and delegates. They
  are memoized apart: a `firstDay` or `weekNumberCalculation` change rebuilds `DateEnv` and keeps the
  formatting and everything formatters built. A change to the locale, time zone, week text or
  command formatter rebuilds both, as before.
- **Changed in review (step 3): formats are stored per formatter, not per options object.** The plan
  keyed them by options object, so formatters made from one object would share them. But an object
  changed in place (`calendar.formatDate(d, opts)` after `opts.month = '2-digit'`, or a forced
  `resetOptions` of `dayHeaderFormat`) then kept its old formats (Sol). A changed object makes a new
  formatter, so per-formatter storage stays correct. What's lost: a formatter made per call from a
  stable object (`titleFormat` in `title.ts`, `slotHeaderFormat` in `TimeGridSlatHeader`) builds its
  formats each time, as before this branch.
- **Kept (step 3), found by Sol:** `formatDate`'s options are now read directly, not spread, so a
  `timeZone` inherited through the prototype is honored (it wasn't); and a custom `cmdFormatter`
  called with `this` now gets the `DateFormatting`, not the `DateEnv`. Neither is documented or used
  by the bundled format plugins.
- **Not done (step 4a): day ends by day math.** The plan had day-kind exclusive ends (the title,
  `DayGridCell`'s month check, `constrainMarkerToRange`) find the previous day instead of subtracting
  1 ms. The first 4a commit did that for the title and `DayGridCell`; Sol's review showed those
  ranges aren't whole days. The title formats `activeRange`, which has times (slot times, and
  `dateAlignment: 'hour'`), so a timed `titleFormat` lost its end time. A day view aligned to the hour
  starts its day series and cells at noon, and `DayGridCell`'s month label then went missing. Both are
  back to 1 ms. `constrainMarkerToRange` clamps `currentDate`, a date-time that sub-day views build
  their range from, so it keeps 1 ms too.
  - For 4c: the day series and day-table cells aren't always days. With `dateAlignment` less than a
    day they carry a time of day, so they can't simply become `PlainDate`s.
  - Pre-existing, not fixed: with `slotMaxTime` past 24 hours, the title names the day the last
    column runs into ("May 3 – 4, 2017" for a one-day view; at `'50:00'`, two days). A fix would
    title the view's day columns, not its time range.
- **Decided (step 4b): the Gregorian calendar formats in the locale's default calendar, as now.**
  The plan asked whether Gregorian formatters should pass `calendar: 'gregory'` to `Intl`. Locales
  like `th`, `fa` and `ar-SA` format Gregorian dates in their own calendar today (a Gregorian month
  titled with Persian month names). Passing `'gregory'` would change what those users see, so it's
  left for you. The other calendars pass their own id.
- **Decided (step 4b): week numbers stay Gregorian in every calendar** (the locale's or ISO weeks,
  counted by the Gregorian year). Counting by the calendar's own year needs a rule per calendar for
  its first week; left for when calendars are public.
- **Decided (step 4b): in other calendars, months past a year's end roll over and days past a month's
  end roll into the next**, as `Date.UTC` does in the Gregorian (Jan 31 plus a month is Mar 2 or 3).
  Temporal clamps (Feb 29); that choice comes in 4c, for every calendar at once.
- **Fixed in 4c: Gregorian markers read years 0 to 99 as 1900s.** `Date.UTC` maps those years. Found
  through Sol's 4b review; 4c phase 2 builds markers so they keep their year (see there).
- **Upstream (step 4b): Persian months far ahead disagree between the polyfill and ICU.** In 1503 AP
  (2124), temporal-polyfill starts Farvardin a day before Intl does, so a month's first day would be
  labeled its second. Not a concern while calendars aren't public; worth reporting upstream.
- **Changed (4c phase 2): the protected API's markers are records.** Code that subclasses
  `DateProfileGenerator` (`dateProfileGeneratorClass`) or reads `calendar.getCurrentData()` gets and
  must return markers as Temporal `PlainDateTime` records, not Dates: `new Date(Date.UTC(...))` in a
  custom `buildCurrentRangeInfo` now has to be `markerFromWallClockMs(...)`, `startOfDay(...)` or
  `addDays(...)` (all protected exports), and `marker.toISOString()` is `markerKey(marker)`. The test
  suites' own custom generators needed exactly that. Public callbacks and info objects still get Dates.
- **Kept (4c phase 2): custom views still get Dates.** A custom view's `content` receives the view's
  internal props, and FullCalendar's own docs read `props.dateProfile.currentRange.start` as a Date
  (`.toUTCString()`); the React package's tests caught the break. The content's `dateProfile` and
  `dateSelection`, and the ranges `sliceEvents` gives, are now copies holding Dates whose UTC fields
  hold the reading, as the markers were (`ViewContentDateProfile`, `ViewContentDateSpan`,
  `ViewContentEventRange`, now public types; the ranges' `instance.range` too). `sliceEvents` reads the
  range from the date profile it's given, so a copied or changed one works. Not converted, for cost:
  `eventStore`, `businessHours`, `eventDrag` and `eventResize`, whose ranges are records now. Custom
  views pass these to `sliceEvents` rather than reading them, but code that reads them would break.
  A custom view that uses the protected API with its date profile (`useHitTarget`, which needs
  markers) gets it back with the new protected `toMarkerDateProfile(info.dateProfile)`.
- **Kept (4c phase 2): formatting functions get `date.marker` as a Date** (UTC fields holding the
  reading), as before; `VerboseFormattingData` converts it.
- **Changed (4c phase 2): `calendar.zoomTo(date)` reads the Date's UTC fields**, as it did (it took a
  marker). The views call a new `zoomToMarker` instead.
- **Fixed in passing (4c phase 2): dates in years 0 to 99 no longer become 1900s.** Parsing
  `'0056-03-22'` gave 1956 (`Date.UTC`). Markers from fields are computed 400 years later and taken
  back off (the Gregorian calendar repeats every 400 years), and so are the local time zone's Dates
  and the rrule and iCalendar plugins' ranges.
- **Decided (4c phase 2): every marker is a `PlainDateTime`, including days.** The plan had
  `PlainDate` for days, but the day series and day-table cells carry a time with `dateAlignment` less
  than a day (4a's review), so whole-day values aren't a separate type yet. `DayMarker` is a
  `PlainDateTime` at midnight. Splitting out `PlainDate` is a follow-up.
- **Decided (4c phase 2): core declares `DateMarker` by its fields, not as temporal-polyfill's type.**
  temporal-polyfill's `fns` declarations import `temporal-utils`, whose declarations need a global
  `Temporal`, so a project that checks library types (no `skipLibCheck`) fails on them; the Angular
  package's build did. With core's `DateMarker` an interface of the fields (`year` to
  `millisecond`, `monthCode`), no public declaration mentions temporal-polyfill. Inside `datelib`,
  `toRecord(m)` casts a marker for the `fns` functions.
- **Size (step 3): `fullcalendar` +296 B, scheduler +69 B.** The new class, its memo, and the
  formatter options made module-level constants (title, day header, timeline header rows).
- **Left as on `main`: `exdate: 0` (the epoch as a number) is ignored**, by the `|| []` that makes the
  list. Found by Sol; not a regression, and numbers aren't documented for `exdate`.

## Steps

| Step | Commit | Standard | Scheduler | Review |
|---|---|---|---|---|
| baseline (`3950c6466`) | | 92,054 | 35,646 | |
| 1: headless-grid into `preact-scheduler` | `a1d788b70` | +14 | +5 | Sol (high), Neon (high): clean |
| 2: headless-calendar into `preact/src/datelib/` | `12b7c0723` | +583 | −11 | Sol (high): 2 bugs, fixed in the follow-up; 1 kept as on `main`. Neon (high): the same 2 |
| 2, review fixes | `dd06c9bff` | 0 | 0 | |
| 3: `DateFormatting` apart from `DateEnv`; formats stored per options object | `dd0076288` | +296 | +69 | Sol (high): 2 bugs, fixed in the follow-up; 2 edge cases kept. Neon (high): the same 2, and a weak spec, strengthened |
| 3, review fixes: formats stored per formatter | `a010c8263`, `8521da06c` | −13 | 0 | |
| 4a: `DayMarker` and `DateTimeMarker`; day ends by day math | `0a880d934` | −2 | −2 | Sol (high): 4 bugs, all in the day ends; reverted in the follow-up. Neon (high): the same, and a wrong claim in this log, removed |
| 4a, review fixes: day ends back to 1 ms | `deefee960` | | | |
| 4b: calendar-aware month and year math; Hebrew, Islamic, Persian (not public) | `9e2835731` | +21 (with 4a's fixes) | 0 | Sol (high): 3 bugs, fixed in the follow-up; 1 upstream |
| 4b, review fixes | `a181fdc0a` | +79 (−151 minified) | +2 | Neon (high), on 4b: the same 3, and negative years in the month key (kept: the old key threw on them) |
| 4c phase 1: marker operations through `datelib` helpers | `4b03bb6d4` | +104 | +75 | Sol (high), Neon (high): no behavior change; both listed the sites phase 1 missed, all fixed in phase 2 |
| 4c phase 2: markers are Temporal `PlainDateTime` records | `e4d518c00` | +464 | +10 | Sol (high): 6 bugs, fixed in the follow-up. Neon (high): the same, and time overflow in the non-ISO calendars, fixed after |
| 4c phase 2, review fixes | `0fbf402c2`, `63df3c78f` | +148 | 0 | |

### Step 1

- `col-positioning.ts` and `row-positioning.ts` now sit in `preact-scheduler/src/resource-timeline/`.
  `CssDimValue` comes from `@fullcalendar/preact/public-api`, `fracToCssDim` from the protected API
  (newly exported).
- The +14 B and +5 B: `fracToCssDim` is now a protected export, whose name the minifier keeps.
- 7 `package.json` dependencies, not 6: `react-scheduler` had one too.
- The lockfile was edited by hand to drop only headless-grid's entries, then checked with
  `pnpm install --frozen-lockfile`. A plain `pnpm install` also re-resolved an unrelated vite peer
  (7.3.0 to 7.3.2).
- The perf scripts' `@full-ui/*` external stays until step 2 (headless-calendar is still a package).
- Verified: full suites in both runtimes pass (standard 2,106 and 2,119; scheduler 939 and 951; the
  React package's 71), and the DOM snapshots are unchanged in both runtimes.

### Step 2

- The 12 modules moved with `git mv`; the two `locale.ts` files merged. 115 files' imports rewritten
  (to the specific module, no barrel). The scheduler's one import now comes from the protected API,
  which newly exports `joinDateTimeFormatParts`.
- The types plugins see (`DateMarker`, `DateInput`, `DateRange`, `DateMarkerMeta`, `ZonedInstant`,
  `ExpandedZonedInstant`, `VerboseFormattingData`, and a `DateEnv` interface of what plugins call)
  are declared once, in `@fullcalendar/core/protected-api`. `preact`'s datelib re-exports them, and
  its `DateEnv` class `implements` the interface.
- rrule parses with `dateEnv.createMarkerMeta` (the exact instant when an offset was given, else the
  wall-clock reading, as before); rrule and icalendar widen their ranges by a day with ms math.
  rrule's `duration` refiner is gone: the simple recurrence plugin, which every calendar has,
  registers the same one.
- Tests: the 75 headless-calendar tests are `vanilla-tests/src/datelib/{date-env-formatting,
  formatting-adapters,native-date-formatter}.unit.ts`, with explicit `vitest` imports. The oracle
  (`legacy-date-profile.ts`) imports the date functions from `preact`'s source.
- Kept: `vanilla-tests/manual/importmap.public.html` still maps `@full-ui/headless-calendar`. It loads
  `fullcalendar@7.0.2` from the CDN, which imports it. Only the local import map lost the entry.
- Also removed: the `@full-ui/` keywords hack in `standard/scripts/src/pkg/json.ts`, `@full-ui/*` in
  `.changeset/config.json` and the perf scripts. The root lockfile was edited by hand and checked
  with `pnpm install --frozen-lockfile`; `standard/pnpm-lock.yaml` was missed (see the review fixes).
- Verified: full suites in both runtimes pass (standard 2,181 and 2,194, with the moved unit tests;
  scheduler 939 and 951; the React package's 71), and the DOM snapshots are unchanged.
- Review fixes: rrule's non-string `exdate` (above), and `standard/pnpm-lock.yaml`, which the first
  commit missed. It's tracked but hidden in this checkout (`meta:hide`), so it was edited in the index.

### Step 3

- `datelib/date-formatting.ts`: `DateFormatting` holds the locale, time zone, calendar, week text and
  command formatter, and stores what formatters build, by options object (a `WeakMap`).
  `NativeDateFormatter`'s per-instance cache (`cachedContext`) is gone: two calendars on a page no
  longer evict each other's formats, and formatters made from one options object share them.
- A formatter's context is now `{ formatting, computeWeekNumber }`; `DateEnv` is one.
- `refiner.ts` memoizes `buildDateFormatting` (time zone, locale, week text, command formatter) and
  `buildDateEnv` (formatting, the locale's week data, `weekNumberCalculation`, `firstDay`) apart. The
  locale now comes from the existing `buildLocaleMemo` (it was rebuilt with each `DateEnv`).
- `formatDate`/`formatRange` (`format-api.ts`) still honor everything a calendar's date environment
  takes in their options (they spread the options into `DateEnv` before).
- Formatter options built on each call are now module-level constants: `title.ts`,
  `day-header-format.ts`, and the scheduler's timeline header rows. `TimeGridSlatHeader` and the
  title's `titleFormat` make a formatter per call from the option's object, which now finds the
  stored formats.
- The plugins and the protected API's users needed no change: `DateEnv` keeps its methods. It lost
  the `locale`, `weekTextLong`, `weekTextShort` and `cmdFormatter` fields (now on `formatting`); no
  connector, plugin or test read them.
- Fixed in passing: the timeline's millisecond header label read `params.millisecond` (undefined)
  instead of `params.date.millisecond`. Not reachable in practice (a millisecond label interval
  exceeds the timeline's cell limit), so no spec.
- Specs: `vanilla-tests/src/datelib/date-env-options.ts` (which option changes rebuild which), and the
  formats-storage tests in `native-date-formatter.unit.ts`, rewritten for the new store.
- Review fixes: formats stored per formatter (above). The date environment's locale has its own memo:
  `buildLocaleMemo`, which holds one entry, was also called with the user's `locale`, so with a
  locale from a plugin's defaults the two calls alternated and rebuilt the formatting and `DateEnv`
  on any option change (Sol). Spec in `date-env-options.ts`.
- Verified (step 3 commit): full suites in both runtimes pass (standard 2,188 and 2,201; scheduler 939
  and 951; React 71), and the DOM snapshots are unchanged.

### Step 4a

- `marker.ts`: `DayMarker` and `DateTimeMarker`, branded `DateMarker`s, with `asDayMarker` (a marker
  known to be a day's start) and `dayToDateTime`. A plain `DateMarker` is either, where a value can
  be both. `addDays`/`addWeeks` keep the kind; `startOfDay` and `DateEnv`'s `startOfWeek`,
  `startOfMonth` and `startOfYear` give a `DayMarker`; `timestampToMarker` and `createNowMarker` give a
  `DateTimeMarker`. Today's range is a `DayRange` (`DateRange<DayMarker>`; core's `DateRange` is now
  generic, defaulting to any marker).
- `startOfWeek` is day math (it took the calendar's year and month with the Gregorian day).
- Review fixes: the day ends by day math reverted, and the day series and day-table cells are plain
  `DateMarker`s again (above).

### Step 4b

- `CalendarSystem` (`datelib/calendar-system.ts`) gains `id` (Intl's), `getMarkerMonthCode` and
  `monthsBetween`, and the registry takes factories. Months stay 0-based ordinals within their year,
  so `isMajorUnit` needed no change.
- `datelib/calendar-systems-non-iso.ts`: Hebrew, Islamic (Umm al-Qura and civil) and Persian, by
  `temporal-polyfill/fns/PlainDate` and the calendars' getters. Nothing in the bundles imports it
  (`calendarSystem` isn't an option yet), so the size is unchanged; tests register the calendars.
- `diffWholeYears` compares month codes (Adar II of a leap year and the next year's Adar are one year
  apart); `diffWholeMonths` counts by the calendar.
- `MultiMonthView`: the year check uses the calendar's year, and the month tiles' key and `data-date`
  are the calendar's year and month (unchanged for the Gregorian), so two lunar months starting in one
  ISO month don't collide. The scroll to the current month uses the same key.
- Formatters pass the calendar to `Intl` (above). `VerboseFormattingData`, which formatting plugins
  receive, keeps Gregorian fields in every calendar (it took the calendar system's before).
- Rough durations (`countDurationsBetween`, the alignment choice in `steps.ts`) needed no change:
  they divide whole-unit calendar diffs, or only compare durations' sizes.
- No import map change: the bundles import no new `temporal-polyfill/fns` module.
- Tests: `vanilla-tests/src/datelib/calendar-systems.unit.ts` (month and year starts, adding months
  across a leap month, whole-month and whole-year diffs in a Hebrew leap year, a 13-month year,
  formatting). The expected dates agree with ICU's calendars.
- Review fixes (Sol): a format's own `calendar` option (`formatDate(d, { calendar: 'hebrew' })`) was
  overwritten; it now wins over the calendar system's. Years add by the calendar keeping the month
  (Adar II plus a year is the next Adar, not Nisan): `DateEnv.add` adds years and months through the
  calendar system's new `addYearsMonths`, then days and time, the same result for the Gregorian.
  `markerToArray`, now unused, is gone. The new calendars build markers with `setUTCFullYear`, which
  keeps years 0 to 99.
- Verified (review fixes): the suites passed; the snapshot recording overlapped a build for the next
  step, so 4c phase 1's verify covers this commit too.

### Step 4c

The plan replaced the markers with records one area per commit. Records can't be compared with `<`
or `valueOf()` (a record's `valueOf` throws), and markers are compared, keyed and subtracted as Dates
in about 150 places outside `datelib`, many of them untyped. So 4c goes in two phases:

1. Outside `datelib`, every operation on a marker goes through a `datelib` helper, named after
   Temporal's: `compareMarkers`, `markersEqual`, `dayOfWeek`, `markerKey` (for keys and ids),
   `isMarker`, `wallClockMs` and `markerFromWallClockMs` (wall-clock arithmetic: the reading as if it
   were UTC). No behavior change; each helper is today's Date operation.
2. The marker becomes a record inside `datelib`, and the helpers change with it. A comparison phase 1
   missed then throws, so the suites find it.

Exact instants (`dateEnv.toDate(m).valueOf()`, the `instantMs` fields) stay as they are: real Dates
and numbers, for 4f.
- Phase 1's verify: the suites passed except the standard React run's 90 `date-profile-oracle.ts`
  specs. That spec imports `datelib`'s source, and phase 2's source edits had started; the same
  commit passed it in the Preact run, and phase 2's verify runs it again. The DOM snapshots were
  unchanged.

Phase 2:
- `marker.ts`: markers are `PlainDateTime` records; the helpers use `temporal-polyfill/fns/PlainDateTime`
  (`compare`, `addDays`, `addMilliseconds`, `startOfDay`...). `dateToUtcArray`/`arrayToUtcDate` are
  `markerToArray`/`arrayToMarker` (0-based months, values roll over, null for non-numbers).
  `markerKey` gives the same string as `toISOString` did, so DOM ids don't change. `isValidDate` is
  only for real Dates now (the license check's release date).
- `env.ts`: time-zone conversion goes straight between records (`toZonedDateTime`, `toPlainDateTime`),
  without rebuilding a record from a Date's fields.
- The calendar systems read the record's fields; formatting builds ISO strings through `markerKey`.
- Missed by phase 1, found by the types or Sol's review: comparisons in `event-instance.ts`,
  `event-mutation.ts`, `EventResizing.ts`, `event-parse.ts`, `steps.ts`, `coord-range.ts`, the
  lazy-fetching check, two timeline loops; header keys built with `toUTCString`; the license check's
  `addDays` on a real Date. `DayCellInfo.date` and `DayLaneInfo.date` were typed as markers but are
  Dates (from `DateMeta`).
- Plugins: rrule and icalendar read the record's fields to make the UTC-field Dates their libraries
  take; a floating rrule date becomes a marker through `dateEnv.createMarker([y, m, d, ...])`.
- Tests: specs that built markers with `new Date` or read them as Dates use the helpers (the oracle's
  frozen generator too: its representation, not its logic).
- Verified (phase 2): full suites in both runtimes pass (standard 2,206 and 2,219; scheduler 939 and
  951; React 71), and the DOM snapshots are unchanged. Render-hook calls went down in 108 places
  (TimeGrid's add-event and drag fixtures: event class hooks 22 calls to 1), probably because ranges
  now keep their marker objects (`intersectRanges` no longer copies them), so memoized segs hit.
- Three overnight verify runs stalled (a suite making no progress for over an hour, and random simple
  specs timing out at 10 s) while running two suites side by side. Each suite passed alone, and both
  pairs passed side by side at 06:52, in normal time. The machine, idle overnight, looks to be the cause;
  worth watching.
- Review fixes (Sol): custom views' slices convert `instance.range`, and slice by the date profile
  they're given; formatting functions get `date.marker` as a Date; fractions of a day or millisecond
  are truncated, as Date arithmetic did (Temporal throws on them; a `slotMinTime: 0.5` crashed);
  markers from fields follow `Date.UTC` exactly (a field that isn't a number is rejected; time can
  roll a date back into range), with years 0 to 99 computed 400 years later and taken back off; the
  local time zone and the rrule and iCalendar plugins do the same for years 0 to 99; `Infinity` is
  rejected rather than thrown on. Specs in `date-env.unit.ts`, `custom-views.ts`,
  `date-env-options.ts`.
- After the review fixes (Neon): the non-ISO calendars' `arrayToMarker` rolls time past a day over,
  as its contract says, instead of throwing (only day fields reach it today). Unit-tested; the module
  isn't in any bundle.

### Steps 4d, 4e and 4f

- **4d, decided: parsing stays as it is.** The regex reads the fields and markers are built from them
  with today's roll-over (`'2018-02-30'` is March 2). Temporal's `create` would reject it, which drops
  events a non-breaking release shows today. A v8 change if wanted (open question 2).
- **4e, not done.** FullCalendar's durations hold years, months, days and milliseconds, each with its
  own sign: `diffDayAndTime` gives "1 day, -1 hour" for 10:00 to 09:00 the next day, and drags apply
  it as a day then an hour, so the event keeps its wall-clock time across a DST change. A Temporal
  `Duration` must have one sign; balancing to "23 hours" moves the event by real time instead. Making
  them records would need either that behavior change or a pair of durations per delta. Their math
  already goes through `duration.ts` (only 18 field reads outside it), so a later switch stays small.
- **4f, not done.** The exact instants are epoch-millisecond numbers next to the markers, used in the
  DST-fold handling (95 places). `Instant` records would change only their representation; native
  Temporal takes the numbers as they are.

### Benchmark

`scripts/bin/perf/bench.spec.ts`, Preact, in the scheduler test package; median ms. Before is
`3950c6466` (the plan), after is `63df3c78f`, both built the same way and run on the same machine minutes
apart. INIT is the calendar's first render.

| Scenario | Sync before | Sync after | Settled before | Settled after |
|---|---|---|---|---|
| dayGridMonth 300ev next/prev INIT | 14.8 | 19.2 | 31.8 | 48.1 |
| dayGridMonth 300ev next/prev | 16.0 | 20.5 | 33.3 | 33.4 |
| dayGridMonth 300ev setProp INIT | 11.1 | 18.2 | 31.7 | 48.4 |
| dayGridMonth 300ev setProp | 7.2 | 8.8 | 33.3 | 33.3 |
| timeGridWeek 150ev next/prev INIT | 11.6 | 15.1 | 48.9 | 48.9 |
| timeGridWeek 150ev next/prev | 12.4 | 14.0 | 33.3 | 33.3 |
| timeGridWeek 150ev setProp INIT | 11.3 | 14.9 | 49.0 | 49.0 |
| timeGridWeek 150ev setProp | 7.9 | 5.8 | 33.3 | 33.3 |
| resourceTimelineWeek 60res 400ev next/prev INIT | 31.5 | 48.5 | 96.4 | 113.1 |
| resourceTimelineWeek 60res 400ev next/prev | 24.9 | 32.5 | 66.6 | 62.6 |
| resourceTimelineWeek 60res 400ev setProp INIT | 30.4 | 47.9 | 96.5 | 113.0 |
| resourceTimelineWeek 60res 400ev setProp | 10.8 | 16.3 | 33.4 | 33.4 |
| dayGridMonth 300ev events, one changed INIT | 11.6 | 18.0 | 31.7 | 48.4 |
| dayGridMonth 300ev events, one changed | 8.6 | 12.0 | 33.3 | 33.3 |
| resourceTimelineWeek 60res 400ev events, one changed INIT | 29.9 | 49.5 | 96.4 | 113.1 |
| resourceTimelineWeek 60res 400ev events, one changed | 12.5 | 19.5 | 33.3 | 33.3 |
| resourceTimelineWeek 60res 400ev resources, one changed INIT | 31.0 | 50.5 | 96.4 | 113.0 |
| resourceTimelineWeek 60res 400ev resources, one changed | 5.0 | 5.2 | 33.3 | 33.4 |
| timeGridWeek 150ev refetchEvents, unchanged INIT | 10.8 | 15.8 | 48.9 | 49.0 |
| timeGridWeek 150ev refetchEvents, unchanged | 4.1 | 6.2 | 33.4 | 33.3 |
| resourceTimelineWeek 60res 400ev refetchEvents, unchanged INIT | 29.1 | 41.5 | 96.6 | 113.0 |
| resourceTimelineWeek 60res 400ev refetchEvents, unchanged | 7.6 | 9.6 | 33.3 | 33.3 |

**Where the time goes (profiled 2026-12-11).** CPU profiles of 30 first renders, before (`3950c6466`)
and after, in Chromium 145 (which has native Temporal). Timeline first render goes from 28.4 to
45.1 ms, and day grid from 11.6 to 19.1 ms. Date code is 27% of the sampled time after (36% in day
grid), and almost all of the increase is date code plus garbage collection. The cost is per
operation, not one hot spot. With native Temporal present, temporal-polyfill's records wrap native
objects: every field read goes through a getter and a `WeakMap`, and every new marker allocates
both objects. Native ops are slow per call: `compare` takes 549 ns against 35 ns for comparing two
`Date`s, `add` takes 848 ns, and constructing a record 271 ns. Per timeline first render, roughly:
- slicing events: 4.5 ms (`intersectRanges`, `isValidDate`, `sliceInstantSpan`);
- event render props: 4 ms (`getEventRangeMeta`'s past/today compares, `buildRangeEdgeOutput`);
- cells: 2.7 ms (`getDateMeta`, `markerKey` for `data-date`);
- garbage collection: 2 ms;
- parsing events: 1 ms.
