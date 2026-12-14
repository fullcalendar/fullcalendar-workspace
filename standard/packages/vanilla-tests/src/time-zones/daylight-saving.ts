import { describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { DayGridModel } from '../lib/models/day-grid'
import { TimeGridModel } from '../lib/models/time-grid'
import { getEventTexts, getSlotSpan } from '../lib/models/event-content'
import { waitForSettle } from '../lib/settle'

/*
Events around daylight saving changes, in America/New_York in 2024:
- Sun Mar 10: 02:00 EST (-05:00) -> 03:00 EDT (-04:00). 02:00 to 03:00 doesn't exist
- Sun Nov 3: 02:00 EDT -> 01:00 EST. 01:00 to 02:00 happens twice
For the timeline's views, see the scheduler's specs (lib/dst.ts)
*/
describe('daylight saving changes', () => {
  const springOptions: CalendarOptions = {
    timeZone: 'America/New_York',
    initialView: 'timeGridDay',
    initialDate: '2024-03-10',
    scrollTime: '00:00',
    height: 'auto',
  }
  const fallOptions: CalendarOptions = { ...springOptions, initialDate: '2024-11-03' }

  function getDates(calendar: Calendar, id = 'a'): (string | null)[] {
    const event = calendar.getEventById(id)!
    return [event.startStr, event.end ? event.endStr : null]
  }

  describe('times in the skipped hour', () => {
    it.each([
      ['that ends after it, moving the start to the real time', '02:30', '04:00', '03:30', '04:00'],
      ['that ends in it, moving both edges', '02:15', '02:45', '03:15', '03:45'],
      ['that ends before its start\'s real time, keeping its length', '02:30', '03:15', '03:30', '04:15'],
      ['that ends at its start\'s real time, keeping its length', '02:30', '03:30', '03:30', '04:30'],
    ])('draws an event %s', async (_desc, start, end, realStart, realEnd) => {
      const calendar = initCalendar({
        ...springOptions,
        slotDuration: '00:15',
        eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
        displayEventEnd: true,
        events: [{ id: 'a', start: `2024-03-10T${start}:00`, end: `2024-03-10T${end}:00` }],
      })
      await waitForSettle()

      expect(getDates(calendar)).toEqual([`2024-03-10T${realStart}:00-04:00`, `2024-03-10T${realEnd}:00-04:00`])

      const [eventEl] = getEventEls(calendar.el, 'a')
      const toSlot = (time: string) => Number(time.slice(0, 2)) * 4 + Number(time.slice(3)) / 15
      const expectedSpan = getSlotSpan(calendar.el, toSlot(realStart), toSlot(realEnd))
      expect(Math.abs(eventEl.getBoundingClientRect().top - expectedSpan.top)).toBeLessThan(2)
      expect(getEventTexts(eventEl).time.replace(/\s/g, ' ')).toBe(`${realStart} – ${realEnd}`)
    })

    it('discards an end that\'s before the start, on the clock or in real time', () => {
      const calendar = initCalendar({
        ...springOptions,
        events: [
          { id: 'a', start: '2024-03-10T02:30:00', end: '2024-03-10T02:00:00' },
          { id: 'b', start: '2024-03-10T02:30:00', end: '2024-03-10T03:00:00-04:00' }, // the start is at 03:30-04:00
        ],
      })
      expect(getDates(calendar, 'a')).toEqual(['2024-03-10T03:30:00-04:00', null])
      expect(getDates(calendar, 'b')).toEqual(['2024-03-10T03:30:00-04:00', null])
    })
  })

  it.each<[string, CalendarOptions, string, string]>([
    ['skips', springOptions, '2024-03-10T01:30:00', '2024-03-10T04:30:00-04:00'],
    ['repeats', fallOptions, '2024-11-03T00:30:00', '2024-11-03T01:30:00-05:00'],
  ])('gives an event with no end its default duration in real time, when the clock %s an hour', (_desc, options, start, expectedEnd) => {
    const calendar = initCalendar({
      ...options,
      forceEventDuration: true,
      defaultTimedEventDuration: '02:00',
      events: [{ id: 'a', start }],
    })
    expect(getDates(calendar)[1]).toBe(expectedEnd)
  })

  it('orders events in the repeated hour by when they happen', async () => {
    const calendar = initCalendar({
      ...fallOptions,
      initialView: 'dayGridDay',
      events: [
        { id: 'second 01:15', title: 'c', start: '2024-11-03T01:15:00-05:00' },
        { id: 'first 01:45', title: 'b', start: '2024-11-03T01:45:00-04:00' },
        { id: 'first 01:30', title: 'a', start: '2024-11-03T01:30:00-04:00' },
      ],
    })
    await waitForSettle()
    expect(getEventEls(calendar.el).map((el) => getEventTexts(el).title)).toEqual(['a', 'b', 'c'])
  })

  it('draws an event within the repeated hour whose end reads earlier than its start', async () => {
    const calendar = initCalendar({
      ...fallOptions,
      events: [{ id: 'a', start: '2024-11-03T01:30:00-04:00', end: '2024-11-03T01:00:00-05:00' }], // half an hour
    })
    await waitForSettle()

    const rect = getEventEls(calendar.el, 'a')[0].getBoundingClientRect()
    const expectedSpan = getSlotSpan(calendar.el, 3, 4) // 01:30 to 02:00
    expect(Math.abs(rect.top - expectedSpan.top)).toBeLessThan(2)
    expect(Math.abs(rect.bottom - expectedSpan.bottom)).toBeLessThan(2)
  })

  it('formats an event\'s date in the repeated hour with its own offset', () => {
    const calendar = initCalendar({
      ...fallOptions,
      events: [{ id: 'a', start: '2024-11-03T01:30:00-05:00' }],
    })
    const { start } = calendar.getEventById('a')!
    expect(calendar.formatIso(start!)).toBe('2024-11-03T01:30:00-05:00')
    expect(calendar.formatIso('2024-11-03T01:30:00')).toBe('2024-11-03T01:30:00-04:00')
  })

  it('formats a date in the repeated or skipped hour the same with omitTime, unless it\'s midnight', () => {
    const calendar = initCalendar(fallOptions)
    expect(calendar.formatIso('2024-11-03T01:30:00-05:00', true)).toBe('2024-11-03T01:30:00-05:00')
    expect(calendar.formatIso('2024-03-10T02:30:00', true)).toBe('2024-03-10T03:30:00-04:00')
    expect(calendar.formatIso('2024-11-03', true)).toBe('2024-11-03')
    calendar.setOption('timeZone', 'America/Havana') // this day starts at 01:00
    expect(calendar.formatIso('2024-03-10', true)).toBe('2024-03-10')
  })

  it('gives the event hooks a selection\'s own times in the repeated hour', async () => {
    const eventDidMount = vi.fn()
    const calendar = initCalendar({ ...fallOptions, selectMirror: true, eventDidMount })
    calendar.select('2024-11-03T01:15:00-05:00', '2024-11-03T01:45:00-05:00')
    await waitForSettle()

    const { event } = eventDidMount.mock.calls[0][0]
    expect([event.startStr, event.endStr]).toEqual(['2024-11-03T01:15:00-05:00', '2024-11-03T01:45:00-05:00'])
  })

  describe('setting dates', () => {
    it('moves an all-day event by a day that\'s shorter than others, given a moment', () => {
      const calendar = initCalendar({
        ...springOptions,
        initialView: 'dayGridMonth',
        events: [{ id: 'a', start: '2024-03-10', end: '2024-03-12' }],
      })
      calendar.getEventById('a')!.setStart('2024-03-11T00:00:00-04:00', { maintainDuration: true })
      expect(getDates(calendar)).toEqual(['2024-03-11', '2024-03-13'])
    })

    const groupedEvents = [
      { id: 'a', groupId: 'g', start: '2024-11-02T09:00:00', end: '2024-11-02T10:00:00' },
      { id: 'b', groupId: 'g', start: '2024-11-03T00:30:00', end: '2024-11-03T04:00:00' }, // spans the repeated hour
    ]

    it('moves a group by the same clock distance, given a reading', () => {
      const calendar = initCalendar({ ...fallOptions, initialView: 'timeGridWeek', events: groupedEvents })
      calendar.getEventById('a')!.setStart('2024-11-03T09:00:00', { maintainDuration: true })
      expect(getDates(calendar, 'a')).toEqual(['2024-11-03T09:00:00-05:00', '2024-11-03T10:00:00-05:00'])
      expect(getDates(calendar, 'b')).toEqual(['2024-11-04T00:30:00-05:00', '2024-11-04T04:00:00-05:00'])
    })

    it('moves a group by the same real time, given a moment', () => {
      const calendar = initCalendar({ ...fallOptions, initialView: 'timeGridWeek', events: groupedEvents })
      calendar.getEventById('a')!.setStart('2024-11-02T10:00:00-04:00')
      expect(getDates(calendar, 'a')).toEqual(['2024-11-02T10:00:00-04:00', '2024-11-02T11:00:00-04:00'])
      expect(getDates(calendar, 'b')).toEqual(['2024-11-03T01:30:00-04:00', '2024-11-03T04:00:00-05:00'])
    })

    it('keeps the moment of a start in the repeated hour when only the end changes', () => {
      const calendar = initCalendar({
        ...fallOptions,
        events: [{ id: 'a', start: '2024-11-03T01:30:00-05:00', end: '2024-11-03T02:30:00-05:00' }],
      })
      calendar.getEventById('a')!.setEnd('2024-11-03T05:00:00')
      expect(getDates(calendar)).toEqual(['2024-11-03T01:30:00-05:00', '2024-11-03T05:00:00-05:00'])
    })
  })

  it('drops an event onto the repeated hour at its first occurrence, in views with one row for both', async () => {
    const eventDrop = vi.fn()
    const calendar = initCalendar({
      ...fallOptions,
      editable: true,
      dragScroll: false,
      eventDrop,
      events: [{ id: 'a', start: '2024-11-03T04:00:00', end: '2024-11-03T05:00:00' }],
    })
    await waitForSettle()
    await new TimeGridModel(calendar.el).dragEvent('a', '2024-11-03T04:00', '2024-11-03T01:00')

    expect(eventDrop.mock.calls[0][0].delta).toMatchObject({ milliseconds: -3 * 60 * 60 * 1000 })
    expect(getDates(calendar)).toEqual(['2024-11-03T01:00:00-04:00', '2024-11-03T02:00:00-05:00'])
  })

  // the afternoon after the clock went forward, 11 hours into the day and 12 on the clock
  it('drops an all-day event on a time, and back on its day', async () => {
    const eventDrop = vi.fn()
    const calendar = initCalendar({
      ...springOptions,
      editable: true,
      dragScroll: false,
      allDayMaintainDuration: true,
      eventDrop,
      events: [{ id: 'a', start: '2024-03-10' }],
    })
    await waitForSettle()
    const timeGrid = new TimeGridModel(calendar.el)

    await timeGrid.allDay.dragEvent('a', '2024-03-10', () => timeGrid.pointForDateTime('2024-03-10T12:00'))
    expect(getDates(calendar)).toEqual(['2024-03-10T12:00:00-04:00', '2024-03-11T12:00:00-04:00'])
    expect(eventDrop.mock.calls[0][0].delta).toMatchObject({ days: 0, milliseconds: 12 * 60 * 60 * 1000 })

    await timeGrid.dragEvent('a', '2024-03-10T12:00', () => timeGrid.allDay.pointForDate('2024-03-10'))
    expect(getDates(calendar)).toEqual(['2024-03-10', '2024-03-11'])
  })

  it('moves an event a day across a change by the clock, keeping its times', async () => {
    const calendar = initCalendar({
      ...springOptions,
      initialView: 'dayGridMonth',
      editable: true,
      events: [{ id: 'a', start: '2024-03-09T12:00:00', end: '2024-03-09T14:00:00' }],
    })
    await waitForSettle()
    await new DayGridModel(calendar.el).dragEvent('a', '2024-03-09', '2024-03-11')
    expect(getDates(calendar)).toEqual(['2024-03-11T12:00:00-04:00', '2024-03-11T14:00:00-04:00'])
  })
})
