import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

const { chromium } = createRequire(resolve('premium/packages/vanilla-scheduler-tests/package.json'))('playwright')
const output = resolve(process.argv[2])
mkdirSync(output, { recursive: true })
const browser = await chromium.launch()
try {
  for (const view of ['timeGridDay', 'resourceTimeGridDay', 'resourceTimelineDay', 'timeGridWeek']) {
    const page = await browser.newPage({ viewport: { width: 790, height: 680 }, timezoneId: 'UTC' })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setContent('<!doctype html><style>body { margin: 0; font: 14px Arial }</style><div id="calendar"></div>')
    const theme = view === 'timeGridWeek' ? 'breezy' : 'classic'
    const palette = theme === 'breezy' ? 'palettes/indigo.css' : 'palette.css'
    for (const file of ['skeleton.css', `themes/${theme}/${palette}`, `themes/${theme}/theme.css`]) {
      await page.addStyleTag({ path: resolve('standard/packages/vanilla/dist', file) })
    }
    for (const file of ['standard/packages/vanilla', 'premium/packages/vanilla-scheduler']) {
      await page.addScriptTag({ path: resolve(file, 'dist/all/global.js') })
    }
    await page.addScriptTag({ path: resolve('standard/packages/vanilla/dist/themes', theme, 'global.js') })
    await page.evaluate(async initialView => {
      const timeline = initialView === 'resourceTimelineDay'
      const stack = initialView === 'timeGridWeek'
      const calendar = new FullCalendar.Calendar(document.getElementById('calendar'), {
        eventPrintLayout: stack ? 'stack' : 'auto',
        businessHours: stack,
        backgroundEventDidMount({ el }) {
          el.dataset.printBackground = 'true'
        },
        timedText: 'TimedMarker',
        initialView, initialDate: '2025-01-01', height: 640, scrollTime: '06:00',
        resourceColumns: [{ field: 'wing', group: true, width: 80 }, { field: 'title', width: '25%' }],
        resources: [{ id: 'a', wing: 'West', title: 'First' }, { id: 'b', wing: 'West', title: 'Second' }],
        slotDuration: '01:00', slotMinHeight: 80, slotMinWidth: 70,
        slotLaneClass: 'screen-slot', slotHeaderClass: 'axis-label', eventClass: 'booking',
        events: stack ? [
          { title: 'Stacked', start: '2025-01-01T09:00' },
          { display: 'background', start: '2025-01-01T20:00', end: '2025-01-01T23:00' },
        ] : timeline ? Array.from({ length: 100 }, (_, index) => ({
          title: 'Band' + String(index).padStart(3, '0'), resourceId: 'a',
          start: '2025-01-01T07:00', end: '2025-01-01T12:00',
        })) : [
          { display: 'background', resourceId: 'a', start: '2025-01-01T05:00', end: '2025-01-01T06:00' },
          { title: 'Morning', resourceId: 'a', start: '2025-01-01T02:00' },
          { title: 'Evening', resourceId: 'b', start: '2025-01-01T21:00' },
        ],
      })
      calendar.render()
      await FullCalendar.ProtectedApi.whenSettled()
      window.addEventListener('beforeprint', () => {
        window.geometry = {
          outlines: Array.from(document.querySelectorAll('[data-print-background]')).filter(el => {
            const style = getComputedStyle(el)
            return el.offsetHeight && el.offsetWidth && parseFloat(style.borderTopWidth) > 0 &&
              style.borderTopStyle !== 'none' && style.borderTopColor !== 'rgba(0, 0, 0, 0)'
          }).length,
          rows: document.querySelectorAll('table > tbody > tr').length,
          headers: document.querySelectorAll('table > thead').length,
          slots: document.querySelectorAll('.screen-slot').length,
          events: Array.from(document.querySelectorAll('.booking')).filter(el => el.offsetHeight > 0).length,
        }
      })
    }, view)
    const path = resolve(output, view + '.pdf')
    await page.emulateMedia({ media: 'print' })
    await page.pdf({ path, format: 'A4', printBackground: true })
    const geometry = await page.evaluate(async () => {
      await FullCalendar.ProtectedApi.whenSettled()
      return { ...window.geometry, restored: Boolean(document.querySelector('.screen-slot')) }
    })
    assert.deepEqual(errors, [])
    const pages = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).trim().split('\f')
    const timeline = view === 'resourceTimelineDay'
    console.log(view, geometry, pages.length, 'pages')
    assert.deepEqual(geometry, {
      outlines: timeline || view === 'timeGridWeek' ? 0 : 1,
      rows: timeline ? 2 : 1, headers: timeline ? 1 : 0, slots: 0, events: timeline ? 100 : view === 'timeGridWeek' ? 1 : 2, restored: true,
    })
    if (view === 'timeGridWeek') {
      assert.equal(pages.length, 1)
      assert.match(pages[0], /Stacked/)
      assert.doesNotMatch(pages[0], /TimedMarker/)
    } else if (timeline) {
      assert.ok(pages.length > 1)
      const labels = pages.join('').match(/Band\d{3}/g)
      assert.equal(labels.length, 100)
      assert.equal(new Set(labels).size, 100)
      for (const pageText of pages) {
        assert.match(pageText, /6am\s+7am/)
      }
    } else {
      assert.ok(pages.length > 1)
      assert.match(pages[0], /Morning/)
      assert.match(pages[1], /9pm[^\n]*9:00\s+Evening/)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
