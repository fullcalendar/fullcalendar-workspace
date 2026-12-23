# Data lifecycle plan review, round 3

## Verdict

**Ready with the changes listed.** Keep the queue-empty catch-up and the existing action type. Change steps 4 and 9 before building them. An empty queue alone proves neither that every source belongs nor that every recorded range is usable.

Line numbers refer to the revised plan and to files under `standard/packages/preact/src`. Premium paths start at `premium/packages/preact-scheduler/src/resource/store/reducers`.

## Round 2

1. **Settled for the rejected view.** The immediate getter, intervening navigation and unchanged B retry passed through both store entry points.
2. **Partly settled.** The obsolete answer is rejected. Its range survives, and an earlier accepted rule can still leak into July.
3. **Partly settled.** Both original orders pass. Two queued replacements can leave a discarded source installed.
4. **Settled.** The optional field preserves exhaustiveness and the response payloads.
5. **Partly settled.** Both reducer examples pass. Failed source actions and a later effect throw need separate treatment.
6. **Settled.** The plugin gives both transitions. Answer then zone gives two pairs, zone then answer one.
7. **Settled as a policy choice.** The edit survives shrink and restore. Step 8 retries after failure in both lazy modes.
8. **Settled on the release baseline.** A few test gates need moving below.

## Blockers

### 1. A discarded answer still counts as coverage

Start at two days. Inside a refetch call `setOption('dayCount', 5)`, answer, then set it back to 2. FIFO runs setter, reply, setter, marked idle. Plan 1109–1111 clears the id but keeps the two-day range. Lines 1059–1068 skip the replacement. Both lazy modes, success or failure, left `isFetching: true`, an empty id and no request outstanding. The old events stayed.

**Change step 9.** Clear `fetchRange` too. Keep loading until replacement or removal. Pin all four cases. The extra request then ended loading in all four.

### 2. A settled rule can still be projected onto unfetched dates

Let June 1–3 succeed with a daily rule titled June. Set `visibleRange` to July 1–3, hold July, then fail it. Plan 1079–1083 expands **every** def (`events/recurring-event.ts:100–105`). Failure leaves those instances intact (`store/reducers/event-store.ts:79–80`). The actual view slicer returned three June events in July after failure in both modes, immediately with progressive rendering. The event-store handler reported six.

**Change step 9.** Keep the range of the last accepted success with the per-range source's entries, separate from the latest request. Limit new occurrences from those entries to the intersection with that coverage. Apply the same limit when a simultaneous zone change expands first (`store/CalendarStore.ts:738–751`). Keep edits, independent rules and API additions. Test disjoint and overlapping moves, failure, and a shrink then widening within successful coverage. The random check compares array and independent rules only.

### 3. Two replacements can leave a discarded function live

During A's refetch set `events` to B, then to `[]`, then answer. Have B set five days on its first call and answer with a daily rule. Both handlers diff against A (`event-sources/option-change-handlers.ts:28–36,85–94`). The queue removes A, adds B, removes A again and adds the array. The branch already calls B once. **Marked idle calls B again** through June 8 and shows five B events with `getOption('events')` empty. B stays installed.

**Change step 9.** Coalesce overlapping reconciliations of `events` and `eventSources`. If another change arrives before the previous handler's queued work runs, supersede its pending remove/reset/add batch and diff the latest pair against installed sources. Preserve explicit API operations. Assert no B remains or gets asked by catch-up, including on a later move.

### 4. Dropping a source action can strand a request or lose a source

- Replace an array with a function B that throws once. The setter and removal succeed, then `ADD_EVENT_SOURCES` throws (`store/reducers/event-sources.ts:41–45,158–162,228–271`). Both reset and render-time update kept option B with **zero sources**. Identical props, refetch and next never called B again.
- Throw once in `eventDataTransform` on refetch. The reply is consumed, but the completed source is discarded with the reduction (`events/event-entries.ts:26–29`, plan 686–696). Loading stays on. Likewise, a throwing `next()` that first resolves a held earlier request loses that reply to queue truncation.

**Change step 4.** Keep rollback for a failed navigation. For an add or catch-up, isolate a throwing fetch per source, retain it as failed and retryable, finish the others and rethrow after draining. Settle a failed latest reply as an error. Preserve replies queued during a failed reduction for ids already pending in the surviving state. Drop replies for uninstalled ids. Test explicit retry without an automatic retry loop.

### 5. A rejected zone still changes event times

Start in UTC with a given June 3 09:00 event. Set `eventTimeZone` to New York with a plugin handler that throws once. Add another 09:00 event, then retry the setter. I got 09:00Z and 13:00Z even after retry. The zone write precedes the handler, and retry skips rereading (`events/event-parse.ts:158–168`, `events/event-time-zone.ts:17–20`).

**Change step 4.** Save and restore `calendarApi._eventTimeZone` around each reduction. Both events then read 09:00Z before retry and 13:00Z after.

### 6. Phase 2 needs one earlier guard

Queue an option that empties the view, then a pending range resource reply. Before marked idle, premium `resource-source.ts:56–65` accepts it and `resource-store.ts:20–23` installs it. Voiding the source later leaves the rows. I reproduced that acceptance with a null profile range.

**Change the hand-off at 1221–1230.** Phase 2 must void range-dependent requests as soon as the range becomes null, before either reply reducer can accept one. Include explicit refetch and source creation. Preserve independent sources. Test a same-drain reply as well as both sides of resumption.

## Implementation notes and limits

- During refetch I queued a bad view change, then threw from `loading`. The later error masked the first and skipped notification. Collect effect errors too, then settle, deliver and throw the first (plan 701–713). Keep React's commit gate.
- Step 4's bad `views` setter test flips at 11. The failed option retry needs 8 **and** 9. Step 9's zero-miss gate for delayed independent replies waits for 10. Update the step 6 references in `planning/time-axis-plan.md:797–810,1095` to 7 and 9.
- Document that `eventsSet` and `getEvents()` include retained offscreen instances until navigation. Slicing clips them (`event-segs/event-ranges.ts:76–88`). Removal cleared the series. A successful refetch replaces edits.
- Step 8 can retry on same-date navigation. A new synchronous failure before an already pending catch-up got one extra attempt. Neither failure triggered a loop. Keep the documented zone-block request separate from automatic catch-up.

## Checks

I ran the 24 supplied cases with and without step 8 and five supplemental cases without it. I replayed 400 reentrant sequences each on the branch and the prototypes without and with step 8. The supplied occurrence check failed 107, 0 and 0 times respectively. I also ran focused store, slicer, handler and premium reducer probes. Scratch changes for blockers 1, 2 and 5 passed four return trips, two disjoint moves and one zone retry. A TypeScript fixture over all 28 cases passed unchanged and with the marker. A new discriminant gave TS2322.

## Reviewer answers

1. Breaks on two to five to two with the reply in between.
2. Breaks on settled June data and on two source setters. Marked idle reaches plugin reducers. One notification for the parent drain suffices. Render reads the returned data directly (`calendar/Calendar.tsx:66–78`).
3. Source membership, pending replies and the remembered zone can diverge.
4. Retry is sound. Failure alone never sets the flag. Twenty unrelated setters caused no retry.
5. Add the premium guard in blocker 6. Phase 4 owns the signal, phase 2 the null handling.

## For Adam

1. Keep view joining in v7 for copied themes.
2. Accept and document that setters replace copied theme props.
3. Handle calendar-zone refetch for range-dependent resources separately.
4. Approve step 8 for navigation and options, including same-date navigation.

## Unchecked

No builds, Vitest, browsers, React mounts, committed callback counts, DOM comparisons or release sizing. The empty view was simulated at reducer level.
