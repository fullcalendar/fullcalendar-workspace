import { describe, expect, it, vi } from 'vitest'
import { Calendar } from 'fullcalendar'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { createHeldFetch } from '../lib/fetching'
import { TimelineModel } from '../lib/models/timeline'

/*
Linking events to resources: EventApi::getResources/setResources, ResourceApi::getEvents, and the
lane each event renders in.
*/
describe('associating events with resources', () => {
  const options = {
    initialView: 'resourceTimelineDay',
    initialDate: '2015-07-11',
  }
  const resources = [
    { id: 'a', title: 'room a' },
    { id: 'b', title: 'room b' },
  ]
  const events = [
    { id: '1', title: 'event 1', resourceId: 'a', start: '2015-07-11T09:00:00' },
    { id: '2', title: 'event 2', resourceId: 'b', start: '2015-07-11T10:00:00' },
  ]

  /*
  Each event's resources and each resource's events, by title, plus the lanes each event renders in.
  */
  function summarize(calendar: Calendar, laneIds = ['a', 'b']) {
    const timeline = new TimelineModel(calendar.el)

    return {
      eventResources: calendar.getEvents().map((event) => [
        event.title,
        event.getResources().map((resource) => resource.title),
      ]),
      resourceEvents: calendar.getResources().map((resource) => [
        resource.title,
        resource.getEvents().map((event) => event.title),
      ]),
      eventCountsByLane: laneIds.map((laneId) => timeline.getEventEls(undefined, laneId).length),
    }
  }

  const EXPECTED = {
    eventResources: [['event 1', ['room a']], ['event 2', ['room b']]],
    resourceEvents: [['room a', ['event 1']], ['room b', ['event 2']]],
    eventCountsByLane: [1, 1],
  }

  it('links by string ids', async () => {
    const calendar = initCalendar({ ...options, resources, events })
    await waitForSettle()

    expect(summarize(calendar)).toEqual(EXPECTED)
  })

  it('links by integer ids, which become strings', async () => {
    const calendar = initCalendar({
      ...options,
      resources: [
        { id: 0 as any, title: 'room a' },
        { id: 1 as any, title: 'room b' },
      ],
      events: [
        { id: 0 as any, title: 'event 1', resourceId: 0 as any, start: '2015-07-11T09:00:00' },
        { id: 1 as any, title: 'event 2', resourceId: 1 as any, start: '2015-07-11T10:00:00' },
      ],
    })
    await waitForSettle()

    expect(summarize(calendar, ['0', '1'])).toEqual(EXPECTED)
    expect(calendar.getResourceById(0 as any)!.getEvents().map((event) => event.title)).toEqual(['event 1'])
    expect(calendar.getEventById(1 as any)!.getResources().map((resource) => resource.id)).toEqual(['1'])
  })

  it.each([
    ['resources', 'events'],
    ['events', 'resources'],
  ])('links once the %s arrive after the %s', async (late) => {
    const heldFetch = createHeldFetch(() => (late === 'resources' ? resources : events) as any[])
    const calendar = initCalendar({
      ...options,
      resources: late === 'resources' ? heldFetch.fetch : resources,
      events: late === 'events' ? heldFetch.fetch : events,
    })
    await waitForSettle()

    expect(new TimelineModel(calendar.el).getEventEls()).toHaveLength(0)

    await heldFetch.releaseAll()

    expect(summarize(calendar)).toEqual(EXPECTED)
  })

  // https://github.com/fullcalendar/fullcalendar/issues/7300
  it.each([
    ['an unknown resource', () => resources, ['a']],
    ['resources that haven\'t arrived yet', () => createHeldFetch(() => resources).fetch, []],
  ])('leaves %s out of getResources', async (_desc, buildResources, expectedIds) => {
    const calendar = initCalendar({
      ...options,
      resources: buildResources(),
      events: [{ id: '1', resourceIds: ['a', 'z'], start: '2015-07-11T09:00:00' }],
    })
    await waitForSettle()

    expect(calendar.getEventById('1')!.getResources().map((resource) => resource.id)).toEqual(expectedIds)
  })

  describe('EventApi::setResources', () => {
    const setResourcesOptions = {
      ...options,
      resources: [...resources, { id: 'c', title: 'room c' }],
      events: [{ id: '1', title: 'event 1', resourceId: 'a', start: '2015-07-11T09:00:00' }],
    }

    it('recommends setResources once for each refused assignment', () => {
      const eventChange = vi.fn()
      const calendar = initCalendar({ ...setResourcesOptions, eventChange })
      const event = calendar.getEventById('1')!
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        event.setProp('resourceId', 'b')
        event.setProp('resourceIds', ['b'])
        expect(warning).toHaveBeenCalledTimes(2)
        for (const args of warning.mock.calls) {
          expect(args.join(' ')).toContain('setResources')
        }
        expect(eventChange).not.toHaveBeenCalled()
        expect(event.getResources().map((resource) => resource.id)).toEqual(['a'])
      } finally {
        warning.mockRestore()
      }
    })

    it.each([
      ['ids', () => ['b', 'c']],
      ['ResourceApi objects', (calendar: Calendar) => [calendar.getResourceById('b')!, calendar.getResourceById('c')!]],
    ])('accepts %s', async (_desc, buildInput) => {
      const calendar = initCalendar(setResourcesOptions)
      const event = calendar.getEventById('1')!

      event.setResources(buildInput(calendar))
      await waitForSettle()

      expect(event.getResources().map((resource) => resource.id)).toEqual(['b', 'c'])
      const timeline = new TimelineModel(calendar.el)
      expect(timeline.getEventEls('1', 'a')).toHaveLength(0)
      expect(timeline.getEventEls('1', 'b')).toHaveLength(1)
      expect(timeline.getEventEls('1', 'c')).toHaveLength(1)
    })
  })

  it('keeps an event\'s resources when another prop changes', () => {
    const calendar = initCalendar({
      ...options,
      resources,
      events: [{ id: '1', title: 'event 0', start: '2015-07-11', resourceIds: ['a', 'b'] }],
    })

    calendar.getEventById('1')!.setProp('title', 'cool')

    const event = calendar.getEventById('1')!
    expect(event.title).toBe('cool')
    expect(event.getResources().map((resource) => resource.id)).toEqual(['a', 'b'])
  })
})

it.each([null, undefined])('does not turn a missing resource ID into a string (%j)', (id) => {
  const calendar = initCalendar({
    resources: [{ id, title: 'A' }, { id, title: 'B' }] as any,
    events: [{ start: '2026-01-05', resourceId: id } as any],
  })
  expect(calendar.getResources()).toHaveLength(2)
  expect(calendar.getResourceById(String(id))).toBeNull()
  expect(calendar.getEvents()[0].getResources()).toEqual([])
})
