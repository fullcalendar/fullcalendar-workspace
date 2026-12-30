# Theme Pipeline

All themes start out as configuration files and tailwind classnames and are manually transformed through multiple phases. All phases are committed to the codebase. Below is the flow from file-to-file. The developer may make changes to upstream theme config/tailwind, and the explicitly ask to fill-in the downstream conversions.

## Default-UI Tailwind React Components

- Component housing: theming/ui-default-react-tailwind/src/theme-*/{event-calendar,scheduler}.tsx?
- Incorporates:
  - theming/theme-*-tailwind/src/options-{event-calendar,scheduler,slots}.tsx?
  - theming/theme-*-tailwind/src/ui-default-options-{event-calendar,scheduler}.tsx?
- Compiles to:
  - theming/ui-default-react-tailwind/src/theme-*/_compiled/{event-calendar,scheduler}(-simple)?.tsx?
  - For Classic only, theming/ui-default-react-tailwind/src/theme-classic/_compiled/{event-calendar,scheduler}-simple-tailwind.tsx (see [Classic's Size Variables](#classics-size-variables))

The `-simple` compiled files are copy-paste fork templates for end-users. All three reset classnames (see [Reset Classnames](#reset-classnames-root-reset--button-reset--link-reset) below) are obligatory in every `event-calendar-simple` file. The `scheduler-simple` files also use `button-reset` on the disclosure button. When the user picks Tailwind (`needsThemeCss === false`), [the demo generator](demo-react/src/lib/demo-generator-code.ts) replaces the exact expression `joinClassNames('root-reset', scopeClass)` with `scopeClass` and removes `button-reset` and `link-reset` by regex. In development, the generator reports an error if the template still contains `root-reset` after the replacement.

### Classic's Size Variables

Classic reads its sizes and shapes from `--fc-classic-*` variables, such as `rounded-(--fc-classic-event-radius)`. Each default is declared once, in the `:where(:root)` block at the top of `standard/packages/preact/src/themes/classic/theme.css`. Never write a `var()` fallback in a class.

| Target | Sizes |
|---|---|
| Source (`theme-classic-tailwind`) | variables |
| JS plugin (`index.tsx`, `theme.css`) | variables |
| Plain-CSS fork templates (`*-simple.tsx`), paired with `theme.css` | variables |
| Tailwind fork templates (`*-simple-tailwind.tsx`) | plain utilities |
| Compiled Tailwind components (`event-calendar.tsx`, `scheduler.tsx`) | plain utilities |
| Tailwind dev demo | variables, declared in `theming/demo-react/src/lib/ui-default-sizes.css`. Copy a changed default there, except `--fc-classic-border-style`, which Tailwind's border utilities don't read |

A Tailwind fork doesn't get `theme.css`, so compile its sizes to plain utilities, such as `rounded-sm`, with the table in `standard/packages/theme-fork/src/prepare/classic-sizes.ts`, which also makes the Tailwind forks of the theme fork CLI. Derive them from the variables, never the other way around, since `text-sm` could be any of several variables. When you add or change a variable, update that table. That package's tests (`tests/classic-sizes.test.ts`) run it over the plain-CSS fork templates and fail unless the result is the Tailwind ones.

`theming/ui-default-react-tailwind/scripts/check-classic-templates.mjs` runs in that package's build. It checks that the plain-utility files have no size variables, and that every class in the plain-CSS templates has a rule in `theme.css`. It doesn't check one-word classes such as `flex`, or compare the compiled Tailwind components with their source.

## Default-UI JS Plugin

- Plugin housing: theming/theme-*-tailwind/src/index.tsx?
- Incorporates:
  - theming/theme-*-tailwind/src/options-{event-calendar,scheduler,slots}.tsx?
  - theming/theme-*-tailwind/src/ui-default-options-{event-calendar,scheduler}.tsx?
- Compiles to:
  - standard/packages/preact/src/themes/*/index.tsx?
  - standard/packages/preact/src/themes/*/theme.css (CSS definitions for tailwind classnames)

**SVG attributes:** in `index.tsx`, write SVG presentation attributes (`strokeWidth`, `strokeLinecap`, `fillRule`, ...) as `style` properties, not attributes as in the upstream React sources. The Preact builds don't load `preact/compat`, and Preact core doesn't translate camelCase SVG attribute names; `style` works in both Preact and React.

**Critical:** `theme.css` is a manually compiled CSS file — there is no build step. When propagating changes to `index.tsx`, you must also manually update `theme.css` to add definitions for any newly introduced Tailwind classnames and remove definitions for any classnames that are no longer used, neither in `index.tsx` nor in the theme's plain-CSS fork templates (`event-calendar-simple.tsx` and `scheduler-simple.tsx`), which are paired with the same `theme.css`. Each classname maps directly to its CSS equivalent (e.g. `rounded-t-xl` → `border-top-left-radius: 12px; border-top-right-radius: 12px`). Check the existing entries in `theme.css` for the naming/formatting pattern.

## Default-UI Color Palettes

- Start: theming/theme-*-tailwind/src/ui-default-palettes.css
- Transformed to: theming/theme-*-tailwind/src/ui-default-palettes-vanilla.css
- Split to either:
  - standard/packages/preact/src/themes/*/palettes/*.css (for most themes)
  - standard/packages/preact/src/themes/classic/palette.css (for classic theme only)

### Palette CSS structure mapping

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

## Shadcn Components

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
- Copied to examples/shadcn-{event-calendar,scheduler}/src/components/ui/*.tsx

## MUI Components

- Component housing:
  - theming/ui-mui-tailwind/src/theme-*/{EventCalendar,Scheduler}.tsx?
  - theming/ui-mui-tailwind/src/theme-*/{EventCalendarNoPlugins,SchedulerNoPlugins,EventCalendarFrame}.tsx?
  - theming/ui-mui-tailwind/src/theme-*/{EventCalendarViews,SchedulerViews}.tsx?
- Incorporates:
  - theming/theme-*-tailwind/src/options-{event-calendar,scheduler}.ts
  - theming/theme-*-tailwind/src/slots.tsx? (themes that have slot overrides)
  - theming/ui-mui-tailwind/src/lib/option-params.ts (theme-agnostic)
  - theming/ui-mui-tailwind/src/lib/{EventCalendarToolbar.tsx,event-calendar-props.ts,scheduler-props.ts} (theme-agnostic)
- Compiles to:
  - theming/ui-mui-tailwind/src/theme-*/_compiled/{EventCalendar,EventCalendarNoPlugins,EventCalendarFrame,EventCalendarToolbar,EventCalendarViews,Scheduler,SchedulerNoPlugins,SchedulerViews}.tsx?
- Further compiles to (most files pass through 1:1, except `Scheduler.tsx`):
  - `EventCalendar.tsx`, `EventCalendarNoPlugins.tsx`, `EventCalendarFrame.tsx`, `EventCalendarToolbar.tsx`, `EventCalendarViews.tsx`, `SchedulerNoPlugins.tsx`, `SchedulerViews.tsx` → theming/ui-mui/src/*/{same filename}
  - `Scheduler.tsx` → theming/ui-mui/src/*/{ResourceTimeGrid,ResourceTimeline}.tsx? (no `Scheduler.tsx` in final output), each with only its own views' plugins
  - theming/ui-mui/src/*/theme.css (CSS definitions for tailwind classnames)

**Critical:** For MUI, the `theme.css` files are also manual compiled artifacts. When propagating changes into the final `theming/ui-mui/src/*` outputs, you must add CSS definitions for any newly introduced Tailwind classnames and remove definitions for classnames that are no longer used anywhere in the corresponding final `.tsx` files. All three reset classnames (see [Reset Classnames](#reset-classnames-root-reset--button-reset--link-reset) below) are required in these output files.

### MUI's layers

Each stage has the same layers, from the inside out:

- `EventCalendarViews` and `SchedulerViews`: the theme's options. `SchedulerViews` wraps `EventCalendarViews`.
- `EventCalendarFrame`: the border, background and toolbar around the views, and the height they get. Its look differs per theme, so each theme has its own.
- `EventCalendarNoPlugins` and `SchedulerNoPlugins`: the views in the frame, with only the plugins the app passes, and `availableViews` required. **Internal:** they aren't in `@fullcalendar/mui`'s `exports`, and its build bundles them into the stock components. The theme fork CLI's MUI forks are made from them, under the names `EventCalendar` and `Scheduler`.
- `EventCalendar`, `Scheduler`, `ResourceTimeline` and `ResourceTimeGrid`: the stock components. Each is its NoPlugins component with its plugins, default views and nav-link targets. Keep them free of anything else, so a fork and the stock component differ only in those.

## Bootstrap 5

Bootstrap 5 is outside this pipeline. Edit standard/packages/bootstrap5/src/index.ts and its hand-compiled theme.css directly.

## Classname Prefixing

The build prefixes the classnames in the published stock themes, MUI and Bootstrap 5 (`fcc-` for Classic in development, a hash in production), so they can't collide with an app's. It's standard/scripts/src/pkg/utils/rollup-plugins-theming.ts. The CSS half renames every class selector, but the JS half renames only what `isClassName` (standard/scripts/src/pkg/utils/class-name.ts) recognizes as a Tailwind class. When you use a utility with a new prefix, such as `z-` or `leading-`, add the prefix to `tailwindClassNamePrefixes` there; the theme fork CLI's build copies the file in. Otherwise the class silently has no effect.

## Reset Classnames: `root-reset` / `button-reset` / `link-reset`

These three classnames are CSS resets defined in each theme's `theme.css` and used in the JS plugin output, the Default-UI `-simple` fork templates, and the MUI output files.

Canonical placements per theme:
- `root-reset` — on `scopeClass`, which covers the calendar root, popovers and floating drag copies
- `button-reset` — on toolbar button class variables, on `popoverCloseClass` and on `resourceExpanderClass`
- `link-reset` — on `eventClass`, conditionally: `data.event.url && 'link-reset'`

## Theme Forks

The theme fork CLI's API, `@fullcalendar/theme-fork` (standard/packages/theme-fork), makes its forks from each theme's `index.tsx`, `theme.css` and palettes at build time, so a change to a stock theme reaches the forks without a step of its own. Run that package's tests after changing a theme: they check every combination of theme, framework and styling method, including that `theme.css` has a rule for every class.

MUI forks (`npx @fullcalendar/mui theme-fork`) are made the same way from `theming/ui-mui/src/<theme>/`: the NoPlugins components and the files they import (see [MUI's layers](#muis-layers)), with their `theme.css`. A change there reaches them without a step of its own too, and that package's `tests/mui.test.ts` and `tests-render/mui.test.tsx` check it.

Vue and Angular forks can't take JSX, so each theme also has its content markup written by hand beside its `index.tsx`: `content.vue` (slots) and `content.angular.html` (`<ng-template>`s), whose markup also reads the helpers in `content.vue`'s `<script>`. When you change a theme's `*Content` options or its SVG icons, make the same change in both. Run `pnpm test:render:verify` in `standard/packages/theme-fork`. It rebuilds the required packages for production and compares every theme's forks with the stock theme in Chromium. The classes in those files need rules in `theme.css` like any other; the package's tests check that too. The format is in `standard/packages/theme-fork/src/prepare/fragment.ts`.

### What a theme must keep for forks

The build reads each theme's files by their shape, not by running them, so a theme stays forkable only while it keeps the shape below. Every rule marked *(build)* is checked when theme-fork builds (`scripts/generate-templates.ts`, part of `pnpm build` and CI), which fails, mostly with an error that names the rule. The rules marked **unchecked** fail silently, so they're the ones to watch.

`index.tsx`:

- Top level: only `import`s, single-name `const`s, `function`s, and one `export default` plugin object, whose only keys are `name`, `optionDefaults` and `views`. *(build)*
- Imports: only names in `KNOWN_IMPORTS` (`src/prepare/read-source.ts`), each marked a type or a value; a new one is added there. *(build)*
- `optionDefaults` and `views`: plain `key: value` properties, with no spreads or computed keys, nothing after an option's comma on its line, and each object's closing brace on a line of its own. *(build)*
- **Unchecked:** an option or view whose name starts with `resource` or `timeline` goes to the fork's `Scheduler`, and every other one to `EventCalendar` (`SCHEDULER_KEY_RE`, `src/prepare/theme-source.ts`). A premium view or option named otherwise lands in `EventCalendar` without error.
- Class strings: string or template literals with no escapes, and no class glued to a `${}` (`` `flex ${x}` ``, not `` `flex-${x}` ``). *(build)*
- Types: only the syntax the TypeScript strip knows (annotations, `as`, `!`, `?`, interfaces, type aliases, `import type`). *(build)*
- `*Content` callbacks: one plain parameter, `(info) =>`, of a type in `CONTENT_INFO_TYPES` (`src/prepare/content-types.ts`); a new content option is added there. Content options go in `optionDefaults`, never in a view. *(build)*
- A button with an icon in `optionDefaults.buttons` has nothing but its `iconContent`. *(build)*
- Keep the root `className` as a single-quoted string or a multiline `(info) => joinClassNames(…)` with a trailing comma. Component forks append the app's classes to it and to `scopeClass`. *(build)*
- The Tailwind transform drops a whole option when it contains only a reset class, such as `scopeClass: "root-reset"`.

`theme.css`:

- A rule for every class the theme's code and content markup use. *(build)*
- No class that starts with a digit, no `{{` or `}}` anywhere, and no rule without a class inside an `@media` or `@supports` block. A rule without a class goes at the top level, and its selectors either all have a class or none do. *(build)*

`content.vue` and `content.angular.html`:

- A block for each `*Content` option and, when the theme has any icon buttons, one for the button icons, and nothing else; each block starts and ends at the first column. Vue's blocks are in a `<template>`; Angular's are named `#theme…`, and read `content.vue`'s `<script>`, so they declare no script of their own, and that script declares only `const`s. A bound class's strings are single-quoted, with no escapes. *(build)*
- The markup must draw what `index.tsx`'s JSX draws. Run `pnpm test:render:verify` in `standard/packages/theme-fork` and commit the resulting `render-verification.json` when the [render inputs](../standard/packages/theme-fork/README.md#development) change. CI checks the fingerprint and renders a small sample against the current calendar builds.

Across themes:

- **Unchecked:** the themes are listed in `THEME_NAMES` (`src/core/types.ts`), and each one's default palette in `DEFAULT_PALETTES` (`scripts/generate-templates.ts`). A new theme isn't forked until it's added to both.
- Classic's size table (`src/prepare/classic-sizes.ts`) changes with its size variables (see [Classic's Size Variables](#classics-size-variables)). `tests/classic-sizes.test.ts` checks it, as a test only.

MUI (`theming/ui-mui/src/<theme>/`):

- The forked files are a fixed list, `FORK_FILES` in `src/prepare/mui.ts`. **Unchecked by the build:** a new file the components import isn't forked; `tests/mui.test.ts`'s type-check catches the import it leaves.
- The stock `EventCalendar`, `ResourceTimeline` and `ResourceTimeGrid` keep their plugins in `const plugins = [...]` of imported `*Plugin`s, with `defaultAvailableViews`, `navLinkDayClick` and `navLinkWeekClick` as `const`s, since the wiring steps read them, and no "NoPlugins" is left after the forks' renames. *(build)*
