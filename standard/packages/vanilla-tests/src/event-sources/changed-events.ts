import { describe, expect, it } from 'vitest'
import { Calendar, CalendarOptions, EventInput } from 'fullcalendar'
import rrulePlugin from '@fullcalendar/rrule'
import { buildCalendarOptions, initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { waitForSettle } from '../lib/settle'

/*
What's drawn when an app gives its events again, having changed some: which edits show, which events are
drawn again, and what happens to changes made with the API.
SEE ALSO: reconcile.unit.ts (the matching), refetch-keeps-events.ts
*/
describe('events given again', () => {
  const options: CalendarOptions = { initialView: 'dayGridMonth', initialDate: '2024-01-10' }

  function getTitles(calendar: Calendar): string[] {
    return calendar.getEvents().map((event) => event.title)
  }

  // the events drawn since the last call
  function trackDrawn(): { getDrawn: () => string[], options: CalendarOptions } {
    let drawn: string[] = []
    return {
      getDrawn() {
        const res = drawn
        drawn = []
        return res
      },
      options: {
        eventContent(info) {
          const { dept, tags } = info.event.extendedProps
          const text = [info.event.title, dept?.name, tags?.join('+')].filter(Boolean).join(' ')
          drawn.push(text)
          return text
        },
      },
    }
  }

  // as React, plain JS and LWC give options
  describe('edited in place, then', () => {
    it.each<[string, (events: EventInput[]) => EventInput[], string]>([
      ['a new array of the same objects: not seen', (events) => [...events], 'a'],
      ['the same objects and another: not seen', (events) => [...events, { id: 'c', start: '2024-01-12' }], 'a'],
      ['copies: seen', (events) => events.map((event) => ({ ...event })), 'a, edited'],
    ])('%s', async (_desc, getNewEvents, expectedTitle) => {
      const events = [{ id: 'a', title: 'a', start: '2024-01-10' }, { id: 'b', title: 'b', start: '2024-01-11' }]
      const calendar = initCalendar({ ...options, events })
      events[0].title = 'a, edited'
      calendar.resetOptions(buildCalendarOptions({ ...options, events: getNewEvents(events) }))
      expect(calendar.getEventById('a')!.title).toBe(expectedTitle)
    })

    it('copies, with an array and a date inside edited: seen', async () => {
      const events = [{ id: 'a', title: 'a', start: new Date('2024-01-10T00:00:00Z'), tags: ['x'] }]
      const tracker = trackDrawn()
      const calendar = initCalendar({ ...options, ...tracker.options, events })
      await waitForSettle()
      tracker.getDrawn()
      events[0].start.setUTCDate(11)
      events[0].tags.push('y')
      calendar.resetOptions(buildCalendarOptions({
        ...options, ...tracker.options, events: events.map((event) => ({ ...event })),
      }))
      await waitForSettle()
      expect(tracker.getDrawn()).toEqual(['a x+y'])
      expect(calendar.getEvents()[0].startStr).toBe('2024-01-11T00:00:00Z')
    })

    it('an array inside, then an event as it was first: the edit is gone', async () => {
      const buildEvents = () => [{ id: 'a', title: 'a', start: '2024-01-10', tags: ['x'] }]
      const events = buildEvents()
      const tracker = trackDrawn()
      const calendar = initCalendar({ ...options, ...tracker.options, events })
      events[0].tags.push('y')
      calendar.setOption('events', buildEvents())
      await waitForSettle()
      expect(tracker.getDrawn().pop()).toBe('a x')
      expect(calendar.getEvents()[0].extendedProps.tags).toEqual(['x'])
    })

    it.each([[[]], [['events']]])('the array, then one as it was first: the edit is gone, with %j named', (names) => {
      const a = { title: 'a', start: '2024-01-10' }
      const events = [a]
      const calendar = initCalendar({ ...options, events })
      events.push({ title: 'b', start: '2024-01-11' })
      calendar.resetOptions(buildCalendarOptions({ ...options, events: [a] }), names)
      expect(getTitles(calendar)).toEqual(['a'])
      calendar.getEventSources()[0].refetch()
      expect(getTitles(calendar)).toEqual(['a'])
    })

    it.each([
      ['events', (events: EventInput[]) => ({ events })],
      ['eventSources', (events: EventInput[]) => ({ eventSources: [events] })],
    ])('the array, then a copy of it: seen, for %s', (_optionName, getOption) => {
      const events = [{ id: 'a', title: 'a', start: '2024-01-10' }]
      const calendar = initCalendar({ ...options, ...getOption(events) })
      events.push({ id: 'b', title: 'b', start: '2024-01-11' })
      calendar.resetOptions(buildCalendarOptions({ ...options, ...getOption([...events]) }))
      expect(getTitles(calendar)).toEqual(['a', 'b'])
      events.pop()
      calendar.resetOptions(buildCalendarOptions({ ...options, ...getOption([...events]) }))
      expect(getTitles(calendar)).toEqual(['a'])
    })

    it('copies, but an object inside was edited: not seen', async () => {
      const events = [{ id: 'a', title: 'a', start: '2024-01-10', dept: { name: 'x' } }]
      const tracker = trackDrawn()
      const calendar = initCalendar({ ...options, ...tracker.options, events })
      await waitForSettle()
      tracker.getDrawn()
      events[0].dept.name = 'y'
      calendar.resetOptions(buildCalendarOptions({
        ...options, ...tracker.options, events: events.map((event) => ({ ...event })),
      }))
      await waitForSettle()
      expect(tracker.getDrawn()).toEqual([])
    })
  })

  // as Vue's deep watchers and Angular's deepChangeDetection report it
  describe('edited in place, with the option named', () => {
    it.each([
      ['events', (events: EventInput[]) => ({ events })],
      ['eventSources', (events: EventInput[], sources: any[]) => ({ eventSources: sources })],
    ])('draws what changed, at any depth: %s', async (optionName, getOption) => {
      const events: any[] = [
        { title: 'a', start: '2024-01-08' },
        { title: 'b', start: '2024-01-09' },
        { title: 'c', start: '2024-01-10', dept: { name: 'x' } },
        { title: 'd', start: '2024-01-11', tags: ['x'] },
        { title: 'e', start: '2024-01-12', class: ['x'] },
        { title: 'f', start: new Date('2024-01-13T00:00:00Z') },
      ]
      const option = getOption(events, [{ events, color: 'red' }])
      const tracker = trackDrawn()
      const calendar = initCalendar({ ...options, ...tracker.options, ...option })
      await waitForSettle()
      expect(tracker.getDrawn()).toHaveLength(6)

      events[1].title = 'b, edited'
      events[2].dept.name = 'y'
      events[3].tags.push('y')
      calendar.resetOptions(option, [optionName])
      await waitForSettle()
      expect(tracker.getDrawn().sort()).toEqual(['b, edited', 'c y', 'd x+y'])

      events[5].start.setUTCDate(14)
      calendar.resetOptions(option, [optionName])
      await waitForSettle()
      // c has an object inside that may have changed
      expect(tracker.getDrawn().sort()).toEqual(['c y', 'f'])
      expect(calendar.getEvents().find((event) => event.title === 'f')!.startStr).toBe('2024-01-14T00:00:00Z')
    })

    it('keeps the elements', async () => {
      const events = [{ title: 'a', start: '2024-01-08', dept: { name: 'x' } }]
      const calendar = initCalendar({ ...options, events })
      await waitForSettle()
      const el = getEventEls(calendar.el)[0]
      events[0].dept.name = 'y'
      calendar.resetOptions({ events }, ['events'])
      await waitForSettle()
      expect(getEventEls(calendar.el)[0]).toBe(el)
      expect(calendar.getEvents()[0].extendedProps.dept.name).toBe('y')
    })
  })

  it('without ids, draws only the one that changed, and keeps the others\' elements', async () => {
    const events = ['a', 'b', 'c'].map((title, i) => ({ title, start: `2024-01-1${i}` }))
    const tracker = trackDrawn()
    const classTitles = new Set<string>() // called more often than eventContent: on every render
    tracker.options.eventClass = (info) => { classTitles.add(info.event.title); return '' }
    const calendar = initCalendar({ ...options, ...tracker.options, events })
    await waitForSettle()
    tracker.getDrawn()
    classTitles.clear()
    const els = getEventEls(calendar.el)

    calendar.resetOptions(buildCalendarOptions({
      ...options, ...tracker.options, events: [events[0], { ...events[1], title: 'b, changed' }, events[2]],
    }))
    await waitForSettle()
    expect(tracker.getDrawn()).toEqual(['b, changed'])
    expect([...classTitles]).toEqual(['b, changed'])
    const newEls = getEventEls(calendar.el)
    expect([newEls[0] === els[0], newEls[1] === els[1], newEls[2] === els[2]]).toEqual([true, false, true])
  })

  it('with an eventDataTransform, draws only what changed', async () => {
    const events = ['a', 'b'].map((title, i) => ({ title, start: `2024-01-1${i}` }))
    const tracker = trackDrawn()
    const ownOptions = {
      ...options, ...tracker.options, eventDataTransform: (event) => ({ ...event, title: `(${event.title})` }),
    }
    const calendar = initCalendar({ ...ownOptions, events })
    await waitForSettle()
    expect(tracker.getDrawn()).toEqual(['(a)', '(b)'])
    calendar.resetOptions(buildCalendarOptions({ ...ownOptions, events: [events[0], { ...events[1], title: 'c' }] }))
    await waitForSettle()
    expect(tracker.getDrawn()).toEqual(['(c)'])
  })

  // a new function can't be told from one that does the same, so its option counts as changed. But not the events
  it('with an inline eventDataTransform, keeps what didn\'t change', () => {
    const events = ['a', 'b'].map((title, i) => ({ title, start: `2024-01-1${i}` }))
    const buildOptions = (events) => buildCalendarOptions({
      ...options, events, eventDataTransform: (event) => ({ ...event, title: `(${event.title})` }),
    })
    const getDefs = () => Object.values(calendar.getCurrentData().eventStore.defs)
    const calendar = initCalendar(buildOptions(events))
    const defs = getDefs()
    calendar.resetOptions(buildOptions([events[0], { ...events[1], title: 'c' }]))
    expect(getDefs()[0]).toBe(defs[0])
    expect(getTitles(calendar)).toEqual(['(a)', '(c)'])
  })

  // a function source may keep its events and edit them, then refetch
  it('refetched, the same objects edited in place: seen', async () => {
    const events = [
      { id: 'a', title: 'a', start: '2024-01-10' },
      { id: 'b', title: 'b', start: '2024-01-11', dept: { name: 'x' } },
      { id: 'c', title: 'c', start: '2024-01-12' },
    ]
    const tracker = trackDrawn()
    const calendar = initCalendar({ ...options, ...tracker.options, events: (_info, success) => success(events as any) })
    await waitForSettle()
    tracker.getDrawn()
    events[0].title = 'a, edited'
    events[1].dept!.name = 'y'
    calendar.refetchEvents()
    await waitForSettle()
    expect(tracker.getDrawn()).toEqual(['a, edited', 'b y'])
  })

  describe('changes made with the API', () => {
    const source = [
      { id: 'a', title: 'a', start: '2024-01-10' },
      { id: 'b', title: 'b', start: '2024-01-11' },
    ]
    const edits: [string, (calendar: Calendar) => void][] = [
      ['setProp', (calendar) => calendar.getEventById('a')!.setProp('title', 'edited')],
      ['setStart', (calendar) => calendar.getEventById('a')!.setStart('2024-01-20')],
      ['setExtendedProp', (calendar) => calendar.getEventById('a')!.setExtendedProp('x', 1)],
      ['remove', (calendar) => calendar.getEventById('a')!.remove()],
      ['addEvent', (calendar) => { calendar.addEvent({ id: 'c', title: 'c', start: '2024-01-12' }) }],
      ['addEvent to the source', (calendar) => { calendar.addEvent({ id: 'c', title: 'c', start: '2024-01-12' }, true) }],
    ]
    const getState = (calendar: Calendar) => JSON.stringify(
      calendar.getEvents().map((event) => event.toPlainObject()).sort((e0, e1) => e0.id < e1.id ? -1 : 1),
    )

    it.each(edits)('%s: undone when another event changes', (_name, edit) => {
      const calendar = initCalendar({ ...options, events: source })
      edit(calendar)
      const events = [source[0], { ...source[1], title: 'b, changed' }]
      calendar.resetOptions(buildCalendarOptions({ ...options, events }))
      expect(getState(calendar)).toBe(getState(initCalendar({ ...options, events })))
    })

    it.each(edits)('%s: kept when the same objects are given, another option changes, or the user navigates', (_name, edit) => {
      const calendar = initCalendar({ ...options, events: source })
      const initialState = getState(calendar)
      edit(calendar)
      const editedState = getState(calendar)
      expect(editedState).not.toBe(initialState)
      calendar.resetOptions(buildCalendarOptions({ ...options, events: [...source], weekNumbers: true }))
      calendar.next()
      calendar.prev()
      expect(getState(calendar)).toBe(editedState)
    })

    it('one that set an id, as after saving: matched by it', async () => {
      let events = source
      const calendar = initCalendar({ ...options, events: (_info, success) => success(events.map((event) => ({ ...event }))) })
      calendar.addEvent({ title: 'c', start: '2024-01-12' }, true)!.setProp('id', 'c')
      await waitForSettle()
      const el = getEventEls(calendar.el, 'c')[0]
      events = [...source, { id: 'c', title: 'c, saved', start: '2024-01-12' }]
      calendar.refetchEvents()
      await waitForSettle()
      expect(getEventEls(calendar.el, 'c')).toEqual([el])
      expect(el.textContent).toContain('c, saved')
    })
  })

  // parsed again, though the events didn't change
  describe('when something else that parsing depends on changed', () => {
    it('defaultAllDay', () => {
      const events = [{ id: 'a', start: '2024-01-10T10:00:00' }, { id: 'b', start: '2024-01-11T10:00:00' }]
      const calendar = initCalendar({ ...options, events })
      expect(calendar.getEventById('a')!.allDay).toBe(false)
      calendar.resetOptions(buildCalendarOptions({ ...options, defaultAllDay: true, events: [events[0]] }))
      expect(calendar.getEventById('a')!.allDay).toBe(true)
    })

    it('defaultTimedEventDuration, with forceEventDuration', () => {
      const events = [{ id: 'a', start: '2024-01-10T10:00:00' }, { id: 'b', start: '2024-01-11T10:00:00' }]
      const calendar = initCalendar({ ...options, forceEventDuration: true, events })
      expect(calendar.getEventById('a')!.endStr).toBe('2024-01-10T11:00:00Z')
      calendar.resetOptions(buildCalendarOptions({
        ...options, forceEventDuration: true, defaultTimedEventDuration: '03:00', events: [events[0]],
      }))
      expect(calendar.getEventById('a')!.endStr).toBe('2024-01-10T13:00:00Z')
    })

    it('firstDay, for an rrule without a WKST', () => {
      // every other week, on its Sunday and Tuesday. Which Sunday depends on the week's first day
      const events = [
        { id: 'a', allDay: true, rrule: { freq: 'weekly', interval: 2, byweekday: ['su', 'tu'], dtstart: '2024-01-02' } },
        { id: 'b', start: '2024-01-11' },
      ]
      const ownOptions = { ...options, plugins: [rrulePlugin] }
      const getDates = (calendar: Calendar) => calendar.getEvents()
        .filter((event) => event.id === 'a').map((event) => event.startStr.slice(8)).slice(0, 3)
      const calendar = initCalendar({ ...ownOptions, firstDay: 0, events })
      const sundayDates = getDates(calendar)
      calendar.resetOptions(buildCalendarOptions({ ...ownOptions, firstDay: 1, events: [events[0]] }))
      expect(getDates(calendar)).not.toEqual(sundayDates)
      expect(getDates(calendar)).toEqual(getDates(initCalendar({ ...ownOptions, firstDay: 1, events })))
    })

    it('the time zone, for fetched events only', async () => {
      const rawEvents = [{ id: 'a', start: '2024-01-10T10:00:00' }]
      const fetching = initCalendar({
        ...options, timeZone: 'America/New_York', events: (_info, success) => success(rawEvents.map((raw) => ({ ...raw }))),
      })
      fetching.setOption('timeZone', 'America/Los_Angeles')
      expect(fetching.getEventById('a')!.startStr).toBe('2024-01-10T10:00:00-08:00')

      const given = initCalendar({ ...options, timeZone: 'America/New_York', events: rawEvents })
      given.setOption('timeZone', 'America/Los_Angeles')
      given.setOption('events', [rawEvents[0], { id: 'b', start: '2024-01-11' }])
      expect(given.getEventById('a')!.startStr).toBe('2024-01-10T07:00:00-08:00') // the same moment
    })
  })

  it('a transform removed: seen for the same objects', () => {
    const events = [{ id: 'a', title: 'a', start: '2024-01-10' }]
    const calendar = initCalendar({ ...options, events, eventDataTransform: (event) => ({ ...event, title: 'changed' }) })
    expect(getTitles(calendar)).toEqual(['changed'])
    calendar.resetOptions(buildCalendarOptions({ ...options, events: [...events, { title: 'b', start: '2024-01-11' }] }))
    expect(getTitles(calendar)).toEqual(['a', 'b'])
  })

  it('events with one id, reordered, keep their elements', async () => {
    const a = { id: 'x', title: 'a', start: '2024-01-10' }
    const b = { id: 'x', title: 'b', start: '2024-01-11' }
    const calendar = initCalendar({ ...options, events: [a, b] })
    await waitForSettle()
    const getEl = (title: string) => getEventEls(calendar.el).find((el) => el.textContent!.includes(title))
    const els = [getEl('a'), getEl('b')]
    calendar.setOption('events', [b, a])
    calendar.setOption('events', [{ ...b }, { ...a }])
    await waitForSettle()
    expect([getEl('a'), getEl('b')]).toEqual(els)
  })

  it('a change made with the API that the app saves isn\'t drawn again, nor reported', async () => {
    const events = [{ id: 'a', title: 'a', start: '2024-01-10' }, { id: 'b', title: 'b', start: '2024-01-11' }]
    const tracker = trackDrawn()
    let setCnt = 0
    const calendar = initCalendar({ ...options, ...tracker.options, events, eventsSet: () => { setCnt++ } })
    calendar.getEventById('a')!.setProp('title', 'a, edited')
    calendar.getEventById('a')!.moveDates({ days: 10 })
    await waitForSettle()
    tracker.getDrawn()
    setCnt = 0
    calendar.setOption('events', [{ ...events[0], title: 'a, edited', start: '2024-01-20' }, events[1]])
    await waitForSettle()
    expect(tracker.getDrawn()).toEqual([])
    expect(setCnt).toBe(0)
    expect(getTitles(calendar)).toEqual(['a, edited', 'b'])
  })

  it('one removed with the API, then given again, comes back', () => {
    const events = [{ id: 'a', title: 'a', start: '2024-01-10' }, { id: 'b', title: 'b', start: '2024-01-11' }]
    const calendar = initCalendar({ ...options, events })
    calendar.getEventById('a')!.remove()
    calendar.setOption('events', [events[0], { ...events[1] , title: 'b, changed' }])
    expect(getTitles(calendar).sort()).toEqual(['a', 'b, changed'])
  })

  it('an invalid event is left out, and shows once it\'s valid', () => {
    const calendar = initCalendar({ ...options, events: [{ id: 'a', title: 'a' }] })
    expect(getTitles(calendar)).toEqual([])
    calendar.setOption('events', [{ id: 'a', title: 'a', start: '2024-01-10' }])
    expect(getTitles(calendar)).toEqual(['a'])
  })
})
