import { createRequire } from 'node:module'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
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

for (const dir of [dist, resolve(root, 'premium/packages/vanilla-scheduler/dist')]) {
  const chunks = readdirSync(resolve(dir, 'chunks')).filter(name => name.endsWith('.js'))
  if (!chunks.length || chunks.some(name => !/^[a-f0-9]{8}\.js$/.test(name))) {
    throw new Error('Expected package builds with hashed chunks in ' + dir)
  }
}

mkdirSync(out, { recursive: true })
const sizes = {}
const raw = {}
for (const key of combinations) {
  const exports = key.split('+').map((name, i) =>
    `export { default as p${i} } from '${plugin(name)}'`)
  const js = bundle("export { Calendar } from 'fullcalendar'\n" + exports.join('\n'), 'esm')
  raw[key] = js.contents.length
  sizes[key] = gzipSync(js.contents).length
}
const css = readFileSync(resolve(dist, 'skeleton.css'))
const report = { node: process.version, esbuild: version, skeleton: css.length, skeletonGzip: gzipSync(css).length, sizes, raw }
writeFileSync(resolve(out, 'sizes.json'), JSON.stringify(report, null, 2) + '\n')

if (process.argv.includes('--sizes-only')) {
  process.exit(0)
}
const browser = await chromium.launch(process.argv.includes('--gutters') ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {})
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
      const counts = {}
      const hooks = {}
      for (const name of ['eventContent', 'resourceCellContent', 'resourceLaneDidMount', 'resourceLaneWillUnmount', 'slotHeaderContent', 'moreLinkContent', 'dayCellTopContent']) {
        hooks[name] = () => {
          counts[name] = (counts[name] || 0) + 1
          return true
        }
      }
      window.current?.destroy()
      window.current = new Calendar(document.getElementById('calendar'), {
        ...hooks,
        plugins: [classic, daygrid, timegrid, multimonth, list, timeline, resourcetimeline, resourcedaygrid, resourcetimegrid],
        initialView, initialDate: '2027-03-30', now: '2027-03-30T10:00:00', height: 600,
        ...(initialView === 'timelineWeek' ? {
          slotDuration: { days: 1 }, slotHeaderFormat: [{ month: 'long' }, { week: 'short' }, { weekday: 'short' }],
        } : {}),
        ...(initialView === 'timelineDay' ? { nowIndicator: true } : {}),
        resources: [{ id: 'a', title: 'West', children: [{ id: 'b', title: 'Room 101' }] }, { id: 'c', title: 'East' }],
        events: [
          { resourceId: 'a', title: 'Conference', start: '2027-03-29', end: '2027-04-02' },
          { resourceId: 'b', title: 'Design', start: '2027-03-30T09:00', end: '2027-03-30T11:00' },
          { resourceId: 'b', title: 'Review', start: '2027-03-30T10:00', end: '2027-03-30T12:00' },
        ],
      })
      window.current.render()
      await whenSettled()
      return counts
    }
  `, 'iife').text })
  const counts = {}
  for (const view of ['timelineDay', 'dayGridMonth', 'timeGridWeek', 'timelineWeek', 'resourceTimelineDay', 'resourceTimeGridDay', 'resourceDayGridDay', 'multiMonthYear']) {
    counts[view] = await page.evaluate(name => window.show(name), view)
    await page.getByText('Design', { exact: true }).first().waitFor({ state: 'attached', timeout: 3000 })
    if (view.startsWith('timeline')) {
      const visible = await page.getByText('Design', { exact: true }).first().evaluate(el =>
        new Promise(resolve => {
          const observer = new IntersectionObserver(([entry]) => {
            observer.disconnect()
            resolve(entry.isIntersecting)
          })
          observer.observe(el)
        }))
      if (!visible) {
        throw new Error(view + ' has no visible Design event')
      }
    }
    if (view === 'timelineWeek') {
      for (const text of ['March', 'April', 'W 13']) {
        await page.getByText(text, { exact: true }).first().waitFor({ state: 'visible', timeout: 3000 })
      }
    }
    await page.screenshot({ path: resolve(out, view + '.png') })
  }
  writeFileSync(resolve(out, 'screen-counts.json'), JSON.stringify(counts, null, 2) + '\n')
} finally {
  await browser.close()
}
