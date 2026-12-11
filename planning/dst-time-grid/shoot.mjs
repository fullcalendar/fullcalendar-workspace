import { chromium } from '/Users/adam/Code/fullcalendar-benchmarks/node_modules/playwright/index.mjs'
import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
const dist = join(import.meta.dirname, 'dist'), out = join(import.meta.dirname, 'shots')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' }
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, timezoneId: 'America/New_York', locale: 'en-US' })
await ctx.route('http://dst.test/**', async route => {
  const p = new URL(route.request().url()).pathname
  try { route.fulfill({ body: await readFile(join(dist, p)), contentType: types[extname(p)] || 'application/octet-stream' }) } catch { route.fulfill({ status: 404 }) }
})
const runs = process.argv.slice(2)
for (const r of runs) {
  const [lib, week, tz] = r.split(':')
  const page = await ctx.newPage()
  page.on('pageerror', e => console.log(r, 'pageerror', e.message))
  await page.goto(`http://dst.test/${lib}.html?week=${week}${tz ? '&tz=' + tz : ''}`)
  await page.waitForFunction(() => window.__ready, null, { timeout: 15000 })
  await page.waitForTimeout(1500)
  await page.evaluate(() => { for (const el of document.querySelectorAll('.sx__view-container, .b-vertical-overflow, .b-dayview-content, .b-calendar-days')) { el.scrollTop = 0 } })
  await page.waitForTimeout(500)
  const file = join(out, `${lib}-${week}${tz ? '-' + tz.replace('/', '_') : ''}.png`)
  await page.screenshot({ path: file })
  console.log('shot', file)
  await page.close()
}
await browser.close()
