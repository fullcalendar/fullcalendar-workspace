import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { buildSync, transformSync } from 'esbuild'

const packages = fileURLToPath(new URL('../../packages/', import.meta.url))
const ids = readdirSync(join(packages, 'preact/src/calendar-systems'))
  .filter(file => file.endsWith('.ts'))
  .map(file => file.slice(0, -3)).sort()

// Check the emitted data, not just the names registered at runtime. Temporal
// defines its calendars in one file, so a module-level allowlist is insufficient.
function checkData(label: string, code: string, expected: string[]) {
  const actual = Array.from(code.matchAll(/\b\w+Meta\s*=\s*\[\s*['"]([\w-]+)['"]/g), match => match[1])
  assert.deepEqual(actual.sort(), expected, `${label} contains [${actual}], expected [${expected}]`)
}

function checkMain(label: string, code: string) {
  checkData(label, code, [])
  assert(!code.includes('TemporalCalendarSystem'), `${label} includes the optional adapter`)
}

// Measure each request separately. Warn near the ceiling so normal minifier
// variation doesn't require updating a snapshot for every change.
function checkSize(label: string, code: string, budget: number) {
  const minified = transformSync(code, { minify: true, legalComments: 'none' }).code
  const bytes = gzipSync(minified).length
  const message = `${label} uses ${bytes} of ${budget} bytes minified and gzipped`
  console.log(message)
  assert(bytes <= budget, message)
  if (bytes > budget * 0.9) {
    console.warn(`::warning::${message}`)
  }
}

function checkRegistry(calendar: { calendarSystems?: Record<string, unknown> }, expected: string[]) {
  assert(calendar.calendarSystems)
  assert.deepEqual(Object.keys(calendar.calendarSystems).sort(), expected)
  for (const id of expected) {
    assert(calendar.calendarSystems[id], `Missing calendar system ${id}`)
  }
}

for (const pkg of ['vanilla', 'vanilla-w-react', 'web-component']) {
  const load = (path: string) => readFileSync(join(packages, pkg, 'dist', path, 'global.js'), 'utf8')
  checkMain(`${pkg} main`, load('all'))

  const core = load('calendar-systems-core')
  const all = load('calendar-systems-all')
  checkData(`${pkg} core`, core, [])
  checkData(`${pkg} all`, all, ids)
  checkSize(`${pkg} core`, core, 9600)
  checkSize(`${pkg} all`, all, 11200)

  const combined = { FullCalendar: {} }
  runInNewContext(all, combined)
  checkRegistry(combined.FullCalendar, ids)

  const selected = { FullCalendar: {} }
  runInNewContext(core, selected)
  checkRegistry(selected.FullCalendar, [])
  for (const [index, id] of ids.entries()) {
    const script = load(`calendar-systems/${id}`)
    checkData(`${pkg} ${id}`, script, [id])
    checkSize(`${pkg} ${id}`, script, 1000)
    runInNewContext(script, selected)
    checkRegistry(selected.FullCalendar, ids.slice(0, index + 1))
  }
}

// Bundle the public module entries as a consumer would. The connector builds
// leave Temporal external, so measuring their dist files alone misses regressions.
for (const pkg of ['preact', 'react', 'vanilla', 'vanilla-w-react', 'web-component', 'vue3']) {
  const dist = join(packages, pkg, 'dist')
  const entries = JSON.parse(readFileSync(join(dist, 'package.json'), 'utf8')).exports
  const bundle = (file: string) => buildSync({
    entryPoints: [join(dist, file)], bundle: true, write: false, format: 'esm',
  }).outputFiles[0].text
  const all = bundle(entries['./calendar-systems-all'].default)
  checkData(`${pkg} ESM all`, all, ids)
  checkSize(`${pkg} ESM all`, all, 13200)
  for (const id of ids) {
    const code = bundle(entries['./calendar-systems/*'].default.replace('*', id))
    checkData(`${pkg} ESM ${id}`, code, [id])
    checkSize(`${pkg} ESM ${id}`, code, 12000)
  }
  for (const name of ['.', './all']) {
    checkMain(`${pkg} ESM ${name}`, bundle(entries[name].default))
  }
}
