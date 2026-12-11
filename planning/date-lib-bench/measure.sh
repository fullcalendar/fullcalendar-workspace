#!/bin/bash
# Gzipped size of today's five time-zone functions plus the given fns exports.
# usage: measure.sh <label> "<export list, e.g. D.addDays, P.compare>"
# Run from a scratch dir with node_modules/temporal-polyfill linked (see README.md).
R=$(cd "$(dirname "$0")/../.." && pwd)
H='import * as Z from "temporal-polyfill/fns/ZonedDateTime"; import * as P from "temporal-polyfill/fns/PlainDateTime"; import * as I from "temporal-polyfill/fns/Instant"; import * as D from "temporal-polyfill/fns/PlainDate"; import * as C from "temporal-polyfill/fns/Calendar"; import * as Du from "temporal-polyfill/fns/Duration";
export const tz = [I.toZonedDateTimeISO, I.fromEpochMilliseconds, Z.offsetNanoseconds, P.toZonedDateTime, P.create];'
printf '%s\nexport const x = [%s]\n' "$H" "$2" > "m-$1.js"
$R/scripts/node_modules/.bin/esbuild "m-$1.js" --bundle --minify --format=esm --outfile="o-$1.js" --log-level=error
gzip -9c "o-$1.js" | wc -c | tr -d ' '
