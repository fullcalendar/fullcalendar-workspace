import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const { buildSync } = createRequire(resolve('scripts/package.json'))('esbuild')
const baseline = JSON.parse(readFileSync(new URL('baseline/sizes.json', import.meta.url)))
const vertical = "export { VerticalGrid } from 'fullcalendar/fullgrid/vertical'"
const calendar = "export { Calendar } from 'fullcalendar'"
const entries = {
  calendar,
  vertical,
  'calendar+vertical': calendar + '\n' + vertical,
  daygrid: calendar + "\nexport { default as p0 } from 'fullcalendar/daygrid'",
  timegrid: calendar + "\nexport { default as p0 } from 'fullcalendar/timegrid'",
}
for (const [key, contents] of Object.entries(entries)) {
  const result = buildSync({
    stdin: { contents, resolveDir: resolve('premium/packages/vanilla-scheduler-tests') },
    bundle: true,
    format: 'esm',
    target: 'es2020',
    minify: true,
    write: false,
    metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  const bytes = gzipSync(result.outputFiles[0].contents).length
  const delta = bytes - baseline.sizes[key]
  console.log(key, bytes, Number.isFinite(delta) ? 'delta ' + delta : '')
  if (delta > 20000) {
    process.exitCode = 1
  }
  if (key === 'vertical') {
    const modules = Object.keys(result.metafile.inputs)
    // Rollup can move optional implementations to hashed shared chunks.
    if (modules.some(path => path.endsWith('.js') && (
      /fullgrid\/(two-axis|tree|print|keyboard)\.js$/.test(path) ||
      /class (ScrollerSyncer|Virtualizer)\b|function (useGridScroll|Grid|PrintGrid|useGridKeyboard)\b/.test(readFileSync(path, 'utf8'))
    ))) {
      throw new Error('Unexpected optional dependency in VerticalGrid')
    }
  }
}

// Inspect the emitted implementation too. A facade may re-export its
// symbols from hashed chunks, and two runtimes could each supply a copy.
for (const suffix of ['', '-w-react']) {
  for (const combo of Object.keys(baseline.sizes)) {
    const exports = combo.split('+').map((name, i) => {
      const premium = !['daygrid', 'timegrid', 'multimonth', 'list'].includes(name)
      const pkg = 'fullcalendar' + (premium ? '-scheduler' : '') + suffix
      return `export { default as p${i} } from '${pkg}/${name}'`
    })
    const result = buildSync({
      stdin: {
        contents: `export { Calendar } from 'fullcalendar${suffix}'\n` + exports.join('\n'),
        resolveDir: resolve('premium/packages/vanilla-scheduler-tests'),
      },
      bundle: true,
      format: 'esm',
      target: 'es2020',
      write: false,
      define: { 'process.env.NODE_ENV': '"production"' },
    })
    const js = result.outputFiles[0].text
    const timeline = combo.includes('timeline')
    const checks = [
      [/new ResizeObserver\(/g, 1],
      [/function PrintGrid\d*\(/g, Number(combo.includes('adaptive'))],
      [/function projectTree\d*\(/g, Number(combo.includes('resource-timeline'))],
      [/function Grid\d*\(/g, Number(timeline || combo.includes('scrollgrid'))],
      [/function useGridKeyboard\d*\(/g, Number(combo.includes('resource-timeline'))],
    ]
    for (const [pattern, expected] of checks) {
      const count = js.match(pattern)?.length ?? 0
      if (count !== expected) {
        console.error(combo + suffix, pattern, 'expected', expected, 'found', count)
        process.exitCode = 1
      }
    }
  }
}
