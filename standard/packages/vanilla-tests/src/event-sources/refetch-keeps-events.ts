import { describe, expect, it } from 'vitest'
import { Calendar, EventInput } from 'fullcalendar'
import { buildCalendarOptions, initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { DayGridModel } from '../lib/models/day-grid'
import { pointer } from '../lib/pointer'
import { waitForSettle } from '../lib/settle'

/*
An event in a new response, or a new array, that has the public id of one the source had: it's the
same event, so its internal ids carry over, and if it didn't change, its objects and element too.
SEE ALSO: refetch.ts, options/option-changes.ts ("a new events array with one event changed")
*/
describe('events with the same id, refetched', () => {
  const options = {
    initialView: 'dayGridMonth',
    initialDate: '2024-01-10',
  }

  // a function source that responds with `events` as it is at fetch time
  function buildCalendar(events: EventInput[], extraOptions = {}): Calendar {
    return initCalendar({
      ...options,
      ...extraOptions,
      events: (_info, success) => success(events.map((event) => ({ ...event }))), // new objects each time
    })
  }

  it('keep the elements of unchanged events', async () => {
    let mountCnt = 0
    const calendar = buildCalendar(
      [{ id: 'a', title: 'a', start: '2024-01-11' }, { id: 'b', title: 'b', start: '2024-01-12' }],
      { eventDidMount: () => { mountCnt++ } },
    )
    await waitForSettle()
    const elA = getEventEls(calendar.el, 'a')[0]
    const mountCntBefore = mountCnt

    calendar.refetchEvents()
    await waitForSettle()

    expect(getEventEls(calendar.el, 'a')[0]).toBe(elA)
    expect(mountCnt).toBe(mountCntBefore)
  })

  it('re-render only the events that changed', async () => {
    let contentTitles: string[] = []
    const events = [{ id: 'a', title: 'a', start: '2024-01-11' }, { id: 'b', title: 'b', start: '2024-01-12' }]
    const calendar = buildCalendar(events, {
      eventContent: (arg) => { contentTitles.push(arg.event.title); return arg.event.title },
    })
    await waitForSettle()
    contentTitles = []

    events[1].title = 'b, changed'
    calendar.refetchEvents()
    await waitForSettle()

    expect(contentTitles).toEqual(['b, changed'])
  })

  it('stay selected', async () => {
    const calendar = buildCalendar([{ id: 'a', title: 'a', start: '2024-01-11' }])
    await waitForSettle()
    const { eventStore } = calendar.getCurrentData()
    const instanceId = Object.keys(eventStore.instances)[0]
    calendar.dispatch({ type: 'SELECT_EVENT', eventInstanceId: instanceId })

    calendar.refetchEvents()
    await waitForSettle()

    expect(calendar.getCurrentData().eventSelection).toBe(instanceId)
    expect(calendar.getCurrentData().eventStore.instances[instanceId]).toBeTruthy()
  })

  it('can still be changed through an EventApi object from before', async () => {
    const calendar = buildCalendar([{ id: 'a', title: 'a', start: '2024-01-11' }])
    await waitForSettle()
    const event = calendar.getEventById('a')!

    calendar.refetchEvents()
    await waitForSettle()
    event.setProp('title', 'a, edited')
    await waitForSettle()

    expect(calendar.getEventById('a')!.title).toBe('a, edited')
  })

  it('are changed from their refetched values through an EventApi object from before', async () => {
    const events = [{ id: 'a', title: 'a', start: '2024-01-10' }]
    const calendar = buildCalendar(events)
    await waitForSettle()
    const event = calendar.getEventById('a')!

    events[0].start = '2024-01-12'
    calendar.refetchEvents()
    await waitForSettle()
    event.setStart('2024-01-13')
    await waitForSettle()

    expect(calendar.getEventById('a')!.startStr).toBe('2024-01-13')
  })

  it('can still be removed through an EventApi object from before', async () => {
    const calendar = buildCalendar([{ id: 'a', title: 'a', start: '2024-01-11' }])
    await waitForSettle()
    const event = calendar.getEventById('a')!

    calendar.refetchEvents()
    await waitForSettle()
    event.remove()
    await waitForSettle()

    expect(calendar.getEvents()).toHaveLength(0)
  })

  // as before: the response is what the source has
  it('lose changes made with the API', async () => {
    const calendar = buildCalendar([{ id: 'a', title: 'a', start: '2024-01-11' }])
    await waitForSettle()
    calendar.getEventById('a')!.setProp('title', 'a, edited')

    calendar.refetchEvents()
    await waitForSettle()

    expect(calendar.getEventById('a')!.title).toBe('a')
  })

  it('are all kept when two share an id', async () => {
    const calendar = buildCalendar([
      { id: 'a', title: 'a1', start: '2024-01-11' },
      { id: 'a', title: 'a2', start: '2024-01-12' },
    ])
    await waitForSettle()

    calendar.refetchEvents()
    await waitForSettle()

    expect(calendar.getEvents().map((event) => event.title).sort()).toEqual(['a1', 'a2'])
  })

  it('keep their own ids when two share an id', async () => {
    const calendar = buildCalendar([
      { id: 'a', title: 'a1', start: '2024-01-11' },
      { id: 'a', title: 'a2', start: '2024-01-12' },
    ])
    await waitForSettle()
    const eventA2 = calendar.getEvents().find((event) => event.title === 'a2')!

    calendar.refetchEvents()
    await waitForSettle()
    eventA2.remove()
    await waitForSettle()

    expect(calendar.getEvents().map((event) => event.title)).toEqual(['a1'])
  })

  it('are all kept when two share an id that an object has as a property', async () => {
    const calendar = buildCalendar([
      { id: 'constructor', title: 'c1', start: '2024-01-11' },
      { id: 'constructor', title: 'c2', start: '2024-01-12' },
    ])
    await waitForSettle()

    calendar.refetchEvents()
    await waitForSettle()

    expect(calendar.getEvents().map((event) => event.title).sort()).toEqual(['c1', 'c2'])
  })

  it('dropped after a refetch during the drag, keep what the refetch gave', async () => {
    const events = [{ id: 'a', title: 'draft', start: '2024-01-11' }]
    const calendar = buildCalendar(events, { editable: true })
    await waitForSettle()

    const dayGrid = new DayGridModel(calendar.el)
    await pointer.press(dayGrid.pointForEventOnDate('a', '2024-01-11').point, async () => {
      await pointer.move(dayGrid.pointForDate('2024-01-12'))
      await waitForSettle()
      events[0].title = 'confirmed'
      calendar.refetchEvents()
      await waitForSettle()
      await pointer.move(dayGrid.pointForDate('2024-01-13'))
      await waitForSettle()
    })
    await waitForSettle()

    const event = calendar.getEventById('a')!
    expect(event.startStr).toBe('2024-01-13')
    expect(event.title).toBe('confirmed')
    expect(calendar.getEvents()).toHaveLength(1)
  })

  it('are all kept when two share an id, given as a new array', async () => {
    const events = [
      { id: 'a', title: 'a1', start: '2024-01-11' },
      { id: 'a', title: 'a2', start: '2024-01-12' },
    ]
    const calendar = initCalendar({ ...options, events })
    await waitForSettle()

    calendar.resetOptions(buildCalendarOptions({ ...options, events: events.map((event) => ({ ...event })) }))
    await waitForSettle()

    expect(calendar.getEvents().map((event) => event.title).sort()).toEqual(['a1', 'a2'])
  })
})
