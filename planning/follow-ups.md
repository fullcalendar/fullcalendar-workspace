# Follow-ups after the refactor (phases 1-11 and the loose ends)

Started 2026-10-21. What's left for later: pre-existing problems found along the way and not fixed,
and the steps that are Adam's. Details of each are in `questions-for-adam.md` where noted.

## Sorted, 2026-12-15

Proposed, for Adam to confirm. "Checked" means run on 7.1.5 and on this branch that day.

**Fix before merging:** nothing left. The one item, React 17/18 warning on every `useLayoutEffect` during a server
render, is fixed (2026-12-16): every component uses `useIsomorphicLayoutEffect`. It was this branch's own, not
pre-existing as this file used to say: 716 errors for one month view, none on 7.1.5. `react17-tests/tests/ssr.tsx`
fails if it comes back.

**Later**

- **A view with no valid date throws** (item 3). Checked: the same on both. It's #7930, open.
- **`setOption` adds to a class, content or lifecycle option instead of replacing it** (item 2). Checked: the same on
  both. Needs a decision, since apps may rely on it, and on a view's options adding to the calendar's.
- **`resourceId: undefined` becomes the resource id `'undefined'`.** Checked: the same on both.
- **Class hooks run twice on the first render** (TimeGrid's slot headers). Checked: 48 calls on both.
- **Lint:** off in CI and the release workflow. The errors this branch added are fixed (2026-12-16), so it adds none
  to main's, which number in the hundreds, nearly all style. `react/prop-types` is off now: TypeScript checks props.

**Drop:** size reports during an `<Activity>` reveal (no visible effect), the touch long-press and the day grid's
drag highlight (intended), flakes that only happen under load, stale paths in old docs, the pnpm store note.

**Done or out of date:** how the branch lands (all at once). `tests/lifecycle.tsx` failing in a minute's last second
was fixed in 3283a55a9, with a `now` at half past a minute; checked 2026-12-16 with the clock faked to a last second:
it passes, and fails without that `now`. The React 17/18 smoke tests already run in CI, whose `@fullcalendar-tests/*`
filter matches them. #8112 and #8092 are closed. #7070 is open, and can be
closed without waiting for this branch: 7.1.5 doesn't warn (`date-and-data-fixes.md`).

## Problems found along the way, not fixed

Found during the work, present before it (except 1), left alone because fixing them would change behavior nobody
sanctioned yet.

1. **React 17/18 warned on every `useLayoutEffect` during server rendering.** Fixed; see the top.
2. **The user's own option layers join instead of replacing.** `setOption('eventClass', 'b')` on a
   calendar created with `eventClass: 'a'` gives events both classes: the initial options, `setOption`
   and a view type's and its super type's `views` options are merged with the same rules as theme-vs-user
   layers, so class options join, content options fall back to the earlier layer's, and lifecycle
   callbacks both run. Applies to every class, content and lifecycle option. Buttons are the exception
   since the per-button fix (`mergeUserOptions` in `options/merge.ts` keeps them replacing); the same
   split for the top-level options would be the fix.
3. **A calendar whose visible range has no valid date throws when created** (reading `start` of a null
   `activeRange`, first in `buildTitle`), e.g. `initialView: 'timeGrid'`, a `visibleRange` ending
   yesterday, `validRange: (now) => ({ start: now })`. Supporting a null active range everywhere (the
   title, the views, event slicing) is the fix. The midnight `validRange` refresh avoids it (a rebuilt
   profile with no active range isn't installed).
4. **Premium lint fails: 40 errors**, all style (`comma-dangle`, `jsx-quotes`, an extra semicolon) except
   one: the license warning's `target="_blank"` link has no `rel="noreferrer"`. `eslint --fix` would fix
   them all, but adding `rel` changes the warning's DOM, so it's left for a deliberate change.
5. **ResourceTimeline's scroll slack and row-height estimate both count group column cells.** A group
   cell that's measured, above the viewport, during a scroll, changes the slack by its own change in
   height, though no row may have moved (`handleBodyRowHeightChange` in `useResourceTimelineScroll.ts`).
   And each newly measured group cell is sampled as a "row" for the estimate
   (`handleSpreadsheetCellHeightChange`). The fix is to use the anchored row's actual movement, and to
   sample rows only. Seen in the review of `resource-rows-plan.md`.
6. **Two resource groups can get the same key.** A group's key is its path of field values as JSON, so
   a missing value and `null` both give `[["g",null]]`, as two groups when the groups are unordered.
   A resource's id can also equal a group's key. Measured heights, expansion state and element keys
   are all by that key. Same source.
7. **A resource whose `parentId` matches no resource is never shown,** nor are its children, in any
   resource view, even when `filterResourcesWithEvents` keeps it for its events. Removing a parent
   promotes its children (`resource-store.ts`), so it's inconsistent. A question for Adam: show them at
   the top level? Locked as-is by `resource-hierarchy.unit.ts`.

Behavior locked as-is by the step-0 specs of phase 7b, odd but not clearly bugs (see
`questions-for-adam.md`, "Phase 7b"): selecting an event needs a touch long-press; drags into DayGrid
or the all-day row show a highlight, never a mirror; an event input with `resourceId: undefined` becomes
the resource id `'undefined'`.

## Test infrastructure

The suites are main's Vitest ones since the merge of origin/main (2026-12-07); this branch's Karma specs
were converted (commit a41da215b). The DOM-snapshot tool runs on Vitest too (`scripts/bin/dom-snapshot.js`,
see `phase-1-dom-snapshot.md`).

- **Flakes under parallel load:** with the standard and premium suites running at once, a spec
  occasionally times out at 10s and then passes alone: seen once each for `more-link popover position
  aligns with the cell's starting edge in 'dayGridMonth' ('ltr')` and premium's `resource-level
  eventConstraint … a drag from resource c into a (no eventAllow) is allowed`. Before the merge, under
  Karma, `day-table identity timeGridWeek an unrelated option change` flaked the same way once.
- **`view-render/print-scroll.ts` failed under the two-lane verify:** a test-helper race, not the
  library. `wheelScroll` timed the scroll's end from before the wheel was sent (fixed in e16a8f1b5).
- **main's `event-drag/touch.ts`, "doesn't drag when the press is shorter than longPressDelay", failed
  once on React under the two-lane verify:** it presses for real time against a 1000ms delay, which load
  can stretch. Passes alone.
- **`pnpm build` can leave the React bundles stale:** turbo hashes the React packages' generated `src`
  from before the build regenerates it, so a Preact-only change can be a cache hit. Run `src:generate`
  in `standard/packages/react` and `premium/packages/react-scheduler` first (as `pnpm dev` does).
- **Comparing against main:** the snapshot fixtures run on main too (copy the tool and its two folders
  over). Hashed CSS-module class names differ between checkouts, so build both with readable names
  (`minifyClassNames: false` in `standard/scripts/src/pkg/utils/rollup-presets.ts`, temporarily). On
  2026-12-07, against origin/main at faf8beca1, the 176 fixtures had 0 DOM differences in both runtimes,
  and render-hook counts 0 increases and 189 decreases.
- **Stale paths in older planning docs:** `phase-2-render-hook-specs.md`, `phase-7b-day-table-plan.md` and
  `refactor-roadmap.md` name Karma commands and spec paths from before the conversion. Left as history.

- **Size reports dropped during an <Activity> reveal:** children re-report kept sizes from their layout
  effects before a parent's own effect sets its active flag, and some parent handlers gate on that flag
  synchronously (`ResourceTimelineLayoutNormal`'s and `…Print`'s header-row handler,
  `useResourceTimelineScroll`'s row-height handler). The dropped reports are only kept sizes, which the
  layout already shows; a size that changed while hidden is measured after the reveal. Tried deferring
  them through `afterSize`: no spec could tell the difference (`activity-timeline.ts`, "fits a row to a
  resource label that grew"), so it was left out. `ResourceLane` did lose a changed height that way, and
  was fixed (f72cbd4e1).

## protected-api

`@fullcalendar/*/protected-api` is internal and was allowed to break. The layout pass after phase 11
changed three of its exports: `BaseComponent` and `DateComponent` are gone (no class components are
left), and `EventSegUiInteractionState` is `SlicedEventInteraction`. Porting main's event UI layers
(ba62909e3) removed `splitIndividualUi` and `buildEventUiForKey`, which this branch had added. Other renames in that pass
(`computeDefaultEventEnd`, the PascalCase plugin-hook types, `PureComponent`, `PositionCache`,
`TaskRunner` and `renderInner` going away) touched only names protected-api doesn't export. Source
paths moved throughout (see `src-layout.md`), which matters only to deep imports.

## For later (Adam's)

- **Merging:** decide how `t3/component-data-architecture-review` lands (per phase or whole). The branch
  was pushed at c4de52c44; the merge of origin/main and what followed (2026-12-07) aren't pushed yet.
- **Class hooks run again when a component re-renders for other props:** for example, TimeGrid's slot
  headers render twice on first render since they take the slot height as a prop (main's 12ff09392), so
  `slotHeaderClass` runs twice per header, as on main. Memoizing a class hook's result on its argument
  in `useRenderHookEl` would halve that, like `eventContent`'s memo. Not done: it changes every class
  hook's call counts.
- **Closing issues on GitHub:** #8112, #8092 and #7070, verified by specs that reproduce them. v7.1.5
  shipped main's patch for #8112 and #8092, so those may be closed already:
  - #8112: `standard/packages/react/tests/lifecycle.tsx` ("#8112: hiding in <Activity>, re-rendering,
    then unmounting leaves no long timers"), and the scroll half by main's
    `standard/packages/vanilla-tests/src/calendar-lifecycle/activity-scroll.ts` and premium's
    `src/calendar-lifecycle/activity-timeline.ts`.
  - #8092: `lifecycle.tsx`, "#8092: a render discarded by Suspense leaves no long timers" and "…an async
    fetch from a render discarded by Suspense updates nothing".
  - #7070: `standard/packages/react17-tests/tests/smoke.tsx`, "#7070: an event fetch that settles after
    unmount updates nothing" (React 17 and 18).
- **Tooling note:** in the `t3-8fb0493f` worktree, `node_modules` was rebuilt on 2026-12-07 against
  pnpm's default store (the merge dropped a patched dependency, which forces a rebuild anyway). Before
  that it needed `--store-dir /Users/adam/Code/fullcalendar-workspace/.pnpm-store/v10`.
