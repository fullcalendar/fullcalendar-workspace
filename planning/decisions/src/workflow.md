## How decisions get recorded

**Done: everything was ported on December 13, 2026.** The plan files are now the ones to follow, and these documents are a record of why:

- `planning/date-model-plan.md` and `planning/rrule-ical-time-zones.md`: documents 2, 3 and 4
- `planning/data-model-plan.md`: document 1
- three tickets for v8, in fullcalendar-architecture's `planning/features/`: `require-event-time-zone.md`, `stricter-rrule-input.md` and `replace-rrule-js.md`
- the docs changes, in fullcalendar-evals' `queues/docs-changes.md`

The steps below are how it worked until then.

**Decide everything in these four documents first. The plan files come last.**

1. **Decide here.** Go through the open decisions in all four documents. Tell the LLM your answer, or ask it questions, and it updates these documents.
2. **Repeat until nothing is open** in any of the four. An answer can be "not now", as long as it's written down.
3. **Then port, once.** Only at that point, ask an LLM to carry all the decisions into the plan files.

Don't edit anything in `planning/` before step 3, not even for a decision that looks final. An answer in one document can change another, and a half-updated plan is hard to trust. Until then, if the plan and these documents disagree, these documents are right.

[[progress]]

### Suggested reading order

1. [Data model and change detection](1-data-model.html), because the time-zone question builds on it.
2. [Event dates and time zones](2-event-dates-and-time-zones.html). It has the biggest decision.
3. [Daylight saving](4-daylight-saving.html). It's short, with two small decisions.
4. [Recurrence](3-recurrence.html). It can wait, and it uses ideas from the other three.

### What to tell the LLM when all four are done

```text
All decisions in planning/decisions/*.html are final. Check that none are still open.
Then port them:

- Documents 2, 3 and 4 go into planning/date-model-plan.md. Rewrite the sections
  that a decision changes, and empty its "Open decisions" section.
- Update planning/rrule-ical-time-zones.md to match document 3.
- Document 1 is separate work. Write it up as planning/data-model-plan.md.
  Include its "Changelog and docs" section, and add the docs changes to
  fullcalendar-evals/queues/docs-changes.md. Do the same for document 2's.
- Create the ticket that document 2 drafts under "Later: require a zone", in
  fullcalendar-architecture's planning/features/. It's separate from this plan.
  Keep its two leading ideas at the top: warning only when timeZone changes, and
  the eventTimeZone option.
- Create the two tickets that document 3 drafts, in the same folder: one under
  "Later: be stricter about rules", and one under "Which library?".

Show me what changed before you build anything.
```

### For the LLM editing these documents

- The HTML files are generated. Edit the Markdown in `planning/decisions/src`, then run `npm install` once and `npm run build` there.
- To record a decision, change its `::: open id | title | my pick` line to `::: decided id | title | the answer`. Keep the options below it, and add the reason if the owner gave one. The lists and counts update themselves.
- If an answer makes another decision pointless, mark that one decided as "Not needed", with the reason.
- Update the rest of the text, in all four documents, where an answer changes it.
- Don't touch the plan files until the owner says all four are done.
