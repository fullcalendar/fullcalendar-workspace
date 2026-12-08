/*
After each navigation, which DOM mutations land in which animation frame (0 = synchronous, inside the
call). usage: node frames.mjs <playwrightPkgDir> <repoDir> [navCount]
*/
import { createRequire } from 'module'
import { writeFileSync } from 'fs'
import { join } from 'path'
const [pwDir, repo, navCnt = '10'] = process.argv.slice(2)
const require = createRequire(join(pwDir, 'package.json'))
const { chromium } = require('./index.js')
const std = join(repo, 'standard/packages/vanilla/dist')
const prem = join(repo, 'premium/packages/vanilla-scheduler/dist')
const html = `<!doctype html><html><head>
<link rel="stylesheet" href="file://${std}/skeleton.css">
<link rel="stylesheet" href="file://${std}/themes/classic/theme.css">
<link rel="stylesheet" href="file://${std}/themes/classic/palette.css">
<script src="file://${std}/all/global.js"></script>
<script src="file://${prem}/all/global.js"></script>
</head><body style="width:1200px"><div id="cal"></div></body></html>`
const pagePath = join(process.env.TMPDIR || '/tmp', 'fc-frames-' + Date.now() + '.html')
writeFileSync(pagePath, html)
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } })
await page.goto('file://' + pagePath)
const res = await page.evaluate(`(async () => {
  const ev = (n, days, res) => Array.from({ length: n }, (_, i) => ({ id: String(i), title: 'Event ' + i,
    start: '2024-01-' + String(1 + (i % days)).padStart(2, '0') + 'T' + String(8 + (i % 9)).padStart(2, '0') + ':00:00',
    end: '2024-01-' + String(1 + (i % days)).padStart(2, '0') + 'T' + String(9 + (i % 9)).padStart(2, '0') + ':30:00',
    ...(res ? { resourceId: 'r' + (i % res) } : {}) }))
  const el = document.getElementById('cal')
  const cal = new FullCalendar.Calendar(el, { schedulerLicenseKey: 'GPL-My-Project-Is-Open-Source',
    initialView: 'resourceTimelineWeek', initialDate: '2024-01-01',
    resources: Array.from({length:60},(_, i)=>({id:'r'+i,title:'R'+i})), events: ev(400, 7, 60) })
  cal.render()
  const settle = FullCalendar.ProtectedApi.whenSettled
  await settle()
  for (let i = 0; i < 4; i++) { i % 2 ? cal.prev() : cal.next(); await settle() }
  const describe = (node) => {
    let n = node.nodeType === 1 ? node : node.parentElement
    let parts = []
    while (n && n !== el && parts.length < 3) {
      parts.push(n.getAttribute('data-fc-part') || n.tagName.toLowerCase())
      n = n.parentElement
    }
    return parts.join('<')
  }
  const navs = []
  for (let i = 0; i < ${navCnt}; i++) {
    let frame = 0
    const byFrame = {}
    const mo = new MutationObserver((records) => {
      for (const r of records) {
        const key = r.type + (r.type === 'attributes' ? ':' + r.attributeName : '') + ' ' + describe(r.target)
        const f = (byFrame[frame] ||= {})
        f[key] = (f[key] || 0) + 1
      }
    })
    mo.observe(el, { subtree: true, childList: true, attributes: true, characterData: true })
    let ticking = true
    const tick = () => { if (ticking) { frame++; requestAnimationFrame(tick) } }
    requestAnimationFrame(tick)
    const t0 = performance.now()
    i % 2 ? cal.prev() : cal.next()
    mo.takeRecords().length // flush sync records into frame 0
    await settle()
    const t1 = performance.now()
    ticking = false
    await new Promise((r) => setTimeout(r, 0))
    mo.disconnect()
    navs.push({ settleMs: Math.round(t1 - t0), frames: frame, byFrame })
  }
  return navs
})()`)
await browser.close()
for (const nav of res) {
  const frames = Object.keys(nav.byFrame).map(Number).sort((a, b) => a - b)
  console.log(`settle ${nav.settleMs}ms, frames ticked ${nav.frames}, mutation frames [${frames.join(', ')}]`)
}
// the mutations in each nav's frames after the first one with mutations
const late = {}
for (const nav of res) {
  const frames = Object.keys(nav.byFrame).map(Number).sort((a, b) => a - b)
  for (const f of frames.slice(1)) {
    for (const [k, c] of Object.entries(nav.byFrame[f])) {
      late['frame ' + f + ': ' + k] = (late['frame ' + f + ': ' + k] || 0) + c
    }
  }
}
console.log('-- mutations after the first mutating frame (summed over navigations):')
for (const [k, c] of Object.entries(late).sort((a, b) => b[1] - a[1]).slice(0, 25)) {
  console.log(String(c).padStart(6), k)
}
