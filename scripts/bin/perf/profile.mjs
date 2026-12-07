/*
CPU profile (CDP) of 40 navigations in Chromium, against a checkout's built unminified script-tag bundles.
Prints time per action and the top functions by self time.
usage: node profile.mjs <playwrightPkgDir> <repoDir> daygrid|timegrid|timeline
  playwrightPkgDir: e.g. node_modules/.pnpm/playwright@1.58.1/node_modules/playwright
*/
import { createRequire } from 'module'
import { writeFileSync } from 'fs'
import { join } from 'path'
const [pwDir, repo, scenario] = process.argv.slice(2)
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
const pagePath = join(process.env.TMPDIR || '/tmp', 'fc-profile-' + Date.now() + '.html')
writeFileSync(pagePath, html)
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } })
await page.goto('file://' + pagePath)
const client = await page.context().newCDPSession(page)
const setup = {
  daygrid: `{ initialView: 'dayGridMonth', initialDate: '2024-01-10', dayMaxEvents: true, events: ev(300, 28) }`,
  timegrid: `{ initialView: 'timeGridWeek', initialDate: '2024-01-03', events: ev(150, 7) }`,
  timeline: `{ schedulerLicenseKey: 'GPL-My-Project-Is-Open-Source', initialView: 'resourceTimelineWeek', initialDate: '2024-01-01', resources: Array.from({length:60},(_, i)=>({id:'r'+i,title:'R'+i})), events: ev(400, 7, 60) }`,
}[scenario]
await page.evaluate(`
  window.ev = (n, days, res) => Array.from({ length: n }, (_, i) => ({ id: String(i), title: 'Event ' + i,
    start: '2024-01-' + String(1 + (i % days)).padStart(2, '0') + 'T' + String(8 + (i % 9)).padStart(2, '0') + ':00:00',
    end: '2024-01-' + String(1 + (i % days)).padStart(2, '0') + 'T' + String(9 + (i % 9)).padStart(2, '0') + ':30:00',
    ...(res ? { resourceId: 'r' + (i % res) } : {}) }))
  window.cal = new FullCalendar.Calendar(document.getElementById('cal'), ${setup}); cal.render()
  window.frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
`)
await page.evaluate(`(async () => { for (let i = 0; i < 6; i++) { i % 2 ? cal.prev() : cal.next(); await frame() } })()`)
await client.send('Profiler.enable'); await client.send('Profiler.setSamplingInterval', { interval: 50 })
await client.send('Profiler.start')
const syncMs = await page.evaluate(`(async () => { let t = 0; for (let i = 0; i < 40; i++) { const t0 = performance.now(); i % 2 ? cal.prev() : cal.next(); t += performance.now() - t0; await frame() } return t / 40 })()`)
const { profile } = await client.send('Profiler.stop')
await browser.close()
// self time per function
const dt = {}; const ids = profile.samples; const deltas = profile.timeDeltas
const byId = new Map(profile.nodes.map((n) => [n.id, n]))
const self = new Map()
for (let i = 0; i < ids.length; i++) { self.set(ids[i], (self.get(ids[i]) || 0) + (deltas[i] || 0)) }
const agg = new Map(); let total = 0
for (const [id, us] of self) {
  const n = byId.get(id); const cf = n.callFrame
  const file = cf.url.split('/').slice(-3).join('/')
  if (cf.functionName === '(idle)' || cf.functionName === '(program)') { continue }
  const key = (cf.functionName || '(anon)') + ' @ ' + (file.includes('dist') ? file.replace(/.*dist\//, '') : file || cf.url) + (cf.url.includes('global.js') ? ':' + cf.lineNumber : '')
  agg.set(key, (agg.get(key) || 0) + us); total += us
}
const top = [...agg].sort((a, b) => b[1] - a[1]).slice(0, 30)
console.log(`SCENARIO ${scenario} sync/action ${syncMs.toFixed(2)}ms, sampled non-idle ${(total / 1000).toFixed(0)}ms`)
for (const [k, us] of top) { console.log(`${(us / 1000).toFixed(1).padStart(7)}ms  ${k}`) }
