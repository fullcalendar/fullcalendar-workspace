import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { buildSync, transformSync } from 'esbuild'

const packages = fileURLToPath(new URL('../../packages/', import.meta.url))
const systems = {
  buddhist: 'buddhist',
  chinese: 'chinese',
  coptic: 'coptic',
  dangi: 'dangi',
  ethiopic: 'ethiopic',
  ethiopicAmeteAlem: 'ethioaa',
  hebrew: 'hebrew',
  indian: 'indian',
  islamicCivil: 'islamic-civil',
  islamicTabular: 'islamic-tbla',
  islamicUmmAlQura: 'islamic-umalqura',
  japanese: 'japanese',
  persian: 'persian',
  roc: 'roc',
}
const ids = Object.values(systems).sort()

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

for (const pkg of ['vanilla', 'vanilla-w-react', 'web-component']) {
  const load = (path: string) => readFileSync(join(packages, pkg, 'dist', path, 'global.js'), 'utf8')
  checkMain(`${pkg} main`, load('all'))

  const code = load('calendar-systems')
  checkData(pkg, code, ids)
  checkSize(pkg, code, 14000)
  const registered: string[] = []
  const ProtectedApi = {
    registerCalendarSystems(handles: { id: string }[]) {
      registered.push(...handles.map(handle => handle.id))
    },
  }
  runInNewContext(code, { FullCalendar: { ProtectedApi } })
  assert.deepEqual(registered.sort(), ids)
}

// Bundle the public module entries as a consumer would. The connector builds
// leave Temporal external, so measuring their dist files alone misses regressions.
for (const pkg of ['preact', 'react', 'vanilla', 'vanilla-w-react', 'web-component', 'vue3']) {
  const dist = join(packages, pkg, 'dist')
  const entries = JSON.parse(readFileSync(join(dist, 'package.json'), 'utf8')).exports
  const bundle = (file: string, name = '*') => buildSync({
    stdin: { contents: `export ${name} from '${file}'`, resolveDir: dist },
    bundle: true, write: false, format: 'esm',
  }).outputFiles[0].text
  const entry = entries['./calendar-systems'].default
  const all = bundle(entry)
  checkData(`${pkg} ESM all`, all, ids)
  checkSize(`${pkg} ESM all`, all, 15800)
  for (const [name, id] of Object.entries(systems)) {
    const code = bundle(entry, `{ ${name} }`)
    checkData(`${pkg} ESM ${id}`, code, [id])
    checkSize(`${pkg} ESM ${id}`, code, 12500)
  }
  for (const name of ['.', './all']) {
    checkMain(`${pkg} ESM ${name}`, bundle(entries[name].default))
  }
}
