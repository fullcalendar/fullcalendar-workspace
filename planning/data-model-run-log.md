# Data model: run log

What was built for `data-model-plan.md`, step by step. Sizes are the script-tag bundles, minified and
gzipped (`scripts/bin/perf/sizes.mjs`).

Step 1 was skipped: step 5 fixes the same bugs, in the same release.

## Step 2: occurrences named by event and start

- `expandRecurring` names each occurrence `defId:start`: the exact moment for a timed event, the day for an
  all-day one. A name that's taken gets `:1`, `:2` and so on.
- The old instance object stays when the new one is equal, so an occurrence still in view after a navigation
  keeps its element and isn't rendered again.
- A single event no longer takes over an occurrence's internal id when it replaces a recurring event with the
  same public `id`. It gets a new one.
- `expandRecurring` still returns a new store, so `eventsSet` is called after each navigation, as before.
- Size: `fullcalendar` 92,152 B (47 B more).
- **Verified:** all suites pass in both runtimes, and the DOM snapshots are identical.

**Review fixes:**
- Naming slowed down when a rule gives thousands of occurrences on one day (each repeat tried every number
  again). It now counts the repeats of each name.
- More specs: navigating during a drag, a late `revert()`, a partial overlap, a fetched source, and a zone
  change.
- Left for date model step 4: in a fold, an hourly rrule's second occurrence can take over the first's name when
  the first is excluded later, because both resolve to the first's moment.

## Step 3: only changed events are parsed

- `data-sources/reconcile.ts` has `reconcileList` and `Entry`. `events/event-entries.ts` uses it for a source's
  events. Each `EventSource` keeps its `entries`, and what they were parsed with (`parseInputs`).
- The event reducer builds a source's events from its entries. The maps from public `id` to internal ids are gone.
- **An entry's public `id` comes from the store,** so one set with `setProp('id', …)` after saving still matches.
- **Fetched events always count as maybe edited.** The plan didn't say. An app may keep its objects, edit them,
  then call `refetchEvents()`, which shows the edits in 7.1.5. JSON feeds give new objects, so they lose nothing.
  A function source that gives the same objects each time parses those with nested values again.
- Sources in object form (`{ events: […] }`) are compared again too when their option is named.
- The zone rewrites the entries along with the store until date model step 3 (`rezoneSourceEvents`).
- **An event without an `id` keeps its element** when it's given as the same object, so `eventDidMount` isn't called
  again. Three of Angular's specs counted on the second call.

**Verified:** all suites pass in both runtimes, Vue's 27 and Angular's 22 too. DOM snapshots identical. The
69 cases of unsaved edits and kept `EventApi` objects behave as in 7.1.5.

**Sizes:** `fullcalendar` 92,541 B (400 B more), scheduler 35,620 B (the same).

**Timings,** median ms in Chromium:

| | 7.1.5 | Before date model step 1 | Now |
|---|---|---|---|
| First load, 5,000 events off-screen | 21.7 | 95.6 | 19.5 |
| Change one title, 5,000 off-screen | 19.0 | 80.2 | 4.8 |
| The same, every object rebuilt | 18.6 | 100.4 | 7.4 |
| The same, every object rebuilt, no `id` | 17.9 | 75.4 | 21.8 |
| Change one title, 500 on-screen | 11.6 | 17.1 | 6.0 |

The other scenarios take as long as before (179 ms over all Preact ones, against 181).
