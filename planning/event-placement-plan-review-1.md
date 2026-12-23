# Event placement plan review, round 1

## Verdict

**Not ready.** Both sweeps change a reachable TimeGrid result. Proceed with the corrected tests, the internal coverage change and the DayGrid extraction independently. Keep the current TimeGrid grouping and positioning until equivalence includes the cases below.

Line references use the plan's source and test roots. “Plan” means `planning/event-placement-plan.md`.

## Findings

### 1. A zero-height event can change the widths of positive-height events

Plan:67–71,190–228,599–600,630–632. Use `timeGridDay`, UTC, `eventOrder: 'title'`, `slotMinTime: { days: 0.5 }`, `eventMinHeight: 0`, `slotEventOverlap: false`. On one date give A–F these hours in title order.

| A | B | C | D | E | F |
| --- | --- | --- | --- | --- | --- |
| 09–10 | 12–15 | 14–18 | 12–13 | 16–18 | 16–18 |

The duration parser keeps 0.5 days. The framing uses only milliseconds and the column adds **truncated** days. Both start at midnight. Projection uses **rough** milliseconds, so it starts at noon and clamps both of A's ends to zero. See `datelib/duration.ts:73–81,166–170`, `event-segs/slicing.ts:161–164`, `day-table/model.ts:106–112`, `datelib/env.ts:107–112`, `datelib/marker.ts:93–95`, `timegrid/components/time-geometry.ts:81–89`. Ordinary clipped positive ranges with matching slot bounds stay positive even on first paint (`day-table/slice-ranges.ts:208–219`, `datelib/date-range.ts:107`).

With 24 slats at 30px I got `[0,0), [0,180), [120,360), [0,60), [240,360), [240,360)`. B inserts before A and the one-entry lookback misses B when placing C (`seg-placement/span-math.ts:39–50,120–124`). Old B and D each get half. The sweep gives B a third and D two thirds. Both strictnesses differ. The 50px assumed pass also differs, even with the default floor withheld (`TimeGridCol.tsx:312–322`).

Add this case to U7 and the comparison. Defer step 1 unless the replacement preserves the old result. Fixing projection or admission needs a separate decision. Recalculate the size estimate if deferring.

### 2. Step 2 independently changes link counts and popovers

Plan:322–334,347–352,567. Same options, just A 12–15 then B 09–10, `eventMaxStack: 0`. Old hidden groups are B alone then A alone. The new group is A with both members. The nonzero link changes from +1 to +2. Old `intersectSpans` requires positive intersection and insertion precedes equal starts (`seg-placement/kernel.ts:948–964`). The sweep accepts B solely because its start precedes A's end. The renderer uses these members directly (`TimeGridMoreLink.tsx:44–59`).

Keep the coverage-only change. Retain the current final grouper until a replacement also handles empty spans and equal-start order. Pin both input orders and two zero spans at the same start. Skipping the positioning rewrite alone leaves this regression.

### 3. B1 has no link to check

Plan:131. I got hidden counts `[0,0,1]` then `[0,1,1]` on the first three days. No hidden member means no trigger (`daygrid/seg-placement-adapter.ts:145–151`, `more-link/MoreLinkContainer.tsx:140,195–198`). An overlap check on just c passes with a stale spacer.

Add d `[0,3)` after c from the outset. I verified c still recuts from two days to one with one hidden member on day 1 both times. A one-day d takes the whole slot instead. Assert one visible link in that cell, its top against c's bottom, and identity of c's closest listitem, the keyed wrapper (`DayGridRow.tsx:522–539`). Use `X:0:0:slice` in U6 and `C:0:0:slice` with U1's test helper (`day-row-range.ts:15–17`, `seg-placement-kernel-correctness.unit.ts:533–537`).

### 4. U2 misses delaying just the reservations

Plan:118,374. Changing only the more-link push to `unshift` at `kernel.ts:691–694` leaves U2 green. Changing `pop` to `shift` also reverses the initial extras (`kernel.ts:729–733`).

Add non-strict, two taxed levels, slicing, A `[0,1)`, B `[0,2)`, C `[0,1)`, D `[0,2)`. I got B's right flank above D's. Deferral swaps them. Also trace `placeExtraSlicesInLevels` with one occupied level `[0,5)`, no slicing, extras `[1,2), [3,4), [0,5)` and a recording callback returning 1. I got the first two spans then `[0,1), [2,3), [4,5)`. Reversing the fresh runs survives U1–U3 and reverses those last three calls.

### 5. B4 can catch a report gated on settledness

Plan:134,146–148. Before mounting, use scoped CSS to hide just one first-row event's **listitem wrapper** with `display:none`, for example via `:has(.pending)` and an event class. Keep the cell and row visible. Assert the wrapper is mounted with no client rects. It cannot report a height (`layout/useReportedSize.ts:65–74`), so the kernel stays unsettled (`kernel.ts:356–362`) while `waitForSettle()` can finish (`util/settle.ts:73–93`). Click an empty last-row date, then reveal and repeat. Withholding the root report until settled leaves a missing height in the sum (`day-table/grid-positions.ts:70–83`). Test that mutation separately from substituting the budget. This checks independence, not the precise frame of the first report.

### 6. B6 replaces the row and never exercises the reset

Plan:136. `dayGridWeek` switches between different component trees (`DayGridLayout.tsx:134–156,180–194`). Its print row unmounts. Use all-day events in non-pannable `timeGridWeek` and verify row identity across toggles (`TimeGridLayout.tsx:211–219`, `TimeGridLayoutNormal.tsx:281–299`). Compare band and wrapper heights, allowing themed event margins (`DayGridRow.tsx:607–631`). Even there, deletion and fresh measurement may mask removing the effect. Mutate the band calculation to ignore new measurements as a positive control. Label this a shrinkage test unless it detects the reset.

### 7. Make the remaining browser mutations discriminate

The existing models suffice without sleeps. Use `getEventEls` for mounts and `getVisibleEventEls` for paint, `DayGridModel.clickDate` for the real click and `getResourceLane` for both lane rects (`lib/models/events.ts:18–31`, `event-content.ts:32–44`, `day-grid.ts:113–116`, premium `timeline-layout.ts:194–201`). Await `waitForSettle()` after each change.

- **B2–B3, plan:132–133.** Set B2's calendar height to `100%` and assert three mounts in numeric mode. Start a fresh short week with 14 equal tall events and a budget below eight heights. Expect eight mounts before growth, catching an always-unlimited frontier (`DayGridRow.tsx:114,757–764`). B3 must check unchanged **body** dimensions across the row, using each `dayCellInner` parent. A body resize can rescue the conditional-ref mutant at unchanged row height (`DayGridCell.tsx:216–236,301–338`).
- **B5, plan:135.** Grow the link beyond the resource cell's minimum. Assert the next lane moves down as well as checking containment. The foreground updates its own height independently of forwarding it (`TimelineFg.tsx:131–155`, `ResourceLane.tsx:55–72`).
- **B7, plan:137.** With start order matching priority, DOM order can mimic depth. Use title order A 10–12, B 09–11, C 10–11, D 14–15. Assert wrapper z-indices 1,2,3,1 by title, margin only A/B with overlap, and doubled widths capped at the edge using the insets before margins (`TimeGridCol.tsx:268–290,429–449`).
- **B8, plan:138.** A sparse row fits even without a ceiling (`kernel.ts:162–169`). Use April 2026, Sunday first, span April 1–3, tall April 2 header, a stack on April 4 exceeding the budget within eight mounts. Require a visible link and aligned first events. Counting disabled cells then loses the ceiling.

## What I checked

- Targeted Vitest units passed, standard 73/73 in seven files and premium 19/19 in two. Zero failures.
- Node 24, copied adapters using the plan's axis comparator. All 100,000 ordered four-event columns over the ten positive integer spans within 0–4, both orders and caps 0/1/2/3/Infinity, agreed on 243,212 placements and 156,788 exclusions. Adding `[0,0)` produced 7,554 final grouping differences in 146,410 cases. The six-event and two-event examples above used the date helpers and projection.
- Both kernels agreed on 6,000 positive layouts, including map iteration, 47,757 hidden pieces and 8,685 groups. U1–U3 reproduced all four named failures. U4 first caught the fence mutation at seed 8. U5 caught first-fit at 14 fully measured and 78 partially measured. It also catches the fence mutation. Failures need not be exclusive.
- U6 detected end-inclusive keys. U7 caught no widening, priority-order grouping and including the bridge in the sweep. Run sweep-specific mutations on the candidate in step 1, since the old graph has no sweep. Call `computeFgSegVerticals` for the floor case. The existing fixture supplies finished verticals (`seg-placement-timegrid-adapter.unit.ts:242–252`). U8 fell from 35 to 20 without ignore-deletes. U9 gave 35 then 50, both settled. Omitting links lost the increase and waiting for links failed the first pass.

## Reviewer answers

1. No positive counterexample with unique instance keys. Every level above zero has a predecessor at the previous level (`kernel.ts:296–311`). The furthest end identifies the same overlap component. The first deeper hit sets width and forward truth. The renderer also passes numeric depth as event level. Duplicate internal keys break equivalence, e.g. x `[0,1)`, x and y `[2,3)` give the first x half instead of full width today (`timegrid/seg-placement-adapter.ts:267–285`). I found no production route to duplicate instances within one column.
2. No. Only fresh spans and overlap matter. Keep level reservations separate for fences and scoring (`kernel.ts:774–779,825–837`). A victim's hidden intersection stays hidden. Only disjoint flanks re-fire. Event-order sorting and source identity therefore recover the same positive-span hulls and keys.
3. Keep the named mutations and add the cases above. Also freeze the hidden input in a grouping test to catch an in-place sort and check exact visible-plus-hidden coverage in fully measured fuzzing (`seg-placement-kernel-fuzz.unit.ts:415–434` currently checks presence).
4. Yes, with a deliberately pending wrapper as in finding 5.
5. Use one named object for the three identically typed maps. Pass their current contents each render.
6. Yes, within the size gate. Fresh columns own the writes. Keep live refs, post-size updates, both reports, print, mirrors and sort dependencies in the component. No previous layout or effect reorder is needed. Double render can discard either result. Ref replay remains with the existing owners. `FORCE_REACT=1` alone does not enable Strict Mode (`standard/packages/vanilla-w-react/src/vdom-config.ts:3–5`). Use an explicit Strict Mode fixture if claiming replay coverage.
7. Prefer `hasDeeperCollider` if step 1 goes ahead. Update the test projection at the same time.

## Adam's decisions

1. Drop step 4. No other step depends on list grouping.
2. Yes, zero height is reachable. Gate both sweeps on preservation. Handle any behavior fix separately.
3. Keep U2 as a characterization. Non-strict order permits this. No ticket needed for step 0.
4. Keep B2. Mounted donors are part of the stated contract for step 3.
5. Leave zero-height capacity unchanged in step 3. Unlimited mounting can be costly, so avoid calling it harmless.

## Not checked

No builds, browser runs, snapshots, bundle measurements or Strict Mode replay. Browser suggestions are designs based on the models, real pointer helpers and settle logic. I checked the branch and the available built helpers, without independently comparing release artifacts.
