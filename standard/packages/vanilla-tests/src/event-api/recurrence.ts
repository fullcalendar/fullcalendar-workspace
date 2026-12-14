import { describe, expect, it } from 'vitest'
import { Calendar } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { TimeGridModel } from '../lib/models/time-grid'
import { pointer } from '../lib/pointer'
import { waitForSettle } from '../lib/settle'

/*
Simple recurring events (daysOfWeek, startTime/endTime, startRecur/endRecur, duration), expanded over
the visible range.
*/
describe('recurring events', () => {
  function getDates(calendar: Calendar): [string, string | null][] {
    return calendar.getEvents().map((event) => [event.startStr, event.end ? event.endStr : null])
  }

  it('expands timed events in the local time zone', async () => {
    const calendar = initCalendar({
      initialView: 'timeGridWeek',
      initialDate: '2017-07-03',
      timeZone: 'local',
      events: [{ startTime: '09:00', endTime: '11:00', daysOfWeek: [2, 4] }],
    })
    await waitForSettle()

    expect(getDates(calendar)).toEqual([
      ['2017-07-04T09:00:00-04:00', '2017-07-04T11:00:00-04:00'],
      ['2017-07-06T09:00:00-04:00', '2017-07-06T11:00:00-04:00'],
    ])
    expect(calendar.getEvents()[0].start!.getHours()).toBe(9)
    expect(getEventEls(calendar.el)).toHaveLength(2)
  })

  it.each([
    ['overlapping the recur range', '2017-07-03', ['2017-07-05T09:00:00Z', '2017-07-06T09:00:00Z', '2017-07-07T09:00:00Z']],
    ['outside the recur range', '2017-02-02', []],
  ])('expands within startRecur and endRecur, when the view is %s', async (_desc, initialDate, expectedStarts) => {
    const calendar = initCalendar({
      initialView: 'dayGridMonth',
      initialDate,
      events: [{ startTime: '09:00', endTime: '11:00', startRecur: '2017-07-05', endRecur: '2017-07-08' }],
    })
    await waitForSettle()

    expect(calendar.getEvents().map((event) => event.startStr)).toEqual(expectedStarts)
    expect(getEventEls(calendar.el)).toHaveLength(expectedStarts.length)
  })

  it('expands an occurrence that starts before the view but extends into it, given a duration', async () => {
    const calendar = initCalendar({
      initialView: 'dayGridWeek',
      initialDate: '2019-06-02', // the week of Jun 2 - Jun 8
      events: [{ daysOfWeek: [6], duration: { days: 2 } }],
    })
    await waitForSettle()

    expect(getDates(calendar)).toEqual([
      ['2019-06-01', '2019-06-03'],
      ['2019-06-08', '2019-06-10'],
    ])
    expect(getEventEls(calendar.el)).toHaveLength(2)
  })

  describe('across navigation', () => {
    // 2024-01-10 and 2024-01-12 are in both ranges
    function buildCalendar(options = {}): Calendar {
      return initCalendar({
        initialView: 'sevenDays',
        views: { sevenDays: { type: 'timeGrid', duration: { days: 7 }, dateIncrement: { days: 1 } } },
        initialDate: '2024-01-08',
        events: [{ id: 'a', title: 'a', daysOfWeek: [3, 5], startTime: '09:00', endTime: '10:00' }],
        ...options,
      })
    }

    it('keeps the occurrences still in view: their ids, objects and elements', async () => {
      const mounts: string[] = []
      const unmounts: string[] = []
      const calendar = buildCalendar({
        eventDidMount: ({ event }) => { mounts.push(event.startStr) },
        eventWillUnmount: ({ event }) => { unmounts.push(event.startStr) },
      })
      await waitForSettle()
      const instances = calendar.getCurrentData().eventStore.instances
      expect(Object.keys(instances)).toHaveLength(2)
      const els = getEventEls(calendar.el)
      mounts.length = 0

      calendar.next()
      await waitForSettle()
      expect(calendar.getCurrentData().eventStore.instances).toBe(instances)
      expect(getEventEls(calendar.el)).toEqual(els)
      expect(mounts).toEqual([])
      expect(unmounts).toEqual([])
    })

    it('still changes the event through an EventApi object from before', async () => {
      const calendar = buildCalendar()
      const event = calendar.getEvents()[1]
      calendar.next()
      event.setProp('title', 'changed')
      await waitForSettle()
      expect(calendar.getEvents().map((event) => event.title)).toEqual(['changed', 'changed'])
      expect(getEventEls(calendar.el).map((el) => el.textContent).join()).toContain('changed')
    })

    it('puts an occurrence that was moved back where its rule says', async () => {
      const calendar = buildCalendar()
      calendar.getEvents()[0].setStart('2024-01-11T12:00:00')
      expect(getDates(calendar)[0][0]).toBe('2024-01-11T12:00:00Z')
      calendar.next()
      await waitForSettle()
      expect(getDates(calendar).map(([start]) => start)).toEqual(['2024-01-10T09:00:00Z', '2024-01-12T09:00:00Z'])
    })

    it('draws only the occurrence that comes into view', async () => {
      const mounts: string[] = []
      const unmounts: string[] = []
      const calendar = buildCalendar({
        events: [{ id: 'a', daysOfWeek: [1, 3, 5], startTime: '09:00' }], // 2024-01-08 leaves and 2024-01-15 arrives
        eventDidMount: ({ event }) => { mounts.push(event.startStr) },
        eventWillUnmount: ({ event }) => { unmounts.push(event.startStr) },
      })
      await waitForSettle()
      const els = getEventEls(calendar.el)
      mounts.length = 0
      calendar.next()
      await waitForSettle()
      expect(mounts).toEqual(['2024-01-15T09:00:00Z'])
      expect(unmounts).toEqual(['2024-01-08T09:00:00Z'])
      expect(getEventEls(calendar.el).slice(0, 2)).toEqual(els.slice(1))
    })

    it('keeps the occurrences of an event that\'s fetched again', async () => {
      const calendar = buildCalendar({
        events: (_info, success) => success([{ id: 'a', daysOfWeek: [3, 5], startTime: '09:00' }]),
      })
      await waitForSettle()
      const { instances } = calendar.getCurrentData().eventStore
      const els = getEventEls(calendar.el)
      calendar.next()
      await waitForSettle()
      expect(Object.values(calendar.getCurrentData().eventStore.instances)).toEqual(Object.values(instances))
      expect(getEventEls(calendar.el)).toEqual(els)
    })

    it('has each occurrence once after a drag that navigated', async () => {
      const calendar = buildCalendar({ editable: true, dragScroll: false, eventOverlap: false })
      await waitForSettle()
      const timeGrid = new TimeGridModel(calendar.el)
      const { point } = timeGrid.pointForEventAt('a', '2024-01-10T09:00')
      await pointer.press(point, async () => {
        await pointer.move({ x: point.x, y: point.y + 60 })
        calendar.next()
        await waitForSettle()
        await pointer.move({ x: point.x, y: point.y + 80 })
      })
      await waitForSettle()
      expect(calendar.getEvents()).toHaveLength(2)
      expect(getEventEls(calendar.el)).toHaveLength(2)
    })

    it('has each occurrence once after a drop is reverted later', async () => {
      let revert: () => void
      const calendar = buildCalendar({ editable: true, dragScroll: false, eventDrop: (info) => { revert = info.revert } })
      await waitForSettle()
      await new TimeGridModel(calendar.el).dragEvent('a', '2024-01-10T09:00', '2024-01-11T10:00')
      expect(calendar.getEvents()[0].startStr).toBe('2024-01-11T10:00:00Z')
      calendar.next()
      revert!()
      await waitForSettle()
      expect(getDates(calendar).map(([start]) => start)).toEqual(['2024-01-10T09:00:00Z', '2024-01-12T09:00:00Z'])
      expect(getEventEls(calendar.el)).toHaveLength(2)
    })

    // a rule stays in the zone it was read in
    it('has each occurrence once, at its moment, after the time zone changed', async () => {
      const calendar = buildCalendar({ timeZone: 'America/New_York' })
      calendar.setOption('timeZone', 'Asia/Tokyo')
      calendar.next()
      await waitForSettle()
      expect(getDates(calendar).map(([start]) => start)).toEqual(['2024-01-10T23:00:00+09:00', '2024-01-12T23:00:00+09:00'])
      expect(getEventEls(calendar.el)).toHaveLength(2)
    })
  })

  it('becomes a single event, and one becomes recurring, under the same id', async () => {
    const recurring = { id: 'a', daysOfWeek: [3, 5], startTime: '09:00' }
    const single = { id: 'a', start: '2024-01-09T12:00:00' }
    const calendar = initCalendar({ initialView: 'timeGridWeek', initialDate: '2024-01-08', events: [recurring] })
    const getStarts = () => calendar.getEvents().map((event) => event.startStr)

    calendar.setOption('events', [single])
    expect(getStarts()).toEqual(['2024-01-09T12:00:00Z'])
    calendar.setOption('events', [recurring])
    expect(getStarts()).toEqual(['2024-01-10T09:00:00Z', '2024-01-12T09:00:00Z'])
    await waitForSettle()
    expect(getEventEls(calendar.el)).toHaveLength(2)
  })
})
