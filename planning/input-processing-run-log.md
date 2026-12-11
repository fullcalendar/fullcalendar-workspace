# Input processing plan: run log (2026-12-10)

The steps of `input-processing-plan.md`. Decisions and open questions first; then what each step did.
Sizes are min+gzip of `all/global.js`, against the step before.

## For your review

- **Decided (owner): `locales` follows the one rule.** The 2026-12-01 decision in
  `fullcalendar-architecture/planning/bugs/english-locale-override.md` now reads "Overruled
  (2026-12-10)", and the ticket's title no longer asks for a stable array. The docs queue's "Keep
  `locales` stable" note stays, but only for a release cut from `main` before this branch ships, since
  `main` still compares `locales` by identity.
- **Behavior change (step 1): a `views` object changed in place, without naming it as changed, is no
  longer picked up.** Before, view specs rebuilt on any option change, so mutating `views` in place and
  passing the options again (Vue's deep watcher does) happened to work. Now they rebuild when `views`,
  `duration` or the plugins' views change, compared like every option: the same object is no change.
  Vue and Angular name only `headerToolbar`, `footerToolbar`, `events`, `eventSources` and `resources`
  as deep. In-place changes to any other option were already missed.

- **Kept: an option given as `undefined` isn't refined** (step 1). The old loop never refined one on
  the first pass (it compared equal to the missing previous value), and views fall back to their own
  defaults for some: `resourceOrder: undefined` orders resources by id. Step 1 refined it at first and
  `resource-order.ts` caught it. `bugs/options-explicitly-undefined.md` (v8) is the real fix.
- **Fixed, exposed by step 1's removal fix: removing `resources`, and adding them later.** Once a
  removed option counted as a change, the resources handler got `undefined`: the source became null and
  the old resources stayed. Adding `resources` to a calendar created without them read `_raw` of a null
  source in the handler (by reading the code: not reproduced separately). The handler now skips a
  missing source (the reducer makes one from the options whenever there's none), and resetting to no
  source empties the resources. Specs: premium `resource-data/option-changes.ts`.
- **Behavior change (step 2): events added with `addEvent()`, with no source, now stay when `events`
  changes.** Changing a lone `events` array reset the whole event store, so they were dropped, but
  with any other source given they stayed (sources are removed one by one). Now an array swap resets
  only that source's events, so they always stay. Not in the changelog; say if it should be.
- **Fixed, found in step 2 (on `main` too): `refetch()` of the `events` source after `events` changed
  brought back the first array.** An array swap reparsed the events but left the source's `_raw` and
  `meta` (what an array source fetches) on the old array. `refetchEvents()` skips array sources, so
  only `EventSource.refetch()` showed it. In the changelog.
- **Fixed in step 2: an array swap reuses ids only of that source's own events.** It built the
  public-id map from all the events. Now that other sources' events stay, two sources sharing a public
  id would have collided on one def id.

## Steps

| Step | Commit | Standard | Scheduler | Review |
|---|---|---|---|---|
| 0: specs | `0497c35af` | – | – | |
| 1: one equality rule, on the user's layers; one pass function; `.parts` and the comparators gone | `f4c0cbb1e` | −34 | −13 | Neon (high; Sol out of quota): 4 bugs, all confirmed by specs and fixed in the follow-up |
| 2: change handlers run for the options that changed; `events` and `eventSources` reconciled together; an array swap resets only its source | `79cb081cf` | +115 | 0 | |
| 1, review fixes | (this commit) | +39 | +3 | |

Step 1's review found these, each now covered by a spec that failed before the fix:

- A forced option (`resetOptions(options, names)`) set in two user layers kept its previous merged
  value, so an in-place change in one layer was lost.
- A forced `views` or `duration`, changed in place, left the view specs stale: they're memoized on
  the same objects. The memo now also keys on how often either was forced. Before step 1 any forced
  option rebuilt them; forcing any option can't be the key, since Vue names `events` on every change
  and rebuilt view specs re-parse the toolbar.
- Removing an async `resources` while its fetch was in flight threw when the fetch finished (the
  resource store read the fetch id of a null source).
- Removing `resources` with `initialResources` given brought `initialResources` back on the next
  action: the reducer made a source from `initialResources || resources` whenever there was none.
  Now only the first reduce uses `initialResources`.
