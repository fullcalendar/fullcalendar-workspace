import { describe, expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getEventEls, queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { wheelScroll } from '@fullcalendar-tests/standard/src/lib/user-scroll'
import { getTimeScroller } from '../lib/models/timeline-layout'

describe.each(['grid', 'stack'] as const)('TimeGrid print in %s mode', (eventPrintLayout) => {
  it.each(['timeGridWeek', 'resourceTimeGridDay'])('fits one native cell per day lane in %s', async (initialView) => {
    const resource = initialView === 'resourceTimeGridDay'
    const calendar = initCalendar({
      initialView, initialDate: '2025-01-01', eventPrintLayout, eventInteractive: true,
      resources: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }],
      dayMinWidth: resource ? 650 : undefined,
      slotDuration: '01:00', slotMinHeight: 62, businessHours: true, timedText: 'Timed test label',
      backgroundEventClass: info => info.event.allDay ? 'all-day-bg' : 'timed-bg',
      events: [
        { id: 'late', title: 'Late', resourceId: 'b', start: '2025-01-01T21:00', end: '2025-01-01T22:00' },
        { resourceId: 'a', start: '2025-01-01', display: 'background' },
        { resourceId: 'b', start: '2025-01-01T13:00', end: '2025-01-01T14:00', display: 'background' },
      ],
    })
    await waitForSettle()
    const backgroundCount = queryParts(calendar.el, 'backgroundEvent').length
    expect(backgroundCount).toBeGreaterThanOrEqual(2)
    const event = () => getEventEls(calendar.el, 'late')[0]
    const slotHeight = queryParts(calendar.el, 'slotLane')[0].getBoundingClientRect().height
    event().focus({ preventScroll: true })
    expect(document.activeElement).toBe(event())
    calendar.trigger('_beforeprint')
    const lanes = queryParts(calendar.el, 'dayLane')
    expect(lanes).toHaveLength(resource ? 2 : 7)
    const timedRow = lanes[0].closest('tr')!
    if (!resource) {
      // The week includes weekend shading in the all-day row.
      expect(queryParts(calendar.el, 'nonBusinessHours').some(el => !timedRow.contains(el))).toBe(true)
    }
    const backgrounds = queryParts(calendar.el, 'backgroundEvent')
    expect(backgrounds.some(el => !timedRow.contains(el) && el.classList.contains('all-day-bg'))).toBe(true)
    expect(new Set(lanes.map(lane => lane.closest('td'))).size).toBe(lanes.length)
    expect(lanes[0].closest('table')!.tHead).toBeNull()
    expect(queryParts(calendar.el, 'slotLane')).toHaveLength(0)
    const labels = queryParts(calendar.el, 'slotHeader')
    const rect = event().getBoundingClientRect()
    expect(rect.height).toBeGreaterThan(0)
    if (eventPrintLayout === 'grid') {
      expect(backgrounds).toHaveLength(backgroundCount)
      expect(backgrounds.some(el => timedRow.contains(el) && el.classList.contains('timed-bg'))).toBe(true)
      expect(queryParts(timedRow, 'nonBusinessHours').length).toBeGreaterThan(0)
      expect(labels).toHaveLength(24)
      expect(labels[0].getBoundingClientRect().height).toBeCloseTo(slotHeight, 0)
      expect(Math.abs(rect.top - labels[21].getBoundingClientRect().top)).toBeLessThan(3)
      expect(lanes[0].getBoundingClientRect().height).toBeCloseTo(slotHeight * 24, 0)
    } else {
      expect(labels).toHaveLength(0)
      const height = timedRow.getBoundingClientRect().height
      expect(height).toBeGreaterThanOrEqual(rect.height)
      for (const lane of lanes) {
        expect(lane.tagName).toBe('TD')
        expect(lane.getBoundingClientRect().height).toBe(height)
      }
      expect(queryParts(timedRow, 'backgroundEvent')).toHaveLength(0)
      expect(queryParts(timedRow, 'nonBusinessHours')).toHaveLength(0)
      const axis = timedRow.querySelector('th')!
      expect(axis.textContent).toBe('Timed test label')
      expect(axis.firstElementChild!.firstElementChild!.getBoundingClientRect().width).toBeLessThanOrEqual(1)
    }
    calendar.trigger('_afterprint')
    await waitForSettle()
    expect(document.activeElement).toBe(event())
    expect(queryParts(calendar.el, 'backgroundEvent')).toHaveLength(backgroundCount)
  })
})

it('prints grouped rows at the visible time scale with backgrounds and a truncated span', async () => {
  const calendar = initCalendar({
    initialView: 'resourceTimelineDay', initialDate: '2025-01-01',
    scrollTime: '00:00', slotDuration: '01:00', slotMinWidth: 90, printMaxRows: 2,
    resourceColumns: [{ group: true, field: 'building', width: 80 }, { field: 'title', width: '25%' }],
    resources: ['a', 'b', 'c'].map(id => ({ id, building: 'West', title: id })),
    businessHours: true,
    events: [
      { start: '2025-01-01T05:00', end: '2025-01-01T08:00', resourceId: 'a', display: 'background' },
      ...Array.from({ length: 10 }, (_, index) => ({
        id: String(index), resourceId: 'a', start: '2025-01-01T05:00', end: '2025-01-01T07:00',
      })),
    ],
  })
  await waitForSettle()
  const scroller = getTimeScroller(calendar.el)
  await wheelScroll(scroller, 0, 260)
  const x = scroller.scrollLeft
  expect(x).toBeGreaterThan(0)
  const eventX = () => getEventEls(calendar.el, '0')[0].getBoundingClientRect().left
  const offset = eventX() - scroller.getBoundingClientRect().left
  calendar.trigger('_beforeprint')
  const lanes = queryParts(calendar.el, 'resourceLane')
  expect(lanes).toHaveLength(2)
  expect(lanes[0].tagName).toBe('TD')
  expect(lanes[0].closest('table')!.tHead).toBeTruthy()
  expect(queryParts(calendar.el, 'resourceCell').some(el => el.getAttribute('rowspan') === '2')).toBe(true)
  expect(queryParts(calendar.el, 'slotLane')).toHaveLength(0)
  expect(queryParts(calendar.el, 'backgroundEvent').length).toBeGreaterThan(0)
  expect(queryParts(calendar.el, 'nonBusinessHours').length).toBeGreaterThan(0)
  expect(Math.abs(eventX() - lanes[0].getBoundingClientRect().left - offset)).toBeLessThan(3)
  const events = getEventEls(lanes[0])
  expect(events).toHaveLength(10)
  expect(events.every(el => el.getBoundingClientRect().height > 0)).toBe(true)
  expect(new Set(events.map(el => el.getBoundingClientRect().top)).size).toBe(10)
  calendar.trigger('_afterprint')
  await waitForSettle()
  expect(getTimeScroller(calendar.el).scrollLeft).toBe(x)
})

it('tracks changing tiers in a liquid Resource Timeline print header', async () => {
  const calendar = initCalendar({
    initialView: 'resourceTimelineWeek', initialDate: '2025-01-01',
    slotDuration: { days: 1 }, resources: [{ id: 'a', title: 'Room' }],
    events: [{ id: 'midweek', start: '2025-01-01', resourceId: 'a' }],
  })
  await waitForSettle()
  calendar.trigger('_beforeprint')
  const formats = [{ month: 'long' }, { week: 'short' }, { day: 'numeric' }] as const
  for (const count of [1, 2, 3, 2, 1]) {
    calendar.setOption('slotHeaderFormat', formats.slice(-count))
    await waitForSettle()
    const tiers = queryParts(calendar.el, 'slotHeaderRow')
    expect(tiers).toHaveLength(count)
    const slot = queryParts(tiers.at(-1)!, 'slotHeader')[3].getBoundingClientRect()
    const event = getEventEls(calendar.el, 'midweek')[0].getBoundingClientRect()
    expect(Math.abs(slot.left - event.left)).toBeLessThan(3)
    expect(Math.abs(slot.right - event.right)).toBeLessThan(4)
  }
  calendar.trigger('_afterprint')
})
