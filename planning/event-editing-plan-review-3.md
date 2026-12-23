# Event editing plan review, round 3

## Verdict

**Ready with the changes listed.** Keep the steps and the proposed scope hook. Correct the choice offered to Adam and three cases where the proposed code changes a decision or throws. Paths use the plan's shorthand.

## Round 2

1. **Partial.** All twelve R1 rows match. Refetches and grouped subjects change the choice.
2. **Settled.** The splitter handles the named IDs within B6's stated bounds.
3. **Settled for refusals and coercions.** The date guard works. One new issue concerns calling the stored allow value.
4. **Settled.** The event-only loop skips a removed selection.
5. **Settled.** The whole affected set covers both self-collisions.
6. **Partial.** Ordinary values work. The proposed `create` exception reads a getter twice.

## Blockers

1. **Correct R1 before choosing A, B or C** (plan 383–402, 958–964, 1460–1467). Have a function source return two Tuesday singles with IDs r, b, then b, r on `refetchEvents()`. Select Tuesday, refusing if b comes first. I got **[b], refused** in 7.1.5 and **[r,b], allowed** on the branch and B, with and without the scheduler. Weekly events did the same. The tag allocates fresh IDs on fetch and reuses IDs on an array reset (`v7.1.5 reducers/eventStore.ts:104–141`). The branch matches entries across fetches (`data-sources/reconcile.ts:37–57`).

   This also affects **eventAllow**. Group a Monday recurrence r with a Tuesday single b added later. Move r one day, using the same veto on the moving event. I got [r,b], allowed on the tag and [b], refused on B. Subjects iterate in instance order too (`validation/validation.ts:104,150–170`).

   Add both fixtures to step 0. Say A and B both retain refetch and group differences. Define B as current store traversal, singles by internal ID then occurrences in insertion order. C needs release order for subjects and blockers, renewed on fetch, with separate reset and navigation rules. Keep stable identity separate. Give C its own estimate and step if chosen.

2. **Preserve explicit empty resource keys** (plan 897–898, 988–995, 1220). Put a Tuesday blocker in `resourceIds: ['']` or `['', 'z']`. With both overlaps false, select Tuesday in a or drag Monday's event there. Both were refused on the tag and branch, allowed by B. Parsing retains the empty string (`premium/resource/event-resource-parse.ts:11–18`). The old merge includes every member of the empty key (`premium/resource/ResourceSplitter.ts:65–72`, `premium/resource/validation.ts:16–21`). In the comparison store only, fan out when `getDefResourceKeys(def).includes('')`, including in the fallback filter. Add both arrays to the generator. This restored all four refusals.

3. **Read external create once** (plan 693–721). A getter returning false then true changes from one read and drop only to two reads and creation. The Boolean refiner already consumed it (`interactions/drag-meta.ts:11–15,30–36`, `interaction-plugin/interactions-external/ExternalElementDragging.ts:79,141–165`). Use `create: refined.create ?? !('create' in raw)`. Test through `parseDragMeta`. Also keep `let val = propName in input ? input[propName] : null` in refinement. Removing the presence check turns `constraint: ['a']` from a throw into an unrestricted range (`options/refine.ts:21–24`, `validation/constraint.ts:17–21`). Both fixes together measured +14 B here, +30 B including the setter estimate.

4. **Make the promised allow clearing work** (plan 605, 638). After `setProp('allow', false)`, the getter says null but the next drag throws `subjectAllow is not a function`. Same for 0 and the empty string. The list holds the value (`events/event-ui.ts:84`, `api/EventImpl.ts:342`, `validation/validation.ts:150,167`). Treat falsy `allow` as omitted in the setter, list this exception to parsing parity, and validate a drag after clearing. Keep parsing unchanged.

## Implementation notes

- Step 0 can use `pointForEmptyDate`, `pointForEventOnDate`, `pointer.press`, one-step moves and `waitForSettle()`. Count only the destination hit after removing zz. Check transient actions and the revert flag in Node. Use `addEvent` for the title getter. An initial array also reads it for `inputCopy` (`data-sources/reconcile.ts:57`).
- The step boundaries and size gates work for B. Recheck sizes with identical gzip headers. The 6 B saving predates the complete B6 patch. With B6 I measured A 1,096 B and B 1,088 B using `gzip -cn`. The empty-key fix brought B to 1,097 B. The fallback must still visit missing IDs separately in first-seen order. If 2(c) wins, change the two nullish creation expectations in step 2.

## Checks

I reran the scratch harnesses with added Node probes. All 72 R1 results matched the table. I checked 12 refetch scenarios per variant, grouped drags, 20 B6 combinations, nine cache states, 372 setter pairs (272 equal), and the three proposed code corrections.

B matched the simulated release in all 400,000 cases with singles first. With late singles, 2,553 of 400,000 traces differed and no decisions did. The generator uses one expansion and order-independent vetoes. Renumbering in current store order checks the split but cannot expose refetch differences.

Step 5 changed 8,006 decisions and 3,843 more traces in 200,000 cases. No selection changed and none fell outside the two families. Final Node runs passed 33 tag, 80 branch, nine randomized and five follow-up tests, zero failures. Some tests log observations. Earlier harness import and timeout errors were resolved on rerun.

## Reviewer answers

1. All Node rows matched. The published browser bundle remains for step 0.
2. Promise current traversal only. Refetch just the first of two weekly sources and its occurrences move last. Navigation restored definition order (`store/reducers/event-store.ts:61,104–115`).
3. The split stays fixed. Overlap also gets live still events. Renaming y during x's callback yielded [x,new] (`api/live-api.ts:44–52,75–84`). Keep those lookups in the loop.
4. No. A loaded constructor parent showed its child with initial expansion off. `premium/resource-timeline/rows.ts:94` reads the inherited function. Track separately. Hierarchy linking worked and heights use indices.
5. Yes. If over budget, defer the non-UI setters together and retain step 1's expectations and docs.

## Adam's choices

1. B, with the additional differences stated above.
2. (b), preserving drop only for explicit nullish `create`.
3. Yes, including locked group members.
4. Yes, omit the resource property.
5. Keep and pin the asymmetry.
6. Name `setResources` once per refusal.
7. Leave both classes alone.

## Limits

No builds, browser, React, DOM or published bundle runs. Sizes are snippets. The scope prototype uses existing core validation.
