import { describe, expect, it, vi } from 'vitest'
import { Calendar, EventInput } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { getLeafTexts } from '../lib/intl'
import { waitForSettle } from '../lib/settle'

/*
What happens to already-parsed timed events when the timeZone option changes.
*/
describe('changing the timeZone', () => {
  const options = {
    timeZone: 'America/New_York',
    initialView: 'timeGridWeek',
    initialDate: '2023-02-07',
  }

  function getRenderedTimes(calendar: Calendar): string[][] {
    return getEventEls(calendar.el).map((el) => getLeafTexts(el))
  }

  function getInstants(calendar: Calendar): string[] {
    return calendar.getEvents().map((event) => event.start!.toISOString())
  }

  it.each<[string, EventInput]>([
    ['a non-recurring event', { title: 'e', start: '2023-02-07T12:00:00' }],
    ['a recurring event', { title: 'e', startTime: '12:00', daysOfWeek: [2] }],
  ])('keeps the instant of %s whose dates had no offset', async (_desc, eventInput) => {
    const calendar = initCalendar({ ...options, events: [eventInput] })
    await waitForSettle()
    expect(getInstants(calendar)).toEqual(['2023-02-07T17:00:00.000Z'])
    expect(getRenderedTimes(calendar)).toEqual([['12:00', 'e']])

    calendar.setOption('timeZone', 'America/Chicago')
    await waitForSettle()

    expect(getInstants(calendar)).toEqual(['2023-02-07T17:00:00.000Z'])
    expect(calendar.getEvents()[0].startStr).toBe('2023-02-07T11:00:00-06:00')
    expect(getRenderedTimes(calendar)).toEqual([['11:00', 'e']])
  })

  // https://github.com/fullcalendar/fullcalendar/issues/5273 (fixed in v6.1.17; also #7635, #7704)
  it('keeps recurrences anchored to the original time zone after navigating', async () => {
    const calendar = initCalendar({ ...options, events: [{ title: 'e', startTime: '12:00', daysOfWeek: [2] }] })
    await waitForSettle()
    calendar.setOption('timeZone', 'America/Chicago')
    await waitForSettle()

    calendar.next()
    await waitForSettle()
    expect(getInstants(calendar)).toEqual(['2023-02-14T17:00:00.000Z'])
    expect(getRenderedTimes(calendar)).toEqual([['11:00', 'e']])

    calendar.prev()
    await waitForSettle()
    expect(getInstants(calendar)).toEqual(['2023-02-07T17:00:00.000Z'])
    expect(getRenderedTimes(calendar)).toEqual([['11:00', 'e']])
  })

  it('reads new dates in the new time zone, for an event object from before', async () => {
    const calendar = initCalendar({ ...options, events: [{ id: 'a', start: '2023-02-07T12:00:00' }] })
    const event = calendar.getEventById('a')!
    calendar.setOption('timeZone', 'America/Chicago')
    await waitForSettle()

    event.setStart('2023-02-07T09:00:00')
    expect(event.startStr).toBe('2023-02-07T09:00:00-06:00')
    expect(getInstants(calendar)).toEqual(['2023-02-07T15:00:00.000Z'])
  })

  describe('then giving the events again', () => {
    const changeZone = async (events: EventInput[], newEvents: EventInput[]) => {
      const calendar = initCalendar({ ...options, events })
      await waitForSettle()
      calendar.setOption('timeZone', 'America/Chicago')
      await waitForSettle()
      calendar.setOption('events', newEvents)
      await waitForSettle()
      return calendar
    }
    const start = '2023-02-07T12:00:00' // 17:00Z in New York, 18:00Z in Chicago

    it('keeps the moment of an event whose dates are the same, though it changed otherwise', async () => {
      const calendar = await changeZone(
        [{ id: 'a', title: 'a', start }, { id: 'b', title: 'b', start }],
        [{ id: 'a', title: 'a, edited', start }, { id: 'b', title: 'b', start }],
      )
      expect(calendar.getEventById('a')!.title).toBe('a, edited')
      expect(getInstants(calendar)).toEqual(['2023-02-07T17:00:00.000Z', '2023-02-07T17:00:00.000Z'])
    })

    it('reads changed dates in the new time zone, and new events', async () => {
      const calendar = await changeZone(
        [{ id: 'a', start }, { id: 'b', start }],
        [{ id: 'a', start: '2023-02-08T12:00:00' }, { id: 'b', start, end: '2023-02-07T13:00:00' }, { id: 'c', start }],
      )
      expect(getInstants(calendar)).toEqual([
        '2023-02-08T18:00:00.000Z', '2023-02-07T18:00:00.000Z', '2023-02-07T18:00:00.000Z',
      ])
    })

    it('stays in the first time zone through several changes', async () => {
      const calendar = await changeZone([{ id: 'a', title: '1', start }], [{ id: 'a', title: '2', start }])
      calendar.setOption('timeZone', 'UTC')
      calendar.setOption('events', [{ id: 'a', title: '3', start }])
      await waitForSettle()
      expect(calendar.getEventById('a')!.title).toBe('3')
      expect(getInstants(calendar)).toEqual(['2023-02-07T17:00:00.000Z'])
    })
  })

  it('reads fetched events with no offset in the new time zone', async () => {
    const calendar = initCalendar({
      ...options,
      events: (_info, success) => success([{ id: 'a', start: '2023-02-07T12:00:00' }]),
    })
    await waitForSettle()
    expect(getInstants(calendar)).toEqual(['2023-02-07T17:00:00.000Z'])
    calendar.setOption('timeZone', 'America/Chicago')
    await waitForSettle()
    expect(getInstants(calendar)).toEqual(['2023-02-07T18:00:00.000Z'])
  })

  it('keeps occurrences and the changes made to them, firing eventsSet once', async () => {
    const eventsSet = vi.fn()
    const calendar = initCalendar({
      ...options,
      eventsSet,
      events: [{ title: 'e', startTime: '12:00', daysOfWeek: [2, 4] }],
    })
    calendar.getEvents()[0].setStart('2023-02-07T13:00:00')
    await waitForSettle()
    eventsSet.mockClear()

    calendar.setOption('timeZone', 'America/Chicago')
    await waitForSettle()
    expect(getInstants(calendar)).toEqual(['2023-02-07T18:00:00.000Z', '2023-02-09T17:00:00.000Z'])
    expect(eventsSet).toHaveBeenCalledTimes(1)
  })
})
