import { expect, it } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { buildCalendarOptions, initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getEventEls, queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

const weekend = { start: '2026-01-10', end: '2026-01-12' }
const base = {
  initialDate: '2026-01-05', now: '2026-01-07T10:00', firstDay: 1, weekends: false, nowIndicator: true,
}

it.each(['resourceDayGridWeek', 'resourceTimeGridWeek', 'timelineWeek', 'resourceTimelineWeek'])(
  'renders %s without active dates and restores the events', async (initialView) => {
    const calendar = initCalendar({
      ...base, initialView, validRange: weekend, filterResourcesWithEvents: true,
      resources: [{ id: 'a' }], events: [{ resourceId: 'a', start: '2026-01-07T10:00' }],
    })
    await waitForSettle()
    expect(getEventEls(calendar.el)).toHaveLength(0)
    expect(queryParts(calendar.el, 'nowIndicatorLine')).toHaveLength(0)
    calendar.setOption('validRange', {})
    await waitForSettle()
    expect(getEventEls(calendar.el)).toHaveLength(1)
  },
)

it.each(['setter', 'props', 'creation'])('voids date-dependent resource requests via %s', (via) => {
  const replies: ((resources: any[]) => void)[] = []
  const options: CalendarOptions = {
    ...base, initialView: 'resourceTimelineWeek', refetchResourcesOnNavigate: true,
    resources(_info, accept) { replies.push(accept) },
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
  calendar.refetchResources()
  expect(replies).toHaveLength(before)
  change({})
  expect(replies).toHaveLength(before + 1)
  if (before) {
    replies[0]([{ id: 'obsolete' }])
    expect(calendar.getResourceById('obsolete')).toBeNull()
  }
  replies[before]([{ id: 'fresh' }])
  expect(calendar.getResourceById('fresh')).toBeTruthy()
})

it('keeps a resource request that does not depend on dates', () => {
  let calls = 0
  const calendar = initCalendar({
    ...base, initialView: 'resourceTimelineWeek', validRange: weekend,
    resources(_info, accept) {
      calls += 1
      accept([{ id: 'a' }])
    },
  })
  calendar.setOption('validRange', {})
  expect(calls).toBe(1)
  expect(calendar.getResourceById('a')).toBeTruthy()
})

for (const via of ['setter', 'props']) {
  it.each([true, false])('rejects a reply behind empty dates via ' + via + ' in one drain (restore first %s)', (restoreFirst) => {
    let calendar: Calendar
    let calls = 0
    const options: CalendarOptions = {
      ...base, initialView: 'resourceTimelineWeek', refetchResourcesOnNavigate: true,
      resources(_info, accept) {
        if (++calls === 2) {
          change(weekend)
          if (restoreFirst) {
            change({})
          }
          accept([{ id: 'obsolete' }])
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
    calendar.refetchResources()
    expect(calls).toBe(3)
    expect(calendar.getResourceById('obsolete')).toBeNull()
  })
}
