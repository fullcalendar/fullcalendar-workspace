# Calendar systems implementation · December 30, 2026

The [v7 plan](calendar-systems-plan.md) was implemented as one integrated change.
The [v8 default change](calendar-systems-v8-breaking-changes.md) remains separate.

## Current v7 delivery

The [public API](calendar-systems-plan.md) supersedes the original four-system
split build below. The main script is 96,185 bytes minified and gzipped, up 89
bytes from the prior split build. The optional `calendar-systems/global.js` is
10,833 bytes for all 14 systems (Terser 5.46 and Node gzip). CI separately uses
esbuild and gzip and checks individual named imports, the entire module and
automatic registration. The special Rollup resolver for Temporal's internal
files has been removed.

- Both download ZIPs contain the single optional script. All seven connectors
  passed module and date round-trip checks with Temporal 1.0.7 and 1.0.9.
- Each renderer passed 52 targeted standard and 29 Scheduler tests. Both test
  packages type-checked. Both demos ran in Chromium, WebKit and Firefox.
- In Chromium, all 14 alternate systems rendered 12 or 13 month panels for
  the year containing March 25, 2024. Next opened the adjacent year and
  Previous returned to the original start date.
- Rollup 4.60.2 retained only the requested calendar metadata in sample builds
  for Persian, Hebrew, Umm al-Qura, Chinese and ROC. CI checks all names with esbuild.
- The [full switcher](../standard/packages/vanilla-tests/manual/calendar-systems.html)
  offers all IDs. The [selected switcher](../standard/packages/vanilla-tests/manual/calendar-systems-selected.html)
  uses the same script and limits its optional choices to Hebrew and Persian.
  Both share the same UI. Select an ID with `calendar.setOption('calendarSystem', 'persian')`.

Opus 5.6 on high approved the API and found one rendering defect. MultiMonth
now skips a month when all of its days are hidden, preventing an empty tile
labeled with the next month. Verified with Coptic 1737 before and after the fix.
Added checks for Chinese leap-month navigation and all 14 handles against Intl.
The review also confirmed the native Firefox 146 limitation for Umm al-Qura
and browser-dependent era and leap-month labels, now recorded in the changelog.

**Open question** — Keep Default (v7) and explicit Gregorian separate in the demo?
With a Persian locale, omission uses Persian labels with Gregorian month boundaries.
Explicit Gregorian uses Gregorian labels too. This is separate from the v8 API plan.

- Choose the Persian locale. Compare Default (v7), Gregorian and Persian using the
  ISO range above the calendar to distinguish a label change from a boundary change.
- Choose March 25, Hebrew and Year to see both Adars. July 7 in Month view is the
  last day of one Islamic Civil year and the first day of the next Umm al-Qura year.
- The demo disables unsupported choices. In the Firefox build tested, native
  Temporal rejected Umm al-Qura even though Intl could format it. Chromium and
  WebKit supported all six systems.

## Historical notes for the superseded four-system build

### Decisions for morning review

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
- **Multiple systems on one page.** The original standalone scripts repeated the
  Temporal runtime. The split build shares it through a separate optional core.
  Some low-level Temporal helpers also ship with the main calendar. Keeping the
  optional build separate avoids coupling the scripts to the main bundle's internals.
  Rollup gives each entry a separate copy of Temporal's calendar factory and metadata
  modules at build time to discard other systems. Review the `exoticCalendars.js`
  match when upgrading Temporal. The single combined script uses a separate build.
- **Salesforce LWC.** Keep the two built-ins. Defer adding alternate systems to its
  separate static resource loader. The supported npm connectors and both download
  archives ship all four systems.

### Size measurements

Vanilla global scripts, Terser 5.46.0 defaults followed by Node gzip defaults.
Each request is compressed separately. The archives ship unminified JS.

| Scripts | Original standalone bytes | New bytes |
| --- | ---: | ---: |
| Main calendar | 96,108 | 96,096 |
| Shared optional runtime | — | 7,511 |
| Hebrew | 7,527 | 811 plus runtime |
| Persian | 7,401 | 659 plus runtime |
| Islamic Civil | 7,482 | 692 plus runtime |
| Islamic Umm al-Qura | 8,001 | 789 plus runtime |
| Hebrew and Persian together | 14,928 | 8,981 including runtime |
| All four | 30,411 | 8,858 in one script |

One system now costs an extra request and a few hundred bytes. For two or more
up front, prefer the combined script. Use individual scripts for selective or lazy
loading. The Gregorian and ISO built-ins require neither.

Run `node standard/scripts/src/check-calendar-bundles.ts` after building. CI uses
the installed esbuild minifier and Node gzip for consistent budgets, so its byte
counts differ from the Terser comparison. It warns above 90% and fails over budget
or on a mismatch in emitted calendar metadata. The main bundles have isolation
checks independent of unrelated calendar UI size changes.

### Split build verification

- Both demos passed in Chromium, WebKit and Firefox, including the footer examples
  and the Persian locale comparison. Both renderer runs passed 28 targeted tests each.
- All six global scripts in each ZIP match the vanilla distribution. Verified the
  combined and individual module imports from seven connectors against Temporal 1.0.7 and 1.0.9.
- Downstream Rollup 2 consumers may still retain extra Temporal code before
  minification. The module ordering workaround applies to our script builds.

### Original implementation verification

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

### Review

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

Opus 5.6 on high approved the split build. It compared the combined and split
scripts over 4,000 dates per system in each global package. Extended the CI check
to reject the optional adapter in the root and all entries of all six ESM builds
in CI, even when no calendar metadata leaks.
