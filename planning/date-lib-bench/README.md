# Date library measurements

Scripts behind the numbers in `../date-lib-plan.md` (temporal-polyfill 1.0.7, Node 24).

temporal-polyfill isn't hoisted to the repo root, so run them from a scratch directory that links it:

```sh
mkdir -p "$TMPDIR/datelib/node_modules" && cd "$TMPDIR/datelib"
ln -sfn <repo>/node_modules/.pnpm/temporal-polyfill@1.0.7/node_modules/temporal-polyfill node_modules/temporal-polyfill
cp <repo>/planning/date-lib-bench/*.mjs .
node bench.mjs      # addDays/compare/diff/format speed, Date marker vs records
node bench2.mjs     # PlainDate vs PlainDateTime, Hebrew calendar ops
node verify2.mjs    # Instant.createFormat vs Intl output
node verify3.mjs    # Temporal parsers against FullCalendar's inputs; parsing speed
<repo>/planning/date-lib-bench/measure.sh core "D.addDays, D.compare"   # bundle size
```
