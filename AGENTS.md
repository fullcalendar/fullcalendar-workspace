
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

All themes start out as configuration files and tailwind classnames and are manually transformed through multiple phases. All phases are committed to the codebase. Below is the flow from file-to-file. The developer may make changes to upstream theme config/tailwind, and the explicitly ask to fill-in the downstream conversions.

### Default-UI Tailwind React Components

- Component housing: theming/ui-default-react-tailwind/src/theme-*/{event-calendar,scheduler}.tsx?
- Incorporates:
  - theming/theme-*-tailwind/src/options-{event-calendar,scheduler,slots}.tsx?
  - theming/theme-*-tailwind/src/ui-default-options-{event-calendar,scheduler}.tsx?
- Compiles to:
  - theming/ui-default-react-tailwind/src/theme-*/_compiled/{event-calendar,scheduler}(-simple)?.tsx?
  - For Classic only, theming/ui-default-react-tailwind/src/theme-classic/_compiled/{event-calendar,scheduler}-simple-tailwind.tsx (see [Classic's Size Variables](#classics-size-variables))

The `-simple` compiled files are copy-paste fork templates for end-users. All three reset classnames (see [Reset Classnames](#reset-classnames-root-reset--button-reset--link-reset) below) are obligatory in every `-simple` file. **Stripping for Tailwind users:** the demo generator strips all three from generated code when the user picks Tailwind (`needsThemeCss === false`) via regex in `theming/demo-react/src/lib/demo-generator-code.ts`.

#### Classic's Size Variables

Classic reads its sizes and shapes from `--fc-classic-*` variables, such as `rounded-(--fc-classic-event-radius)`. Each default is declared once, in the `:where(:root)` block at the top of `standard/packages/preact/src/themes/classic/theme.css`. Never write a `var()` fallback in a class.

| Target | Sizes |
|---|---|
| Source (`theme-classic-tailwind`) | variables |
| JS plugin (`index.tsx`, `theme.css`) | variables |
| Plain-CSS fork templates (`*-simple.tsx`), paired with `theme.css` | variables |
| Tailwind fork templates (`*-simple-tailwind.tsx`) | plain utilities |
| Compiled Tailwind components (`event-calendar.tsx`, `scheduler.tsx`) | plain utilities |
| Tailwind dev demo | variables, declared in `theming/demo-react/src/lib/ui-default-sizes.css`. Copy a changed default there |

A Tailwind fork doesn't get `theme.css`, so compile its sizes to plain utilities, such as `rounded-sm`, with the table in `theming/ui-default-react-tailwind/scripts/check-classic-templates.mjs`. Derive them from the variables, never the other way around, since `text-sm` could be any of several variables. When you add or change a variable, update that table.

That script runs in the package's build. It checks that the Tailwind fork templates match the plain-CSS ones, that the plain-utility files have no size variables, and that every class in the plain-CSS templates has a rule in `theme.css`.

### Default-UI JS Plugin

- Plugin housing: theming/theme-*-tailwind/src/index.tsx?
- Incorporates:
  - theming/theme-*-tailwind/src/options-{event-calendar,scheduler,slots}.tsx?
  - theming/theme-*-tailwind/src/ui-default-options-{event-calendar,scheduler}.tsx?
- Compiles to:
  - standard/packages/preact/src/themes/*/index.tsx?
  - standard/packages/preact/src/themes/*/theme.css (CSS definitions for tailwind classnames)

**Critical:** `theme.css` is a manually compiled CSS file — there is no build step. When propagating changes to `index.tsx`, you must also manually update `theme.css` to add definitions for any newly introduced Tailwind classnames and remove definitions for any classnames that are no longer used anywhere in the file. Each classname maps directly to its CSS equivalent (e.g. `rounded-t-xl` → `border-top-left-radius: 12px; border-top-right-radius: 12px`). Check the existing entries in `theme.css` for the naming/formatting pattern.

### Default-UI Color Palettes

- Start: theming/theme-*-tailwind/src/ui-default-palettes.css
- Transformed to: theming/theme-*-tailwind/src/ui-default-palettes-vanilla.css
- Split to either:
  - standard/packages/preact/src/themes/*/palettes/*.css (for most themes)
  - standard/packages/preact/src/themes/classic/palette.css (for classic theme only)

#### Palette CSS structure mapping

The source file (`ui-default-palettes.css`) uses Tailwind color references and is structured as:
- `:root` — global light-mode defaults (palette-agnostic)
- `@media not print { [data-color-scheme=dark] { … } }` — global dark-mode overrides (palette-agnostic)
- `[data-palette=X]` — palette-specific light/default values
- `@media not print { [data-palette=X][data-color-scheme=dark], [data-palette=X] [data-color-scheme=dark] { … } }` — palette-specific dark overrides

**All dark-mode declarations must be wrapped in `@media not print { … }`** so that dark-mode styles are suppressed when printing. This applies to every `[data-color-scheme=dark]` selector at every level (global and palette-specific) in all three file stages: source, vanilla, and split per-palette files.

The vanilla file (`ui-default-palettes-vanilla.css`) mirrors this same structure with resolved color values. When propagating changes from the source to the vanilla file, apply these transforms:

1. **Resolve Tailwind color vars**: Replace every `var(--color-X)` with its hex equivalent using the lookup table in `theming/skills/tailwind-color-convert.md`.

2. **Flatten `color-mix(..., transparent)` to hex+alpha**: When a `color-mix(in oklab, <color> X%, transparent)` references a statically-known color (a direct hex, `rgb()`, or a Tailwind var that was just resolved), convert it to a hex color with an alpha channel byte appended. The alpha byte = `round(X / 100 × 255)` formatted as 2 uppercase hex digits (e.g. `color-mix(in oklab, var(--color-mauve-500) 10%, transparent)` → `#79697b` + alpha for 10% = `1A` → `#79697b1A`). This avoids relying on `color-mix` for browser compatibility. If a `color-mix` argument is a local CSS custom property (e.g. `var(--fc-monarch-secondary)`), look up its literal value from the same selector block and substitute it before applying the conversion — local palette vars defined in the same block are always statically known.

3. **Flatten `color-mix(..., white)` to hex**: When a `color-mix(in oklab, <color> X%, white)` references a statically-known color (direct hex, `rgb()`, or any local palette var defined in the same block), compute the result by interpolating in OKLab color space and write the resulting `rgb()` or hex value. If a `color-mix` argument is a local CSS custom property, substitute its literal value from the same block first. Only leave `color-mix` intact when one of its arguments is itself a CSS custom property whose value is not defined in the same block (e.g. dynamic vars that cascade from an outer context).

The split per-palette files (`palettes/X.css`) each contain only one palette's variables, restructured as:
- `:root` — combines global light defaults + palette-specific light values
- `@media not print { [data-color-scheme=dark] { … } }` — combines global dark overrides + palette-specific dark overrides

**Critical:** When propagating changes, preserve the light/dark context. A variable defined in `[data-palette=X]` (light) in the source belongs in `:root` in the split file — **not** in the dark block. A variable in `[data-palette=X][data-color-scheme=dark]` (dark) belongs inside the `@media not print { [data-color-scheme=dark] { … } }` block in the split file.

### Shadcn Components

- Component housing:
  - theming/ui-shadcn/src/theme-*/{event-calendar,scheduler}.tsx?
- Incorporates:
  - theming/theme-*-tailwind/src/options-{event-calendar,scheduler}.ts
  - theming/theme-*-tailwind/src/slots.tsx? (themes that have slot overrides)
  - theming/ui-shadcn/src/lib/option-params.ts (theme-agnostic)
- `event-calendar.tsx` compiles to:
  - theming/ui-shadcn/src/theme-*/_compiled/{event-calendar-toolbar,event-calendar-icons,event-calendar-views,event-calendar}.tsx?
- `scheduler.tsx` compiles to:
  - theming/ui-shadcn/src/theme-*/_compiled/{scheduler-views,resource-timegrid,resource-timeline}.tsx?

### MUI Components

- Component housing:
  - theming/ui-mui-tailwind/src/theme-*/{EventCalendar,Scheduler}.tsx?
  - theming/ui-mui-tailwind/src/theme-*/{EventCalendarViews,SchedulerViews}.tsx?
- Incorporates:
  - theming/theme-*-tailwind/src/options-{event-calendar,scheduler}.ts
  - theming/theme-*-tailwind/src/slots.tsx? (themes that have slot overrides)
  - theming/ui-mui-tailwind/src/lib/option-params.ts (theme-agnostic)
- Compiles to:
  - theming/ui-mui-tailwind/src/theme-*/_compiled/{EventCalendar,EventCalendarToolbar,EventCalendarViews,Scheduler,SchedulerViews}.tsx?
- Further compiles to (most files pass through 1:1, except `Scheduler.tsx`):
  - `EventCalendar.tsx`, `EventCalendarToolbar.tsx`, `EventCalendarViews.tsx`, `SchedulerViews.tsx` → theming/ui-mui/src/*/{same filename}
  - `Scheduler.tsx` → theming/ui-mui/src/*/{ResourceTimeGrid,ResourceTimeline}.tsx? (no `Scheduler.tsx` in final output)
  - theming/ui-mui/src/*/theme.css (CSS definitions for tailwind classnames)

**Critical:** For MUI, the `theme.css` files are also manual compiled artifacts. When propagating changes into the final `theming/ui-mui/src/*` outputs, you must add CSS definitions for any newly introduced Tailwind classnames and remove definitions for classnames that are no longer used anywhere in the corresponding final `.tsx` files. All three reset classnames (see [Reset Classnames](#reset-classnames-root-reset--button-reset--link-reset) below) are required in these output files.

### Reset Classnames: `root-reset` / `button-reset` / `link-reset`

These three classnames are CSS resets defined in each theme's `theme.css` and used in the JS plugin output, the Default-UI `-simple` fork templates, and the MUI output files.

Canonical placements per theme:
- `root-reset` — on the root container `className` prop and on `popoverClass`
- `button-reset` — on toolbar button class variables and on `popoverCloseClass`
- `link-reset` — on `eventClass`, conditionally: `data.event.url && 'link-reset'` (alongside `data.isDragging && 'root-reset'` at the top of the callback)
