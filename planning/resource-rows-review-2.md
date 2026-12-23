# ResourceTimeline rows, second review

Reviewed `716bef855..d988db093`. Source paths start at `premium/packages/preact-scheduler/src`. Timeline paths omit `resource-timeline/` and `components/`. Test names refer to `premium/packages/vanilla-scheduler-tests/src`.

## Should fix 1. An exact group boundary can hit the preceding resource

`rows.ts:178–192`, `row-positioning.ts:166–185`, `resource-timeline-rows.unit.ts:323–331`. The exact-fit test checks the total but skips the hit from review 1.

I ran its four 18 px rows. A spans the first three and measures 106. B spans the fourth and measures 18. With minimum 125 and top 0, both totals were 125. A's last row ended at 106.00000000000001. At y = 106 the old lookup returned the fourth resource. `findRowAt` returned index 2. With top −7 the same mismatch occurred at y = 99. Neither group was stale. An anchor recorded there follows the wrong row after a reorder (`useResourceTimelineScroll.ts:303–315`).

Treat differences within a small subpixel tolerance as equality at the bottom edge. At 105.99, 106, 107 and 125 I got indices 2, 2, 3 and 3. Expect 2, 3, 3 and −1. Keep the upper-bound-only search. Adding a lower bound loses the border and positive slack above the first row.

I found no visible error in the extent itself. Even 100,000 rows of 18 stretched by one cell to 2,500,001 missed by less than 0.000001 px.

## Should fix 2. A binding cell can still turn on scrolling at an exact fit

`rows.ts:153–175` subtracts each size from the constraint, adds the remainder to the first size, then sums the sizes again. This avoids rounding from the shares. The subtraction and reconstruction can still lose the constraint itself.

I ran A over two equal rows, then B over one 20 px row. A measures 144 and B measures 20. The old total was exactly 165 in both cases.

| Each A row | New tight total | With minimum 165 |
|---|---|---|
| 16.02 | 165.00000000000003 | Still above 165. Heights are 71.5, 71.5, 20. |
| 16.23 | 164.99999999999997 | Grows all three rows. B becomes 20.00000000000001. |

The first flips `totalBodyHeight > timeClientHeight` and gives positive `maxVScroll` (`ResourceTimelineLayoutNormal.tsx:919–923`, `pane-fill.ts:43–48`). The second changes the hit at 144. These are direct callback inputs. I did not establish that a browser delivers those exact decimals. Measurements pass through without a 1/64 guarantee (`standard/packages/preact/src/layout/resize-observer.ts:110–128`).

When a constraint wins, replace the span's contribution to the sum with its measured height. For example, store the height less internal borders at the first index and zero the remaining sizes in that span. Outer spans always contain the whole inner span. Test both totals without a minimum and unchanged heights with it.

## Should fix 3. Both existing row discriminators fail on the new headers

`rows.ts:21–32,93–103` writes `resourceFields: undefined` on every header. I got `true` for `'resourceFields' in row` on every row of a row-group model. Both `ResourceTimelineLayoutNormal.tsx:525–531` and `ResourceTimelineLayoutPrint.tsx:304–335` would send headers to resource renderers. The assertion at `resource-timeline-rows.unit.ts:142` passes either way.

Omit the field from the header type and object, and use `in` consistently, or use a typed predicate checking the value in both renderers. A truthiness check on `any` alone does not reliably narrow the union. Test the actual discriminator on a header and its child.

## Should fix 4. The random comparison barely exercises child sorting

I replayed `resource-hierarchy.unit.ts:254–280` with its seed. Only 116 stores had a reachable child. Just one had two children of the same reachable parent. Two reached grandchild depth. Line 267 almost always chooses a missing parent. Lines 18–25 also discard fields and spec identity.

Generate unique IDs first. Pick most parents from an existing acyclic tree, then shuffle store order. Keep explicit orphans. Add children z, a, b before parent P with ranks 1, 1, 0. Expect b, z, a under P. Assert the flattened rank and the original group spec reference.

## Nit 5. Two tests pin an engine choice

`resource-hierarchy.unit.ts:283–294` requires a specific native permutation for cyclic comparisons. Keep the old examples and assert the comparison cycle and membership. A different engine may legitimately return the insertion order. [Stable sort](https://v8.dev/features/stable-sort) covers consistent ties on modern engines. The ES2020 target alone does not polyfill it. [FullCalendar's browser list](https://fullcalendar.io/getting-help) gives no version floor.

## Nit 6. Sorting adds a depth limit to hierarchy construction

With a 12,000-resource chain and default order, the old builder returned one root. The new one threw `RangeError` in `resource/resource-hierarchy.ts:96–107`. Flattening already overflows on this input. I found no new view failure. Use an explicit stack if the builder must handle such chains independently.

## Remaining step 3 hazards

- `resource/resource-hierarchy.ts:55–57,116` returns `GenericNode[]` where `rows.ts:64` needs the node union. Carry the union through the builder and group children. Remove the casts hiding this in `resource-timeline-rows.unit.ts:31,131`.
- `virtual/virtualizer-lists.ts:17–23` passes the first **column** as the seed source. On creation it may be the new virtualizer itself. Read the row virtualizer directly in `ResourceTimelineLayoutNormal.tsx:447–457`.
- `useResourceTimelineScroll.ts:355–374` needs the model in both geometry picks and in `ResourceTimelineLayoutNormal.tsx:517`. Check index 0 explicitly. A miss from `findRowAt` is −1, which is truthy.
- `aria.tsx:152–155` needs `rows[cell.start]`. Extend `resource-timeline-rows.unit.ts:181–193` to assert B maps to displayed index 1 after P collapses. Its logical index is 3. Using 3 for the lookup passes the current assertions.

## Other checks and limits

`col-options.ts:115–137,173–179` and `resource/resource-hierarchy.ts:69–85` give every root exactly the same group prefix. Children attach only to resources. I found no reachable mixed sibling list, misclassified level or empty column span. Only collapsed headers or an empty body can leave the global minimum with no growable row. `standard/packages/preact/src/util/field-specs.ts:47–59` skips NaN and tries the next spec. A throwing callback still propagates. Its argument order and calls can change.

In Node 24.22.1, 16,704 old/new hit comparisons agreed for integer geometry with signed tops, zero, NaN and undefined heights. Add a direct callback test. With heights 20, 0, NaN, undefined, unmeasured groups and top −20, expect tops −20, 1, 2, 3, total 23 and hits 1, 2, 3, −1 at 0, 1, 2, 3. The helper at `resource-timeline-rows.unit.ts:204` substitutes 20 for undefined.

I used temporary copies of committed functions with types stripped. I did not build, run suites, inspect live edits, test browser measurements or verify DOM, hook counts or bundle size.
