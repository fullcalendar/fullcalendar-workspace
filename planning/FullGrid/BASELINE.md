# Step 1 · Upstream control

The production tree at 05e4d0fb1 matches 6d4bc9c62a3ef7e8c97da6b99907985ccc68c842 on t3/component-data-architecture-review. The only intervening change added planning documents. Build a clean checkout of 88d016595 using pnpm’s Node 24.15.0. Run the updated measurement script from this branch with Node 24.22.1, pnpm 10.28.0 and Playwright Chromium 145.0.7632.6 on macOS arm64.

```sh
control=$PWD # clean checkout of 88d016595
# Set implementation to the absolute path of the current implementation checkout
pnpm install --frozen-lockfile
pnpm --filter '@fullcalendar/theme-fork' run build
pnpm --filter 'fullcalendar-scheduler...' --filter 'fullcalendar-scheduler-w-react...' --filter '@fullcalendar/format-*' --filter '@fullcalendar/google-calendar' --filter '@fullcalendar/icalendar' --filter '@fullcalendar/rrule' run build
node "$implementation/planning/FullGrid/measure.mjs" /tmp/fullgrid-current "$control"
node "$implementation/planning/FullGrid/measure.mjs" /tmp/fullgrid-gutters "$control" --gutters
node scripts/bin/dom-snapshot.js record fg-current --only 'counts '
FORCE_REACT=1 node scripts/bin/dom-snapshot.js record fg-current --only 'counts '
for runtime in preact react; do
  diff -u planning/FullGrid/baseline/counts.$runtime.json .dom-snapshots/fg-current.$runtime/counts.json
done
baseline="$implementation/planning/FullGrid/baseline"
diff -u "$baseline/screen-counts.json" /tmp/fullgrid-current/screen-counts.json
node -e '
  const a = require(process.argv[1])
  const b = require(process.argv[2])
  for (const [view, size] of Object.entries(a.sizes)) {
    if (!(Math.abs(size - b.sizes[view]) <= 32)) {
      throw Error(view + " differs from control")
    }
  }
' "$baseline/sizes.json" /tmp/fullgrid-current/sizes.json
for file in "$implementation"/planning/FullGrid/baseline/*.png; do
  cmp "$file" "/tmp/fullgrid-current/$(basename "$file")"
done
for file in "$implementation"/planning/FullGrid/baseline/gutters/*.png; do
  cmp "$file" "/tmp/fullgrid-gutters/$(basename "$file")"
done
```

Use package builds for comparisons. A fresh dev watch lacked the initial core declarations. The snapshot recorder runs each scenario three times and keeps each hook's maximum. Investigate increases individually against the original [Preact](baseline/counts.preact.json) and [React](baseline/counts.react.json) results. Preserve upstream date and placement behavior even where the older integration differs.

## Size gate

[All import combinations](baseline/sizes.json) export Calendar and the named plugins as browser ESM. esbuild 0.15.18 bundles and minifies for ES2020 with production mode. Node gzip uses its default compression level. No theme, CSS or global bundle enters the JS measurement. The separate skeleton is 9,229 bytes, 2,467 gzipped.

| View | JS gzip bytes | Provisional maximum |
| --- | ---: | ---: |
| DayGrid | 75,078 | 95,078 |
| TimeGrid | 82,747 | 102,747 |

Absolute checkout paths affect the generated CSS identifiers. Two fresh exports differed by 5 gzip bytes per day view. Compare raw and compressed sizes, allowing 32 gzip bytes of diagnostic noise across paths. The 20,000-byte gate stays unchanged. Use the same checkout path to investigate borderline results.

## Screen controls

[DayGrid](baseline/dayGridMonth.png), [TimeGrid](baseline/timeGridWeek.png), [MultiMonth](baseline/multiMonthYear.png), [Timeline day](baseline/timelineDay.png), [Timeline week](baseline/timelineWeek.png), [Resource Timeline](baseline/resourceTimelineDay.png), [Resource DayGrid](baseline/resourceDayGridDay.png) and [Resource TimeGrid](baseline/resourceTimeGridDay.png) use Classic at 960 × 640 in UTC. The sample crosses March into April and includes a bookable parent with overlapping child bookings. The default Scheduler license notice remains visible. The day screenshot shows the now indicator. The week uses day slots with independent month and week tiers. Both assert a visible Design booking. [Classic gutter controls](baseline/gutters) cover the two scrolling views.

For a separate behavior comparison, run `node planning/FullGrid/measure.mjs /tmp/fg-reference /Users/adam/Code/fullcalendar-fullgrid` against the existing reference build (checkout 92b8cd403). In the original seven-image comparison at 88d016595, only MultiMonth and Resource TimeGrid matched byte for byte. Resource Timeline differed at 25,077 pixels from x = 295 onward, including the time pane. Timeline differed at 6,535 pixels in y = 48–78. Each other view differed at fewer than 160 pixels. Both Resource Timeline images show Design above Review in Room 101 with matching row boundaries. Reference build provenance is external to this checkout. Use only this worktree's upstream measurements for the gate.

Both runtime runs passed 44 tests each (43 scenarios and runtime detection), with zero failures and 187 unrelated DOM fixtures skipped per run. Neither reported variable counts.

The 43 scenarios do not exercise virtual unmounts, disclosure actions, or plain Timeline and MultiMonth. [Screen counts](baseline/screen-counts.json) supplement initial renders only. Use targeted interaction tests for the missing transitions.

Run `node planning/FullGrid/transitions.mjs "$control"` from the implementation checkout to reproduce [the transition sample](baseline/transitions.json). Run it again without the path for the candidate. It instruments the in-memory Preact browser bundle. Compare placement and per-hook counts for each action. Browser layout counts and distinct sampled frame positions are diagnostic and can vary with timing. Check the return trip against the initial measured row, allowing 1px drift.
