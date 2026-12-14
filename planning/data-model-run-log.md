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
