# The decision documents

Supporting research for the plans in the folder above. Each explains a set of questions with examples from
7.1.5, the options, and what the owner decided and why (December 12 and 13, 2026).

| Document | Its plan |
|---|---|
| [1. Data model and change detection](1-data-model.html) | [data-model-plan.md](../data-model-plan.md) |
| [2. Event dates and time zones](2-event-dates-and-time-zones.html) | [date-model-plan.md](../date-model-plan.md) |
| [3. Recurrence](3-recurrence.html) | [rrule-ical-time-zones.md](../rrule-ical-time-zones.md) |
| [4. Daylight saving](4-daylight-saving.html) | [date-model-plan.md](../date-model-plan.md) |

**Follow the plans, not these.** The decisions of documents 1 to 4 were carried over once, on December 13,
and those four aren't kept up to date with later changes to the plans.

Document 5 is different: it is still open. It lists every question the four phase plans leave to the owner
(December 27, 2026, against 7.2.0), and each answer is recorded there and in its plan.

| Document | Its plans |
|---|---|
| [5. Phases 1 to 4: what to decide](5-phases-1-to-4.html) | [event-placement-plan.md](../event-placement-plan.md), [time-axis-plan.md](../time-axis-plan.md), [event-editing-plan.md](../event-editing-plan.md), [data-lifecycle-plan.md](../data-lifecycle-plan.md) |

The HTML is generated from the Markdown in `src/`: `npm install` there once, then `npm run build`.
