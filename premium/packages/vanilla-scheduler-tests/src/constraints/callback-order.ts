import { expect, it } from 'vitest'
import { CalendarOptions, EventInput } from 'fullcalendar'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { TimeGridModel } from '@fullcalendar-tests/standard/src/lib/models/time-grid'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

// Rows from planning/event-editing-plan.md. Keep these traces stable without promising a public order.
const from = '2026-01-05T09:00'
const to = '2026-01-05T11:00'
const options = {
  initialDate: '2026-01-05', editable: true, scrollTime: '07:00', slotDuration: '01:00',
  firstDay: 1, resources: [{ id: 'a' }],
}

const rows = [
  // R and B recur, r and b are single events. A plus means addEvent after initialization.
  [1, 'RB', 'rb'], [2, 'BR', 'b'], [3, 'rb', 'rb'], [4, 'Rb', 'b'], [5, 'bR', 'b'],
  [6, 'R+b', 'b'], [7, 'R+b', 'b'], [8, 'RB', 'rb'], [9, 'rB', 'rb'], [10, 'Rb', 'b'],
  [11, 'R+b', 'b'], [12, 'R+b', 'b'], [13, 'rb', 'rb'], [14, 'rb', 'rb'], [15, 'RB', 'rb'],
  [16, 'RB', 'rb'], [17, 'RB', 'rb'], [18, 'RB', 'b'], [19, 'RB', 'rb'], [20, 'RB', 'rb'],
] as const

it.each(rows)('overlap order, row %i (%s)', async (row, pattern, expected) => {
  const assigned = row <= 9 || row === 13 || row === 15
  const room = assigned ? { resourceId: 'a' } : {}
  const moving = { id: 'm', start: from, ...room }
  const others = [...pattern.replace('+', '')].map((letter): EventInput => ({
    id: letter.toLowerCase(), display: 'background',
    ...(letter.toLowerCase() === 'r' ? room : {}),
    ...(letter === letter.toUpperCase() ? { daysOfWeek: [1], startTime: '11:00', endTime: '12:00' } : { start: to }),
  }))
  let visits = 0
  const sources: CalendarOptions = row >= 17 ? {
    eventSources: [[moving, others[0]], [others[1]]].map((events, i) => ({
      id: String(i), events: row === 20 ? events : (_info, done) => done(events),
    })),
  } : row >= 13 ? {
    events: (_info, done) => done([moving, ...(visits++ ? [...others].reverse() : others)]),
  } : { events: [moving, ...(pattern.includes('+') ? others.slice(0, 1) : others)] }
  let selectTrace = ''
  let dragTrace = ''
  let selections = 0
  let drops = 0
  const calendar = initCalendar({
    ...options, ...sources, initialView: assigned ? 'resourceTimeGridDay' : 'timeGridDay',
    selectable: true,
    select() { selections++ },
    eventDrop() { drops++ },
    selectOverlap(event) {
      selectTrace += event.id
      return selectTrace !== 'b'
    },
    eventOverlap(event) {
      dragTrace += event.id
      return dragTrace !== 'b'
    },
  })
  await waitForSettle()
  if (pattern.includes('+')) {
    calendar.addEvent(others[1])
  }
  if (row >= 13 && row <= 16) {
    calendar.refetchEvents()
  } else if (row >= 18) {
    calendar.getEventSourceById('0')!.refetch()
  }
  await waitForSettle()
  if ([7, 8, 12, 19, 20].includes(row)) {
    calendar.next()
    await waitForSettle()
    calendar.prev()
    await waitForSettle()
  }
  const grid = new TimeGridModel(calendar.el)
  await grid.clickDateTime({ date: to, ...room })
  await grid.dragEvent('m', { date: from, ...room }, { date: to, ...room })
  const allowed = expected === 'rb' ? 1 : 0
  expect({ selections, drops }).toEqual({ selections: allowed, drops: allowed })
  expect({ selectTrace, dragTrace }).toEqual({ selectTrace: expected, dragTrace: expected })
})

it.each([21, 22, 23])('group allow order, row %i', async (row) => {
  const r = { id: 'r', groupId: 'g', daysOfWeek: [1], startTime: '09:00', endTime: '10:00' }
  const b = { id: 'b', groupId: 'g', start: '2026-01-06T10:00' }
  let trace = ''
  let drops = 0
  const calendar = initCalendar({
    ...options, initialView: 'timeGridWeek', events: row === 22 ? [r, b] : [r],
    eventDrop() { drops++ },
    eventAllow(info, event) {
      // Only the proposed move to Tuesday, not the pointer's initial hit.
      if (info.start.getUTCDay() === (event!.id === 'b' ? 3 : 2)) {
        trace += event!.id
        return trace !== 'b'
      }
      return true
    },
  })
  if (row !== 22) {
    calendar.addEvent(b)
  }
  if (row === 23) {
    calendar.next()
    await waitForSettle()
    calendar.prev()
  }
  await waitForSettle()
  await new TimeGridModel(calendar.el).dragEvent('r', from, '2026-01-06T09:00')
  expect(trace).toBe('b')
  expect(drops).toBe(0)
})
