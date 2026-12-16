
## Code Style

Always use curly braces for `if` statements and loops, with the body on a separate line.

## Relevant Files

Unless otherwise noted, work in these directories:

- standard/packages/preact
- standard/packages/vanilla
- standard/packages/vanilla-tests
- premium/packages/preact-scheduler
- premium/packages/vanilla-scheduler
- premium/packages/vanilla-scheduler-tests

Much of the other code is superfluous or mechanically derived from the above directories.

`standard/packages/vanilla-w-react` and `premium/packages/vanilla-scheduler-w-react` are hand-kept mirrors of the vanilla packages that render with React. Make the same change there whenever you edit `vanilla` or `vanilla-scheduler`.

## Verifying Fixes By Running Tests

Run the automated tests yourself to verify changes. They are Vitest tests in `standard/packages/vanilla-tests` and `premium/packages/vanilla-scheduler-tests`. Most run in headless Chromium (Vitest browser mode, with real mouse and touch input through Playwright). `*.unit.ts` files run in Node.

**Run targeted tests by default.** Run the full suite of a package only when the developer explicitly asks.

```sh
cd premium/packages/vanilla-scheduler-tests
pnpm exec vitest run src/resource-data/filter-resources-with-events.ts
pnpm exec vitest run src/event-drag -t "resource"
```

- **Filter:** pass test files or folders, and/or `-t <pattern>` to match test names (all enclosing `describe` titles plus the `it` title). `--project <name>` limits the run to one project: `unit`, `browser` (scrollbars shown), or `browser-no-scrollbars` (the `src/sizing` tests again, with scrollbars hidden).
- **Build first:** the tests import the built packages (`fullcalendar`, `fullcalendar-scheduler`, ...), not their source. The developer usually has `pnpm dev` running, which rebuilds them within seconds of a source edit. Before running, confirm the build is current, e.g. grep the package's `dist/` for an identifier you just added. If it isn't updating, ask the developer to start `pnpm dev`. Test edits need no build.
- **React:** `FORCE_REACT=1` runs the suites against the React-rendering builds (`fullcalendar-w-react`, ...). CI runs both.
- **Sandbox:** the browser binds local ports. If the sandbox blocks that (`EPERM`), run the command outside the sandbox.
- **Output:** report pass/fail counts and failure output as-is. Known library bugs are `it.fails` tests, which pass while the bug exists.
- **Writing tests:** query elements by their `data-fc-part` attribute and use the models in `src/lib/models/`, and await `waitForSettle()` (`src/lib/settle.ts`) instead of sleeping. Use real input through `src/lib/pointer.ts`, never synthetic events.
- **Gotcha:** an "invalid license key" banner overlays the bottom-left of scheduler calendars with an invalid key. The test setup uses a valid one.

## Theme Pipeline

Themes are hand-compiled through several committed phases: Tailwind source, vanilla CSS, default-UI components, fork templates, shadcn and MUI.

**Before you edit anything in `theming/` or `standard/packages/preact/src/themes/`, read [theming/PIPELINE.md](theming/PIPELINE.md).** It maps each file to what it compiles to, and the rules for each step.

**Critical:** every `theme.css` is hand-compiled, with no build step. When you change a class in a theme's output, add a definition for each new class to its `theme.css`, and remove the definitions of classes that are no longer used, neither in that output nor in the theme's plain-CSS fork templates (`*-simple.tsx`).

## Changelog Notes for Forked Themes

Apps own their forked theme files. When a change requires owners of existing forks to edit those files, add a **Forked themes** sub-bullet under the change in `standard/CHANGELOG.md`. Name the affected themes and explain what users will see without the update.

- For a new element, say when it appears and list the relevant `*Class` and `*Content` options.
- For a new palette variable, give its name and its light and dark values so palette-only forks can adopt it.
- For changes to an option, callback `info` field or skeleton CSS, show what to replace and what to use.

Link to [Upgrading a Forked Theme](https://fullcalendar.io/docs/forking-themes#upgrading-a-forked-theme) for the stock code. Skip the note for optional restyling.
