#!/bin/bash

set -e
cd "`dirname $0`/../.."

# # clean. for some reason standard-scripts was struggling here
# pnpm -r run clean
# pnpm -r exec rm -rf '.turbo'

pnpm run lint --all

pnpm run version-bump

# the theme fork first, whose fork CLIs the framework packages' builds copy in. A recursive build
# would order it after them, since its tests devDepend on them
pnpm --filter '@fullcalendar/theme-fork' run build
pnpm --filter '!./examples/**' --filter '!@fullcalendar/theme-fork' run build

# sync PNPM's dependenciesMeta.*.injected --- important!!!
pnpm install

pnpm --filter './examples/**' run build

# # for testing all contrib/example packages
# pnpm --stream run test --other

pnpm --stream run test

# the theme fork's release checks: its CLI from each packed package, and every theme, framework and
# styling rendered next to the stock theme (standard/packages/theme-fork/scripts/release-check.sh)
pnpm --filter '@fullcalendar/theme-fork' run test:release

echo
echo "Done with release-prep!"
echo "Remember git-reset the modifications from the version-bump!"
echo
