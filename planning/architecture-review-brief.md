# Architecture review brief (2026-12-09)

Read-only review of FullCalendar's Preact source on the branch `t3/component-data-architecture-review`.
Don't change any source file. Write your report to the file your task names, and nothing else.

## Goal

Find the systems whose architecture is poor: hard to follow, wrongly coupled, duplicated in a way that
makes changes risky, leaky abstractions, state held in the wrong place, layers that only forward, unclear
ownership, things that will make future development hard. Propose how to improve each.

The owner cares about code hygiene, architecture and future development first. Bundle size (min+gzip of
the script-tag bundle) and runtime speed must not get much worse; ideally they improve.

## Scope

- `standard/packages/preact/src` (skip `locales/` and `themes/`, which are data)
- `premium/packages/preact-scheduler/src`

`standard/packages/react/src` and `premium/packages/react-scheduler/src` are generated copies of the
Preact sources; ignore them. `vanilla*` packages are thin wrappers.

## Constraints on proposals (the owner's)

- Readability can't get worse. No inlining, no making code less DRY, no micro-optimizing at
  readability's expense.
- No prop drilling to avoid context reads.
- Rendered DOM stays identical; render-hook call counts (e.g. eventDidMount, dayCellClassNames) never go up;
  mount/unmount behavior stays the same.
- `public-api.ts` is public and stable. `protected-api.ts` is internal between packages and may change.

## Context: read these first

- `planning/refactor-roadmap.md` and `planning/src-layout.md`: what the hooks refactor is and the
  intended layout.
- `planning/size-perf-plan.md`: what was already tried. Don't re-propose what its "Not doing (decided)"
  section and its struck-through or dropped items rule out unless you have a new argument.

What the measurements so far taught:

- Merging near-duplicate code barely moves min+gzip (gzip already dedupes it); only do it for clarity.
- Removing layers that only forward (an actions layer, an effects layer) saved size and read better.
- Long-lived objects with many private members save size as `createX()` closures (minifiers rename
  locals, never properties). Objects created per event/cell stay classes.

## Report format

Up to 12 findings, most important first. Prefer real architectural problems over local nits; skip style
nits. For each:

1. **System**, with the files (paths with line numbers for the key evidence)
2. **What's wrong**, concretely: what a developer trips on, what change becomes hard or risky
3. **Proposed change**, specific enough to act on (sketch the new shape)
4. **Effect**: readability and future development; size (direction, rough guess) and speed
5. **Effort and risk** (S/M/L), and how confident you are it's a problem (high/medium/low)

Then a short "looked at, and fine" list, so the owner knows what was covered.
