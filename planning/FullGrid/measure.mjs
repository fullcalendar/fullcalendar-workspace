import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const { buildSync, version } = createRequire(resolve('scripts/package.json'))('esbuild')
const tests = 'premium/packages/vanilla-scheduler-tests'
const { chromium } = createRequire(resolve(tests, 'package.json'))('playwright')
const out = resolve(process.argv[2])
const root = resolve(process.argv[3] || '.')
const resolveDir = resolve(root, tests)
const dist = resolve(root, 'standard/packages/vanilla/dist')
const standard = ['daygrid', 'timegrid', 'multimonth', 'list']
const scheduler = ['timeline', 'resource-timeline', 'resource-daygrid', 'resource-timegrid']
const combinations = [
  ...standard, ...scheduler, 'daygrid+scrollgrid', 'timegrid+scrollgrid',
  'daygrid+timegrid', 'resource-timeline+adaptive', 'timegrid+resource-timeline+adaptive',
]

function bundle(contents, format) {
  return buildSync({
    stdin: { contents, resolveDir },
    bundle: true,
    format,
    target: 'es2020',
    minify: true,
    write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
  }).outputFiles[0]
}

function plugin(name) {
  return (standard.includes(name) ? 'fullcalendar/' : 'fullcalendar-scheduler/') + name
}

mkdirSync(out, { recursive: true })
const sizes = {}
for (const key of combinations) {
  const exports = key.split('+').map((name, i) =>
    `export { default as p${i} } from '${plugin(name)}'`)
  const js = bundle("export { Calendar } from 'fullcalendar'\n" + exports.join('\n'), 'esm')
  sizes[key] = gzipSync(js.contents).length
}
const css = readFileSync(resolve(dist, 'skeleton.css'))
const report = { node: process.version, esbuild: version, skeleton: css.length, skeletonGzip: gzipSync(css).length, sizes }
writeFileSync(resolve(out, 'sizes.json'), JSON.stringify(report, null, 2) + '\n')

const browser = await chromium.launch()
try {
  console.log(browser.version(), report)
  const page = await browser.newPage({ viewport: { width: 960, height: 640 }, timezoneId: 'UTC', locale: 'en-US' })
  await page.setContent('<!doctype html><style>body { margin:20px; font:14px Arial }</style><div id="calendar"></div>')
  for (const path of ['skeleton.css', 'themes/classic/palette.css', 'themes/classic/theme.css']) {
    await page.addStyleTag({ path: resolve(dist, path) })
  }
  await page.addScriptTag({ content: bundle(`
    import { Calendar } from 'fullcalendar'
    import { whenSettled } from 'fullcalendar/protected-api'
    import classic from 'fullcalendar/themes/classic'
    ${[...standard, ...scheduler].map(name => `import ${name.replace('-', '')} from '${plugin(name)}'`).join('\n')}
    window.show = async initialView => {
      window.current?.destroy()
      window.current = new Calendar(document.getElementById('calendar'), {
        plugins: [classic, daygrid, timegrid, multimonth, list, timeline, resourcetimeline, resourcedaygrid, resourcetimegrid],
        initialView, initialDate: '2027-03-30', now: '2027-03-30T10:00:00', height: 600,
        resources: [{ id: 'a', title: 'West', children: [{ id: 'b', title: 'Room 101' }] }, { id: 'c', title: 'East' }],
        events: [
          { resourceId: 'a', title: 'Conference', start: '2027-03-29', end: '2027-04-02' },
          { resourceId: 'b', title: 'Design', start: '2027-03-30T09:00', end: '2027-03-30T11:00' },
          { resourceId: 'b', title: 'Review', start: '2027-03-30T10:00', end: '2027-03-30T12:00' },
        ],
      })
      window.current.render()
      await whenSettled()
    }
  `, 'iife').text })
  for (const view of ['dayGridMonth', 'timeGridWeek', 'timelineWeek', 'resourceTimelineDay', 'resourceTimeGridDay', 'resourceDayGridDay', 'multiMonthYear']) {
    await page.evaluate(name => window.show(name), view)
    await page.getByText('Design', { exact: true }).first().waitFor({ state: 'attached', timeout: 3000 })
    await page.screenshot({ path: resolve(out, view + '.png') })
  }
} finally {
  await browser.close()
}
