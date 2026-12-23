# ResourceTimeline row design review

**Verdict.** Keep flat displayed rows and column spans. Block the global sort and revise the traversal, sizing contract and caller migration before implementation. The sort changes group order even under the default comparator and can change which events make the print cutoff.

Reviewed at `c03e976ae`. Source references below use paths relative to `premium/packages/preact-scheduler/src`, with timeline filenames shortened. Standard references are under `standard/packages/preact/src`. I used Node 24.22.1 to run the current pure functions with TypeScript stripped in a temporary directory.

## Findings in priority order

### BLOCKER 1. Sorting before grouping changes the hierarchy

`resource/resource-hierarchy.ts:52–63,109–121,135–174` visits roots in store enumeration order. An unordered group takes the position of its first member. An ordered group takes the **value and identity** of its first matching member. Only after finding the group does insertion order its resources. `col-options.ts:115–155` moves matching order fields to group specs, leaving the other fields for resources. This applies independently at each group level.

I compared the original with the same grouping code fed globally sorted resources and no remaining insertion comparator. All IDs here are nonnumeric, so rebuilding the input hash preserves the order being tested.

| Store order, grouped by `g` | Order | Current | Proposed |
|---|---|---|---|
| `z:B, a:A` | default | B then A | A then B |
| `z:1, a:"1"` | `g,id` | one group keyed `[["g",1]]` | one keyed `[["g","1"]]` |
| `z:null, b:1, a:0` | `g,id` | three groups with values 0, 1, null | two groups with values 0, 1 |

The second case changes the hook value and can lose a collapse selection (`ResourceGroupHeaderCell.tsx:52–57`). The first changes the printed resource under `printMaxRows: 1` with column grouping (`ResourceTimelineLayoutPrint.tsx:96–105`). Ordering an outer field still leaves first-seen order relevant inside it.

**Change step 1.** Allocate all nodes first. Link children and discover groups for roots in store order. Push into resource sibling arrays, then stable-sort each such array once using the remaining specs and the existing flattened fields. Leave group arrays alone. Keep the enumeration order of integer-like IDs for ties. This also avoids comparing unrelated families, including orphans. A custom comparator that expects room fields only when comparing two children currently never has to compare a building against a room. Global sorting can throw before any row renders.

### BLOCKER 2. Even a sibling sort cannot promise exact mixed-type parity

This is a built-in comparator issue, beyond the risk listed at plan lines 296–298. `util/field-specs.ts:47–68,70–84` compares numbers numerically, switches to strings if either operand is a string, and ties all falsy pairs before handling nulls. With ungrouped IDs a, b, c and `resourceOrder: 'v'`, I got the following.

| Values in store order | Insertion | Native stable sort |
|---|---|---|
| `[2, 10, "11"]` | c, a, b | a, b, c |
| `[null, 0, 1]` | c, a, b | a, b, c |

In the first case 2 precedes 10, 10 precedes "11", and "11" precedes 2. Stability cannot repair that cycle. With a consistent ordering on each sibling list, insertion after equals (`resource-hierarchy.ts:185–197`) and stable sort do agree, including nested ties and empty specs.

**Choose the compatibility boundary first.** For the stated exact-parity goal, use the fast path for the known string default order and retain insertion for unproven orders, or defer B3 separately if the fallback costs too much. Broadening native sort to other orders requires an explicit decision about mixed values and inconsistent callbacks. Keep these inputs as permanent fixtures. Do not change the shared event comparator to solve this. The patch-only alternative has the same ordering problem.

### BLOCKER 3. Collapsing must suppress emission while traversal continues

The plan says “descends if expanded” (lines 196–199). Today both kinds of row recurse regardless of visibility (`row-layout.ts:104–138,175–208`). With one group column, group A containing collapsed P → C → D and group B starting with Q, displayed rows are P and Q at logical indices 0 and 3. A spans one displayed row and three logical rows. Skipping descendants gives Q index 1, the wrong cell IDs, span and row count.

Visit every node with a visibility flag. Increment the logical counter for every row, record only displayed rows in the array and key lookup, and include descendants in print without changing their expansion flags. Count nesting from any row with children, including a collapsed header. A column cell alone does not imply nesting. Preserve the all-descendant business-hours check at `ResourceTimelineView.tsx:183–189,294–317`, either on the hierarchy or in this walk. Looking only at displayed rows can change background rendering.

### BLOCKER 4. The height contract has a zero-denominator case and an observable rounding case

With `minTotal = 100`, both an empty store and two collapsed row groups of height 20 produced total **100** in Node. The latter rows stay at 20 each with a 1 px gap. `row-positioning.ts:32–35,110–119` sets the minimum even when no resource can absorb it. Guard division, keep headers fixed, and return the minimum as a canvas floor. Exclude slack and the trailing border from total, including when there are no rows.

Exact numeric parity fails even without B1. Take one group column, A spanning three 18 px rows with 106 px content, then B with one 18 px row and 18 px content. At minimum 125 the old total is 125. Summing stretched rows and three borders gives **125.00000000000001**. A's stored bottom is 106, its last row ends at 106.00000000000001. At y = 106 the old search returns B's row and the proposed strict bottom test returns A's last row. This can also flip the strict scrollbar check at `ResourceTimelineLayoutNormal.tsx:919–923` and produce positive `maxVScroll` at `pane-fill.ts:43–48`.

Keep tight totals from the constraints where possible, set the expanded total directly to the target, and handle numerical noise at exact fit and hit boundaries. Specify which row owns a border and test this example. Use a small tolerance for differential geometry checks, plus exact assertions for scrollability, hit identity and row order. Avoid rounding individual row shares to whole pixels.

### SHOULD 5. Give the renderers enough data to distinguish rows and resolve spans

The data exists in the proposed model, but the component props and narrowing rules need changes.

| Current read | Replacement and required wiring |
|---|---|
| `resourceFields`, entity, children, expanded state (`ResourceTimelineLayoutNormal.tsx:521–531`, `ResourceTimelineLayoutPrint.tsx:301–355`) | Use a shared base plus `ResourceRow` with required fields and resource entity, and `GroupRow` with group entity and no such property. A single optional field loses TypeScript narrowing. Emitting it as `undefined` on headers also breaks the runtime `in` check and routes headers into resource lanes. Return the matching node union from the hierarchy builder. |
| `rowIndex`, `visibleIndex`, depth, indent, borders (`BodySection.tsx:101–169`, normal layout 1030–1096, `aria.tsx:94–110`) | Logical `row.index` plus header offset for IDs, counts from `totalCnt`, position index against `rows.length` for borders, level = depth + 1, resource indent = depth + Number(hasNesting). Keep `hasChildren` independent of visibility. Old traversal depth only chose the column. No consumer needs layout children or `pooledHeight` afterward. |
| Column owner and span (`BodySection.tsx:13–27,59–85`, normal layout 746–761) | Pass the model to BodySection. It currently lacks both `rows` and `totalCnt`. Use `rows[cell.start].index` and the plan's logical span formula. Drop `groupCellCnts`, use the configured column count or dense column arrays. Use `end < rows.length` for the extra border. |
| Proxy ownership (`aria.tsx:120–178`) | A column position's index counts **cells**. Resolve its owner from all displayed rows at `cell.start`, even if unmounted. Merge and sort proxies by logical `row.index`, retaining only mounted columns and lanes. |
| Print (`row-layout.ts:229–251`, `ResourcePrintRow.tsx:26–49,69–100`) | Only emit starts before the cutoff, span = `min(end, printRows.length) - start`. Pass computed indent or nesting into the print row. Its existing props lack the global indent offset. Preserve header alignment and the clipped last border. |

Move `ROW_BORDER_WIDTH` and update both `BodySection.tsx:4` and `header-height.ts:1,35–36` when deleting the old file. Update `resource-timeline-layout-props.ts:17–19`, including removal of the expansion prop once the view owns construction.

### SHOULD 6. Seed late group virtualizers and distinguish cell keys from anchors

`ResourceTimelineLayoutNormal.tsx:186–193,278–285,447–473` creates group virtualizers without a seed. Empty data produces no columns today (`row-layout.ts:80,152–155`). With virtualization enabled, load resources after sizing, refill after filtering to empty, or add a grouping column while scrolled. A new virtualizer starts at viewport 0 and scroll 0. In Node its first `computePositions` returned `[]`, then `handleViewportSize(100)` requested **zero** renders (`virtualizer.ts:29–45,62–77`). An unchanged client height may never be reported again (`scrollgrid/Scroller.tsx:200–206`). Use the existing seed callback in `virtualizer-lists.ts:17–23` to copy viewport and scroll from the **row** virtualizer. Test this without resizing. No shared virtualizer edit is needed.

For the geometry ref and scroll migration, retain these distinctions.

- Publish the model and both arrays together during render before forced positions or child measurements. Row getters use the item index, column getters the item's span. Keep the previous maximum for the forced projection and the new one for commit (`ResourceTimelineLayoutNormal.tsx:495–535,559–568`). Include the lookup in both scroll geometry types. Guard an undefined initial maximum so a restored anchor cannot yield `Math.min(undefined, target)`.
- Height callbacks need a top for **either** key kind, including a cell at start 0. Use displayed indices, test for absence explicitly, compare against live body y and keep slack in tops only (`useResourceTimelineScroll.ts:199–224`). Scroll end instead needs `findRowAt`, including group headers. Record the row key and bottom minus y. Reapply by key after reorder, allowing index 0, missing or collapsed targets, queued adds, the top-border adjustment and clamping (235–245,285–384). Hits reject group headers and misses, preserving the row rect (normal layout 355–401).
- A group **cell** is never a recorded row anchor. A header can become a column with the same group ID after an option change. Check that the resolved row key matches before applying a bottom offset. Otherwise a former header silently anchors to its first resource.

### SHOULD 7. Record three existing limitations separately

- **Slack and sampling.** The estimate really includes new group cells (`useResourceTimelineScroll.ts:126–166,172–187`). Also, a cell above the viewport growing from 40 to 60 over a 100 px run changes no row, yet the callback adds −20 slack. Row growth absorbed by a tall cell can have the same problem. Keep the lookup migration separate from changing policy. Test actual movement during scrolling and at scroll end. A later correction should use effective movement of the anchored row, and sample rows only.
- **Key collisions.** Unordered missing and null values made two groups both keyed `[["g",null]]` in Node. A resource ID can also equal that string (`resource-hierarchy.ts:149–165,239–265`). Arrays remove geometry overwrites but measurement refs, expansion state, reconciliation and `indexByKey` still alias. Add a regression and track a separate identity fix covering both key domains and distinct values. Preserve full ancestor paths for repeated floor names.
- **Unmatched parents.** A nonempty missing parent leaves the whole subtree unreachable (hierarchy 55–61,86–96), even when filtering keeps a child's event (`resource/resource-filtering.ts:38–55,81–99`). Removal explicitly promotes children (`resource/store/reducers/resource-store.ts:48–63`). Keep the current rule during sorting, test child-before-parent and later parent arrival, and decide orphan display separately across views and `getTopLevelResources` (`resource/api/CalendarApi.ts:97–99`). Never lose a valid child merely because its parent sorts later.

## Bug checks and answers to the five questions

1. **Flat rows are sufficient after projection.** Keep the resource hierarchy for linking, ordering, the business-hours scan and preorder flattening in `ResourceDayGridView.tsx:33–47` and `ResourceTimeGridView.tsx:43–57`. The second layout tree can go. Column groups and row groups are mutually exclusive per `col-options.ts:115–137`.
2. **The stretch rules agree in real arithmetic** for the supported shapes with distinct keys, subject to finding 4. Each row contributes its own height. A parent before children contributes one gap, as does each sibling boundary. Column nodes add no vertical step. Their spans are nested or disjoint, so inner deficits must be shared first, then each outer deficit across every displayed resource descendant equally, then the global deficit across resources only. A singleton gets its entire deficit. Do not weight by child group count. Keep the current measured maximum, zero and estimate semantics.

   I projected the current layouts to spans and compared an independent flat pass on 10,000 seeded cases (seed 1688, 126,281 displayed rows, zero to three group columns or row groups, nested resources, collapse and print, zero, estimated and fractional heights, varying minimum and signed slack). No row height, top or total differed by more than `1e-9` px. 300 cases had a nonzero difference, 131 without a materially stale group. I used the current walker to isolate the geometry comparison.

   **B1 and B2 confirmed.** `row-positioning.ts:63–86,104–119,140–150,166–185` stores each cell before later expansion, advances through actual rows, then prunes by stale cell bottoms without testing the next row's top. For A1, A1, A2, B1 at 18 px each and minimum 583, rows became 145 px, A stayed 56, and midpoint hits were 4, 4, 4, none. With only A's own height raised to 300, hits were 3, 3, none, 4. The last-mounted border bug is also real (`BodySection.tsx:59–85`). Qualify the resize claim. All share hit detection, but resize computes date deltas, so a bad hit can prevent resizing without reassigning a resource (`interaction-plugin/interactions/EventResizing.ts:119–139,230–245`).
3. **No global sort.** See findings 1–2. **B3 confirmed** for wide resource lists. Scanning before every insertion is quadratic, and filtering can invalidate hierarchy memoization (`ResourceTimelineView.tsx:96–114`). Group scans and splices remain quadratic for many distinct groups. Scope the speed claim to resource siblings and benchmark high-cardinality groups separately.
4. **Fix the border and seed the virtualizers.** Separate the policy and identity issues in finding 7. Avoid a generic grid, incremental sums or a second geometry cache.
5. **Prefer a single memoized view call if size permits.** Only one layout mounts (`ResourceTimelineView.tsx:253–284`), so the benefit is simpler wiring. The walk already runs at most once per ordinary render. Memoize hierarchy separately, then rows on hierarchy, group count, expansions, initial expansion and print mode. Preserve node fields, group/spec references, stable ref callbacks and spread lane inputs. Screen wrappers already receive changing positions, and `ResourceSubrow.tsx:42–45,82–111` compares widths by value. `GroupLane.tsx:28–42` takes a group object, and memoized `ResourcePrintRow` takes a row and cell array. Keep the print projection memoized by columns, count and cutoff. Rebuilding these on measurement or passing whole rows to screen cells could raise hook counts.

## Verification and scope

Keep the baseline first. During review, commit `716bef855` added the B1/B2 cases in `premium/packages/vanilla-scheduler-tests/src/resource-render/group-column-heights.ts:95–130` and grouped snapshot variants in that package’s `src/lib/dom-snapshot/fixtures.ts:214–254`. It changed no implementation files. Confirm expected failures for the intended assertions. Isolate ordering from geometry so the latter can land if parity blocks B3. Compare hierarchy membership, representative values and keys as well as flattened order. In both day views and timeline check tied children, group-order extraction, filtered ancestors and event occurrence IDs.

Before switching callers, add the exact-fit and zero-expandable cases, border hits, a collapsed final descendant, a virtualized offscreen span owner with valid `aria-owns`, last-mounted versus actual-last borders, grouped scroll and anchor restoration, and print truncation inside nested spans. Include a real selection or drop into a stretched lane. Compare both runtimes' grouped hook counts during expansion, unrelated updates, resizing, scrolling and print transitions. The existing count scenarios (`src/lib/dom-snapshot/counts.ts:134–177` and `src/calendar-lifecycle/resource-timeline-rerender-counts.ts:29–33`) miss these combinations. Distinguish required mounts of previously missing cells from extra renders of unchanged cells. Retain the size gate on the final switch and optional hoist.

**Unchecked.** I did not build, run suites, drive a browser, verify published bundles, reproduce timing numbers, measure min+gzip or hook counts, or test an implementation of the proposal. Browser effects beyond the pure reproductions are code-based predictions. I made no source or test edits.
