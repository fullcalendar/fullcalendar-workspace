import { expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { buildCalendarOptions, initCalendar } from '../lib/calendar'
import { getEventEls, queryParts } from '../lib/models/events'
import { waitForSettle } from '../lib/settle'

const weekend = { start: '2026-01-10', end: '2026-01-12' }
const base = {
  initialDate: '2026-01-05', now: '2026-01-07T10:00', firstDay: 1, weekends: false, nowIndicator: true,
}

it.each(['dayGridWeek', 'timeGridWeek', 'dayGridMonth', 'multiMonthYear', 'listWeek'])(
  'renders %s with no usable dates and a concrete empty public range', async (initialView) => {
    const datesSet = vi.fn()
    const calendar = initCalendar({
      ...base, initialView, validRange: weekend, datesSet,
      events: [{ start: '2026-01-07' }, { startTime: '10:00' }, { start: '2026-01-06', display: 'inverse-background' }],
    })
    await waitForSettle()
    expect(calendar.getCurrentData().dateProfile.activeRange).toBeNull()
    expect(calendar.view.activeStart).toEqual(calendar.view.currentStart)
    expect(calendar.view.activeEnd).toEqual(calendar.view.currentStart)
    const info = datesSet.mock.calls.at(-1)![0]
    expect(info.start).toEqual(calendar.view.currentStart)
    expect(info.end).toEqual(info.start)
    expect(info.endStr).toBe(info.startStr)
    expect(getEventEls(calendar.el)).toHaveLength(0)
    expect(queryParts(calendar.el, 'nowIndicatorLine')).toHaveLength(0)
    if (initialView === 'dayGridWeek') {
      const lanes = queryParts(calendar.el, 'dayCell')
      expect(lanes).toHaveLength(5)
      expect(lanes.every((el) => el.getAttribute('aria-disabled') === 'true')).toBe(true)
      for (const name of ['prev', 'next', 'today']) {
        expect(calendar.getButtonState()[name]).toMatchObject({ isDisabled: true })
      }
    }
    calendar.setOption('validRange', {})
    await waitForSettle()
    expect(getEventEls(calendar.el).length).toBeGreaterThan(0)
  },
)

it('reports a completely hidden visibleRange', () => {
  expect(() => initCalendar({ ...base, initialView: 'dayGrid', visibleRange: weekend }))
    .toThrow('Every day in visibleRange is hidden. Check weekends and hiddenDays.')
})

it.each(['setter', 'props', 'creation'])('does not accept an obsolete reply across empty dates via %s', (via) => {
  const replies: ((events: any[]) => void)[] = []
  const options: CalendarOptions = {
    ...base, initialView: 'dayGridWeek',
    eventSources: [[{ startTime: '09:00' }], (_info, accept) => { replies.push(accept) }],
  }
  const calendar = initCalendar({ ...options, validRange: via === 'creation' ? weekend : {} })
  function change(validRange) {
    if (via === 'props') {
      calendar.resetOptions(buildCalendarOptions({ ...options, validRange }))
    } else {
      calendar.setOption('validRange', validRange)
    }
  }
  const before = via === 'creation' ? 0 : 1
  change(weekend)
  calendar.refetchEvents()
  calendar.setOption('timeZone', 'Europe/London')
  expect(replies).toHaveLength(before)
  expect(Object.values(calendar.getCurrentData().eventSources).every((s) => !s.isFetching)).toBe(true)
  change({})
  expect(replies).toHaveLength(before + 1)
  if (before) {
    replies[0]([{ id: 'obsolete', start: '2026-01-07' }])
    expect(calendar.getEventById('obsolete')).toBeNull()
  }
  replies[before]([{ id: 'fresh', start: '2026-01-07' }])
  expect(calendar.getEventById('fresh')).toBeTruthy()
  expect(calendar.getEvents()).toHaveLength(6)
})

for (const via of ['setter', 'props']) {
  it.each([true, false])('rejects a reply behind empty dates via ' + via + ' in one drain (restore first %s)', (restoreFirst) => {
    let calendar: Calendar
    let calls = 0
    const options: CalendarOptions = {
      ...base, initialView: 'dayGridWeek',
      events(_info, accept) {
        if (++calls === 2) {
          change(weekend)
          if (restoreFirst) {
            change({})
          }
          accept([{ id: 'obsolete', start: '2026-01-07' }])
          if (!restoreFirst) {
            change({})
          }
        } else {
          accept([])
        }
      },
    }
    function change(validRange) {
      if (via === 'props') {
        calendar.resetOptions(buildCalendarOptions({ ...options, validRange }))
      } else {
        calendar.setOption('validRange', validRange)
      }
    }
    calendar = initCalendar(options)
    calendar.refetchEvents()
    expect(calls).toBe(3)
    expect(calendar.getEventById('obsolete')).toBeNull()
  })
}
