import { chromium } from '/Users/adam/Code/fullcalendar-benchmarks/node_modules/playwright/index.mjs'
import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { WEEKS } from './events-data.mjs'
const dist = join(import.meta.dirname, 'dist'), out = join(import.meta.dirname, 'shots')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' }
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, timezoneId: 'America/New_York', locale: 'en-US' })
await ctx.route('http://dst.test/**', async route => {
  const p = new URL(route.request().url()).pathname
  try { route.fulfill({ body: await readFile(join(dist, p)), contentType: types[extname(p)] || 'application/octet-stream' }) } catch { route.fulfill({ status: 404 }) }
})
// hour labels in the left time axis, top to bottom, with their y and the gap to the next
const readLabels = () => {
  const re = /^\d{1,2}(:\d\d)?\s?(AM|PM|am|pm)$/
  const items = []
  for (const el of document.querySelectorAll('body *')) {
    const t = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()
    if (!re.test(t)) { continue }
    const r = el.getBoundingClientRect()
    if (r.left > 120 || r.width === 0) { continue }
    items.push({ t, y: Math.round(r.top + window.scrollY) })
  }
  items.sort((a, b) => a.y - b.y)
  return items.map((it, i) => `${it.t}@${it.y}` + (items[i + 1] ? `(+${items[i + 1].y - it.y})` : '')).join(' ')
}
const scrollTop = () => { for (const el of document.querySelectorAll('.sx__view-container, .b-vertical-overflow, .b-dayview-content, .mbsc-schedule-grid-scroll')) { el.scrollTop = 0 } }
for (const lib of ['sx', 'bry']) {
  for (const week of ['fall', 'spring']) {
    const page = await ctx.newPage()
    await page.goto(`http://dst.test/${lib}.html?week=${week}&view=day`)
    await page.waitForFunction(() => window.__ready, null, { timeout: 15000 })
    await page.waitForTimeout(1500); await page.evaluate(scrollTop); await page.waitForTimeout(400)
    console.log(`${lib} ${week} day:`, await page.evaluate(readLabels))
    await page.screenshot({ path: join(out, `${lib}-${week}-day.png`) })
    await page.close()
  }
}
const page = await ctx.newPage()
await page.goto('https://demo.mobiscroll.com/javascript/eventcalendar/setting-the-timezone', { waitUntil: 'networkidle', timeout: 45000 })
for (const week of ['fall', 'spring']) {
  const w = WEEKS[week]
  await page.evaluate(({ w }) => {
    const el = document.querySelector('.mbsc-eventcalendar')
    el.style.cssText = 'position:fixed;left:0;top:0;width:1100px;height:900px;z-index:99999;background:#fff'
    window.mobiscroll.getInst(el).setOptions({ timezonePlugin: window.mobiscroll.dayjsTimezone, dataTimezone: 'utc', displayTimezone: 'America/New_York', height: 900,
      view: { schedule: { type: 'day', startTime: '00:00', endTime: '24:00' } }, selectedDate: new Date(w.date + 'T12:00:00'), clickToCreate: false, dragToMove: false, resources: null,
      data: w.events.map(e => ({ id: e.id, title: e.title, start: e.start, end: e.end })) })
  }, { w })
  await page.waitForTimeout(1500); await page.evaluate(scrollTop); await page.waitForTimeout(400)
  console.log(`mobi ${week} day:`, await page.evaluate(readLabels))
  await page.screenshot({ path: join(out, `mobi-${week}-day.png`) })
}
await browser.close()
