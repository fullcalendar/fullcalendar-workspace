import { Calendar } from '@bryntum/calendar'
import '@bryntum/calendar/calendar.css'
import '@bryntum/calendar/stockholm-light.css'
import { WEEKS, week } from './events.js'
const tz = new URLSearchParams(location.search).get('tz') // null = browser-local
const w = WEEKS[week]
window.cal = new Calendar({
  appendTo: 'c', width: 1100, height: 900, date: new Date(w.date + 'T12:00:00'), weekStartDay: 0, mode: new URLSearchParams(location.search).get('view') === 'day' ? 'day' : 'week', sidebar: false,
  ...(tz ? { timeZone: tz } : {}),
  modes: { day: { hourHeight: 100, dayStartTime: 0, dayEndTime: 24, visibleStartTime: 0, showCurrentTime: false }, month: false, year: false, agenda: false, week: { hourHeight: 100, dayStartTime: 0, dayEndTime: 24, visibleStartTime: 0, showCurrentTime: false } },
  events: w.events.map(e => ({ id: e.id, name: e.title, startDate: new Date(e.start), endDate: new Date(e.end) })),
})
window.__ready = true
