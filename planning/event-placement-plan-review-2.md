# Event placement plan review, round 2

## Verdict

**Ready with the changes listed.** I found no change to what steps 1 and 3 draw or mount. Keep path compression in step 1, narrow U12's claim, correct the phase 2 hand-off and keep step 2 on hold even after the fractional-day fix.

References use the plan's source and test roots. Plan means `planning/event-placement-plan.md`.

## Round 1

1. **Settled.** The retained lookup reproduces the six-event widths, including the missed collision. The depth argument is below.
2. **Settled for phase 1.** Holding both halves preserves the counts and popovers. The proposed condition for resuming needs work.
3. **Settled.** With d present, c recuts from two days to one and day 1 has one link both times. B1 checks the keyed wrapper and the spacer.
4. **Settled.** Delaying reservations swaps B and D in U2(b). Both delay and reversed fresh runs reverse U10's last three calls.
5. **Settled for independence.** B4(b) keeps a wrapper pending while the row can report. It makes no claim about the exact frame.
6. **Settled for shrinkage.** B6 now keeps the all-day row and tests a control. Whether removing the reset matters remains open as stated.
7. **Settled by inspection.** B2 checks both limits, B3 checks body sizes, B5 checks the next lane, B7 separates order from depth and B8 forces overflow. All eight designs can use the existing models and `waitForSettle()`.

## Dispute

**Hold step 2 whole.** The author’s objection holds. Coverage alone keeps the second grouping cost and adds code for a gain shown only on extreme stacks. The 13 B is an isolated-file estimate. There is no demonstrated bundle saving to justify a separate step.

## New findings

### 1. Step 1 drops path compression and can stall a render

Plan:304–339,736. Today's `timegrid/seg-placement-adapter.ts:362–370` shortens the path to the root. Each new level-0 event can make the previous root its child. The proposed loop walks the growing chain again for every spanning collider and again when emitting placements.

Use title order, no cap, `eventMinHeight: 0`, 48 half-hour slats at 30 px. Place 1,000 consecutive one-minute events from midnight, then 20 events each covering those 1,000 minutes. I counted **43,376 parent hops today and 10,908,481 proposed**. Best of five Node runs took 4.75 and 43.35 ms respectively. Even one spanning event gives exactly a million hops in the proposal.

Keep iterative lookup and halve the path on each hop. Inside the loop, before advancing, set `group.mergedInto = group.mergedInto.mergedInto ?? group.mergedInto`. That took 1.03 ms on the same input and matched all comparison cases. Include this shape in the comparison and refresh the byte estimate.

### 2. Matching slot bounds still allow an empty span

Plan:94–116,418–419,510–511,797–800. Projection rounds twice (`timegrid/components/time-geometry.ts:81–89`, `timegrid/seg-placement-adapter.ts:63–74`). This is an extreme input, but it uses whole days, one slat and dates within the JS Date range.

Use UTC `timeGridDay` for 1970-01-01 with `validRange` restricted to that day, `slotMinTime: { days: -90000000 }`, `slotDuration: { days: 90000001 }`, default 24:00 maximum, `eventMinHeight: 0` and `eventMaxStack: 0`. Give timed A and B the millisecond ranges [0,86400000) and [1,2) in that order. At 50 px, A projects to [49.99999944444445,50) and **both B edges to 49.99999944444446**. Today's groups are A and B separately. The proposed sweep gives A+B. With one full slot, phase 2's formula has the same denominator (`planning/time-axis-plan.md:425–429,463`).

Remove the automatic go-ahead and keep U11. Require exact empty-span behavior before reviving the sweep. A generator alone cannot prove strict increase. I found no corresponding production case in DayGrid (whole columns and flat per-day membership, `day-table/day-grid-range.ts:32–47`, `daygrid/seg-placement-adapter.ts:139–152`) or Timeline (strict clip check in `timeline/timeline-positioning.ts:170–181`, also used by `timeline/print-adapter.ts:33–40`).

### 3. The half-day bug also shifts labels and hits

Plan:73–83,106–111. The diagnosis of the clamped morning events is right. With `{ days: 0.5 }` I got 24 slats with **00:00 through 11:30** as their time strings. Only the count uses rough time. Dates use `dateEnv.add` (`timegrid/time-slat-meta.ts:39–52`), headers format those dates (`TimeGridSlatHeader.tsx:152–168`) and the first hit starts at midnight (`TimeGridCols.tsx:75–80`).

Remove the column-only fix from the hand-off. Ask phase 2 to use one interpretation for framing (`event-segs/slicing.ts:161–164`), column, slats, projection and hits. If Adam chooses noon, test that 09:00 disappears and the first label, data-time, click and noon event all agree at 12:00.

### 4. U12 needs the link measurement

Plan:62–64,212. One [0,1) event measured at 30 px, canvas 20, capacity 8, slicing on, non-strict, link height undefined gives `isSettled: true`, one mount, no coordinate and no hidden slice. The early return omits measured overflow until the probe reports (`seg-placement/kernel.ts:154–169`).

Require both external sizes and settledness for pixel coverage, as in study constraint 28. The existing fully measured fuzz loop qualifies. Reuse `auditCoverage(sources, [visibleSlices(layout)], layout.hiddenSlices, label)` there (`event-render/seg-placement-kernel-fuzz.unit.ts:65–90,344–353,486–514`).

## Checks

- Targeted Vitest units passed, standard 73/73 and premium 19/19. Zero failures.
- Node 24, temporary source copies. All 100,000 ordered five-event columns over the ten spans including empties on 0–3, both strictnesses and caps 1, 2 and Infinity, plus 50,000 seeded columns up to 40 events with missing verticals and varied caps. Both the plan and path-halving variant agreed with today on **650,000 columns**, 601,973 containing empties, 3,117,974 placements and 813,725 exclusions. Compared order, geometry, depth, forward truth, vertical and range identity, and serialized hidden groups.
- Checked projection and horizontal style inputs for both overlap settings and strictnesses on the half-day fixture, B7 and a floor-induced collision. Ran B1's cuts, U2, U10, the empty-span sweep and U12 mutations.

## Reviewer answers

1. **No difference found with unique instance keys.** Here is why depth survives empties. For X on level i above zero, admission found a collider on i−1 in either mode. Nothing removes it. Choose the earliest-starting collider P on that final preceding level, using `doSpansIntersect` (`kernel.ts:268–311`, `span-math.ts:14–16,39–50`). If P starts no later than X, its forward scan sees X. This covers empty X.

   Otherwise X is positive. No empty entry at X's start can share level i, since it would need a predecessor starting strictly earlier and crossing X's start, contradicting the choice of P. Two positive equal starts cannot share a level. No entry starting strictly between X and P could already be there when X arrived, since X would see it. The first such later insertion would see X on lookback. So P's lookback reaches X. Induction gives depth i, and edges only go deeper. A forward chain exists exactly when a deeper collider was found. This supplies both event level and z-index, and the margin test (`TimeGridCol.tsx:218,290,429–449`).
2. Yes, see finding 2.
3. Hold both halves.
4. B4(b) keeps the absolute wrapper mounted without a measurement. Other events can move, so use the empty last-row click. B6 can pass an empty height map to force both prints to the 20 px fallback (`seg-placement/print.ts:93–109`).
5. U12's whole-victim mutation failed 82/250 fully measured seeds, first at 1. A more targeted control is pushing the pruned slice twice at `kernel.ts:520`. Exact coverage failed 92/250, first at 3. The old presence check caught none. Unmodified coverage passed 250/250.
6. The explicit Strict Mode run suffices. Step 3 writes fresh columns and leaves refs, scheduling, print, mirrors and sort dependencies with the component.

## Adam's decisions

1. Drop step 4.
2. Fix the half-day inconsistency in phase 2 and decide step 2 separately.
3. Keep U2 as a non-strict characterization. No ticket needed.
4. Keep B2. Measurement mounts are part of the contract.
5. Track zero-height capacity separately. Preserve it in step 3.

## Unchecked

No builds, browser runs, Strict Mode replay, DOM snapshots, bundle measurements or independent 7.1.5 comparison. Browser mutation outcomes still need the planned runs.
