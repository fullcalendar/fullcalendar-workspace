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

**Review fixes:**
- **A transform that was removed left its result** on events given as the same objects. Whether there was one is
  now among what saved results depend on.
- **Two events with one `id` could swap** after a reorder, because the previous entries came in the order of
  internal ids. Now they come in the order they were given.
- **An `EventApi` change that the app then saves isn't drawn again.** A parsed event is compared with the one in
  the store, not with the saved parse result.
- **An event source changed in place kept its old settings** (`defaultAllDay`, its transform), and broke when a
  function became an array. It's now parsed again (see step 4).
- **`events.push(x)`, then `[...events]`, showed nothing.** Not from this step: the options compared the new
  array with the old one, which had changed too. 7.1.5 shows it. Options now keep a copy to compare with
  (`copyInput`), of all that `isInputEqual` looks inside. So do events and resources, so `tags.push(…)` or a
  changed `Date` also shows when the event is copied.
- Left until date model step 3: after a zone change, an event in an array that's parsed again is read in the new
  zone, and its unchanged neighbors stay at their moment. `readIn` fixes it. In 7.1.5 they all move.
- Left as decided: a function source that gives the same objects each time redraws those with an object inside.

## Step 4: resources and event sources

- `resource/resource-entries.ts` does for resources what `event-entries.ts` does for events. The resource
  source keeps the entries, and hands them on when another source replaces it.
- **Nested resources are flattened first,** each compared without its `children`. Where it's nested is looked up
  after matching, so a resource moved to another parent isn't parsed again.
- A resource with no `id` keeps its generated one when it's given as the same object.
- A resource with business hours no longer counts as changed each time. Its parsed hours got new ids.
- **Event sources use only the matching** (`matchEntries`), not `reconcileList`: a source has nothing to skip
  parsing for, but a fetch to avoid. `isSourceInputEqual` compares one more level than for events, so an inline
  `extraParams` is equal.
- An array source that changed is reset with its new settings, and its events are matched. Any other that changed
  is removed and added, as before.
- `RESET_RAW_EVENTS` is now `RESET_EVENT_SOURCE`, with the new parsed source.
- **Known bug, not touched:** after a `timeZone` change, a resource's `businessHours` stay at their old moments
  until it's parsed again. As in 7.1.5. It's a ticket now: `bugs/resource-business-hours-time-zone.md`.

**Verified:** all suites pass in both runtimes, Vue's and Angular's too. DOM snapshots identical. The benchmark
then showed every event redrawn when one changed, because the reset source had a new `ui` object. Fixed, with a
spec, and checked with the event, source, option and resource specs in both runtimes.

**Sizes:** `fullcalendar` 92,874 B (333 B more than step 3, mostly the copies and the source matching), scheduler
36,005 B (385 B more).

**Timings:** events as in step 3 (5.3 ms to change one of 5,000). One of 60 resources changed, in a timeline with
400 events: 1.9 ms, and 3.8 in React, against 13.6 before this step.

**Review fixes:**
- **An edit made in place, then undone by giving the original again, still showed:** the saved copy matched, but
  the saved result had the edited array. The old input must now be unedited too, for items and for options.
- **An array source given again skipped the success callbacks** (`success`, `eventSourceSuccess`). It goes
  through them again. One plain array given for another still skips them, as in 7.1.5.
- **An equal source given again was refetched from the old object.** It now reads from the one given last.
- Left: two sources with one `id`, reordered, may be fetched again.
- **One resource with `children` turned off the shortcut for the whole list:** an edit made in place showed, though
  it doesn't in a flat list, and every resource was compared field by field.
- Left: an array source with an object `constraint` redraws all its events when one changes, since each parse makes
  a new one.


## Step 5: one live object per event

- `api/live-api.ts` has the base of the three API objects (`LiveApi`) and a calendar's map of them (`LiveApis`).
  `CalendarStore` syncs each map right after each reduce, so a callback never sees an old object, and reads stay
  plain field reads. Only objects that were asked for are in it.
- `getEventApi`, `getResourceApi` and `getEventSourceApi` give the live object. `new EventImpl(…)` makes a copy
  of a moment, for `oldEvent`, drag previews and validation.
- **The memoized content needs a `revision` prop wherever `renderProps` has an event or a resource.** The specs go
  through each render hook. A wrapper that found the objects by itself made the first render 5% slower.
- An inverse background's `info.event` now has its dates, and can be changed. It had none, and ignored changes.
- A removed source's object now has its last record, which said it was already fetched. So sources that are added
  are always fetched.
- `addEvent`, `addResource` and `addEventSource` with another calendar's object make a new one.
- Header cells of resources aren't drawn again when navigating, and a renamed resource only redraws its own
  columns. Each had a new `ResourceApi` before.

**Verified:** 61 of the 80 new specs fail on the previous commit. Two existing specs changed: one read the dates of
an event given to `eventAllow` after the drop, and one expected changes to an inverse background to be ignored.
All suites pass in both runtimes (standard 2,463 and 13 skipped, scheduler 1,016 and 13; React 2,476, and 1,028
and 1), and Vue's and Angular's. DOM snapshots identical, and no hook is called more.

**Sizes:** `fullcalendar` 93,488 B (563 B more), scheduler 36,193 B (231 B more).

**Timings:** the same as before this step (median of 4 runs over all Preact scenarios: 175 ms, against 183).

**Review fixes:**
- **`moreLinkContent` wasn't drawn again when its resource changed.** It has no event, so it was missed, but in
  resource views it gets the resource. It now gets `revision` too.
- An object that's put back by a `revert` and whose record doesn't come back is forgotten. They used to stay in the
  map: those of occurrences no longer in view, for example.
- `revert` in `eventLeave` brings back the objects of all of a recurring event's occurrences. It only did for the
  dragged one.
- Left: an object of an occurrence that went out of view and came back isn't up to date, but can still change the
  event.
- **Events added in a callback lost their objects,** if there were several: the first addition's `sync` dropped the
  others, whose records were still in the queue. Added ids are now kept until the queue is empty (`settle`). That
  also covers removing and reverting in a callback.
- **`relatedEvents` were old in an `eventChange` that came from another callback.** All the objects now take their
  records before the change is dispatched, not only the changed one.
- **`changeEvents` is the one way to change events:** for the API, a drop and a resize. `revert` now puts back only
  the changed events, also after an API change. It put back the whole calendar, also in 7.1.5, so the `RESET_EVENTS`
  action is gone. `oldEvent` is now what `revert` goes back to. It had the dates from the start of the drag.
- That `revert` doesn't put a recurring event's occurrence in another view, if the dates have changed since.
- `revert` in `eventLeave` also keeps changes that were made to other occurrences during the drag.
- Left, all as in 7.1.5: `revert` right inside `eventLeave` does nothing, since the removal comes after it. A parent
  resource that's brought back doesn't get its children back. An object of a removed resource acts on a new one
  with the same id.
- Left: while a source is loading with `progressiveEventRendering: false`, `eventContent` can get an event that's
  newer than where it's drawn. In React, a discarded render can already have changed the objects, since the store is
  shared.

**Verified again, with the review fixes of date model steps 5 to 8:** 8 of the new specs fail on the version before.
All suites pass in both runtimes (standard 2,549 and 13 skipped, scheduler 1,023 and 13; React 2,562, and 1,035 and 1),
and Vue's (27) and Angular's (22). DOM snapshots identical. `fullcalendar` 93,470 B (73 B more), scheduler 35,890 B
(2 B more).

## After both plans: one of 5,000 events changed

Measured again on December 14: changing one of 5,000 events took 10.2 ms, not 4.8 as in step 3. Each update compared
every unchanged event with the store's, through a copy, though it was the store's already. That's skipped now, and
an entry is copied only when its `id` changed: 6.8 ms, against 20.7 in 7.1.5. Rebuilding all 5,000 objects with
`id`s takes 10.9 ms (20.3). Without `id`s, 29.6 ms (19.7): the parsing costs the same, and the rest is the matching
and comparing that finds nothing to keep.

