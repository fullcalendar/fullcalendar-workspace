
# FullCalendar Web Component Scheduler

FullCalendar [Web Component](https://developer.mozilla.org/en-US/docs/Web/Web_Components/Using_custom_elements) Scheduler package, for rendering resource views

## Installation

```sh
npm install @fullcalendar/web-component @fullcalendar/web-component-scheduler temporal-polyfill
```

## Coming from v6?

In v7, the premium plugins are part of this package, imported from subpaths like `@fullcalendar/web-component-scheduler/resource-timeline`, and the standard plugins come from `@fullcalendar/web-component` (e.g. `@fullcalendar/web-component/daygrid`). The separate `@fullcalendar/resource`, `@fullcalendar/resource-timeline`, `@fullcalendar/timeline`, `@fullcalendar/core`, `@fullcalendar/daygrid` (etc.) packages are FullCalendar v6. Don't install them with v7, and don't downgrade to v6: uninstall them and import plugins from `@fullcalendar/web-component-scheduler/resource-timeline` and `@fullcalendar/web-component/daygrid`. See the [upgrade guide](https://fullcalendar.io/docs/upgrading-from-v6).

## Agent skills

Point your coding agent to the guides in `@fullcalendar/web-component`. Both cover Scheduler features.

- Upgrade from v6 to v7 — `node_modules/@fullcalendar/web-component/skills/fullcalendar-web-component-upgrade-to-v7/SKILL.md`
- Customize a stock theme — `node_modules/@fullcalendar/web-component/skills/fullcalendar-web-component-theming/SKILL.md`

Still on v6? To keep your project intact for comparison, run `npm pack @fullcalendar/web-component@7` in a temporary directory, extract the tarball and point your agent to `package/skills/fullcalendar-web-component-upgrade-to-v7/SKILL.md`.

## Usage

Configure the `<full-calendar>` element with [options](https://fullcalendar.io/docs#toc), including one or more scheduler plugins:

```js
// plugins
import themePlugin from '@fullcalendar/web-component/themes/monarch' // YOUR THEME
import interactionPlugin from '@fullcalendar/web-component/interaction'
import resourceTimelinePlugin from '@fullcalendar/web-component-scheduler/resource-timeline'

// stylesheets
import '@fullcalendar/web-component/skeleton.styles' // ALWAYS NEED SKELETON
import '@fullcalendar/web-component/themes/monarch/theme.styles' // YOUR THEME
import '@fullcalendar/web-component/themes/monarch/palettes/purple.css' // YOUR THEME'S PALETTE

// Register the element after loading its styles
import '@fullcalendar/web-component/global'

const fullCalendarElement = document.querySelector('full-calendar')
fullCalendarElement.options = {
  plugins: [themePlugin, interactionPlugin, resourceTimelinePlugin],
  initialView: 'resourceTimelineWeek',
  schedulerLicenseKey: 'YOUR-LICENSE-KEY',
  editable: true,
  events: [
    { id: '1', resourceId: 'a', title: 'Meeting', start: new Date() },
  ],
  resources: [
    { id: 'a', title: 'Resource A' },
    { id: 'b', title: 'Resource B' },
  ]
}
```

Load `skeleton.styles` and `theme.styles` before registering the element. Registering the element immediately runs the constructor for any `<full-calendar>` tags already on the page.

Then, in your HTML:

```html
<full-calendar></full-calendar>
```

## Plugins

| Import                                                    | Provides                                                 |
| --------------------------------------------------------- | -------------------------------------------------------- |
| `@fullcalendar/web-component-scheduler/resource-timeline` | `resourceTimelineDay`/`Week`/`Month`/`Year` views        |
| `@fullcalendar/web-component-scheduler/resource-timegrid` | `resourceTimeGridDay`/`Week` views                       |
| `@fullcalendar/web-component-scheduler/resource-daygrid`  | `resourceDayGridDay`/`Week`/`Month` views                |
| `@fullcalendar/web-component-scheduler/timeline`          | `timelineDay`/`Week`/`Month`/`Year` views (no resources) |
| `@fullcalendar/web-component-scheduler/scrollgrid`        | enhanced scroll-related features for large grids         |
| `@fullcalendar/web-component-scheduler/adaptive`          | print-optimized rendering                                |

## Links

- [Web Component Documentation](https://fullcalendar.io/docs/web-component)
- [Web Component Scheduler Documentation](https://fullcalendar.io/docs/web-component#fullcalendar-premium)
- [Options Reference](https://fullcalendar.io/docs/all)
