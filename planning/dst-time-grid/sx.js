import 'temporal-polyfill/global'
import { createCalendar, createViewWeek, createViewDay } from '@schedule-x/calendar'
import '@schedule-x/theme-default/dist/calendar.css'
import { WEEKS, week } from './events.js'
const { Temporal } = globalThis
const tz = new URLSearchParams(location.search).get('tz') || 'America/New_York'
const w = WEEKS[week]
document.getElementById('c').style.setProperty('--sx-calendar-height', '900px')
const cal = createCalendar({
  views: [new URLSearchParams(location.search).get('view') === 'day' ? createViewDay() : createViewWeek()], selectedDate: Temporal.PlainDate.from(w.date), firstDayOfWeek: 7, timezone: tz, locale: 'en-US', isResponsive: false,
  weekOptions: { gridHeight: 2400 }, dayBoundaries: { start: '00:00', end: '24:00' },
  events: w.events.map(e => ({ id: e.id, title: e.title, start: Temporal.Instant.from(e.start).toZonedDateTimeISO(tz), end: Temporal.Instant.from(e.end).toZonedDateTimeISO(tz) })),
})
cal.render(document.getElementById('c'))
window.__ready = true
