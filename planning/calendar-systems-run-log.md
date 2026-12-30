# Calendar systems implementation · December 30, 2026

The [v7 plan](calendar-systems-plan.md) was implemented as one integrated change.
The [v8 default change](calendar-systems-v8-breaking-changes.md) remains separate.

## Manual demo

After building vanilla, open the [calendar system switcher](../standard/packages/vanilla-tests/manual/calendar-systems.html)
directly in a browser. Each optional script loads after `all/global.js` and adds its
system to `FullCalendar.calendarSystems`. Pass the corresponding value to
`calendar.setOption('calendarSystem', FullCalendar.calendarSystems.persian)`.
Loading a script leaves the selected system unchanged.

- Choose the Persian locale. Compare Default (v7), Gregorian and Persian using the
  ISO range above the calendar to distinguish a label change from a boundary change.
- Choose March 25, Hebrew and Year to see both Adars. July 7 in Month view is the
  last day of one Islamic Civil year and the first day of the next Umm al-Qura year.
- The demo disables unsupported choices. In the Firefox build tested, native
  Temporal rejected Umm al-Qura even though Intl could format it. Chromium and
  WebKit supported all six systems.

## Decisions for morning review

- **ISO is a distinct built-in.** Gregorian and ISO share the existing date arithmetic
  with separate identifiers. Native labels use the requested identifier. Week numbering
  is unchanged. Omission keeps the v7 locale default for labels.
- **Unsupported native calendars.** If Intl silently substitutes another calendar for
  the selected system, fail with an explicit error on formatting. A format that supplies
  its own calendar is still an intentional override. Moment and Luxon keep their existing
  behavior.
- **Optional scripts.** Rollup 2 kept unused Temporal factories even with separate
  graphs. The prototype Persian script contained Hebrew data and was 190,279 bytes.
  Fable 5.2 at maximum reasoning found that an esbuild cleanup pass removed strict
  mode. The final build uses Rollup alone and keeps the banner and strict mode.
  It marks Temporal modules as having side effects within each isolated graph so
  Rollup 2 visits their initializers in dependency order and can drop unused factories.
  Revisit this workaround when upgrading to Rollup 3 or later.
- **Multiple systems on one page.** Standalone global scripts duplicate shared Temporal
  arithmetic. Four scripts total about 30 KB minified and gzipped. Keep the simple
  one-system imports for now. Consider a combined script only if there is demand for
  switching among several calendars on a page. Avoid reimplementing Temporal's month
  arithmetic solely to reduce optional script size.
- **Salesforce LWC.** Keep the two built-ins. Defer adding alternate systems to its
  separate static resource loader. The supported npm connectors and both download
  archives ship all four systems.

## Size measurements

Vanilla global scripts, Terser 5.46.0 defaults followed by Node gzip defaults.
The optional rows are individual costs. The download archives ship unminified JS.

| Script | Minified + gzip bytes |
| --- | ---: |
| Main before | 95,944 |
| Main after | 96,108 |
| Hebrew | 7,527 |
| Persian | 7,401 |
| Islamic Civil | 7,482 |
| Islamic Umm al-Qura | 8,001 |

The main bundle grew by 164 bytes. The default and all-inclusive vanilla ESM consumer
builds contained no exotic calendar module. Each optional global contained only its own
calendar data. The same held for the esbuild ESM consumer fixtures. A downstream app
using Rollup 2 to bundle ESM may still retain extra Temporal code before minification.
The workaround is local to FullCalendar's script-tag builds.

## Verification

- Built core types, Preact, React, vanilla and its React mirror, Vue, web component,
  Angular and both Scheduler renderer stacks. Verified the four scripts inside each ZIP
  byte-for-byte against the vanilla build. All 12 optional globals across vanilla,
  its React mirror and the web component preserved strict mode and calendar isolation.
  Cold and cached vanilla development builds matched and produced source maps.
- Bundled and exercised all four module imports from each of seven connector builds
  against both Temporal 1.0.7 and 1.0.9. Type-checked cross-connector assignments and
  rejection of bare alternate system names. Loaded the four global scripts together in
  Chromium and switched a running vanilla calendar between them on both renderers.
- Compared month starts with Node Intl over 1900–2100 for all four systems. No
  disagreement on day one in 9,873 checks. This cannot guarantee identical ICU data
  in other runtimes.
- Targeted Vitest runs on both Preact and React each passed 573 standard and 124 Scheduler
  tests. An initial week-number query looked inside a day cell. Changed it to the row
  that owns the number. The subsequent calendar unit run passed all 25 cases including
  four review additions. All 28 targeted React hooks, SSR and lifecycle tests passed.
  Both test package type checks passed.
- The scripts package type check still reports two theme argument type errors and a
  Rollup plugin type mismatch, reproduced with the original build sources. ESLint flags
  the pre-existing empty object type for popoverCloseContent in options.ts.

## Review

Opus 5.6 on high approved subject to including the optional scripts in the Scheduler ZIP.
The archive now includes them and its contents were verified. Incorporated the LWC and
ISO documentation clarifications, invalid-input tests and a case distinguishing the two
Islamic calendars on their different starts of year 1446.

Opus 5.6 on high rechecked the fixes and approved with no remaining blockers.
The review also verified the six calendar IDs in Node 24, Firefox 146 and WebKit 26.
Added a native formatter regression test and changelog note for silent Intl fallback.
All 98 targeted calendar-system, native formatter and standalone formatting unit tests passed.

Opus 5.6 on high approved the final Rollup-only change. Across all 12 globals,
the simpler `moduleParsed` hook produced byte-identical results to Fable's suggested
`resolveId` implementation and to the current files on disk.
