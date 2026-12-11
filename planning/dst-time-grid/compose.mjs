import { chromium } from '/Users/adam/Code/fullcalendar-benchmarks/node_modules/playwright/index.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const s = n => 'data:image/png;base64,' + readFileSync(join(import.meta.dirname, 'shots', n)).toString('base64')
// crop boxes: [x, y, w, h] in source px
const libs = [
  ['sx', 'Schedule-X 4.9.1', [0, 80, 380, 400]],
  ['bry', 'Bryntum Calendar 7.3.7', [0, 80, 380, 420]],
  ['mobi', 'Mobiscroll (demo site)', [0, 40, 380, 280]],
]
const tile = (lib, label, [x, y, w, h], week) => `<figure><figcaption>${label}<br><small>${week === 'fall' ? 'Fall back: week of Sun Nov 1, 2026' : 'Spring forward: week of Sun Mar 8, 2026'}</small></figcaption><div style="width:${w}px;height:${h}px;overflow:hidden;border:1px solid #ccc"><img src="${s(`${lib}-${week}.png`)}" style="margin:-${y}px 0 0 -${x}px"></div></figure>`
const html = `<html><body style="margin:12px;font:13px system-ui;background:#fff">
<div style="margin-bottom:8px"><b>Fall:</b> A 00:30–01:30 EDT · B 01:30 EDT→01:30 EST (1 real hour) · C 01:00–02:00 EST (second 1 AM) · D Mon 01:30–02:30 · E Sat 01:00–03:00 &nbsp; <b>Spring:</b> P 01:30 EST→03:30 EDT (1 real hour) · Q 00:30–04:30 (3 real hours) · R Mon 02:00–03:00</div>
${['fall', 'spring'].map(w => `<div style="display:flex;gap:16px;align-items:flex-start;margin-bottom:14px">${libs.map(([l, n, c]) => tile(l, n, c, w)).join('')}</div>`).join('')}
</body></html>`
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1220, height: 1100 } })
await page.setContent(html)
await page.screenshot({ path: join(import.meta.dirname, 'shots', 'compare.png'), fullPage: true })
await browser.close()
