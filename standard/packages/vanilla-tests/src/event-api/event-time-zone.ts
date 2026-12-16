import { describe, expect, it } from 'vitest'
import { Calendar, CalendarOptions, EventInput } from 'fullcalendar'
import rrulePlugin from '@fullcalendar/rrule'
import { initCalendar } from '../lib/calendar'
import { waitForSettle } from '../lib/settle'

/*
Whose clock event times are on when they don't say. New York is UTC-5 on these dates, London UTC+0, and
Chicago UTC-6.
*/
describe('eventTimeZone', () => {
  const NEW_YORK = 'America/New_York'
  const LONDON = 'Europe/London'
  const nine = '2026-11-10T09:00:00'
  const options: CalendarOptions = { initialView: 'timeGridWeek', initialDate: '2026-11-10', timeZone: NEW_YORK }

  // like '14:00', in the calendar's time zone
  function getTimes(calendar: Calendar): string[] {
    return calendar.getEvents().map((event) => event.startStr.slice(11, 16))
  }

  async function setOptions(calendar: Calendar, newOptions: CalendarOptions) {
    calendar.batchRendering(() => {
      for (const name in newOptions) {
        calendar.setOption(name as any, (newOptions as any)[name])
      }
    })
    await waitForSettle()
  }

  describe('when not set', () => {
    it.each<[string, EventInput[]]>([
      ['with ids', [{ id: 'a', start: nine }, { id: 'b', start: nine }]],
      ['without ids', [{ title: 'a', start: nine }, { title: 'b', start: nine }]],
    ])('keeps reading the events in the first time zone when they are given again, %s', async (_desc, events) => {
      const calendar = initCalendar({ ...options, events })
      await setOptions(calendar, { timeZone: LONDON })
      expect(getTimes(calendar)).toEqual(['14:00', '14:00'])

      // new objects, and one more
      await setOptions(calendar, { events: [...events, { start: nine }].map((event) => ({ ...event })) })
      expect(getTimes(calendar)).toEqual(['14:00', '14:00', '14:00'])
    })

    it('keeps the events at their moments when they are given together with the new time zone', async () => {
      const calendar = initCalendar({ ...options, events: [{ start: nine }] })
      calendar.resetOptions({ timeZone: LONDON, events: [{ start: nine }] }, ['timeZone', 'events'])
      await waitForSettle()
      expect(getTimes(calendar)).toEqual(['14:00'])
    })

    it('reads the dates of addEvent in the first time zone', async () => {
      const calendar = initCalendar({ ...options, events: [{ start: nine }] })
      await setOptions(calendar, { timeZone: LONDON })
      calendar.addEvent({ start: nine })
      calendar.addEvent({ start: '2026-11-10T09:00:00Z' })
      expect(getTimes(calendar).sort()).toEqual(['09:00', '14:00', '14:00'])
    })

    it.each([
      ['a moment', (event: any) => event.startStr],
      ['a time on the first time zone\'s clock', () => '2026-11-10T04:00:00'],
    ])('keeps a moved event where it is when it is given again as %s', async (_desc, getStart) => {
      const calendar = initCalendar({ ...options, events: [{ id: 'x', start: nine }, { id: 'y', start: nine }] })
      await setOptions(calendar, { timeZone: LONDON })
      const event = calendar.getEventById('x')!
      event.setStart('2026-11-10T09:00:00Z') // reads 09:00 in London, as its input does in New York

      await setOptions(calendar, { events: [{ id: 'x', start: getStart(event) }, { id: 'y', start: nine }] })
      expect(getTimes(calendar)).toEqual(['09:00', '14:00'])
    })

    it('puts a moved event back when it is given again unchanged', async () => {
      const events = () => [{ id: 'x', start: nine }]
      const calendar = initCalendar({ ...options, events: events() })
      await setOptions(calendar, { timeZone: LONDON })
      calendar.getEventById('x')!.setStart('2026-11-10T11:00:00Z')
      await setOptions(calendar, { events: events() })
      expect(getTimes(calendar)).toEqual(['14:00'])
    })

    it.each<[string, EventInput[]]>([
      ['no events', []],
      ['an event with an offset', [{ start: '2026-11-10T09:00:00Z' }]],
      ['a Date', [{ start: new Date('2026-11-10T09:00:00Z') }]],
      ['an all-day event', [{ start: '2026-11-10' }]],
      ['an all-day recurring event', [{ daysOfWeek: [2] }]],
      ['an rrule that names its clock', [{ rrule: { freq: 'daily', count: 1, dtstart: '2026-11-10T09:00:00Z' } }]],
    ])('is not decided yet by %s', async (_desc, events) => {
      const calendar = initCalendar({ ...options, plugins: [rrulePlugin], events })
      await setOptions(calendar, { timeZone: LONDON })
      await setOptions(calendar, { events: [{ start: nine }] })
      expect(getTimes(calendar)).toEqual(['09:00'])
      await setOptions(calendar, { timeZone: NEW_YORK })
      expect(getTimes(calendar)).toEqual(['04:00'])
    })

    it('uses the new time zone if it is given together with the first events', async () => {
      const calendar = initCalendar({ ...options, events: [] })
      calendar.resetOptions({ timeZone: LONDON, events: [{ start: nine }] }, ['timeZone', 'events'])
      await waitForSettle()
      expect(getTimes(calendar)).toEqual(['09:00'])
    })

    it('stays the first time zone after all events are removed', async () => {
      const calendar = initCalendar({ ...options, events: [{ start: nine }] })
      await setOptions(calendar, { events: [] })
      await setOptions(calendar, { timeZone: LONDON })
      await setOptions(calendar, { events: [{ start: nine }] })
      expect(getTimes(calendar)).toEqual(['14:00'])
    })

    it.each<[string, EventInput]>([
      ['a recurring event', { daysOfWeek: [2], startTime: '09:00' }],
      ['an rrule', { rrule: { freq: 'weekly', dtstart: '2026-11-03T09:00:00' } }],
    ])('repeats %s on the first time zone\'s clock, also when given again', async (_desc, event) => {
      const calendar = initCalendar({ ...options, plugins: [rrulePlugin], events: [event] })
      await setOptions(calendar, { timeZone: LONDON })
      await setOptions(calendar, { events: [{ ...event, title: 'again' }] })
      expect(getTimes(calendar)).toEqual(['14:00'])
      calendar.next()
      expect(getTimes(calendar)).toEqual(['14:00'])
    })

    it('reads fetched events in the current time zone, which the server was asked for', async () => {
      const calendar = initCalendar({
        ...options,
        eventSources: [
          [{ start: nine }], // decides the time zone of events that are given
          (_info, success) => success([{ start: nine }]),
        ],
      })
      await waitForSettle()
      expect(getTimes(calendar)).toEqual(['09:00', '09:00'])
      await setOptions(calendar, { timeZone: LONDON })
      expect(getTimes(calendar).sort()).toEqual(['09:00', '14:00'])
    })

    it('is not decided by a change to a removed event', async () => {
      const calendar = initCalendar({ ...options, events: [{ id: 'a', start: '2026-11-10T09:00:00Z' }] })
      const event = calendar.getEventById('a')!
      event.remove()
      event.setStart(nine)
      await setOptions(calendar, { timeZone: LONDON })
      calendar.addEvent({ start: nine })
      expect(getTimes(calendar)).toEqual(['09:00'])
    })

    it('reads the dates of setStart after setDates in the first time zone', async () => {
      const calendar = initCalendar({ ...options, events: [{ id: 'a', start: nine }] })
      await setOptions(calendar, { timeZone: LONDON })
      const event = calendar.getEventById('a')!
      event.setDates(nine, '2026-11-10T10:00:00')
      event.setStart('2026-11-10T09:30:00')
      expect([event.startStr, event.endStr]).toEqual(['2026-11-10T14:30:00Z', '2026-11-10T15:00:00Z'])
    })

    it('keeps a moved occurrence that is still in the view, though its rule\'s start is not', async () => {
      const calendar = initCalendar({
        ...options,
        initialView: 'timeGridDay',
        timeZone: 'UTC',
        events: [{ daysOfWeek: [2], startTime: '02:00' }],
      })
      calendar.getEvents()[0].moveDates('10:00')
      await setOptions(calendar, { timeZone: NEW_YORK }) // 02:00 UTC is the day before
      expect(getTimes(calendar)).toEqual(['07:00'])
    })

    it('leaves business hours and constraints on the calendar\'s clock', async () => {
      const calendar = initCalendar({
        ...options,
        businessHours: { daysOfWeek: [2], startTime: '09:00', endTime: '17:00' },
        events: [{ start: nine }],
      })
      await setOptions(calendar, { timeZone: LONDON })
      const { businessHours } = calendar.getCurrentData()
      expect(Object.values(businessHours.defs)[0].recurringDef!.clock).toBe(LONDON)
    })
  })

  describe('when set', () => {
    it('reads event times on its clock, unless they say otherwise', async () => {
      const calendar = initCalendar({
        ...options,
        plugins: [rrulePlugin],
        timeZone: LONDON,
        eventTimeZone: NEW_YORK,
        events: [
          { title: 'plain', start: nine, end: '2026-11-10T10:00:00' },
          { title: 'offset', start: '2026-11-10T09:00:00Z' },
          { title: 'recurring', daysOfWeek: [2], startTime: '09:00' },
          { title: 'rrule', rrule: { freq: 'weekly', dtstart: '2026-11-10T09:00:00' } },
          { title: 'tzid', rrule: { freq: 'weekly', dtstart: '2026-11-10T09:00:00', tzid: 'America/Chicago' } },
          { title: 'day', start: '2026-11-10' },
        ],
      })
      await waitForSettle()
      expect(Object.fromEntries(calendar.getEvents().map((event) => [event.title, event.startStr]))).toEqual({
        plain: '2026-11-10T14:00:00Z',
        offset: '2026-11-10T09:00:00Z',
        recurring: '2026-11-10T14:00:00Z',
        rrule: '2026-11-10T14:00:00Z',
        tzid: '2026-11-10T15:00:00Z',
        day: '2026-11-10',
      })
      expect(calendar.getEvents()[0].endStr).toBe('2026-11-10T15:00:00Z')
    })

    it('applies to fetched events too', async () => {
      const calendar = initCalendar({
        ...options,
        eventTimeZone: NEW_YORK,
        events: (_info, success) => success([{ start: nine }]),
      })
      await setOptions(calendar, { timeZone: LONDON })
      expect(getTimes(calendar)).toEqual(['14:00'])
    })

    // the way to fix events that came before the app knew its time zone
    it('reads the events again when it is set late, also with the same array', async () => {
      const events = [
        { title: 'single', start: nine },
        { title: 'recurring', daysOfWeek: [2], startTime: '09:00' },
        { title: 'rrule', rrule: { freq: 'weekly', dtstart: '2026-11-03T09:00:00' } },
        { title: 'offset', start: '2026-11-10T09:00:00Z' },
      ]
      const calendar = initCalendar({ ...options, plugins: [rrulePlugin], timeZone: LONDON, events })
      calendar.addEvent({ title: 'added', start: nine })
      await waitForSettle()

      calendar.resetOptions({ timeZone: NEW_YORK, eventTimeZone: NEW_YORK }, ['timeZone', 'eventTimeZone'])
      await waitForSettle()
      const getTitledTimes = () => Object.fromEntries(
        calendar.getEvents().map((event) => [event.title, event.startStr.slice(11, 16)]),
      )
      const expected = { single: '09:00', recurring: '09:00', rrule: '09:00', offset: '04:00', added: '09:00' }
      expect(getTitledTimes()).toEqual(expected)

      calendar.next()
      calendar.prev()
      expect(getTitledTimes()).toEqual(expected)
    })

    it('leaves an event that was moved where it is when it changes', async () => {
      const calendar = initCalendar({
        ...options,
        eventTimeZone: NEW_YORK,
        events: [{ id: 'x', start: nine }, { id: 'y', start: nine }, { id: 'z', start: nine }],
      })
      calendar.getEventById('x')!.moveDates('02:00')
      calendar.getEventById('z')!.setProp('title', 'z') // not a move
      await setOptions(calendar, { eventTimeZone: 'America/Chicago' })
      expect(getTimes(calendar)).toEqual(['11:00', '10:00', '10:00'])
    })

    it('reads an end again that was invalid, or the end of a recurring event that was cleared', async () => {
      const calendar = initCalendar({
        ...options,
        eventTimeZone: NEW_YORK,
        events: [
          { title: 'single', start: nine, end: '2026-11-10T12:00:00Z' },
          { title: 'recurring', daysOfWeek: [2], startTime: '09:00', endTime: '12:00' },
        ],
      })
      expect(calendar.getEvents().map((event) => event.endStr)).toEqual(['', '2026-11-10T12:00:00-05:00'])
      calendar.getEvents()[1].setEnd(null)
      await setOptions(calendar, { eventTimeZone: LONDON })
      expect(calendar.getEvents().map((event) => event.endStr)).toEqual([
        '2026-11-10T07:00:00-05:00',
        '2026-11-10T07:00:00-05:00',
      ])
    })

    it('reads the end of an all-day recurring event again, which is a moment', async () => {
      const calendar = initCalendar({
        ...options,
        initialView: 'dayGridWeek',
        eventTimeZone: NEW_YORK,
        events: [{ daysOfWeek: [2], endRecur: '2026-11-10T03:00:00Z' }], // Monday evening in New York
      })
      expect(calendar.getEvents()).toHaveLength(0)
      await setOptions(calendar, { eventTimeZone: 'UTC' })
      expect(calendar.getEvents().map((event) => event.startStr)).toEqual(['2026-11-10'])
    })

    it('keeps reading the events in its last value after it is removed, also when they are given again', async () => {
      const x = { id: 'x', start: nine }
      const calendar = initCalendar({ ...options, events: [x] })
      await setOptions(calendar, { eventTimeZone: LONDON })
      await setOptions(calendar, { eventTimeZone: undefined })
      expect(getTimes(calendar)).toEqual(['04:00'])
      await setOptions(calendar, { events: [x, { id: 'y', start: nine }] })
      expect(getTimes(calendar)).toEqual(['04:00', '04:00'])
    })

    it('reads fetched events in the calendar\'s time zone right after it is removed', async () => {
      const calendar = initCalendar({
        ...options,
        eventTimeZone: LONDON,
        events: (_info, success) => success([{ start: nine }]),
      })
      await waitForSettle()
      expect(getTimes(calendar)).toEqual(['04:00'])
      await setOptions(calendar, { eventTimeZone: undefined })
      expect(getTimes(calendar)).toEqual(['09:00'])
    })

    it('stays in use after it is removed', async () => {
      const calendar = initCalendar({ ...options, eventTimeZone: LONDON, events: [{ start: nine }] })
      await waitForSettle()
      expect(getTimes(calendar)).toEqual(['04:00'])
      await setOptions(calendar, { eventTimeZone: undefined })
      calendar.addEvent({ start: nine })
      expect(getTimes(calendar)).toEqual(['04:00', '04:00'])
    })
  })
})
