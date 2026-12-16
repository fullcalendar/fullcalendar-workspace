
# FullCalendar Angular Scheduler

FullCalendar Angular Scheduler package, for rendering resource views

## Installation

```sh
npm install \
  @fullcalendar/angular \
  @fullcalendar/angular-scheduler \
  fullcalendar \
  fullcalendar-scheduler \
  temporal-polyfill
```

## Coming from v6?

In v7, the premium plugins are part of this package, imported from subpaths like `@fullcalendar/angular-scheduler/resource-timeline`, and the standard plugins come from `@fullcalendar/angular` (e.g. `@fullcalendar/angular/daygrid`). The separate `@fullcalendar/resource`, `@fullcalendar/resource-timeline`, `@fullcalendar/timeline`, `@fullcalendar/core`, `@fullcalendar/daygrid` (etc.) packages are FullCalendar v6. Don't install them with v7, and don't downgrade to v6: uninstall them and import plugins from `@fullcalendar/angular-scheduler/resource-timeline` and `@fullcalendar/angular/daygrid`. See the [upgrade guide](https://fullcalendar.io/docs/upgrading-from-v6).

## Agent skills

Point your coding agent to the guides in `@fullcalendar/angular`. Both cover Scheduler features.

- Upgrade from v6 to v7 — `node_modules/@fullcalendar/angular/skills/fullcalendar-angular-upgrade-to-v7/SKILL.md`
- Build a custom theme — `node_modules/@fullcalendar/angular/skills/fullcalendar-angular-theming/SKILL.md`

Still on v6? To keep your project intact for comparison, run `npm pack @fullcalendar/angular@7` in a temporary directory, extract the tarball and point your agent to `package/skills/fullcalendar-angular-upgrade-to-v7/SKILL.md`.

## Usage

In one of your app's component files:

```ts
import { Component } from "@angular/core";
import { CommonModule } from "@angular/common";
import { RouterOutlet } from "@angular/router";
import { FullCalendarModule, CalendarOptions } from "@fullcalendar/angular";
import themePlugin from "@fullcalendar/angular/themes/monarch"; // YOUR THEME
import interactionPlugin from "@fullcalendar/angular/interaction";
import resourceTimelinePlugin from "@fullcalendar/angular-scheduler/resource-timeline";

@Component({
  selector: "app-root",
  standalone: true,
  imports: [CommonModule, RouterOutlet, FullCalendarModule],
  templateUrl: "./app.component.html",
  styleUrls: ["./app.component.scss"],
})
export class AppComponent {
  calendarOptions: CalendarOptions = {
    plugins: [themePlugin, interactionPlugin, resourceTimelinePlugin],
    initialView: "resourceTimelineWeek",
    schedulerLicenseKey: "YOUR-LICENSE-KEY",
    editable: true,
    events: [
      { id: "1", resourceId: "a", title: "Meeting", start: new Date() },
    ],
    resources: [
      { id: "a", title: "Resource A" },
      { id: "b", title: "Resource B" },
    ],
  };
}
```

Then, add the following stylesheets to the top of your app's global stylesheet, `src/styles.css`:

```css
@import '@fullcalendar/angular/skeleton.css'; /* ALWAYS NEED SKELETON */
@import '@fullcalendar/angular/themes/monarch/theme.css'; /* YOUR THEME */
@import '@fullcalendar/angular/themes/monarch/palettes/purple.css'; /* YOUR THEME'S PALETTE */
```

If your global stylesheet has another name, it's listed under `styles` in your `angular.json`.

Then, in your component's template file, you have access to the `<full-calendar>` tag. You must pass your options into this declaration!

```html
<full-calendar [options]="calendarOptions"></full-calendar>
```

## Plugins

| Import                                              | Provides                                                 |
| --------------------------------------------------- | -------------------------------------------------------- |
| `@fullcalendar/angular-scheduler/resource-timeline` | `resourceTimelineDay`/`Week`/`Month`/`Year` views        |
| `@fullcalendar/angular-scheduler/resource-timegrid` | `resourceTimeGridDay`/`Week` views                       |
| `@fullcalendar/angular-scheduler/resource-daygrid`  | `resourceDayGridDay`/`Week`/`Month` views                |
| `@fullcalendar/angular-scheduler/timeline`          | `timelineDay`/`Week`/`Month`/`Year` views (no resources) |
| `@fullcalendar/angular-scheduler/scrollgrid`        | enhanced scroll-related features for large grids         |
| `@fullcalendar/angular-scheduler/adaptive`          | print-optimized rendering                                |

## Links

- [Angular Documentation](https://fullcalendar.io/docs/angular)
- [Angular Scheduler Documentation](https://fullcalendar.io/docs/angular#fullcalendar-premium)
- [Angular Scheduler Example Project](https://github.com/fullcalendar/fullcalendar-examples/tree/main/angular21-scheduler)
- [Options Reference](https://fullcalendar.io/docs/all)
