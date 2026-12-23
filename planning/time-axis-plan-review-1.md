# Time-axis plan review, round 1

## Verdict

**Not ready.** All seven bugs have reachable examples. The proposed changes can still lose events, change placement on ordinary calendars and throw when no date is valid.

References use the source roots in `time-axis-plan.md:10–11`. Standard and premium tests are relative to the respective vanilla test packages' `src/`.

## Findings

### 1. Keep timed clipping in moments and day metadata in civil time

`time-axis-plan.md:239–240,255,378–387,528` gives both kinds of segs one `normalizedRange: DateRange`. That range is plain. In New York on Jan 5, 2026, a 22:00–23:00 event is 03:00–04:00Z on Jan 6. The numeric normalized end is Jan 6 00:00. Intersecting as written drops the event. Today's timed slicer clips to the first and last **actual slot moments**, with an empty-slots guard (`timeline/TimelineLaneSlicer.ts:187–207`). Keep those bounds separately from the plain window used by labels and the now indicator. Preserve exact moments for both edges and both copies of a repeated hour. Convert civil scroll targets through the zone.

Conversely, passing `slot.start` unconditionally into `TimelineSlats.tsx:50` makes `timeline/slot-meta.ts:24–32` treat a plain day as an instant. Jan 5 midnight in New York changes from 05:00Z to 00:00Z, the previous evening. Pass a moment only on timed axes, including to `timeline-date-profile.ts:632–646,676–682`. Test hook dates, past/future, header text and the last local evening. Narrow the ban on `isTimeScale` at plan line 635 to duplicate projection logic. Formatting, framing and event display still depend on the kind.

### 2. Step 5 leaves three crashes and can report a hidden Saturday as valid

I ran all three omitted readers with a null active range.

- `timeline/TimelineLaneSlicer.ts:128–135` hands a null framing to `event-segs/event-ranges.ts:50`, which destructures it. Even an empty event store is truthy. Cover Timeline and ResourceTimeline, including interactions.
- `day-table/now-indicator.ts:23–24` passes null to `datelib/date-range.ts:91`. Enable `nowIndicator` in both TimeGrids.
- Custom-view `sliceEvents` in `views/view-props.ts:113–127` wraps null in a truthy object. With one event, `event-segs/event-ranges.ts:86` intersects with null. Return no ranges before slicing, including inverse backgrounds. Use the same rule for List.

The fallback at `time-axis-plan.md:479` also fails. With January 2026, weekends hidden and `validRange` Jan 10–11 exclusive, retaining the untrimmed range yielded `activeRange = Jan 10–11` and `isValid = true`. Trimming the month's outer edges leaves interior Saturdays intact (`date-profile/steps.ts:82–108`). Record the failed trim explicitly, force null activity and false validity, and retain usable bounds for the public profile. Test toolbar probes too (`toolbar/toolbar-props.ts:17–27`). Compare the same normalized values at midnight (`store/CalendarStore.ts:561`) or an unchanged hidden-only range will trigger another refresh. Replace the old-profile identity assertion in standard `visible-range/date-profile-locks.ts:289–303` in step 5.

### 3. A calendar can stay empty after validity returns

At `time-axis-plan.md:482–487`, specify how deferred work resumes. Start with a fixed Jan 5–7 view and `validRange.start` Feb 1. Call `setOption('validRange', { start: '2026-01-01' })`. The generator rebuilds (`store/CalendarStore.ts:519–524`), but neither `SET_OPTION` nor `RESET_OPTIONS` triggers the navigation cases in `store/reducers/event-sources.ts:71–89`, `event-store.ts:55–63` or premium `resource/store/reducers/resource-source.ts:47–69`. A deferred source got zero fetches on either action and one on `CHANGE_DATE`. Even initial arrays are deferred by `addSources` at `event-sources.ts:147–164`.

Handle the null-to-live transition explicitly for fetches and recurrence. Test initialization, option reset, midnight, explicit refetch and zone changes through empty and back. Include a static array, a recurring event, a range function and resources with refetch on and off. Preserve range-independent loads and zone rereads. Neither iCalendar nor rrule reads `activeRange` directly, but iCalendar needs real bounds at `standard/packages/icalendar/src/event-source-def.ts:87–88`.

### 4. Bit-identical projections still change which events fit

`time-axis-plan.md:463–467,586–589,611–613` misses the minimum-height branch at `timegrid/seg-placement-adapter.ts:64–81`. With 00:00–24:00, 30-minute slots, 30 px slats, default 15 px minimum, events 01:48–02:03 and 02:03–02:18, both old edges are 123. Both new projections give 122.99999999999999. The first height is just under 15, so only its end becomes 123. With `eventMaxStack: 1`, the real placement adapter went from **two placements, zero hidden groups to one and one**.

Keep the old multiplication order on divisible axes in the current pixel adapter, or prove an equivalent fix against placement results. Compare admission, groups and `isShort` at thresholds, including assumed and measured sizes. A tolerance on slot units cannot detect this. Raw endpoints agree when both use the same projection and clip origin. Keep the minimum-width exception in Timeline's checks too.

### 5. Combining index and fraction changes hits at exact boundaries

At 90 px per 90-minute slot with 30-minute snaps, x = 120 gives 02:00 today. `120 / 90 - 1` times 3 is just below 1, so the prototype gives 01:30. The same bug is in `slatToSnap` at `time-axis-plan.md:444–445`. Also guard its lower bound. At position −0.1 with 09:00–10:15 and 30-minute snaps it returns 08:30–09:00, though today's caller filters negative pixels. Even the day walk sends Monday Jan 12, 2026 at its projected position `1 + 1/7` back to Sunday Jan 11 on a four-week Sunday-first axis with day snaps.

Keep the local fraction separate as in `timeline/timeline-positioning.ts:205–210`, `timegrid/components/TimeGridCols.tsx:66–70` and FullGrid `proposal/grid.d.ts:39–41`. Define half-open boundary ownership against the forward edges for day snaps. Test boundaries and both sides, RTL, thirds and sevenths. For timed hits preserve the nominal snap rect even when real time is shorter. Compare the actual pixel entry points as well as the model.

### 6. The proposed rule moves correct whole-month events

`time-axis-plan.md:366–374,596–599` excludes month slots from the clean comparison and never generates multi-month or multi-year slots. In 2026 with `slotDuration: { months: 3 }`, `snapDuration: { months: 1 }`, no hidden days, Feb 1–Mar 1 occupies [1/3, 2/3) today. The prototype gives [31/90, 59/90). Position 0.34 now selects January. With two-year slots starting in 2024 and yearly snaps, Jan 1 2025 moves from 0.5 to 366/731. These are exact calendar boundaries, unrelated to B6's rough fallback (`datelib/env.ts:218–240`).

Preserve equal month/year subdivisions on complete axes and interpolate by actual shown days within each. Specify partial subdivisions and test leap years, different month lengths and non-Gregorian calendars. Otherwise seek an explicit behavior change. Also distinguish unit and slot rounding. `timeline-date-profile.ts:279–293` floors to one unit but adds a full duration for a partial end. A Feb 1–2 event in that quarter example ends at May 1 after normalization. Keep existing event rounding separate from the new axis ceiling and pin it.

### 7. Specify the range used for drawing, hits and flags

The prototype uses `renderRange`. January 2026, seven-day slots and `validRange.end: '2026-01-31'` still yield Jan 29–Feb 1 at position 4.1. `interaction-plugin/interactions/HitDragging.ts:173–176` rejects it, including valid Jan 29–30. Keep disabled tracks in the render range, reject pointers over disabled days, and clip a valid pointer's snap and rect to active days. Test both ends and the fully disabled case. Preserve premium `visible-range/scheduler-views.ts:97–119`.

Dropping the visibility check at plan lines 381–384 changes flags on existing slots. January 2026, weekly slots, Saturday hidden, Jan 5 event gives `isEnd: false` today because the rounded end minus 1 ms is Saturday (`timeline/TimelineLaneSlicer.ts:163–173`). The proposal gives true. Preserve that result or list it explicitly as a fix. Pin a hidden-only event too. Rounding to a week before checking width can give it a whole week. Keep the original event-range flags ANDed in (`event-segs/slicing.ts:71–76`).

### 8. Make the commits and comparisons testable

- **Step 0.** B6 requires `nowIndicator: true, nowIndicatorSnap: false`. Auto snapped Aug 31 to Aug 1, as required by premium `now-indicator/timeline.ts:117–129` and `now/NowTimerRunner.ts:149–169`. B7c should assert the chosen diagnostic. Include a day-axis scroll check too. With a Jan 31 active start in a year of months, `timeline/timeline-positioning.ts:60–66` sends Jan 31 through the same projection even with auto snapping. Standard `time-slots/slot-duration.ts:10–14` already tests odd counts, but lacks geometry checks.
- **Step 1.** Include the axis handoff at `timegrid/components/TimeGridCol.tsx:315–322,414–421` and both indicators. Test now and scroll as well as events. Preserve label metadata and compare hook counts after changing only `snapDuration`.
- **Step 2.** Keep the split first. Compare warnings and formatted rows too, including invalid options, user formatters and the configurable cell cap (`timeline-date-profile.ts:323–359`). Compare values without relying on fresh formatter identities. Retain old profile fields through this commit.
- **Steps 3–4.** Three days from Jan 5, two-day slots and one-day snaps already produce 1.5 counted versus two drawn with no hidden days. Removing `slotCnt` changes this in step 3. Move that expectation and snapshot there. Separate B3 from B4 using a complete interior week or month. In step 4 replace both contrary `it.fails.each` cases in premium `visible-range/timeline.ts:44–66` if cutting wins. Assert the last in-range event and the excluded leading event, including when only the header interval is given.
- **Steps 5–6.** Include the midnight lock change above. For MultiMonth, `hiddenDays.trim` invokes a different override from the four skips at `multimonth/components/MultiMonthView.tsx:184–199`. A subclass overriding only `trimHiddenDays` to return its input now leaves weekend month edges in place. Use `hiddenDays.skip` for parity or retain the old path for custom classes (`date-profile/DateProfileGenerator.ts:76–82`). Compare both override types.

## What I checked

Temporary Node/Vitest probes passed **14 of 14, zero failures**. These are checks of current behavior and counterexamples, including expected throws. I used the supplied environment and prototype, independent cases, the source slicer and placement adapter, and the existing protected API build.

- B1 gave two slots, 1.5 counted, Wednesday at 50 px and Tuesday at 75 px. B2 gave tops 0/120/240. The extracted v6.1.22 `TimeColsSlatsCoords.ts:58–83` gave 0/100/200 and 250 at the maximum. Both versions' hit arithmetic can run to 10:30. The v6 clamp is to row count, so equivalence ends at the visible maximum.
- For B3 and B4 **all five** one-day events were inside the active range and produced zero foreground segs. Jan 5, Feb 2, Jan 12, Mar 30 and Mar 10 respectively had 0, 8, 5, 4 and 2 slots. B5 failed the actual containment predicate. B6 gave 8.06667 slots unsnapped. B7a/c threw in generation with Jan 10–11 as the valid or visible range and weekends hidden. B7b threw at title and scroll after generation with the disjoint ranges in finding 3. The store can fail first at `CalendarStore.ts:535`.
- On 60 New York axes covering spring, fall and January, four slot sizes from 30 minutes through three hours, five windows including negative hours, 26:00 and a gap start, Wednesday hidden, all **9,255 positions** and **5,553 interior hits** agreed. **667 of 4,308** exact nominal snap starts differed at 90 px. The overnight Wednesday 00:30 end stayed false.
- I checked the relevant v7.1.5 tag formulas, earlier plans and FullGrid contracts. One correction to plan line 178 is that start plus elapsed length applies only when the projected end is at or before the start (`date-model-plan.md:295–305`, `datelib/date-value.ts:42–52`). A New York 00:30–02:30 fall-back event still occupies two wall-clock hours.

## Reviewer questions

1. Share width among shown days for fixed-day and cut slots. Preserve whole calendar subdivisions as in finding 6.
2. No. The clean sample excluded months, years, mixed units, partial ends and exact boundary hits. Compare actual sliced events as well as points.
3. The quarter and Monday examples fail. Trim only the ends of a multi-day snap. Its contiguous date range can still include a hidden interior day.
4. Keep nominal keys, label dates and `data-date` for alignment. For a newly recovered Sunday–Monday slot with Sunday hidden, a day nav link should target Monday. Test disabled state separately (`timeline/components/TimelineHeaderCell.tsx:44–46,157–168`).
5. No. See finding 7. Keep the timed end-minus-1-ms rule.
6. Split first. It isolates the automatic interval and warning behavior from changed geometry.
7. Rename with the FullGrid adapter.
8. No. See findings 2–3.
9. Keep pixels and layouts held. FullGrid's edge and hit split fits. Qualify the tier claim at plan line 510. A weekly label starting Jan 29 can cross a Feb 1 month header. Today's rows merge independently (`timeline-date-profile.ts:645–664`), while FullGrid groups within parents (`proposal/API.md:305`). Leave that conversion to the adapter.

## Adam's questions

1. **Step 4 — cut.** Keep fetches, recurrence, `datesSet`, titles and navigation unchanged. Growing requires aligned render and active ranges before valid-range clipping, changes reported and fetched dates and day/week titles, and can overlap adjacent pages. Month/year titles still use current range. Keep increments anchored to current range (`store/title.ts:18–23`, `date-profile/steps.ts:37–59,97–108`).
2. **Step 3 — keep nominal timed hits.** The short-slot dead area is pinned at premium `time-slots/timeline.ts:626–646`. Add a long-slot test too.
3. **Step 5 — use equal public endpoints at current start.** Keep internal null and test both date strings as well as Dates.
4. **Steps 0 and 5 — keep the explicit all-hidden visible-range error.** Distinguish it from a valid skeleton with no active dates.
5. **Step 1 — clip the final selection to 10:15.** Reject the unused tail. A date click reports the start only.

## Limits

No browser runs, builds, size measurements or DOM comparisons. I checked the release tags locally, without running published bundles. I exercised the hit math and containment checks without pointer dispatch. I did not run the proposed store or MultiMonth rewrites, which do not exist yet.
