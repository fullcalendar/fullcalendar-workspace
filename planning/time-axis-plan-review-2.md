# Time-axis plan review, round 2

## Verdict

**Not ready.** Step 4's stop condition already fires. Step 2 can hide an adjacent event and return an empty hit. Step 1 can draw an event outside validity. The remaining changes are local to the plan and its comparisons.

Line numbers use the revised plan at `ab37c42d5`. Source paths use its two source roots, with `resource/` under premium.

## Round 1

1. **Settled.** Keep the moment clip, empty guard and civil day metadata.
2. **Settled.** The three readers, failed trim, toolbar and midnight probe are covered.
3. **Partly settled.** Waiting is right. The revised phase 4 assigns the guards to phase 2.
4. **Settled on divisible axes.** The same threshold problem occurs on B2's changed axes.
5. **Settled for choosing the snap.** The new maximum check still joins index and fraction.
6. **Settled for whole months and years.** Mixed snaps need their own boundaries.
7. **Partly settled.** The week fix works. Rounded overflow, all-day ends and navigation need decisions below.
8. **Prior corrections settled.** The new split introduces two dependencies below.

## Objections

- **B8 holds for ordinary weeks.** With Saturday hidden, every rounded Sunday end tests Saturday and loses the resizer (`timeline/TimelineLaneSlicer.ts:163–173`, `events/components/useEventDisplay.ts:84–85`). I got false for both Monday Jan 5 and Saturday Jan 10, 2026. Both become true. Keep the hidden-only bar, apply the rule symmetrically to starts, keep the outer event flags and leave timed ends alone. See finding 6 for longer slots.
- **Keep trailing hidden days.** A Sunday-to-Sunday week remains a week. Moving a hidden start to the first shown day is sensible. A cut at a civil view boundary is still needed.

## Findings

### 1. A whole hidden slot changes admission

At `time-axis-plan.md:474–477,853–857,1040–1042`, take nine days from Jan 5, 2026, three-day slots, default snap, `hiddenDays: [4,5,6]`, 60 px slots, `eventMinWidth: 20`, `eventMaxStack: 1`. Put one all-day event on Jan 12 and another on Jan 13. I ran both projections through the real Timeline adapter with measured heights.

| Projection | First end | Second start | Bars / more links |
|---|---:|---:|---:|
| Today | 100.00000000000001 | 99.99999999999999 | 1 / 1 |
| Proposed | 100 | 100 | 2 / 0 |

The old fraction is the remainder of 7/3 or 8/3 added to visible index 1. The new one divides 4 or 5 by 3. The width floor magnifies the difference (`timeline/slot-coverage.ts:28–36`, `timeline/timeline-positioning.ts:170–179`). Keep the nominal slot index or skipped count and reproduce the old snap remainder on complete slots after whole omissions. Pin this pair in step 4. The difference is listed, but the plan's own gate disallows it.

### 2. B2 can hide an event and produce an empty selection

With 00:00–01:15, 30-minute slots, 30 px height, 15 px minimum and stack limit 1, use 00:11–00:26 and 00:26–00:41. Today's adapter shows both. The proposed raw join is 25.999999999999996. The first start is 11, so the floor moves only its end to 26. One placement and one hidden group result. At 50 px with the minimum withheld both fit. I ran the source adapter with 90 minutes as the projection denominator and the events already inside 75 minutes (`timegrid/seg-placement-adapter.ts:62–82`).

At `time-axis-plan.md:693,717–724,1023–1028`, test admission on odd axes too. On those axes decide whether a floor is needed from the clipped duration and scale before subtracting projected pixels. Keep the projected end at exact equality. Preserve divisible arithmetic.

Separately, use 00:00–00:50, 30 px half-hours and 10-minute snaps. At y = 50, `(1 + 2/3) * 1800000` is 2999999.9999999995. Lines 705–713 return **00:50–00:50**. With default snaps they return 00:30–00:50 there. Compare the local fraction to the remaining fraction of the slat, reject empty ranges and test the exact maximum and both sides.

### 3. B9 can undo valid-range clipping

On Jan 5, 2026 UTC, timed Timeline, hourly slots, `validRange.start: '2026-01-05'`, `slotMinTime: { days: -1 }`, supply Jan 4 23:00–Jan 5 00:00 as an array event. The real lane slicer returned zero segs before conversion and one after. Both active ranges start Jan 5. The refiner makes the bound identical to `'-24:00'`, so framing subtracts a day **again**, after validity was applied (`date-profile/steps.ts:103–104,209–221`, `event-segs/slicing.ts:154–164`). The assurance at `time-axis-plan.md:258–260` only holds without a tighter validity cut.

Keep canonical milliseconds internally. Bound timed framing by the active range and test both ends in both views, including arrays, recurrence and fetched events. List the existing string-form leak as a fix if correcting it too. Preserve the public duration shape or explicitly get agreement on changing it. Even on DayGrid, `view.getOption('slotMinTime').days` changes from −1 to 0, while `calendar.getOption` returns the raw input (`api/ViewImpl.ts:45–53`, `api/CalendarApiImpl.ts:70–72`, `views/view-props.ts:72–83`). A memoized conversion at the internal profile boundary avoids changing the view option.

### 4. A snap need not hold an equal number of units

`wholeDivideDurations` compares component ratios (`datelib/duration.ts:175–195`). It cannot guarantee lines 407–410 and 551–555.

- From Jan 1, 2026, slot `{ months: 2, days: 2 }`, snap `{ months: 1, days: 1 }`, the first slot holds 61 days and the first snap 32. At 0.51 the drawing is Feb 1. In a 61-day view the prototype gives Feb 2–Mar 3. Extend only the view to 120 days and it gives Jan 1–Feb 2. The final nominal slot has 63 days and overwrites the axis-wide count. Hebrew slots of one year plus six months also varied, 19/18/19/18/19.
- Three-day slots accept 1.5-day snaps. Addition truncates (`datelib/marker.ts:93–95`), so the last third can only pick the second day. A two-day snap correctly falls back to the slot (`timeline/timeline-date-profile.ts:141–150`).

Count nominal units per slot. For unequal subdivisions use actual snap boundaries shared by both neighbors, ending at the slot end, and project those boundaries to choose the cell. Fall back to the slot for fractional or non-advancing calendar subdivisions that cannot tile it. Generate these cases and check the returned range contains the pointed day. B6 already covers the intended rough-position fixes, including the recovered Sep 30, 2024 event in July–September with month-plus-15-day slots.

### 5. Day hits need a civil limit and an explicit missing-unit rule

January 2026, seven-day slots, `slotMaxTime: '26:00'`. The last hit is marked all-day and ends Feb 1 **02:00** in the prototype. The render end is midnight, the active end is expanded (`timeline/plugin.ts:13`, `date-profile/steps.ts:216–221`, `timeline/timeline-positioning.ts:222–227`). At plan lines 557–563 intersect active and render bounds for day hits. Keep hidden tails within them.

Also require a full slot for the nominal-cell shortcut, as the prototype does. In B1 Monday–Tuesday needs no endpoint change but fills the slot. Otherwise line 561 rejects fraction 0.75. Compare unchanged hits only on unchanged geometry. Eight days from Jan 5, four-day slots, two-day snaps, Tuesday hidden, x = 40 of 100 changes a valid Monday hit to Wednesday because the first cell shrinks to a third. Step 5's only stated exception at lines 1047–1050 misses this.

### 6. B8 and header actions need the actual active dates

In a Jan–Mar 2026 view with three-month slots, Feb 1–2 rounds to Feb 1–May 1. The prototype clips at Apr 1 and still gives `isEnd: false` with no hidden days. The event itself fits. At lines 628–633 and 1128–1129 use the original framing flags for rounded axes (`event-segs/slicing.ts:71–76`) and list this extra fix, or explicitly preserve rounded clipping and narrow the hook promise. Pin both a fitting and a genuinely continuing event.

At lines 649–655 use the first **active shown** date for a day link. With seven-day slots, January 2026, `validRange.start: '2026-01-03'` and `navLinks: true`, the newly enabled first header sends Jan 1 to `navLinkDayClick`. The hook gets that date directly (`timeline/components/TimelineHeaderCell.tsx:44–46,162–168`, `views/nav-link.ts:40–51`). Keep the label date. Test the disabled gate for past/future too (`timeline/slot-meta.ts:25–32`).

### 7. Update the landing contracts and comparison gates

- **Steps 0–2.** Add the cases above. Remove the phase 1 release claim at lines 238–239, 367–368, 1022 and 1157. Rounding alone can leave an empty span and phase 1 step 2 remains held (`event-placement-plan.md:122–140,453–454`).
- **Steps 3 and 7** stand alone as written. **Step 4** removes `slot.range` but keeps `computeSnapRange`, whose timed branch reads it (`timeline/timeline-positioning.ts:250–255`). Adapt that branch in step 4 or retain the field until 5. Keep `asRoughMs`. With `{ days: 1, hours: 2 }` slots and default snap the prototype's milliseconds-only read returns two hours for a 24-hour window. Today returns 24. **Steps 5–6** need finding 5's exceptions and a final comparison after cutting.
- **Step 8** follows phase 4 **steps 8 and 9**. Navigation cases stay and `DATES_MOVED` follows option handlers. Phase 4 owns the signal. Phase 2 must guard fetch and expansion on both paths (`data-lifecycle-plan.md:770–803,896–917,1108–1112`, contra `time-axis-plan.md:797–810,1095`). Load range A, make it empty, change zone or refetch, restore A. Keeping the old `fetchRange` suppresses the request at lifecycle lines 815–818. Clear it for deferred range requests, preserve zone rereads and range-independent resource loads, and test an old answer pending across both transitions. Require one fresh request and no stale replacement.

## Checks

Temporary Node/Vitest probes passed **21/21** on final runs, including counterexamples. I reran the supplied comparisons and added focused cases. The large day comparison first exceeded 60 seconds and completed with a longer timeout.

- 6,008 day axes reproduced the reported counts, including 1,330 mixed position differences, nine other positions, eight hidden hits and three recovered segs. The changed-axis loop tolerates null hits. It cannot prove coverage.
- 75 timed axes matched at 37,875 positions and 184,328 hits. I checked the relevant release-tag formulas and FullGrid's separate index and fraction.
- With a different seed, 7,608 divisible vertical sets and 45,648 placement results matched, including minimums off, zero and 15. All 49,824 odd slat lines passed the tolerance check. 4,450,352 divisible hits matched.
- For Feb 1, 2024, addition / rough hours / framing gave 0/12/0 for half a day, then 12/12/12, with 24 noon-onward slats and 12 hourly Timeline slots. Both 1 day + 2 hours and `'1.02:00'` gave 26/26/4 then 26/26/28. `'-02:00'` stayed −2/−2/−4. Negative half a day becomes −12 hours, half a week 84 hours. A month becomes 30 days and a year 365, even in leap February (`datelib/duration.ts:166–170`). Document those choices.

## Reviewer questions

1. Yes for fixed whole units. Use finding 4 for mixed and fractional inputs.
2. No cross-branch gap found. A shared date follows one search and missing trailing units reach the integer edge.
3. Carry the offset. The proposed stop condition fired.
4. Yes, the February event in finding 6.
5. Keep hidden ends, subject to findings 4–5.
6. The header gates navigation and metadata gates past/future. See finding 6.
7. No earlier geometry reader found. Keep public reads stable per finding 3.
8. The reader inventory looks complete. Include `MERGE_EVENTS` converting a recurring all-day event to timed at `store/reducers/event-store.ts:134–138`.
9. Wait. Adopt the revised ownership and invalidation in finding 7.

## Adam's questions

1. Cut. Keep fetches, titles and navigation stable.
2. Keep nominal timed hits, including long and short slots.
3. Report equal public endpoints at current start.
4. Keep the explicit all-hidden visible-range error.
5. End selection at 10:15 and reject the unused tail.
6. Use noon for half a day, with the validity and API safeguards above.
7. Wait for phase 4 steps 8 and 9.

## Limits

No builds, browser runs, DOM snapshots or size measurements. I used source functions, the existing protected API build and temporary prototypes. The store handoff and header changes were checked by reading. The revised implementation does not exist yet.
