import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const { buildSync } = createRequire(resolve('scripts/package.json'))('esbuild')
const tests = 'premium/packages/vanilla-scheduler-tests'
const { chromium } = createRequire(resolve(tests, 'package.json'))('playwright')
const root = resolve(process.argv[2] || '.')
const resolveDir = resolve(root, tests)
const dist = resolve(root, 'standard/packages/vanilla/dist')
const bundle = buildSync({
  stdin: { resolveDir, contents: `
    import { Calendar } from 'fullcalendar'
    import { whenSettled } from 'fullcalendar/protected-api'
    import classic from 'fullcalendar/themes/classic'
    import resourceTimeline from 'fullcalendar-scheduler/resource-timeline'
    window.settle = whenSettled
    window.start = () => {
      const hooks = {}
      for (const name of ['eventContent', 'resourceCellContent', 'resourceLaneDidMount', 'resourceLaneWillUnmount', 'moreLinkContent']) {
        hooks[name] = () => {
          window.counts[name] = (window.counts[name] || 0) + 1
          return true
        }
      }
      window.calendar = new Calendar(document.querySelector('main'), {
        ...hooks,
        plugins: [classic, resourceTimeline], initialView: 'resourceTimelineDay',
        height: 320, initialDate: '2027-03-30', virtualization: true,
        resourceExpanderClass: 'expander', resourceLaneClass: 'lane',
        resourceGroupField: 'wing',
        resources: Array.from({ length: 150 }, (_, i) => ({ id: String(i), title: 'Room ' + i, wing: i < 75 ? 'A' : 'B' })),
        events: Array.from({ length: 6 }, (_, i) => ({
          resourceId: '0', title: 'Booking ' + i, start: '2027-03-30T09:00', end: '2027-03-30T11:00',
        })),
      })
      window.calendar.render()
    }
  ` },
  bundle: true, write: false, define: { 'process.env.NODE_ENV': '"production"' },
}).outputFiles[0].text
// Count real placement calls in the in-memory control and candidate bundles.
const instrumented = bundle.replace(/function buildTimelineSegPlacements\([^)]*\) \{/, '$& window.counts.placements++')
if (instrumented === bundle) {
  throw Error('Missing placement entry')
}
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 640 }, timezoneId: 'UTC' })
  await page.setContent('<!doctype html><style>body { font:14px Arial }</style><main></main>')
  for (const path of ['skeleton.css', 'themes/classic/palette.css', 'themes/classic/theme.css']) {
    await page.addStyleTag({ path: resolve(dist, path) })
  }
  await page.addScriptTag({ content: instrumented })
  const session = await page.context().newCDPSession(page)
  await session.send('Performance.enable')
  const layouts = async () => (await session.send('Performance.getMetrics')).metrics.find(m => m.name === 'LayoutCount').value
  const result = {}
  for (const step of ['mount', 'away', 'return', 'limit', 'unlimit', 'collapse', 'expand']) {
    const before = await layouts()
    await page.evaluate(action => {
      window.counts = { placements: 0 }
      window.frames = []
      function sample() {
        const lane = document.querySelector('.lane[data-resource-id="0"]')
        if (lane) {
          const { top, height } = lane.getBoundingClientRect()
          window.frames.push({ top, height })
        }
        window.frame = requestAnimationFrame(sample)
      }
      window.frame = requestAnimationFrame(sample)
      if (action === 'mount') {
        window.start()
      } else if (action === 'away' || action === 'return') {
        let el = document.querySelector('.lane')
        while (!['auto', 'scroll'].includes(getComputedStyle(el).overflowY)) {
          el = el.parentElement
        }
        el.scrollTop = action === 'away' ? el.scrollHeight : 0
      } else if (action === 'limit' || action === 'unlimit') {
        window.calendar.setOption('eventMaxStack', action === 'limit' ? 2 : 10)
      }
    }, step)
    if (step === 'collapse' || step === 'expand') {
      await page.locator('.expander:visible').first().click()
    }
    const stats = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      await window.settle()
      await new Promise(requestAnimationFrame)
      cancelAnimationFrame(window.frame)
      return { ...window.counts, firstMounted: Boolean(document.querySelector('.lane[data-resource-id="0"]')), frames: window.frames.filter((f, i, all) =>
        !i || f.height !== all[i - 1].height || f.top !== all[i - 1].top) }
    })
    result[step] = { ...stats, layouts: await layouts() - before }
  }
  if (!result.away.resourceLaneWillUnmount || !result.return.frames.length || !result.limit.moreLinkContent ||
      result.collapse.firstMounted || !result.expand.firstMounted) {
    throw Error('Missing transition ' + JSON.stringify(result))
  }
  console.log(JSON.stringify(result, null, 2))
} finally {
  await browser.close()
}
