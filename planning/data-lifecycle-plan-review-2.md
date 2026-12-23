# Data lifecycle plan review, round 2

## Verdict

**Not ready.** The ordinary cases work. A failed update can still lose a source change, and the follow-up can run on the wrong side of a reply, removal or refetch. The new action also breaks exhaustive plugin reducers.

“Plan” means `planning/data-lifecycle-plan.md`. Source paths are relative to `standard/packages/preact/src` unless qualified.

## Round 1 rulings

1. **Settled.** Leaving navigation and the shown-store rule alone fixes the original regression.
2. **Settled for zone reads and dispatch order.** I got root, view, root. Move loading only past the zone block, for the reason below.
3. **Settled for range-independent sources.** Current-range expansion works. Per-range replies need the additional check below.
4. **Settled for detection and order.** The comparison handles null and compares endpoints by value (`util/object.ts:127–149`). Specify pending request invalidation at the hand-off.
5. **Settled for both original breaks.** Keep ignored init returns, self-removal and the response payloads. The new discriminant is a separate break.
6. **Open.** Widening B7 was right. Declining validation on the grounds that nothing was installed was wrong.
7. **Open.** The alternative fixes both original examples. FIFO alone does not settle all replacements and refetches.
8. **Partly settled.** Rejected navigation and an overlapping array edit work. An edit can still be lost without navigation.
9. **Fix settled, narrowing rejected.** B9 also affects 7.1.5 when there is a button to merge.
10. **Settled for calendars.** All 33 hook values matched with plugins. With none, dragging is undefined instead of null and the undefined `premiumReleaseDate` key is absent. No calendar impact.
11. **Partly settled.** Split the passing controls from assertions that only pass after a fix.

## Findings, most serious first

### 1. A failed update consumes the change it should retry

Start in `custom` defined only in props, with event A. Replace props with `views: {}` and events B, catch the view error, then restore just the valid map while keeping B. In both `resetOptions` and mount-gated `update(props, true)`, the prototype gave **B from getOption and A from getEvents** after the valid retry. A setter alone also disproves plan lines 937–939. Immediately after the throw, the getter returns the rejected map or undefined. An unrelated successful setter masks that failure.

`options/refiner.ts:145–181` advances the raw pass and changed names before `store/CalendarStore.ts:415,777–781` throws. The getter reads that pass (`api/CalendarApiImpl.ts:70–72`). The retry diffs against B and skips the handler at `store/CalendarStore.ts:756–769`. Invalid props themselves persist at lines 241–244 and 275–288, so an intervening API call can throw again.

Validate the candidate spec before publishing the option pass, or restore the last successful inputs and comparison baseline on failure. Preserve new raw reads during a successful reduction. Test the immediate getter, retry with B unchanged and another dispatch before retry. No full transactional store is needed for this case.

### 2. A per-range answer can be latest and already obsolete

Settle June 1–4 with an empty function source. On explicit refetch, have it set July 1–4 as `visibleRange`, then synchronously answer June with a daily rule titled June. Hold July. I saw `SET_OPTION → RECEIVE_EVENTS → DATES_MOVED`. **Both stores showed June's rule on July 1–3** while waiting and after July failed. Loading was true, false, true, then false. The branch kept only June instances.

The id still matches at `store/reducers/event-sources.ts:93–108` and `store/reducers/event-store.ts:31–34`. Plan lines 622–624 assume a replacement fetch already ran. It hasn't. Reject an uncovered per-range result before installing its entries and defs, or supersede its id when the option moves. Keep loading balanced until replacement or removal. Changing the expansion argument alone leaves the rule for the follow-up to expand. Accept a covering reply after a shrink and an independent reply after any move. Test the gap, including failure, before calling step 6 independent.

### 3. The follow-up can fetch a discarded source or double a retained one

- During a refetch of a two-day view, queue `setOption('dayCount', 5)`, then `setOption('events', newFn)`, then answer. The prototype requested old through June 5, old through June 8, new through June 8, with three loading pairs. The branch skipped the middle call and emitted two pairs. A plugin reducer setting events on the day-count action gives the same extra old call. The second setter runs before the follow-up, but its remove/add run after it.
- Reset day count and replace one function while retaining another. Have the new function call `refetchEvents()` once before answering. The prototype called new, kept, kept, new. The branch called new, kept, new. Both emitted one loading pair. A reducer dispatching the refetch on removal gives the same result.

See `store/CalendarStore.ts:310–333,452–461`, `event-sources/option-change-handlers.ts:85–94`, plan lines 787–794. Keep a pending date change in the drain and coalesce it behind queued source changes and explicit fetches, before effects and publication. Pin the order against synchronous answers too. Scope the guarantee to automatic date work. A reset also changing zone already calls the old function in the untouched zone block at lines 734–756.

### 4. A new public action breaks exhaustive reducers

I type-checked a `PluginInput` reducer with a switch over the 28 current cases and `const unexpected: never = action` in default. Adding the proposed case gives `TS2322: Type '{ type: "DATES_MOVED"; }' is not assignable to type 'never'.` An already compiled throwing default would run. See `plugins/plugin-types.ts:37,145–149`, `store/actions.ts:10–68`, plan line 1154. Keep the signal internal or use an optional marker on the existing idle action, which passed the fixture. Account for idle actions being omitted from notifications at `store/CalendarStore.ts:344–346`. Test the fixture alongside the payload check.

### 5. Clearing the drain flag leaves work behind

A reducer that calls `next()` then throws on setting `selectable` surfaces the original error. The next unrelated setter also navigates to July. Conversely, if a successful setter queues a bad view change, its state is installed but subscribers get no notification. The failed action was shifted, remaining actions and unflushed effects persist, and settlement and delivery are skipped (`store/CalendarStore.ts:329–365`). Render-time update drains again even on the branch, with delivery suppressed and effects held (`calendar/Calendar.tsx:66–78`).

Keep the `finally` block. Specify what survives. Discard work enqueued by the failed reduction, preserve earlier successful work including pending replies, and settle and deliver completed actions once subject to the existing render gate. Test both sequences and rethrow the original error. Avoid promising rollback of arbitrary plugin side effects.

### 6. A handler can change the loading result without a zone change

Use a plugin with a closure flag initially true, a reducer returning `{ job: ctx.options.selectable }`, a loading predicate `s => flag && s.job`, and a selectable handler assigning the new value to the flag. Set selectable true then false. The branch emitted both transitions. The prototype emitted only true. Predicates are plugin code (`store/derived-data.ts:58–65`). Capture immediately after zone work and before handlers at `store/CalendarStore.ts:752–756`. Also pin a source that answers synchronously then resets the zone within a refetch. I got true, false, false before and true, false after. Combining those overlapping loads is correct.

### 7. Specify the limits of keeping edits and reusing requests

Move June 7 from 09:00 to 11:00 in a daily array, shrink five days to two, then restore five. The branch kept 11:00. The prototype restored 09:00 (`events/recurring-event.ts:94–105`). Plan line 1155 mentions pruning but omits losing the edit. Preserve edited exceptions until navigation or get approval for that loss. Separately, widening a function source kept 11:00 only until its answer replaced the edit. Document that existing refetch rule (`store/reducers/event-store.ts:84–106`).

After two days succeed, five fail, then four are requested by option, neither lazy setting fetches four. Only the two-day data remains. Errors retain the attempted range (`store/reducers/event-sources.ts:93–108`, plan lines 735–739, 815–818). Distinguish a failed attempt from usable coverage for the next date move. Test a retry on that move, with no automatic loop or change to unrelated actions.

### 8. Correct the release baseline and step gates

- In 7.1.5, plugin buttons alone, user buttons alone and both threw `Cannot use 'in' operator to search for 'today' in undefined`. Only the case with neither map succeeded. See published `fullcalendar/package/all/global.js:2951,6656,9802,9814`. The branch matched all four. Keep the guards and list B9 as a release fix.
- At plan lines 1072–1074, the kept source fetching is a failing assertion until step 9. The replacement-only count passes now. At lines 1084–1092, setter persistence and the toolbar's current custom and unit arguments are passing controls. API parity for the missing unit fails until step 2. Split these tests and flip each at its own step. At lines 1122–1125 allow DOM changes for B1, B4, controller buttons and approved option replacements too.

## Checks and reviewer answers

I reused the supplied branch and prototype Node bundles and local release globals. I ran 18 synchronous date cases, 10 pending, failure and edit cases, 10 paired queue scenarios, 8 late-answer combinations, 7 paired error/option cases plus both retry paths, 4 button combinations per version, 2,000 nonempty hook comparisons with zero differences, 3 isolated TypeScript checks and five simulated adaptive cycles per implementation. I also replayed the original reset, zone, rejected navigation, resource race and delayed change-view cases.

1. **Use exact dates with lazy fetching off.** Skip an identical request already made for the move. With lazy fetching on, reuse successful or pending coverage. In both modes the prototype fetched once per source for disjoint visible dates and extensions by day count, first day, hidden days, valid range and view duration. Each synchronous case gave one loading pair and one simulated event-store callback. Overlapping array edits stayed. Equal dates did nothing. Shrinking fetched only resources with range fetching enabled.
2. **Yes, see findings 2–3.** The original nested refetch still ended June 5 and 8 once each. For June month to August timeGrid, events alone fetched August with lazy on, June then August off. With lazy fetching off I saw two loading pairs synchronously and one with overlapping answers. The two dispatches can change the store twice (`api/CalendarApiImpl.ts:108–117`). Do not promise one committed callback.
3. **Yes, see finding 6.** Built-in handlers alone gave no such counterexample.
4. **Null is necessary for a deferred range fetch.** Also invalidate a pending pre-zone id and clear its fetching flag when skipping its replacement. Otherwise the old answer can still land while empty. Test that reply on both sides of resumption. Keep independent sources distinct. The revised `planning/time-axis-plan.md:797–810,1061–1065` agrees on order but still names the old step 6. Point it to steps 8–9 and include this pending case.
5. **The rule is coherent with two clarifications.** Unit keys are fallbacks. Root A, month U, dayGrid D and dayGridMonth M gave A D M. View duration beats even a later calendar duration (`views/view-spec.ts:48–51,65–79`). Clearing a root duration restored the creation duration, plugins changed the getter alone and both resets kept a setter. Say that replacing the views map can also remove a copied theme's view contribution. Adam can decide the exception as posed.
6. **Keep the scope.** Add the behavior notes and tests above. In the eight late-answer checks a superseded id never changed either store. Progressive rendering showed the independent result immediately. Otherwise it appeared on settlement, including failure of the other source.

## For Adam

1. **Yes.** Keep joining in v7 for copied themes that need both levels.
2. **Accept and document.** A direct setter replaces copied theme props. Migrating future copies cannot fix existing ones.
3. **Separate ticket.** Refetch range-dependent resources on calendar-zone changes only.

## Limits

No builds, Vitest, browser, React mounts, DOM comparisons or release sizing. I exercised render-time store calls and simulated the event-store prop handler on identity changes. Actual committed callback and render-hook counts remain unverified. Null comparison passed all four checks. The future empty-view implementation was unavailable.
