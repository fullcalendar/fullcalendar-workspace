import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const { chromium } = createRequire(resolve('premium/packages/vanilla-scheduler-tests/package.json'))('playwright')
const browser = await chromium.launch()
try {
  const pages = []
  for (const root of [process.argv[2], '.']) {
    const page = await browser.newPage({ viewport: { width: 1380, height: 900 }, timezoneId: 'UTC' })
    await page.setContent('<!doctype html><style>body { margin: 8px; font: 14px Arial }</style><div id="calendar"></div>')
    const dist = resolve(root, 'standard/packages/vanilla/dist')
    for (const path of ['skeleton.css', 'themes/classic/palette.css', 'themes/classic/theme.css']) {
      await page.addStyleTag({ path: resolve(dist, path) })
    }
    for (const path of ['standard/packages/vanilla/dist/all', 'premium/packages/vanilla-scheduler/dist/all', 'standard/packages/vanilla/dist/themes/classic']) {
      await page.addScriptTag({ path: resolve(root, path, 'global.js') })
    }
    const session = await page.context().newCDPSession(page)
    await session.send('Performance.enable')
    async function taskMs() {
      const { metrics } = await session.send('Performance.getMetrics')
      return metrics.find(m => m.name === 'TaskDuration').value * 1000
    }
    pages.push(async initialView => {
      await page.bringToFront()
      await page.evaluate(() => window.current?.destroy())
      const before = await taskMs()
      const start = await page.evaluate(async initialView => {
        const month = initialView === 'multiMonthYear'
        window.current = new FullCalendar.Calendar(document.getElementById('calendar'), {
          initialView, initialDate: '2025-01-02', height: 810, editable: true, scrollTime: '07:00',
          dayMinWidth: initialView === 'resourceTimeGridDay' ? 125 : undefined,
          resources: month ? [] : Array.from({ length: 60 }, (_, i) => ({ id: String(i), title: 'Room ' + i })),
          eventClass: 'booking', events: [{
            resourceId: '0', title: 'Test', start: month ? '2025-01-02' : '2025-01-02T09:00',
          }],
        })
        window.current.render()
        await FullCalendar.ProtectedApi.whenSettled()
        const rect = document.querySelector('.booking').getBoundingClientRect()
        return [rect.x + rect.width / 2, rect.y + rect.height / 2]
      }, initialView)
      const mount = await taskMs() - before
      await page.mouse.move(...start)
      await page.mouse.down()
      await page.mouse.move(start[0] + 15, start[1], { steps: 2 })
      await page.evaluate(() => FullCalendar.ProtectedApi.whenSettled())
      const dragStart = await taskMs()
      await page.mouse.move(start[0] + 115, start[1], { steps: 6 })
      const mirrors = await page.evaluate(async () => {
        await FullCalendar.ProtectedApi.whenSettled()
        return document.querySelectorAll('.booking').length
      })
      const drag = await taskMs() - dragStart
      await page.mouse.up()
      await page.evaluate(() => FullCalendar.ProtectedApi.whenSettled())
      return { mount, drag, mirrors }
    })
  }
  for (const view of ['multiMonthYear', 'resourceTimeGridDay', 'resourceTimelineDay']) {
    const results = [[], []]
    for (let i = 0; i < 10; i++) {
      for (const index of i % 2 ? [1, 0] : [0, 1]) {
        const sample = await pages[index](view)
        if (i) {
          results[index].push(sample)
        }
      }
    }
    console.log(view, results.map(samples => Object.fromEntries(['mount', 'drag', 'mirrors'].map(key =>
      [key, +samples.map(s => s[key]).sort((a, b) => a - b)[4].toFixed(1)]))))
  }
} finally {
  await browser.close()
}
