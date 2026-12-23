# Time-axis plan review, round 3

## Verdict

**Ready with the changes listed.** Keep the smaller model. Five local changes are needed. No new placement rule is needed.

Plan lines refer to `bbd550042`. Source paths use the plan's two roots, with `resource/` under premium.

## Round 2

1. **Settled.** The table stays `[0, 0.5, 1]`. The Jan 12–13 pair still gives one bar and one more link.
2. **Settled.** The 50-minute hit is null. The objection on admission holds.
3. **Partial.** Both option getters survive. The public custom-view profile still changes. B10 is real and separate.
4. **Settled for the reported snaps.** Both mixed views give Feb 2–Mar 3 at 51%. The 1.5-day snap falls back. Fractional slots need a guard.
5. **Partial.** The January hit ends at midnight and 40% picks Wednesday. A clipped month can still have no hit.
6. **Settled.** February keeps its clipped end flag, Saturday no longer suppresses the week end, and the link targets Jan 3.
7. **Partial.** The timed fields and phase 1 hold are right. Step 8 needs the earlier invalidation requested in phase 4's last review.

## The dispute

**Keep one floor.** At 30 px per half-hour with a 15 px minimum and stack limit 1, 00:11–00:26 and 00:26–00:41 give ends and starts of 26 and 25.999999999999996 on today's 90-minute axis and the corrected 75-minute axis. Both give one placement and one hidden group. Today's 24-hour axis hid one in 147 of 1,411 pairs. The release has the same floor (`timegrid/seg-placement-adapter.ts:62–81`).

Step 2's reference is sound for placement. Clip once at the real maximum, then change only the reference projection's denominator. Compare hits against the real maximum separately.

## Blockers

### 1. Preserve both public bounds in custom view content

Plan lines 445–472 acknowledge a change outside the geometry fix. With `slotMinTime: { days: -1 }`, I got −1 then 0 for `content(info)` reading `info.dateProfile.slotMinTime.days`. This is public in 7.1.5 and here (`api/public-types.ts:29–31`, `views/view-props.ts:48–55,72–84`).

**Step 1.** Keep the internal conversion. At `views/view-config.tsx:82–90` pass both refined view bounds to the content profile builder, include them in the memo dependencies and put them back after the spread. Keep the internal profile in the WeakMap. Pin the callback values alongside both getters.

### 2. Share only whole-day slots

Five days from Jan 5, 2026, `slotDuration: { days: 2.5 }`, default snap, `hiddenDays: [4]`. The Jan 9 all-day event goes from [160, 200) px to [200, 200) and disappears. Both tables are `[0, 1, 2]`. Addition steps two days, but coverage divides by 2.5. Friday's start therefore reads Wednesday's shared slot (plan 496, 524, 562–568, `datelib/marker.ts:93–95`, `datelib/env.ts:236–240`).

**Step 4.** Require positive integral `slotDuration.days` as well as no years or months for `shownBefore`. Leave fractional slots on today's arithmetic. Keep the fractional **snap** fallback for whole slots. Removing sharing restored Friday in the probe.

### 3. Keep the recovered week free of next month's events

March 2026 UTC, Sunday weeks, `slotDuration: { weeks: 1 }`, `slotMaxTime: '26:00'`. An April 1 noon–13:00 event gives no bar today and a full March 29–April 5 bar after rounding up. The active range reaches 02:00. Day slicing converts noon to a day before clipping, then rounds the overlap to a week (`event-segs/event-ranges.ts:82–89`, `timeline/TimelineLaneSlicer.ts:128–135,154–164`). The prototype's lost-event loop preclips inputs to civil bounds and misses this.

**Step 6.** When extending the day axis, limit its event framing at the civil render end before rounding. Keep the public and fetch ranges and timed framing intact. Run the lane slicer with March 31 and April 1 array events. Only March 31 should appear. This cut worked in the probe.

### 4. Give a clipped calendar snap a usable cell

2026, month slots, `validRange.start: '2026-01-31'`. At 99 px of January's 100, both directions give null. Jan 31 projects to 1, equal to Feb 1. Aug 31 projects to 8.0667 in slot 7. No pointer in either slot can select its remaining day (plan 734–743, `datelib/env.ts:229–243`). The prototype skips expected cells of zero or negative width.

**Step 6.** For cut month/year snaps only, interpolate the cut within the nominal snap cell using its actual civil start and end. Keep uncut cells and event projection unchanged. Test the last day of January, August and December in both directions. Fail on an unreachable nonempty snap.

### 5. Void requests in the reduction that loses the dates

With `refetchResourcesOnNavigate: true`, queue a setter making the range null and then the old resource reply in the same drain. I got the stale row before marked idle and none with immediate invalidation (`resource/store/reducers/resource-source.ts:56–65`, `resource-store.ts:20–23`). Phase 4's catch-up runs after queued answers (`data-lifecycle-plan.md:974–980,1092–1100,1215–1237`).

**Step 8.** After phase 4 steps 7 and 9, clear fetching, latest id and fetch range for date-dependent sources as soon as the profile goes null, before either reply reducer. Guard creation, reset and explicit refetch too. Preserve independent sources. Test this queue order and A → empty → A within one drain, including props.

## Implementation notes

- Steps 0, 3 and 7 stand alone. At step 4 compare losses only for events with a shown day, retaining the explicit rounded hidden-only control. Defer B4 recovery and B5 reachability to step 6. At 1324 compare against pre-step-4 with all named exceptions, or against step 5 for the end change alone.
- Step 2's maximum probe checks nonempty bounded dates. Also test rejection on the line. At 00:00–03:05, 120-minute slats of 24 px, y = 37, `13 / 24 * 7200000` is 3899999.9999999995. Compare the fraction to remaining milliseconds divided by slot milliseconds. Keep the integer start guard.
- Use the original `scrollTime.milliseconds` operand. The existing `useTimeGridAxis.ts:8` already names the measurements `TimeGridAxis`.
- B10 is a fair product question. Remove the custom-view rationale at 284–286. This branch's public `sliceEvents` uses the supplied active range directly (`views/view-props.ts:108–128`).

## Checks and limits

Temporary Node/Vitest runs passed **21/21** including reproductions. The supplied comparisons log differences, so I checked the tallies. With a fresh day seed, 2,417 axes included 1,267 equal and 60 count-only. There were zero differences in 4,517,773 positions and 143,298 placement comparisons, two known RTL hidden hits, and 36 existing mixed-unit losses. The 90 timed axes matched on 185,328 hits. TimeGrid matched on 108,000 placements across 6,000 sets. I checked the 7.1.5 tag formulas and reproduced B10 through the source lane slicer.

No build, browser, DOM, size or release bundle run. Header actions and the full store hand-off were reviewed by reading. The resource probe exercised the reducers directly.

## Reviewer answers

1. Include `shownBefore`, effective snap and snaps per slot. Equal keys alone miss blocker 2.
2. No unexplained table change found on correct whole-unit axes.
3. No mismatched raw join on integral shared slots. Minimum width can still stretch one end.
4. No separate floor.
5. Yes, blocker 4.
6. No additional B3 flag error found. Rounded overflow remains intentional.
7. Yes for geometry. Preserve the public copy in blocker 1.
8. B6 reaches cut hits. B10 reproduced as listed. Blocker 3 needs no validity cut.
9. The ownership works with blocker 5.

## Views for Adam

1. Cut. Keep titles, navigation and requests stable.
2. Share shown days with or without explicit snaps.
3. Defer B6 projection, retain failing specs and fix cut hits here.
4. Keep B10 separate. I favor empty disabled hours.
5. End at 10:15 and reject the unused tail.
6. Report equal endpoints at current start.
7. Keep the explicit all-hidden visible-range error.
8. Read half a day as noon internally.
9. Wait for phase 4's requested-range tracking and option catch-up.
