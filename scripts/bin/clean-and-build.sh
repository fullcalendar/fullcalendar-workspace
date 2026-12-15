#!/bin/bash

set -e

echo "#######"
echo "# CLEAN"
echo "#######"
echo
pnpm run clean --all

echo "###########"
echo "# INSTALL 1"
echo "###########"
echo
# important because writes tsconfigs
pnpm install

echo "#########"
echo "# BUILD 1"
echo "#########"
echo
# the theme fork first, whose fork CLIs the framework packages' builds copy in. A recursive build
# would order it after them, since its tests devDepend on them
pnpm --filter '@fullcalendar/theme-fork' run build
pnpm --filter '!./examples/**' --filter '!./theming/**' --filter '!@fullcalendar/theme-fork' run build

echo "###########"
echo "# INSTALL 2"
echo "###########"
echo
# for dependenciesMeta.*.injected
pnpm install

echo "#########"
echo "# BUILD 2"
echo "#########"
echo
pnpm --filter './examples/**' --filter './theming/**' run build

echo
echo "DONE"
echo
