# Merge of main (4847e7e4d) into component-data-architecture-review, 2026-12-15

main had 50 commits since the merge base faf8beca1. Every behavior, option, type, style and spec from them is in the merge, written in the branch's structure. Where main edited a file that the branch deleted or moved, the change now lives in the branch's file, as listed below.

## Commits

| main commit(s) | What it changed | Where it lives on the branch | Spec |
|---|---|---|---|
| e0808d90d | Bootstrap 5: no `fc-theme-bootstrap5` on the root | bootstrap5/src/index.ts (auto-merged) | themes/smoke |
| 282ca47e9 | web component `all/global.js` no longer bundles all locales | scripts rollup-presets (auto-merged) | global-builds/web-component-all-locales, web-component-single-locale, all-locales |
| 67e31ceb7 | RefMap keeps one ref callback per key under StrictMode; resizers hoist their listeners | already fixed on the branch (2314d9a64, and ResizableTwoCol/HeaderCells already hoist). Kept the branch's RefMap.ts | util/ref-map.unit |
| 541783ee7 | time grid drag starts in the snap cell under the pointer (#6382) | timegrid/components/TimeGridCols.tsx (hit rect per snap) | event-drag/timegrid, event-drag/touch |
| f98202b74 | popover z-index from `popoverClass`; `--fc-popover-z` deprecated | more-link/MorePopover.tsx (`applyZIndex` in a layout effect); styles.module.css; themes (auto-merged) | themes/popover-z-index, more-link/popover |
| 54ad09362, 52012095e | `toolbarLayout` (`'wrap'` / `'none'`) | options/options.ts; toolbar/Toolbar.tsx, ToolbarSection.tsx, toolbar-types.ts; themes (auto-merged) | toolbar/layout |
| faef65392, 4a180dc9e, 7d38254e1 | Classic size and shape variables; event padding on time and title; getDayClass spacing | themes/classic, theming/ (auto-merged) | themes/classic-size-variables |
| 74201a394 | built-in English locale exported as `locales/en` | locales/en.ts; datelib/locale.ts imports it | localization/english-locale, global-builds/english-locale |
| 23b78a8e2, b7c776bfb | theme pipeline docs moved to theming/PIPELINE.md | AGENTS.md is main's; PIPELINE.md also keeps the branch's SVG attributes paragraph | — |
| 1039e6632, e5af1715e, e58787341, 04b9f1894, 12e43d71a, 32059d3eb, 313994a98, eb7f8d587, 104103b3d, 13d127d95 | theme fixes (unused theme.css rules, Monarch brightness, print shadows, one-line toolbar labels, one-line time grid events) | themes/, theming/, rollup-plugins-theming.ts (auto-merged) | themes/smoke, themes/skeleton-precedence |
| 3cca39976 | demo generator's system dark mode | theming/ (auto-merged) | — |
| ce0649511 | Vue/Angular: a slot or template replaces the option of the same name | render-hook/CustomContent.tsx (slot first); ForegroundEvent.tsx + event-variants.ts (`edgeContentNames`); ResourceExpander.tsx; protected-api.ts | options/slots, resource-render/slots, vue3 render.test |
| 9dd6c8ff4 | one `handleCustomRendering` call for adding and removing | render-hook/CustomContent.tsx (`isCustomRenderingRef`) | options/slots, vue3 render.test |
| abf20437b, 33c3a104b | top-level `buttonIconContent` | toolbar/ButtonIcon.tsx (now a memo component); options/options.ts; options/merge.ts keeps a theme's per-button `iconContent` as `fallbackIconContent` (see below) | toolbar/button-icons, toolbar/button-options-merging, render-hooks/render-hook-contract |
| 809b32dce | top-level `toolbarElementContent` | toolbar/ToolbarElement.tsx (new); ToolbarSection.tsx; options/options.ts. main's `toolbarElements` comparator isn't needed: the refiner's `isInputEqual` compares deeply | toolbar/elements |
| 2f9667b87 | resource column headers and cells get `level`, `field`, `index` | resource-timeline/info-types.ts, col-options.ts, spreadsheet/HeaderCell, SuperHeaderCell, ResourceCell, ResourceGroupCell | resource-render/column-info, resource-render/timeline |
| b6fa5a341 | bundled types keep event source option types resolvable | event-sources/event-source-parse.ts (auto-merged) | build (dts) |
| 79a0e0161 | declaration imports starting with `../` get `.js` | scripts rollup-plugins (auto-merged) | build (dts) |
| a888e5eae, 4ab2942a9 | Angular Karma tests run again; its ci builds theme-fork first | angular/ (auto-merged) | not run (Angular stays out of CI) |
| 6a7a975b1 | theme smoke tests accept a development build's class prefix | vanilla-tests themes/smoke (auto-merged) | themes/smoke |
| d311a4e2b, e29ccebc1, a4ee0d048, 11cb4601b, fd0022885 | `@fullcalendar/theme-fork` package and the `fork` bin in each framework package | standard/packages/theme-fork; package.json `bin`/`forkBin`; prepare-dist-dirs.sh; turbo.json (auto-merged). Vue/Angular content markup for Classic, Pulse and Breezy changed, see below | theme-fork `test`, `test:render`, `test:render:full` |
| 816a0023b | web component spells peerDependencies right | web-component/package.json | — |
| 3814ed395 | `viewClass`, `viewDidMount`, `viewWillUnmount` typed in a views entry | options/options.ts (BASE_OPTION_REFINERS); views/ViewContainer.tsx and views/view-config.tsx drop the `as any` casts | typecheck; options/views-specific-options |
| 24cc8b8be | multiMonth: a month wholly outside validRange slices nothing (#8134) | event-segs/slicing.ts (`computeActiveRange`/`buildFraming` may return null), day-table/slice-ranges.ts, interaction-plugin HitDragging.ts; MultiMonthView.tsx (auto-merged) | day-cells/multimonth |
| fc3c0a3e7 | day grid: no resizing in the "+N more" popover | daygrid/DayGridEvent.tsx (`disableResizing`), DayGridMoreLink.tsx | more-link/popover |
| de0d67ca9 | dropping a view-specific option when switching to a view without it | already covered: options/refiner.ts `diffLayers` counts a removed name as changed. CalendarDataManager.ts stays deleted | options/views-specific-options |
| 4847e7e4d | `scopeClass` on the root, more popovers and drag mirrors | options/options.ts; context/ViewContext.ts and calendar/CalendarInner.tsx (`scopeClass`); calendar/CalendarMediaRoot.tsx; MorePopover.tsx; ElementMirror.ts, EventDragging.ts (auto-merged) | themes/scope-class |
| ac219ec89, 0402bff5d, b05239834, 20daf5eb5 | changelog and README wording | standard/CHANGELOG.md v7.1.6 is main's word for word; READMEs auto-merged | — |

## Judgment calls

- **Day grid popover resizing.** The branch let list-item events resize in the day grid's "+N more" popover and had a spec for it. main (fc3c0a3e7) turns resizing off there. Both can't pass, so I took main's behavior, the more conservative one. The branch's spec "doesn't resize an event out of the popover" now runs against the timeline popover, which still resizes (vanilla-scheduler-tests event-drag/timeline.ts).
- **SVG attributes in the theme content markup.** The branch writes SVG stroke and fill rules as inline `style` in the stock themes (Preact core doesn't translate camelCase attribute names). theme-fork's render tests compare a fork's attributes with the stock theme's, so the hand-written content.vue and content.angular.html for Classic, Pulse and Breezy now use `style="stroke-width: 2; …"` and `style="fill-rule: evenodd; clip-rule: evenodd"` too. Without this, 44 Vue and Angular render tests failed.
- **A button's `iconContent` returning `true`.** The branch (d9a14bf00) has it fall back to the theme's `iconContent` for that button. main's spec has it fall back to the top-level `buttonIconContent`. Both specs now pass: it falls back to `buttonIconContent` first, then to the theme's `iconContent` for the button. When the user gives no `iconContent` for the button, the theme's still beats `buttonIconContent`, as on main. To do this, options/merge.ts keeps the earlier layers' `iconContent` under an internal `fallbackIconContent` key on the merged button, and ButtonIcon chains the three. New spec: "falls back to the theme's icon for the button by returning true itself" (toolbar/button-icons). The branch's changelog line for d9a14bf00 now says so.
- **RefMap.** Kept the branch's RefMap.ts, whose fix for StrictMode came first. main's ref-map.unit cases run against it.
- **Edge content (rowEventBeforeContent/AfterContent).** main checked for a custom-rendering handler inside StandardEvent. The branch's ForegroundEvent now takes the option names from the variant (`edgeContentNames`) instead of a `getEdgeContent` function, so it can check both the option and a slot by name.
- **Toolbar and option comparators.** main's `COMPLEX_OPTION_COMPARATORS` addition for `toolbarElements` isn't ported: the branch's refiner already compares inputs deeply.
- **CHANGELOG.** The branch's own entries stay in their own "unreleased" section above main's unreleased v7.1.6, which is unchanged.

## Not ported or not verified

- **Angular** Karma tests (a888e5eae, 4ab2942a9, and the Angular connector changes) weren't run. Angular stays out of CI.
- **de0d67ca9** isn't ported as code. The branch's refiner already drops an option that the next view doesn't have, and main's spec in options/views-specific-options passes.
- **Full suites:** run afterwards, see "Full run".

## Test runs (final build)

| Suite | default | FORCE_REACT=1 |
|---|---|---|
| vanilla-tests: toolbar, more-link, options, themes, event-drag, event-resize, global-builds, util, day-cells, localization, render-hooks, event-render, business-hours, date-select, view-render | 1042 passed (90 files) | 1042 passed (90 files) |
| vanilla-scheduler-tests: resource-render, event-drag, more-link, event-resize, event-render, dom-snapshot, options, resource-data, global-builds | 732 passed, 2 skipped | 733 passed, 1 skipped |
| theme-fork `test` / `test:render` / `test:render:full` | 983 / 177 / 901 passed | — |
| vue3 / react / react-scheduler `test` | 34 / 55 / 3 passed | — |

Typecheck is clean for vanilla-tests and vanilla-scheduler-tests, and the build is clean (35 of 35 turbo tasks).

## Full run

After the merge, on `5d36a06ac` (the merge, plus #5878's fix and the #5594 spec). Nothing failed.

| Suite | default | FORCE_REACT=1 |
|---|---|---|
| vanilla-tests | 2677 passed, 13 skipped | 2690 passed |
| vanilla-scheduler-tests | 1038 passed, 14 skipped | 1051 passed, 1 skipped |
| react / react17-tests / react18-tests | 55 / 8 / 8 passed | - |
| vue3 / react-scheduler | 34 / 3 passed | - |
| theme-fork `test` / `test:render` / `test:render:full` | 983 / 177 / 901 passed | - |

**DOM:** 18 views in LTR and RTL, drawn by main's bundle and by the branch's, have the same elements, attributes,
text and classes. Only the slot width of resource timelines differs, by a pixel. It also varies from one mount to
the next within each build, 7.1.5 included. Against the snapshots from before the merge, only class names changed,
and no render hook is called more often.

**First render**, in ms (median of 9 rounds, the builds taking turns):

| | 7.1.5 | main | branch |
|---|---|---|---|
| The page's first calendar | 39.6 | 39.7 | 43.2 |
| Month, no events | 7.7 | 9.1 | 9.4 |
| Month, 200 events | 16.3 | 16.8 | 17.7 |
| Week, 100 events | 16.1 | 16.1 | 17.4 |
| Resource timeline, 200 events | 12.6 | 12.5 | 12.0 |
| Month, 5,000 events out of view | 27.8 | 27.8 | 34.6 |

In the last row, about half the difference is `keepEqualValues` copying the hashes when the store has no events yet.

**Size**, min+gzip of `all/global.js`: standard 94,481 B (main 93,311, 7.1.5 92,614), scheduler 35,966 B (main
35,868, 7.1.5 35,776).
