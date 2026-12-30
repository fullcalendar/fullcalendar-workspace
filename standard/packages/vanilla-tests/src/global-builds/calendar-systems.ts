import { expect, it } from 'vitest'
import { appendTestElement } from '../lib/calendar'
import { getGlobalFullCalendar, loadScript } from '../lib/global-build'

it('registers alternate calendar IDs for script users without changing the default', async () => {
  await loadScript(new URL('../../node_modules/fullcalendar/all/global.js', import.meta.url))
  await loadScript(new URL('../../node_modules/fullcalendar/calendar-systems/global.js', import.meta.url))
  const FullCalendar = getGlobalFullCalendar()
  const el = appendTestElement(document.createElement('div'))
  const calendar = new FullCalendar.Calendar(el, { initialDate: '2024-03-25', timeZone: 'UTC' })
  calendar.render()
  try {
    await expect.poll(() => calendar.view.currentStart.toISOString()).toBe('2024-03-01T00:00:00.000Z')
    calendar.setOption('calendarSystem', 'persian')
    await expect.poll(() => el.textContent).toContain('Farvardin')
    expect(calendar.view.currentStart).toEqual(new Date('2024-03-20'))
    calendar.setOption('calendarSystem', 'islamic-civil')
    await expect.poll(() => calendar.view.currentStart.toISOString()).toBe('2024-03-11T00:00:00.000Z')
  } finally {
    calendar.destroy()
  }
})
