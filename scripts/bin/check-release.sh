#!/usr/bin/env bash
# Run release checks locally without publishing. Before running this script,
# set the release versions and install Playwright's Chromium browser.

set -e  # Stop at the first failed command.

cd "$(dirname "$0")/../.."

# Match release CI's time zone. Clear any test overrides inherited from the shell
# so the main suites use the default renderer and the theme tests include Angular.
export TZ=America/New_York
unset FORCE_REACT THEME_FORK_SKIP_ANGULAR

# Clear previous builds, including Angular and theme-fork, before installing.
pnpm --filter '!./examples/**' --filter '!@fullcalendar-monorepos/root' --fail-if-no-match run clean

# Install the locked dependencies for the packages and tests. Skip the example apps.
pnpm --filter '!./examples/**' install --frozen-lockfile

# Catch a stale render verification before building packages or running tests.
pnpm --filter '@fullcalendar/theme-fork' run test:render:check

# Build theme-fork first because each framework copies its CLI during its own build.
pnpm --filter '@fullcalendar/theme-fork' run build

# Build the remaining packages, then create the downloadable ZIPs.
pnpm \
  --filter '!./examples/**' \
  --filter '!@fullcalendar-tests/*' \
  --filter '!@fullcalendar/theme-fork' \
  run build
pnpm run archive

# Check how React mounts the calendar, updates its props and unmounts it in jsdom.
echo '1/3  Testing the React connector'
pnpm --filter '@fullcalendar/react' run test

# Vitest skips type checking, so check both suites first. Then run one package at
# a time, including its Node and Chromium tests. CI repeats this wave with React.
echo '2/3  Testing Standard and Premium calendars'
pnpm --filter '@fullcalendar-tests/*' run typecheck
pnpm --filter '@fullcalendar-tests/*' --workspace-concurrency=1 run test

# Test the fork CLI, API and generated code, then smoke-test the current builds
# in Chromium, including both Preact majors and the app's props and templates.
echo '3/3  Testing theme forks'
pnpm --filter '@fullcalendar/theme-fork' run test
pnpm --filter '@fullcalendar/theme-fork' run test:render:smoke

# Optional, slower check of packed CLIs and their full render matrix:
# pnpm --filter '@fullcalendar/theme-fork' run test:release

echo 'Local release checks passed.'
