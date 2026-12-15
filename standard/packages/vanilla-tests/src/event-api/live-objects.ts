import { describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions, EventApi, EventInput } from 'fullcalendar'
import rrulePlugin from '@fullcalendar/rrule'
import { initCalendar } from '../lib/calendar'
import { getLeafTexts } from '../lib/intl'
import { getEventEls, queryParts } from '../lib/models/events'
import { DayGridModel } from '../lib/models/day-grid'
import { TimeGridModel } from '../lib/models/time-grid'
import { getRectCenter, pointer } from '../lib/pointer'
import { waitForSettle } from '../lib/settle'

/*
Each event has one EventApi object, and each event source one EventSourceApi object. It's always up to date,
like an element that the DOM's getElementById gives
*/
describe('one live object per event', () => {
  const options: CalendarOptions = {
    initialView: 'dayGridMonth',
    initialDate: '2026-06-10',
    timeZone: 'America/New_York',
  }
  const single: EventInput = { id: 'a', title: 'first', start: '2026-06-10T09:00:00', end: '2026-06-10T10:00:00' }
  const daily: EventInput = { id: 'r', title: 'daily', startTime: '09:00', startRecur: '2026-06-01' }

  function init(events: EventInput[], moreOptions: CalendarOptions = {}): Calendar {
    return initCalendar({ ...options, plugins: [rrulePlugin], events, ...moreOptions })
  }

  function getTexts(calendar: Calendar, id: string): string[] {
    const els = id === 'bg' ? queryParts(calendar.el, 'backgroundEvent') : getEventEls(calendar.el, id)
    return els.flatMap((el) => getLeafTexts(el))
  }

  describe('is the same object', () => {
    it('in every method', () => {
      const calendar = init([single])
      const event = calendar.getEventById('a')!
      expect(calendar.getEventById('a')).toBe(event)
      expect(calendar.getEvents()[0]).toBe(event)
      expect(calendar.addEvent(event)).toBe(event)
    })

    it('that addEvent returned', async () => {
      const eventAdd = vi.fn()
      const eventContent = vi.fn()
      const calendar = init([], { eventAdd, eventContent })
      const event = calendar.addEvent(single)!
      await waitForSettle()
      expect(calendar.getEventById('a')).toBe(event)
      expect(eventAdd.mock.calls[0][0].event).toBe(event)
      expect(eventContent.mock.calls[0][0].event).toBe(event)
    })

    it('in rendering, and in the callbacks of the mouse and keyboard', async () => {
      const infos: Record<string, any> = {}
      const drawnEvents: EventApi[] = []
      const keep = (name: string) => (info: any) => { infos[name] = info }
      const keepDrawn = (info: any): any => { drawnEvents.push(info.event) }
      const calendar = init([single, { id: 'bg', display: 'background', start: '2026-06-12' }], {
        eventClass: keepDrawn,
        eventContent: keepDrawn,
        eventDidMount: keepDrawn,
        backgroundEventClass: keepDrawn,
        backgroundEventContent: keepDrawn,
        eventMouseEnter: keep('eventMouseEnter'),
        eventMouseLeave: keep('eventMouseLeave'),
        eventClick: keep('eventClick'),
      })
      await waitForSettle()
      const event = calendar.getEventById('a')!
      const bgEvent = calendar.getEventById('bg')!
      expect(drawnEvents.filter((drawnEvent) => drawnEvent === event).length).toBeGreaterThanOrEqual(3)
      expect(drawnEvents.filter((drawnEvent) => drawnEvent === bgEvent).length).toBeGreaterThanOrEqual(2)
      expect(new Set(drawnEvents).size).toBe(2)
      const el = getEventEls(calendar.el, 'a')[0]

      await pointer.click(getRectCenter(el.getBoundingClientRect()))
      await pointer.move({ x: 1, y: 1 })
      for (const name of ['eventMouseEnter', 'eventClick', 'eventMouseLeave']) {
        expect(infos[name].event, name).toBe(event)
      }

      delete infos.eventClick
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(infos.eventClick.event).toBe(event)
    })

    it('in moreLinkClick', async () => {
      const moreLinkClick = vi.fn()
      const calendar = init([single, { ...single, id: 'b' }], { dayMaxEvents: 1, moreLinkClick })
      await waitForSettle()
      queryParts(calendar.el, 'moreLink')[0].click()
      const { allSegs, hiddenSegs } = moreLinkClick.mock.calls[0][0]
      expect(allSegs.map((seg: any) => seg.event)).toEqual(calendar.getEvents())
      expect(allSegs[0].event).toBe(calendar.getEventById('a'))
      expect(hiddenSegs[0].event).toBe(calendar.getEventById('b'))
    })

    it('in eventsSet, and as a related event', () => {
      const eventsSet = vi.fn()
      const eventChange = vi.fn()
      const calendar = init([{ ...single, groupId: 'g' }, { ...single, id: 'b', groupId: 'g' }], { eventsSet, eventChange })
      const [event, otherEvent] = calendar.getEvents()
      expect(eventsSet.mock.calls[0][0][0]).toBe(event)
      event.moveDates({ days: 1 })
      expect(eventChange.mock.calls[0][0].event).toBe(event)
      expect(eventChange.mock.calls[0][0].relatedEvents).toEqual([otherEvent])
      expect(eventChange.mock.calls[0][0].relatedEvents[0]).toBe(otherEvent)
    })

    it('after events are given again with the same ids', () => {
      const calendar = init([single, { title: 'no id', start: '2026-06-11' }])
      const events = calendar.getEvents()
      calendar.setOption('events', [{ ...single, title: 'changed' }, { title: 'no id', start: '2026-06-11' }])
      expect(calendar.getEventById('a')).toBe(events[0])
      expect(events[0].title).toBe('changed')
    })

    it('for an occurrence that stays in view, but not for another occurrence', () => {
      const calendar = init([daily])
      const events = calendar.getEvents()
      expect(new Set(events).size).toBe(events.length)
      expect(calendar.getEventById('r')).toBe(calendar.getEventById('r'))
      expect(events).not.toContain(calendar.getEventById('r'))

      calendar.next()
      const { startStr } = calendar.getEvents()[0]
      expect(calendar.getEvents()[0]).toBe(events.find((event) => event.startStr === startStr))
    })
  })

  describe('is up to date', () => {
    it('after a change through the API, with the old data in oldEvent', () => {
      const eventChange = vi.fn()
      const calendar = init([single], { eventChange })
      const event = calendar.getEventById('a')!
      event.setProp('title', 'second')
      event.setStart('2026-06-10T08:00:00')
      expect([event.title, event.startStr]).toEqual(['second', '2026-06-10T08:00:00-04:00'])

      const [[change0], [change1]] = eventChange.mock.calls
      expect(change0.oldEvent).not.toBe(event)
      expect([change0.oldEvent.title, change0.event.title]).toEqual(['first', 'second'])
      expect([change1.oldEvent.startStr, change1.event.startStr])
        .toEqual(['2026-06-10T09:00:00-04:00', '2026-06-10T08:00:00-04:00'])

      change1.revert()
      expect(event.startStr).toBe('2026-06-10T09:00:00-04:00')
    })

    it('when it\'s changed through oldEvent', () => {
      const eventChange = vi.fn()
      const calendar = init([single], { eventChange })
      const event = calendar.getEventById('a')!
      event.setProp('title', 'second')
      eventChange.mock.calls[0][0].oldEvent.setExtendedProp('prop', 1)
      expect([event.title, event.extendedProps.prop]).toEqual(['second', 1])
      expect(eventChange.mock.calls[1][0].event).toBe(event)
    })

    it('right away in a callback that changes it', () => {
      let titles: string[] = []
      const calendar = init([single], {
        eventsSet([event]) {
          if (event.title === 'first') {
            event.setProp('title', 'second')
            titles.push(event.title)
          }
        },
      })
      expect(titles).toEqual(['second'])
      expect(calendar.getEventById('a')!.title).toBe('second')
    })

    it('as related events of a change that\'s made in a callback', async () => {
      let change: (() => void) | undefined
      const eventChange = vi.fn((info) => {
        titles.push([info.event.title, ...info.relatedEvents.map((event: EventApi) => event.title)])
      })
      const titles: string[][] = []
      const calendar = init([], {
        events: async () => ['a', 'b'].map((id) => ({ ...single, id, groupId: 'group' })),
        loading() {
          change?.()
          change = undefined
        },
        eventChange,
      })
      await waitForSettle()
      change = () => calendar.getEventById('a')!.setProp('title', 'second')
      calendar.refetchEvents()
      expect(titles).toEqual([['second', 'second']])
      expect(eventChange.mock.calls[0][0].relatedEvents).toEqual([calendar.getEventById('b')])
    })

    it('after several are added in a callback', async () => {
      let add: (() => void) | undefined
      let events: EventApi[] = []
      const calendar = init([], {
        events: async () => [],
        loading() {
          add?.()
          add = undefined
        },
      })
      await waitForSettle()
      add = () => { events = ['a', 'b', 'c'].map((id) => calendar.addEvent({ ...single, id })!) }
      calendar.refetchEvents()
      expect(events).toHaveLength(3)
      for (const event of events) {
        expect(calendar.getEventById(event.id)).toBe(event)
      }
      events[0].setProp('title', 'second')
      expect(calendar.getEventById('a')!.title).toBe('second')
    })

    it('after a drag, whose previews are separate objects', async () => {
      const previews = new Set<EventApi>()
      const infos: Record<string, any> = {}
      const keep = (name: string) => (info: any) => { infos[name] = info }
      const calendar = init([single, { id: 'b', start: '2026-06-11T09:30:00' }], {
        initialView: 'timeGridWeek',
        scrollTime: '08:00',
        editable: true,
        dragScroll: false,
        eventOverlap: (stillEvent, movingEvent) => {
          previews.add(movingEvent!)
          expect(stillEvent).toBe(calendar.getEventById('b'))
          return true
        },
        eventAllow: (_span, draggedEvent) => draggedEvent === event,
        eventContent: (info) => {
          if (info.isMirror) {
            previews.add(info.event)
          }
          return true
        },
        eventDragStart: keep('eventDragStart'),
        eventDragStop: keep('eventDragStop'),
        eventDrop: keep('eventDrop'),
      })
      const event = calendar.getEventById('a')!
      await waitForSettle()
      await new TimeGridModel(calendar.el).dragEvent('a', '2026-06-10T09:00', '2026-06-11T09:00')

      expect(previews.size).toBeGreaterThanOrEqual(2)
      expect(previews).not.toContain(event)
      expect([...previews].at(-1)!.startStr).toBe('2026-06-11T09:00:00-04:00')
      for (const name of ['eventDragStart', 'eventDragStop', 'eventDrop']) {
        expect(infos[name].event, name).toBe(event)
      }
      expect(event.startStr).toBe('2026-06-11T09:00:00-04:00')
      expect(infos.eventDrop.oldEvent.startStr).toBe('2026-06-10T09:00:00-04:00')

      infos.eventDrop.revert()
      expect(event.startStr).toBe('2026-06-10T09:00:00-04:00')
    })

    it('after a resize', async () => {
      const eventResize = vi.fn()
      const eventResizeStart = vi.fn()
      const eventResizeStop = vi.fn()
      const calendar = init([{ id: 'a', start: '2026-06-10' }], {
        editable: true, dragScroll: false, eventResize, eventResizeStart, eventResizeStop,
      })
      const event = calendar.getEventById('a')!
      await waitForSettle()
      await new DayGridModel(calendar.el).resizeEvent('a', 'end', '2026-06-10', '2026-06-11')
      for (const handler of [eventResizeStart, eventResizeStop, eventResize]) {
        expect(handler.mock.calls[0][0].event).toBe(event)
      }
      expect(event.endStr).toBe('2026-06-12')
      expect(eventResize.mock.calls[0][0].oldEvent.endStr).toBe('')
    })

    it('after a timeZone change', () => {
      const calendar = init([single])
      const event = calendar.getEventById('a')!
      calendar.setOption('timeZone', 'UTC')
      expect(event.startStr).toBe('2026-06-10T13:00:00Z')
      expect(event.formatRange({ hour: 'numeric', hour12: false })).toContain('13')
    })
  })

  describe('eventChange\'s revert', () => {
    it('only reverts that change', () => {
      const eventChange = vi.fn()
      const calendar = init([single, { ...single, id: 'b' }], { eventChange })
      calendar.getEventById('a')!.setProp('title', 'second')
      calendar.getEventById('b')!.setProp('title', 'second')
      calendar.addEvent({ ...single, id: 'c' })
      eventChange.mock.calls[0][0].revert()
      expect(calendar.getEvents().map((event) => [event.id, event.title])).toEqual([
        ['a', 'first'], ['b', 'second'], ['c', 'first'],
      ])
    })

    // a group moves together, and is put back together
    it('puts back the events of a group that moved with it, and only them', () => {
      const eventChange = vi.fn()
      const calendar = init([
        { ...single, id: 'a', groupId: 'g' },
        { ...single, id: 'b', groupId: 'g' },
        { ...single, id: 'c' },
      ], { eventChange })
      const getStarts = () => calendar.getEvents().map((event) => [event.id, event.startStr.slice(8, 13)])

      calendar.getEventById('a')!.moveDates({ days: 1 })
      expect(eventChange.mock.calls[0][0].relatedEvents.map((event: EventApi) => event.id)).toEqual(['b'])
      calendar.getEventById('c')!.moveDates({ days: 2 })
      expect(getStarts()).toEqual([['a', '11T09'], ['b', '11T09'], ['c', '12T09']])

      eventChange.mock.calls[0][0].revert()
      expect(getStarts()).toEqual([['a', '10T09'], ['b', '10T09'], ['c', '12T09']])
    })

    it('undoes later changes to the events of the group too', () => {
      const eventChange = vi.fn()
      const calendar = init([
        { ...single, id: 'a', groupId: 'g' },
        { ...single, id: 'b', groupId: 'g' },
      ], { eventChange })
      const getStarts = () => calendar.getEvents().map((event) => [event.id, event.title, event.startStr.slice(8, 13)])

      calendar.getEventById('a')!.moveDates({ days: 1 })
      calendar.getEventById('b')!.setProp('title', 'second') // renames the group
      calendar.getEventById('b')!.moveDates({ days: 1 })
      expect(getStarts()).toEqual([['a', 'second', '12T09'], ['b', 'second', '12T09']])

      eventChange.mock.calls[0][0].revert()
      expect(getStarts()).toEqual([['a', 'first', '10T09'], ['b', 'first', '10T09']])
    })

    it.each<[string, EventInput]>([
      ['timed to all-day', daily],
      ['all-day to timed', { id: 'r', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startRecur: '2026-06-01' }],
    ])('puts every occurrence back after one is changed from %s', (_desc, input) => {
      const eventChange = vi.fn()
      const calendar = init([input], { eventChange })
      const getStartStrs = () => calendar.getEvents().map((event) => event.startStr)
      const startStrs = getStartStrs()
      const event = calendar.getEvents()[1]
      event.setAllDay(!event.allDay)
      expect(getStartStrs()).not.toEqual(startStrs)
      eventChange.mock.calls[0][0].revert()
      expect(getStartStrs()).toEqual(startStrs)
    })

    it('doesn\'t bring an occurrence into another view', () => {
      const eventChange = vi.fn()
      const calendar = init([daily], { initialView: 'dayGridDay', eventChange })
      calendar.getEvents()[0].setProp('title', 'second')
      calendar.next()
      eventChange.mock.calls[0][0].revert()
      expect(calendar.getEvents().map((event) => [event.title, event.startStr])).toEqual([
        ['daily', '2026-06-11T09:00:00-04:00'],
      ])
    })

    it.each<[string, (calendar: Calendar) => Promise<void>]>([
      ['eventDrop', ({ el }) => new DayGridModel(el).dragEvent('a', '2026-06-10', '2026-06-12')],
      ['eventResize', ({ el }) => new DayGridModel(el).resizeEvent('a', 'end', '2026-06-10', '2026-06-12')],
    ])('goes back to what oldEvent has, also if it was changed right before %s', async (name, interact) => {
      const handler = vi.fn()
      const changeTitle = () => calendar.getEventById('a')!.setProp('title', 'second')
      const calendar = init([{ id: 'a', title: 'first', start: '2026-06-10' }], {
        editable: true, dragScroll: false, eventDragStop: changeTitle, eventResizeStop: changeTitle, [name]: handler,
      })
      await waitForSettle()
      await interact(calendar)
      const { oldEvent, revert } = handler.mock.calls[0][0]
      expect([oldEvent.title, oldEvent.startStr, oldEvent.endStr]).toEqual(['second', '2026-06-10', ''])
      revert()
      expect(calendar.getEventById('a')!.toPlainObject()).toEqual(oldEvent.toPlainObject())
    })

    it('gives an event back that was removed right before eventDrop', async () => {
      const eventDrop = vi.fn()
      const calendar = init([{ id: 'a', start: '2026-06-10' }], {
        editable: true, dragScroll: false, eventDrop, eventDragStop: (info) => info.event.remove(),
      })
      await waitForSettle()
      await new DayGridModel(calendar.el).dragEvent('a', '2026-06-10', '2026-06-12')
      expect(calendar.getEventById('a')!.startStr).toBe('2026-06-12')
      expect(eventDrop.mock.calls[0][0].event).toBe(calendar.getEventById('a'))
    })
  })

  describe('draws a change', () => {
    it.each(['a', 'bg'])('of the title of event %s, with eventContent', async (id) => {
      const eventContent = vi.fn((info: any) => info.event.title)
      const calendar = init([single, { id: 'bg', title: 'first', display: 'background', start: '2026-06-12' }], {
        eventContent,
        backgroundEventContent: eventContent,
      })
      await waitForSettle()
      eventContent.mockClear()

      calendar.getEventById(id)!.setProp('title', 'second')
      await waitForSettle()
      expect(getTexts(calendar, id)).toEqual(['second'])
      expect(eventContent).toHaveBeenCalledTimes(1) // only that event
    })

    it.each(['a', 'bg'])('of the title of event %s, by default', async (id) => {
      const calendar = init([single, { id: 'bg', title: 'first', display: 'background', start: '2026-06-12' }])
      await waitForSettle()
      calendar.getEventById(id)!.setProp('title', 'second')
      await waitForSettle()
      expect(getTexts(calendar, id)).toContain('second')
    })

    it('of something only eventContent shows', async () => {
      const calendar = init([single], { eventContent: (info) => info.event.extendedProps.note || 'none' })
      await waitForSettle()
      calendar.getEventById('a')!.setExtendedProp('note', 'hello')
      await waitForSettle()
      expect(getTexts(calendar, 'a')).toEqual(['hello'])
    })
  })

  describe('of a removed event', () => {
    it('keeps the last values, and only warns when it\'s changed', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const eventChange = vi.fn()
      const eventRemove = vi.fn()
      const calendar = init([single], { eventChange, eventRemove })
      const event = calendar.getEventById('a')! // not read until later
      event.setProp('title', 'second')
      calendar.getEventById('a')!.remove()
      eventChange.mockClear()
      expect(eventRemove).toHaveBeenCalledTimes(1)
      expect(eventRemove.mock.calls[0][0].event).toBe(event)

      event.setProp('title', 'third')
      event.setDates('2026-06-01', null)
      event.setStart('2026-06-01')
      event.setEnd(null)
      event.moveEnd('01:00')
      event.setAllDay(true)
      event.remove()
      expect(warn).toHaveBeenCalledTimes(7)
      expect(eventChange).not.toHaveBeenCalled()
      expect(eventRemove).toHaveBeenCalledTimes(1)
      expect([event.title, event.startStr, event.endStr, event.allDay])
        .toEqual(['second', '2026-06-10T09:00:00-04:00', '2026-06-10T10:00:00-04:00', false])
      expect(event.toPlainObject().title).toBe('second')
      warn.mockRestore()
    })

    it.each<[string, (calendar: Calendar) => void]>([
      ['removeAllEvents', (calendar) => calendar.removeAllEvents()],
      ['a new events array', (calendar) => calendar.setOption('events', [])],
      ['its source being removed', (calendar) => calendar.getEventSources()[0].remove()],
    ])('keeps the last values after %s', (_desc, remove) => {
      const calendar = init([single])
      const event = calendar.getEventById('a')!
      remove(calendar)
      expect(calendar.getEvents()).toEqual([])
      expect([event.id, event.title, event.startStr]).toEqual(['a', 'first', '2026-06-10T09:00:00-04:00'])
      expect(event.source).toBe(calendar.getEventSources()[0] || null)
    })

    it.each<[string, (calendar: Calendar, event: EventApi, revert: () => void) => void]>([
      ['addEvent', (calendar, event) => { expect(calendar.addEvent(event)).toBe(event) }],
      ['revert', (_calendar, _event, revert) => revert()],
    ])('is live again after %s', async (_desc, restore) => {
      let revert: () => void
      const calendar = init([single], { eventRemove: (info) => { revert = info.revert } })
      const event = calendar.getEventById('a')!
      event.setProp('title', 'second')
      event.remove()
      restore(calendar, event, revert!)
      expect(calendar.getEvents()).toHaveLength(1)
      expect(calendar.getEventById('a')).toBe(event)

      event.setProp('title', 'third')
      await waitForSettle()
      expect(event.title).toBe('third')
      expect(getTexts(calendar, 'a')).toContain('third')
    })

    it('is live again after the removal is reverted in another change\'s callback', async () => {
      let removeAndRevert: (() => void) | undefined
      const calendar = init([single], {
        loading() {
          removeAndRevert?.()
          removeAndRevert = undefined
        },
        eventRemove: (info) => info.revert(),
      })
      const source = calendar.addEventSource({ events: async () => [] })
      await waitForSettle()
      const event = calendar.getEventById('a')!
      removeAndRevert = () => event.remove()
      source.refetch()
      expect(removeAndRevert).toBe(undefined)
      expect(calendar.getEventById('a')).toBe(event)
      event.setProp('title', 'second')
      expect(event.title).toBe('second')
    })

    it('isn\'t live for another event with the same id', () => {
      const calendar = init([single])
      const event = calendar.getEventById('a')!
      event.remove()
      const newEvent = calendar.addEvent({ ...single, title: 'new' })!
      expect(newEvent).not.toBe(event)
      expect(calendar.getEventById('a')).toBe(newEvent)
      expect(event.title).toBe('first')
    })
  })

  describe('of a recurring event', () => {
    it.each<[string, EventInput]>([
      ['a simple rule', daily],
      ['an rrule', { id: 'r', rrule: { dtstart: '2026-06-01T09:00:00', freq: 'daily' } }],
    ])('brings back every occurrence of %s when the removal is reverted', (_desc, input) => {
      for (const getEvent of [
        (calendar: Calendar) => calendar.getEvents()[2],
        (calendar: Calendar) => calendar.getEventById('r')!,
      ]) {
        let revert: () => void
        const calendar = init([input], { eventRemove: (info) => { revert = info.revert } })
        const events = calendar.getEvents()
        const startStrs = events.map((event) => event.startStr)
        const event = getEvent(calendar)
        event.remove()
        expect(calendar.getEvents()).toEqual([])
        expect(event.id).toBe('r')

        revert!()
        expect(calendar.getEvents().map((e) => e.startStr)).toEqual(startStrs)
        expect(calendar.getEvents()[2]).toBe(events[2])
        expect(calendar.getEventById('r')).toBe(calendar.getEventById('r'))
      }
    })

    it('has the occurrences of the dates in view if the removal is reverted later', () => {
      let revert: () => void
      const calendar = init([daily], { initialView: 'dayGridWeek', eventRemove: (info) => { revert = info.revert } })
      calendar.getEvents()[0].moveDates({ hours: 1 })
      calendar.getEvents()[0].remove()
      calendar.next()
      revert!()
      expect(calendar.getEvents().map((event) => event.startStr)).toEqual(
        [14, 15, 16, 17, 18, 19, 20].map((day) => `2026-06-${day}T09:00:00-04:00`),
      )
      const { apis } = (calendar as any)._eventApis
      expect([...apis.values()].filter((event: any) => !event._isLive)).toEqual([]) // none kept for nothing
    })

    it('keeps a moved occurrence when the removal is reverted', () => {
      let revert: () => void
      const calendar = init([daily], { initialView: 'dayGridWeek', eventRemove: (info) => { revert = info.revert } })
      const event = calendar.getEvents()[0]
      event.moveDates({ hours: 1 })
      event.remove()
      revert!()
      expect(event.startStr).toBe('2026-06-07T10:00:00-04:00')
      expect(calendar.getEvents()[0]).toBe(event)
    })

    it('has no dates from getEventById, and changes with the others', () => {
      const calendar = init([daily])
      const event = calendar.getEventById('r')!
      expect([event.start, event.startStr, event.title]).toEqual([null, '', 'daily'])
      calendar.getEvents()[0].setProp('title', 'changed')
      expect(event.title).toBe('changed')
      expect(calendar.getEvents()[5].title).toBe('changed')
    })

    it('keeps the last values of an occurrence that\'s out of view', () => {
      const calendar = init([daily], { initialView: 'dayGridWeek' })
      const event = calendar.getEvents()[0]
      calendar.next()
      expect(event.startStr).toBe('2026-06-07T09:00:00-04:00')
      calendar.prev()
      expect(calendar.getEvents()[0]).not.toBe(event) // it was forgotten
      expect(calendar.getEvents()[0].startStr).toBe(event.startStr)
    })
  })

  it('is another object in another calendar', () => {
    const calendar0 = init([single])
    const calendar1 = init([])
    const event0 = calendar0.getEventById('a')!
    const event1 = calendar1.addEvent(event0)!
    expect(event1).not.toBe(event0)
    expect(calendar1.getEventById('a')).toBe(event1)
    event1.setProp('title', 'second')
    expect([event0.title, event1.title]).toEqual(['first', 'second'])
  })

  describe('EventSourceApi', () => {
    it('is the same object, also after it\'s removed and added again', () => {
      const calendar = init([single])
      const source = calendar.getEventSources()[0]
      expect(calendar.getEventSources()[0]).toBe(source)
      expect(calendar.getEventById('a')!.source).toBe(source)

      const added = calendar.addEventSource({ id: 's', events: [{ id: 'b', start: '2026-06-10' }] })
      expect(calendar.getEventSourceById('s')).toBe(added)
      added.remove()
      expect(added.id).toBe('s')
      expect(calendar.getEventSourceById('s')).toBe(null)
      expect(calendar.addEventSource(added)).toBe(added)
      expect(calendar.getEventSourceById('s')).toBe(added)
      expect(calendar.getEventById('b')!.source).toBe(added)
    })

    it('is the same object after a refetch', () => {
      const calendar = initCalendar({ ...options, events: (_info, success) => success([single]) })
      const [source] = calendar.getEventSources()
      source.refetch()
      calendar.next()
      expect(calendar.getEventSources()).toHaveLength(1)
      expect(calendar.getEventSources()[0]).toBe(source)
    })

    it('fetches again when it\'s added again', () => {
      const fetchEvents = vi.fn((_info: any, success: (events: EventInput[]) => void) => success([single]))
      const calendar = initCalendar({ ...options, events: fetchEvents })
      const [source] = calendar.getEventSources()
      source.remove()
      expect(calendar.getEvents()).toEqual([])
      calendar.addEventSource(source)
      expect(fetchEvents).toHaveBeenCalledTimes(2)
      expect(calendar.getEvents()).toHaveLength(1)
    })
  })
})
