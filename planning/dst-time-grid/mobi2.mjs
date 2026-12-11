import { chromium } from '/Users/adam/Code/fullcalendar-benchmarks/node_modules/playwright/index.mjs'
import { WEEKS } from './events-data.mjs'
import { join } from 'node:path'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, timezoneId: 'America/New_York', locale: 'en-US' })
const page = await ctx.newPage()
await page.goto('https://demo.mobiscroll.com/javascript/eventcalendar/setting-the-timezone', { waitUntil: 'networkidle', timeout: 45000 })
console.log(await page.evaluate(() => {
  const els = [...document.querySelectorAll('.mbsc-eventcalendar')]
  return { n: els.length, getInst: typeof window.mobiscroll.getInst, ids: els.map(e => e.id || e.parentElement.id) }
}))
for (const week of ['fall', 'spring']) {
  const w = WEEKS[week]
  const r = await page.evaluate(({ w }) => {
    const el = document.querySelector('.mbsc-eventcalendar')
    const inst = window.mobiscroll.getInst(el)
    el.style.cssText = 'position:fixed;left:0;top:0;width:1100px;height:900px;z-index:99999;background:#fff'
    inst.setOptions({ timezonePlugin: window.mobiscroll.dayjsTimezone, dataTimezone: 'utc', displayTimezone: 'America/New_York', height: 900,
      view: { schedule: { type: 'week', startDay: 0, endDay: 6, startTime: '00:00', endTime: '24:00' } },
      selectedDate: new Date(w.date + 'T12:00:00'), clickToCreate: false, dragToMove: false, resources: null,
      data: w.events.map(e => ({ id: e.id, title: e.title, start: e.start, end: e.end })) })
        return Object.keys(inst.props || {}).slice(0, 5)
  }, { w })
  await page.waitForTimeout(1500)
  await page.evaluate(() => { for (const el of document.querySelectorAll('.mbsc-schedule-grid-scroll')) { el.scrollTop = 0 } })
  await page.waitForTimeout(500)
    const file = join(import.meta.dirname, 'shots', `mobi-${week}.png`)
  await page.screenshot({ path: file })
  console.log('shot', file, r)
}
await browser.close()
