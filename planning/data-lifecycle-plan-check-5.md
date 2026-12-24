1. Correctness — **does not hold**. All five examples pass, but a one-day return loses a day.
2. Mechanism — **does not hold**. Drop the limit. A range intersection cannot reproduce the release snapshot.
3. Navigation alone — **holds with a change**. The 11:00 edit is stale. It is one of several differences.
4. Never hide a correct occurrence — **does not hold**. Unedited events disappear while loading.

## Blockers

Three-day dayGrid, June 2026, UTC, progressive rendering off. Compare release `gotoDate` with
prototype `visibleRange`. Unless noted, use a daily 09:00 event in an array and a function
source. Answer each request with `[]` except the last, which stays open.

- **Back one day.** June 1–3 → 2–4 → 1–3. Release draws 1, 2, 3. The limit draws 2, 3.
  Without it the option path draws all three. Same loss with an all-day event, a timed one
  ending at midnight, and a daily 09:00 RRULE starting January 1. All three days return
  on answer. The mount-gated store also loses June 1 if the middle render never commits
  but its fetch finishes before the original props return.
- **Forward with that RRULE.** June 1–3 → 4–6 → 1–3 → 4–6. Release draws June 4.
  The limit draws nothing. Without it the option path draws 4, 5, 6. Only 4 is due now.
- **A fresh event in the same drain.** Start with just a function source. On refetch it
  calls `ok([])`, removes itself, moves to July 1–3, calls `addEvent` with the daily rule,
  then adds a function source that waits. Release and the unlimited prototype draw July
  1, 2, 3. The limit draws nothing. The new event was expanded for July while catch-up
  was pending. The filter still uses June. The event store has all three throughout the wait.
- **No settled dates yet.** Hold the initial fetch. Add a function source whose fetch moves
  to July, calls `removeAllEventSources()`, adds the daily rule, then adds a held source.
  Same loss of all three. An undefined frame discards every recurring instance.

The release expands simple rules from the start of the day containing view start minus
duration. Its RRULE plugin allows another day on either side. These extra starts survive
in the frozen store. Branch navigation already lacks them, even on a first move back to
May 31 or forward to June 4 with RRULE. The limit newly discards them on option returns.

## Edits and switching modes

- Move June 2 to June 10, 11:00–12:00. Navigate to June 10. Release draws only 11:00,
  though its live store already has June 10–12 at 09:00. The limit draws nothing. Move
  it to 09:00–10:00 instead and the limit hides a slot that is correct even after reset.
- Daily 23:00–01:00, shorten May 31 to end at 23:30. Navigate to May 30–June 1.
  Release and branch draw the May 31 and June 1 starts. The limit drops May 31.
  Navigation resets both edits immediately and shows the reset on answer. Options keep
  them in the live store and show them again on answer. There the stale-edit argument fails.
- In-range moves and resizes, including an extension into the next view, survived the
  freeze. Options keep edits after answer and immediately with progressive rendering on.
  Navigation resets them. That difference predates the limit. Removal inside or after
  moving outside left no occurrences on either side.
- **Too many.** Settle July, move to August with progressive rendering on, turn it off
  while loading, then return to July. Release draws nothing. Options draw July 1–3.
  The source was already fetching when the view started waiting.

## Smallest change and cost

Omit step 9's separate limit commit. That removes all new losses for zero added bytes,
but accepts early returns and leaves the branch's missing edge starts. A navigation flag
alone cannot fix the option cases.

For closer parity I prototyped re-expanding only the frozen store with `keepsEdits` and
the release bounds above. Track the last unfrozen range per reduction, including progressive
draws. Freeze on entry to waiting, including a mode switch. Skip filtering without a range.
If catch-up is pending and no prior source needs the new range, use that range already.
No new action. This matched the five sequences in both modes and fixed the missing and
extra draws during freezes above. The deliberate option edit differences remain.
It calls recurrence plugins again and changed snapshot identity in 13/100 navigation runs.
It is a probe, not a general plugin guarantee. Minified esbuild plus gzip -9 added 147 B
standard and 232 B with resources, versus 70 B and 116 B for the limit.

## Runs

I read section 9 at 4783d84f7. In Node I used archived v7.2.0 source, the branch, the supplied
copy18 and copy26, probes 25–29 and 7–9, and new store and view-slicer probes. Both modes
matched on failed, mixed and static returns, refetch then move and two moves in one drain.
The last drew June 3–4 off and 3–5 on. Ordinary first load, adding/removing sources while
waiting, refetching one while another waited, resource-only loading and overnight events
across both New York DST changes passed. A throwing plugin reduction preserved the prior
settled range on retry. I ran the React store protocol without a renderer or browser.

The supplied random checks reproduced 500 unchanged request, callback and event-store
logs, 27 changed shown stores, 100/100 navigation matches against the branch and the same
400 reentrant end checks. Those checks do not compare intermediate draws with release.
