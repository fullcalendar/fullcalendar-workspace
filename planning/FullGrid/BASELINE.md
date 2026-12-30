# Step 1 · Upstream control

The production tree at 05e4d0fb1 matches 6d4bc9c62a3ef7e8c97da6b99907985ccc68c842 on t3/component-data-architecture-review. The only intervening change added planning documents. Reproduce in a clean checkout of the baseline commit using Node 24.22.1, pnpm 10.28.0 and Playwright Chromium 145.0.7632.6 on macOS arm64.

```sh
pnpm install --frozen-lockfile
pnpm --filter '@fullcalendar/theme-fork' run build
pnpm --filter 'fullcalendar-scheduler...' --filter 'fullcalendar-scheduler-w-react...' --filter '@fullcalendar/format-*' --filter '@fullcalendar/google-calendar' --filter '@fullcalendar/icalendar' --filter '@fullcalendar/rrule' run build
node planning/FullGrid/measure.mjs /tmp/fullgrid-current
node scripts/bin/dom-snapshot.js record fg-current --only 'counts '
FORCE_REACT=1 node scripts/bin/dom-snapshot.js record fg-current --only 'counts '
for runtime in preact react; do
  diff -u planning/FullGrid/baseline/counts.$runtime.json .dom-snapshots/fg-current.$runtime/counts.json
done
diff -qr -x 'counts.*.json' /tmp/fullgrid-current planning/FullGrid/baseline
```

Use package builds for comparisons. A fresh dev watch lacked the initial core declarations. The snapshot recorder runs each scenario three times and keeps each hook's maximum. Investigate increases individually against the original [Preact](baseline/counts.preact.json) and [React](baseline/counts.react.json) results. Preserve upstream date and placement behavior even where the older integration differs.

## Size gate

[All import combinations](baseline/sizes.json) export Calendar and the named plugins as browser ESM. esbuild 0.15.18 bundles and minifies for ES2020 with production mode. Node gzip uses its default compression level. No theme, CSS or global bundle enters the JS measurement. The separate skeleton is 9,229 bytes, 2,477 gzipped.

| View | JS gzip bytes | Provisional maximum |
| --- | ---: | ---: |
| DayGrid | 74,982 | 94,982 |
| TimeGrid | 82,610 | 102,610 |

## Screen controls

[DayGrid](baseline/dayGridMonth.png), [TimeGrid](baseline/timeGridWeek.png), [MultiMonth](baseline/multiMonthYear.png), [Timeline](baseline/timelineWeek.png), [Resource Timeline](baseline/resourceTimelineDay.png), [Resource DayGrid](baseline/resourceDayGridDay.png) and [Resource TimeGrid](baseline/resourceTimeGridDay.png) use Classic at 960 × 640 in UTC. The sample crosses March into April and includes a bookable parent with overlapping child bookings. The default Scheduler license notice remains visible. Two consecutive local runs produced identical PNGs and sizes.

For a separate behavior comparison, run `node planning/FullGrid/measure.mjs /tmp/fg-reference /Users/adam/Code/fullcalendar-fullgrid` against the existing reference build (checkout 92b8cd403). Only MultiMonth and Resource TimeGrid matched byte for byte. Resource Timeline differed at 25,077 pixels from x = 295 onward, including the time pane. Timeline differed at 6,535 pixels in y = 48–78. Each other view differed at fewer than 160 pixels. Both show Design above Review in Room 101 with matching row boundaries. Reference build provenance is external to this checkout. Use only this worktree's upstream measurements for the gate.

Both runtime runs passed 44 tests each (43 scenarios and runtime detection), with zero failures and 187 unrelated DOM fixtures skipped per run. Neither reported variable counts.
