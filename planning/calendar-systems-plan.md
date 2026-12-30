# Calendar systems in FullCalendar and Scheduler

v7 implemented · December 30, 2026 · [Implementation decisions and verification](calendar-systems-run-log.md)

## What users should be able to do

An app showing March 25, 2024 switches to the Persian calendar. The month now starts on
March 20 and ends just before April 20. The event on March 25 stays on that date, in the
cell labeled 6. Next goes to Ordibehesht. The app can still use English and exchange ISO
dates with its server. Changing only a formatter's `calendar` cannot produce this result.

## 1. Public API

Ship calendar systems with the connectors. Gregorian and ISO are built in. Keep Temporal
behind FullCalendar and never infer the calendar system from the locale. See the separate
[v8 breaking change](calendar-systems-v8-breaking-changes.md) for the planned default.

```tsx
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import persian from '@fullcalendar/react/calendar-systems/persian'

<FullCalendar
  plugins={[dayGridPlugin]}
  initialView="dayGridMonth"
  initialDate="2024-03-25"
  calendarSystem={persian}
/>
```

Use one calendar-wide option, `calendarSystem?: 'gregory' | 'iso8601' | CalendarSystem`.
The two strings use the existing calendar identifiers understood by Intl. The other values
are opaque, immutable FullCalendar objects. No additional plugin registration, arbitrary
string lookup, public Temporal types or user-implemented arithmetic interface. Reject unknown
strings with an actionable error pointing to the relevant import pattern.

| Input | Month and year boundaries | Native date formatting |
| --- | --- | --- |
| Omitted or reset to undefined | Gregorian | Keep the locale's current default |
| `'gregory'` | Gregorian | Explicit Gregorian |
| `'iso8601'` | ISO 8601 (same month and year boundaries as Gregorian) | Explicit ISO calendar, still localized |
| Imported system | Selected system | Selected system |

A format's own `calendar` still takes precedence for that label. ISO mode does not promise
literal YYYY-MM-DD output. Instance methods `calendar.formatDate` and `calendar.formatRange`
inherit the selected system. Standalone functions use the locale default unless their
Intl `calendar` option overrides it. Preserve date inputs, event instants, time zones, callback
Date values, ISO serialization and existing recurrence rule semantics.

**Why distinguish omission?** In [native formatting](../standard/packages/preact/src/datelib/formatting-native.ts)
the Gregorian path deliberately leaves the calendar up to Intl. A local Node check for
2024-03-11 produced Persian year 1402 in fa and Buddhist year 2567 in th. Forcing Gregorian
on existing apps would change both. Keep the raw option unset by default and resolve the
arithmetic and formatting defaults separately. Store an optional formatting calendar ID
alongside the resolved arithmetic system in [DateFormatting](../standard/packages/preact/src/datelib/date-formatting.ts).
Remove the fallback to explicit `'gregory'` in [the standalone helpers](../standard/packages/preact/src/datelib/format-api.ts).
Audit test fixtures that currently pass `'gregory'` to mean omission.

**Week numbering is independent of the calendar system.** Keep the existing
[week rules](../standard/packages/preact/src/datelib/week-rules.ts). For a given date,
locale and week configuration, switching systems must preserve the week number.
Local numbering stays anchored to the Gregorian year. ISO numbering still requires
`weekNumberCalculation: 'ISO'`. Preserve custom callbacks and `firstDay` overrides.
Choosing `calendarSystem: 'iso8601'` alone changes neither week layout nor numbering.
The locale data does not establish week conventions for alternate year boundaries.

### Connector entry points

Each connector exports a default value at `calendar-systems/<id>` for `hebrew`, `persian`,
`islamic-civil` and `islamic-umalqura`. Scheduler apps use their standard connector.
No additional npm package or Gregorian/ISO subpaths.

| Package | Build work |
| --- | --- |
| `@fullcalendar/preact` | Author the four [entry points](../standard/packages/preact/package.json) once. Split [the existing adapters](../standard/packages/preact/src/datelib/calendar-systems-non-iso.ts) into a shared adapter and a named Temporal factory import per entry. |
| `@fullcalendar/react`, `@fullcalendar/vue3`, `fullcalendar` | Follow the locale exports and [generated re-exports](../standard/packages/vanilla/scripts/generate-locales.ts). Mirror vanilla changes in `fullcalendar-w-react` for React tests. |
| `@fullcalendar/web-component` | Include [module and global subpaths](../standard/packages/web-component/package.json) alongside the vanilla equivalents. |
| `@fullcalendar/angular` | Extend [distribution postprocessing](../standard/packages/angular/scripts/postprocess-dist.ts) to discover vanilla entries and emit module and type exports. |

### Prove bundle isolation first

The [global build](../standard/scripts/src/pkg/utils/rollup-presets.ts) shares modules
between entries and moves shared code into the primary bundle. Putting four optional
scripts in that graph risks sending alternate calendar data to every Gregorian user.
The locale `unshared` exception alone cannot guarantee per-system tree-shaking when
multiple Temporal factories come from one module.

1. Capture baseline sizes before changing the build. Prototype two systems together
   (Hebrew and Persian) to expose unwanted sharing. Keep Temporal external in ESM.
   Build each optional global in a separate Rollup invocation outside the shared
   `iifeSplit` graph. Measure the cost of duplicated helpers for apps loading both.
2. After the main script loads, each optional script initializes the map if absent and
   assigns `FullCalendar.calendarSystems[id]` with bracket notation for hyphenated IDs.
   Preserve previously loaded systems and leave the active calendar unchanged. Include
   `dist/calendar-systems/*/global.js` in the [vanilla archive](../standard/packages/vanilla/scripts/archive.ts) and
   [Scheduler archive](../premium/packages/vanilla-scheduler/scripts/archive.ts).
3. Inspect emitted modules and rendered exports in the global builds and in bundled
   ESM consumer fixtures. Check root and `/all` for zero alternate implementations or
   data. A single-system consumer may include shared arithmetic but no other system's
   data. If either check fails, resolve it before expanding to the remaining entries.
   Size deltas alone cannot establish isolation.

### Option identity and compatibility

- Define the opaque type once in [core types](../standard/packages/core-types/src/protected-api.ts)
  and re-export it through the connectors. Verify a value from one connector type-checks
  against another. Avoid generating a distinct TypeScript brand per connector.
- Use frozen instances with an internal, versioned `Symbol.for` key for the implementation.
  [Option comparison](../standard/packages/preact/src/util/object.ts) can treat two empty
  plain objects as equal. A shared symbol also works across separately built scripts,
  where a module-local WeakMap or constructor check would fail. Keep methods out of the
  public type. Remove the factory registry and migrate fixtures to direct values.
- Use [calendar-only refiners](../standard/packages/preact/src/options/options.ts).
  Allow resetting to `undefined`. Reject null, unknown strings and objects without a
  compatible implementation with a message showing how to import a system.
- Pass the option through [option refinement](../standard/packages/preact/src/options/refiner.ts)
  into the date formatting memo key. Switching systems must rebuild formatting, date
  profiles and dependent axes while retaining the current anchor date and event data.
  Allow normal range-based event fetching when the visible range changes.
- Built-in native formatting is the target. Audit Moment, Luxon and custom formatter inputs
  before documenting limits. Preserve Gregorian verbose fields. Check for disagreements
  between Intl labels and Temporal arithmetic, especially Umm al-Qura near data boundaries.
  Do not silently substitute a different calendar when unsupported.

## 2. Rendering audit

Trace each path before editing. Existing support is substantial, but passing date-helper
tests does not establish what gets drawn.

| Path | Check |
| --- | --- |
| [Date profiles](../standard/packages/preact/src/date-profile/DateProfileGenerator.ts) and toolbar | Month/year alignment, prev/next, title, major boundaries and active range after an option change |
| [DayGrid](../standard/packages/preact/src/daygrid/components/DayGridCell.tsx) | Day numbers, adjacent-month styling, event cells and [inline month starts](../standard/packages/preact/src/daygrid/month-start.ts) |
| [MultiMonth](../standard/packages/preact/src/multimonth/components/MultiMonthView.tsx) | [Profiles](../standard/packages/preact/src/date-profile/month-profiles.ts) already iterate to the range end. Check tile keys, scroll target and final partial row in a 13-month year |
| List, TimeGrid and resource day headers | Check native formatting and range titles reuse the same context. Look for direct Gregorian extraction and stale memo dependencies |
| [Timeline](../premium/packages/preact-scheduler/src/timeline/timeline-date-profile.ts) | Month/year slot ends, header groups, event rounding, [fractional coverage](../premium/packages/preact-scheduler/src/timeline/slot-coverage.ts), now indicator and hit dates |
| Week numbers | Check both header and inline consumers use DateEnv and remain independent of calendarSystem |

## 3. Small rendering suite

Two independent test reviews converged on the first three scenarios. Add the fourth for
a separate DayGrid label path. Keep week coverage in existing tests and the live switch.
Run the same fixtures under Preact and React. Expected dates are fixed examples, never
computed by the implementation under test.

1. **DayGrid month, live switch.** Anchor March 25, 2024 with an event that day. Switch
   default → Persian → Hebrew → reset to `undefined`. Check Farvardin and 1403 in the
   title (allow an era suffix), March 20 and April 20 boundaries, and the event under
   day 6. Expect Adar II after switching imported objects, then the original March title
   and placement. Distinguish adjacent cells from disabled cells. With week numbers
   enabled, compare the week containing March 25 across switches at fixed locale and
   week settings. Its number should stay the same even when its row moves.
2. **MultiMonth year, navigation.** Hebrew 5784 starts September 16, 2023. Expect 13
   distinct tiles with Adar I and II in order and Elul visible. Next starts October 3,
   2024 with 12 tiles and one Adar. This catches dropped tiles and 12-month navigation.
3. **Resource Timeline, geometry.** One Hebrew 5784 year slot, `slotPrecision: 'day'`.
   An all-day event from March 11 to April 9, 2024 exclusive occupies Adar II. Compare
   its edges to 6/13 and 7/13 of the measured slot within pixel tolerance. Assert the
   year header too. Automatic whole-unit rounding would mask this error.
4. **DayGrid year, inline labels.** Umm al-Qura 1445 shows Ramadan and Shawwal starts
   on March 11 and April 10, 2024. April 1 should have only its day number. This checks
   the rendered month-start branch that a grid of separate month tiles never exercises.

Keep the existing 21 calendar-system cases. Check standalone date and range formatting
in fa and th against Intl defaults, then omitted versus explicit Gregorian and ISO on
the instance.
Smoke-check all four imports, including Islamic Civil, through packaging checks. Avoid
a view × system matrix, duplicate toolbar tests and extra interaction permutations.
Add a browser case only for a distinct uncovered path or reproduced defect.

## 4. Delivery and verification

1. Run the isolation prototype above. Check Temporal
   function imports against the minimum declared peer (1.0.7) and installed 1.0.9.
   Verify generated declarations and package exports from built artifacts. Load two
   global scripts together, including a hyphenated ID, and switch between both values.
2. Add targeted rendering fixtures, fix demonstrated defects at their shared source, then
   rerun affected existing Gregorian navigation, formatting, week and Scheduler tests.
   Use current builds for both renderers and the repository's browser models.
3. Compare default and `/all` bundles against baseline and measure one-system imports.
   Report per-connector package growth separately from browser transfer size. Verify no
   alternate data in Gregorian-only builds and no unrelated systems in one-system builds.
4. Document examples, week semantics, formatter limits and compatibility in the changelog.
   Obtain independent implementation review and resolve findings before shipping.

This plan includes independent API and test-design reviews. Browser behavior, minimum
peer compatibility and bundle costs remain implementation checks.
