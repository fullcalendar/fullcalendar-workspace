# Event editing plan review, round 2

## Verdict

**Not ready.** The revised loop matches the branch in the two round 1 examples. One of them still reverses a 7.1.5 decision. Step 4a also leaves a reproducible crash, and step 1 turns some refused setters into mutations or exceptions.

Plan lines refer to `planning/event-editing-plan.md`. Source paths follow its shorthand. `I/` means `interaction-plugin/interactions/`.

## Round 1

1. **Partial.** Both orders are restored against the branch. The release comparison is still missing.
2. **Settled for parsing.** The ordinary editability defaults and both class aliases survive. See the new setter cases below.
3. **Settled for the edited event.** The premium patch leaves other plugin fields alone. Nested constraint events still need parsing.
4. **Settled.** Dropping the rewrite removes the release, resize and transformer problems.
5. **Settled.** All six comparisons use the calendar API. The twelve traces matched the intended controls.
6. **Partial.** B3's delta table and permissions work. B2 still needs separate release and branch expectations.
7. **Settled for moving events.** Omitting span metadata works there. The same change misses selections.

## Disputes

- **Keep the premium patch.** The plan acknowledges the cost and the two other prototype methods (852–855). The 89 B hook buys no required behavior. Keep #5166 and both refused ID setters in the tests.
- **Skip the general timing suite.** The six comparisons, synchronous scope loop and API permissions leave the handler boundaries intact. A new veto can *choose* the existing revert animation (`I/EventDragging.ts:193–198,223`, `interaction-plugin/dnd/ElementMirror.ts:73–90`). Pin the revert flag and hidden origin through release for that case. No paint or elapsed-time assertion is needed.

## Findings

1. **The release allows the plan's refused drag** (3, 713, 956, 992–994). In one array put Tuesday recurrence r in a before Tuesday background recurrence b in none. Drag Monday Jan 5, 2026 in a onto Tuesday. Refuse only if b is first. I got **[r,b], allowed** with the tag's expansion, split, merge and validation, **[b], refused** on the branch and prototype. In `v7.1.5`, `structs/recurring-event.ts:65–84` calls `structs/event-instance.ts:230–236` for numeric IDs. They sort back into expansion order after the merge. The branch's stable occurrence IDs preserve insertion order (`events/recurring-event.ts:159`, `events/event-store.ts:80–84`). This predates step 4. Keep stable IDs. Add a release fixture for drag and selection, and preserve release traversal separately from identity or get an explicit exception before pinning b first. A comparison fed the same IDs on both sides cannot catch it.

2. **B6 still throws after 4a** (258–274, 728–735, 971–973). Load `constructor` or `toString`, give it an event, then select even outside that resource. With only the store map fixed I got “Cannot read properties of undefined (reading 'defs')”. Missing drag, resize and selection entries were functions. The builder cache also returns inherited functions, losing the resource UI (`premium/resource/ResourceSplitter.ts:25,39–52,80,119–135`). Use null-prototype maps for spans and interactions too, and check own entries on every builder reuse. This passed load, remove and re-add with a refusing resource constraint. Test both loaded and missing IDs before 4b. Keep this small splitter fix in the fallback and size it separately. A loaded `__proto__` is a separate promise. `premium/resource/resource-entries.ts:109–116` produces no own key for it. Limit that case to splitting an event with a missing resource here, or include resource storage and hierarchy explicitly.

3. **Restore the date guard first** (439–460). `setProp('constructor','x')` and `setProp('toString','x')` now fire one change each. `setProp('__proto__','x')` throws. All three used to warn and return (`api/EventImpl.ts:72–88`). All three tables inherit these names. Keeping the existing first refusal fixed all three.

   **Complete the change list** (468–488, 1025–1026). `setProp` takes `any` (`api/EventApi.ts:31`). I got `'false'` → `true` for editable and `0` → `'0'` for color. List Boolean coercion for all three edit flags, String coercion for display and both colors, and invalid class values becoming empty. Today's array already warns, with an undefined option name (`api/EventImpl.ts:89`, `render-hook/render-hook-types.ts:22–28,42–46`). Test the new warning key. For object constraints, two inputs ran two adders on nested defs, leaving room B intact on the target (`validation/constraint.ts:17–21`, `events/event-parse.ts:116,243–245`). Narrow 1095–1098 to the target and keep that test.

4. **Step 5 also validates missing selections** (640–642, 749–757, 978–982). Start selecting in zz, remove zz and move into a in a one-day resource time grid. The join retains zz (`premium/resource-day-table/model.ts:209–214`, `premium/resource/interactions/date-selecting.ts:3–9`). With that input I got no call before and one `selectAllow` with `resource: null` after. The selection itself restores the ID (`validation/validation.ts:224–229`, `premium/resource/date-span.ts:8–11`). Run the leftover-key loop only for interactions to keep B4 event-only. If extending B4, explicitly cover this new veto and remove the ID from the callback span too.

5. **The whole affected set fixes another self-collision** (770–773, 978–982). Press an event in a, call `event.setResources(['b'])` in drag start, then drag to b at the same time with overlap disabled. The press snapshot still says a (`I/EventDragging.ts:90–93,153–164`). The current store says b. I got refused before and allowed after, with one event and both resources loaded. Keep the fix. Allow differences where an affected instance is in the scope's current comparison store but absent from its old affected subset (`validation/validation.ts:97–98`). Generate current and press memberships separately.

6. **Bound B2 to refinement and read each value once** (162, 501–504, 925–929). A title getter returning A then B stores A today and B with the proposed double read (`options/refine.ts:21–24`). Cache the value. For `parentId: undefined`, the branch already restores the enclosing parent or empty string (`premium/resource/resource-entries.ts:49–55`). Use ordinary branch specs even though `v7.1.5`'s `premium/resource/structs/resource.ts:59` differs. Compare refined results. Raw source copies still distinguish omitted keys (`data-sources/source.ts:26–27,64–68`), and a given timed event retains even `overlap: null` in `zonelessInput` until B2 (`events/event-parse.ts:121–123`).

   Name the consequential opt-in before Adam decides. External `create: null` or `undefined` switches from false to true, changing validation and adding an event and `eventReceive` after `drop` (`interactions/drag-meta.ts:30–38`, `interaction-plugin/interactions-external/ExternalElementDragging.ts:76–80,141–165`). Pin both traces and explicit false. Note that plugin refiners also stop receiving nullish values.

## Checks

Temporary Node Vitest runs finished **16 passed, 0 failed**. Some tests logged observations or asserted existing bugs. I used the plan's setter for 25 names × 9 values, plus arrays, nested constraints and the real premium setter. I checked eight ID/load combinations, nine cache transitions, 12 order comparisons including numeric boundaries, leading zeros, empty scope, veto and a resource added during validation, and the two step 5 counterexamples. I reran the author's 12 gestures and 20,000 B3 groups. Zero differences with bases or against unlocked controls. I separately checked clearing a nonempty `zonelessInput` with origin `given` (`events/event-store.ts:20–30` omits origin).

## Reviewer answers

1. Keep the hook. Building scopes as reached introduced no extra app calls in my comparisons. Keep the initial data snapshot for splitting and the per-scope live reads at `validation/validation.ts:80,148–168,188`. Preserve last-plugin precedence.
2. Yes, with finding 6. I found no built-in refiner requiring null.
3. Use omission defaults for UI. Both nullish inputs clear constraint and allow to empty lists (getters null), display to null (auto), overlap to null, classes and colors to empty strings, and edit flags to undefined. Spell out undefined for all three B1 aliases. Until B2, ID, group, title and URL stringify both inputs, interactive and resourceEditable store false. B2 makes those strings empty and both flags undefined. Refused fields stay refused. Scope the docs accordingly.
4. Yes for events. One scope per missing ID in first-seen order after loaded keys, subject to earlier refusals.
5. Keep 100/30/0/80/60 B as discussion limits for 1/2/3/5/6. Measure the optional 55 B warning separately (914, 1060–1061). Compare 4a+4b against the same B6 fix alone, combined gzip with no standard growth. The fallback must retain B6 and supply unloaded keys to the splitter before it drops them.
6. Add the cases above and a shallow freeze check after `setExtendedProp` and revert (`events/event-mutation.ts:106–108`, plan 959–962).
7. Twelve deterministic gestures suffice. Assert the traces, including the return from the receiver to the origin, which ends in a local drop despite line 799.

## Adam's decisions

1. Prefer all six tables if changing external creation is intentional. Otherwise exempt `create`.
2. Yes to unlocked API moves for the group.
3. Yes to absent resource for missing event scopes.
4. Keep and pin the no-resource asymmetry.
5. Keep the patch.
6. Name `setResources` for both IDs, once per refused call.
7. Leave the drag and resize classes alone.

## Limits

No builds, browser, React, DOM or gzip checks. The tag probe used extracted functions, a fixed Tuesday expansion input and local dependencies. An initial harness run omitted the all-day duration and logged no blockers. Supplying the default gave the trace above. I used the author's scope prototype with existing core validation, not a replacement hook or the full 1.6 million cases.
