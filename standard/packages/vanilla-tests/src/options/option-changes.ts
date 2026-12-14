import { describe, expect, it } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import frLocale from 'fullcalendar/locales/fr'
import { buildCalendarOptions, initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { ToolbarModel } from '../lib/models/toolbar'
import { waitForSettle } from '../lib/settle'

/*
Which options count as changed when a calendar gets options again: all of them, as React, Vue and the
web component pass them, some named as changed, as Angular and Vue's deep watchers do, or one with
setOption.
SEE ALSO: set-option.ts, views-specific-options.ts, toolbar/button-options-merging.ts
*/
describe('option changes', () => {
  const options: CalendarOptions = {
    initialView: 'dayGridMonth',
    initialDate: '2024-01-10',
    events: [{ id: 'a', title: 'a', start: '2024-01-11T10:00:00' }],
  }

  function getEventText(calendar: Calendar): string {
    return getEventEls(calendar.el, 'a')[0].textContent!
  }

  async function getDefaultEventText(): Promise<string> {
    const calendar = initCalendar(options)
    await waitForSettle()
    const text = getEventText(calendar)
    calendar.destroy()
    return text
  }

  // bugs/removed-option-stays.md (fullcalendar-architecture)
  describe('an option left out goes back to its default', () => {
    it('from all the options', async () => {
      const defaultText = await getDefaultEventText()
      const calendar = initCalendar({ ...options, eventContent: () => 'custom' })
      await waitForSettle()
      expect(getEventText(calendar)).toBe('custom')

      calendar.resetOptions(buildCalendarOptions(options))
      await waitForSettle()

      expect(getEventText(calendar)).toBe(defaultText)
    })

    it('named as changed', async () => {
      const defaultText = await getDefaultEventText()
      const calendar = initCalendar({ ...options, eventContent: () => 'custom' })
      await waitForSettle()

      calendar.resetOptions(buildCalendarOptions(options), ['eventContent'])
      await waitForSettle()

      expect(getEventText(calendar)).toBe(defaultText)
    })

    it('events left out are removed', async () => {
      const { events, ...optionsWithoutEvents } = options
      const calendar = initCalendar(options)
      await waitForSettle()
      expect(calendar.getEvents()).toHaveLength(1)

      calendar.resetOptions(buildCalendarOptions(optionsWithoutEvents))
      await waitForSettle()

      expect(calendar.getEvents()).toHaveLength(0)
      expect(calendar.getEventSources()).toHaveLength(0)
    })
  })

  describe('an equal value, given again as a new object, is no change', () => {
    function expectNoChange(optionName: string, buildValue: () => any) {
      return async () => {
        let datesSetCnt = 0
        const ownOptions = { ...options, [optionName]: buildValue(), datesSet: () => { datesSetCnt++ } }
        const calendar = initCalendar(ownOptions)
        await waitForSettle()
        const { calendarOptions, options: viewOptions, dateEnv } = calendar.getCurrentData()
        const datesSetCntBefore = datesSetCnt

        calendar.resetOptions(buildCalendarOptions({ ...ownOptions, [optionName]: buildValue() }))
        await waitForSettle()

        const data = calendar.getCurrentData()
        expect(data.calendarOptions).toBe(calendarOptions)
        expect(data.options).toBe(viewOptions)
        expect(data.dateEnv).toBe(dateEnv)
        expect(datesSetCnt).toBe(datesSetCntBefore)
      }
    }

    it('an object', expectNoChange('headerToolbar', () => ({ start: 'title', end: 'prev,next' })))
    it('nested objects', expectNoChange('buttons', () => ({ today: { text: 'Now' } })))
    it('an array', expectNoChange('hiddenDays', () => [0]))
    it('a date range', expectNoChange('validRange', () => ({ start: new Date('2023-01-01'), end: '2025-01-01' })))
    it('a date format', expectNoChange('eventTimeFormat', () => ({ hour: 'numeric' })))
    // https://github.com/fullcalendar/fullcalendar/issues/7701
    it('the locales array', expectNoChange('locales', () => [frLocale]))
  })

  describe('a changed value applies', () => {
    it('inside nested objects', async () => {
      const calendar = initCalendar({ ...options, headerToolbar: { start: 'today' }, buttons: { today: { text: 'Now' } } })
      await waitForSettle()

      calendar.resetOptions(buildCalendarOptions({
        ...options, headerToolbar: { start: 'today' }, buttons: { today: { text: 'Today!' } },
      }))
      await waitForSettle()

      expect(ToolbarModel.header(calendar.el)!.getButtons().map((el) => el.textContent)).toEqual(['Today!'])
    })

    it('in a date format', async () => {
      const calendar = initCalendar({ ...options, eventTimeFormat: { hour: 'numeric' } })
      await waitForSettle()
      const textBefore = getEventText(calendar)

      calendar.resetOptions(buildCalendarOptions({
        ...options, eventTimeFormat: { hour: '2-digit', minute: '2-digit' },
      }))
      await waitForSettle()

      expect(getEventText(calendar)).not.toBe(textBefore)
      expect(getEventText(calendar)).toContain('10:00')
    })

    // as Vue and Angular pass a deep change
    it('when named as changed, though the object is the same', async () => {
      const headerToolbar = { start: 'title', end: 'prev,next' }
      const calendar = initCalendar({ ...options, headerToolbar })
      await waitForSettle()

      headerToolbar.end = 'today'
      calendar.resetOptions({ headerToolbar }, ['headerToolbar'])
      await waitForSettle()

      expect(ToolbarModel.header(calendar.el)!.getButtons()).toHaveLength(1) // was prev and next
    })

    it('when named as changed, though the object is the same, and set in two layers', async () => {
      const buttons = { today: { text: 'Now' } }
      const calendar = initCalendar({ ...options, headerToolbar: { start: 'today' }, buttons })
      await waitForSettle()
      calendar.setOption('buttons', { today: { hint: 'Go to today' } })
      await waitForSettle()

      buttons.today.text = 'Today!'
      calendar.resetOptions({ buttons }, ['buttons'])
      await waitForSettle()

      expect(ToolbarModel.header(calendar.el)!.getButtons().map((el) => el.textContent)).toEqual(['Today!'])
    })

    it('in a view\'s settings, when `views` is named as changed, though the object is the same', async () => {
      const views = { custom: { type: 'dayGrid', duration: { days: 3 } } }
      const calendar = initCalendar({ ...options, initialView: 'custom', views })
      await waitForSettle()

      views.custom.duration = { days: 5 }
      calendar.resetOptions({ views }, ['views'])
      await waitForSettle()

      const { activeStart, activeEnd } = calendar.view
      expect((activeEnd.valueOf() - activeStart.valueOf()) / (24 * 60 * 60 * 1000)).toBe(5)
    })
  })

  it('a locale change keeps the other options\' refined values', async () => {
    const eventTimeFormat = { hour: 'numeric' as const }
    const calendar = initCalendar({ ...options, eventTimeFormat })
    await waitForSettle()
    const formatter = calendar.getCurrentData().calendarOptions.eventTimeFormat

    calendar.setOption('locale', frLocale)
    await waitForSettle()

    expect(calendar.getCurrentData().calendarOptions.eventTimeFormat).toBe(formatter)
  })

  describe('views', () => {
    const viewOptions: CalendarOptions = {
      ...options,
      views: { dayGridMonth: { eventContent: () => 'from the view' } },
    }

    it('a calendar option change reaches a view with options of its own', async () => {
      const calendar = initCalendar({ ...viewOptions, weekends: true })
      await waitForSettle()

      calendar.resetOptions(buildCalendarOptions({ ...viewOptions, weekends: false }))
      await waitForSettle()

      expect(calendar.getCurrentData().options.weekends).toBe(false)
      expect(getEventText(calendar)).toBe('from the view')
    })

    it('a view\'s own value wins over a changed calendar value', async () => {
      const calendar = initCalendar({ ...viewOptions, eventContent: () => 'from the calendar' })
      await waitForSettle()
      expect(getEventText(calendar)).toBe('from the view')

      calendar.resetOptions(buildCalendarOptions({ ...viewOptions, eventContent: () => 'from the calendar, changed' }))
      await waitForSettle()

      expect(getEventText(calendar)).toBe('from the view')
    })
  })

  describe('events and eventSources', () => {
    function getEventTitles(calendar: Calendar): string[] {
      return calendar.getEvents().map((event) => event.title).sort()
    }

    // the internal id of an event's source. A source's public `id` is empty unless given
    function getSourceIdOfEvent(calendar: Calendar, eventId: string): string {
      const { defs } = calendar.getCurrentData().eventStore
      return Object.values(defs).find((def) => def.publicId === eventId)!.sourceId
    }

    // bugs/events-change-drops-event-sources.md (fullcalendar-architecture)
    it('a new events array keeps the eventSources', async () => {
      const eventSources = [[{ id: 's', title: 'from a source', start: '2024-01-12' }]]
      const calendar = initCalendar({ ...options, eventSources })
      await waitForSettle()
      expect(calendar.getEventSources()).toHaveLength(2)

      calendar.resetOptions(buildCalendarOptions({
        ...options, events: [{ id: 'a', title: 'a, changed', start: '2024-01-11T10:00:00' }], eventSources,
      }))
      await waitForSettle()

      expect(calendar.getEventSources()).toHaveLength(2)
      expect(getEventTitles(calendar)).toEqual(['a, changed', 'from a source'])
    })

    it('a new events array, alone, keeps its source\'s id', async () => {
      const calendar = initCalendar(options)
      await waitForSettle()
      const sourceId = getSourceIdOfEvent(calendar, 'a')

      calendar.resetOptions(buildCalendarOptions({
        ...options, events: [{ id: 'a', title: 'a, changed', start: '2024-01-11T10:00:00' }],
      }))
      await waitForSettle()

      expect(calendar.getEventSources()).toHaveLength(1)
      expect(getSourceIdOfEvent(calendar, 'a')).toBe(sourceId)
      expect(getEventTitles(calendar)).toEqual(['a, changed'])

      calendar.getEventSources()[0].refetch()
      await waitForSettle()

      expect(getEventTitles(calendar)).toEqual(['a, changed']) // not the first array's
    })

    it('eventSources left out are removed, and events stay', async () => {
      const { events, ...optionsWithoutEvents } = options
      const eventSources = [[{ id: 's', title: 'from a source', start: '2024-01-12' }]]
      const calendar = initCalendar({ ...options, eventSources })
      await waitForSettle()

      calendar.resetOptions(buildCalendarOptions({ ...optionsWithoutEvents, events }))
      await waitForSettle()

      expect(calendar.getEventSources()).toHaveLength(1)
      expect(getEventTitles(calendar)).toEqual(['a'])
    })

    it('one of several eventSources changed is replaced, and the others stay', async () => {
      const { events, ...optionsWithoutEvents } = options
      const sourceA = [{ id: 'sa', title: 'from source a', start: '2024-01-12' }]
      const sourceB = [{ id: 'sb', title: 'from source b', start: '2024-01-13' }]
      const calendar = initCalendar({ ...optionsWithoutEvents, eventSources: [sourceA, sourceB] })
      await waitForSettle()
      const sourceAId = getSourceIdOfEvent(calendar, 'sa')

      calendar.resetOptions(buildCalendarOptions({
        ...optionsWithoutEvents,
        eventSources: [sourceA, [{ id: 'sb', title: 'from source b, changed', start: '2024-01-13' }]],
      }))
      await waitForSettle()

      expect(calendar.getEventSources()).toHaveLength(2)
      expect(getSourceIdOfEvent(calendar, 'sa')).toBe(sourceAId)
      expect(getEventTitles(calendar)).toEqual(['from source a', 'from source b, changed'])
    })

    describe('an event source with an id, given again in a new object', () => {
      const { events: _events, ...ownOptions } = options
      const fetchEvents = (calls: string[], name = 'fetch') => (_info, success) => {
        calls.push(name)
        success([{ id: 's', title: 's', start: '2024-01-12' }])
      }

      it('stays, without fetching again, if it\'s equal', async () => {
        const calls: string[] = []
        const events = fetchEvents(calls)
        const build = (title = 'a') => buildCalendarOptions({
          ...ownOptions,
          eventSources: [
            { id: 'func', events, color: 'red', extraParams: { team: 1 } },
            { id: 'array', events: [{ id: 'a', title, start: '2024-01-11' }] },
          ],
        })
        const calendar = initCalendar(build())
        await waitForSettle()
        const sourceIds = ['a', 's'].map((id) => getSourceIdOfEvent(calendar, id))
        calendar.getEventById('s')!.setProp('title', 's, edited')

        calendar.resetOptions(build('a, changed'))
        await waitForSettle()
        expect(calls).toEqual(['fetch'])
        expect(getEventTitles(calendar)).toEqual(['a, changed', 's, edited'])
        expect(['a', 's'].map((id) => getSourceIdOfEvent(calendar, id))).toEqual(sourceIds)
      })

      it.each([
        ['its function', (calls) => ({ events: fetchEvents(calls, 'new fetch') }), ['fetch', 'new fetch']],
        ['a nested value', () => ({ extraParams: { team: 2 } }), ['fetch', 'fetch']],
      ])('fetches again if %s changed', async (_desc, getChange, expectedCalls) => {
        const calls: string[] = []
        const source = { id: 'func', events: fetchEvents(calls), extraParams: { team: 1 } }
        const calendar = initCalendar({ ...ownOptions, eventSources: [source] })
        await waitForSettle()
        calendar.resetOptions(buildCalendarOptions({ ...ownOptions, eventSources: [{ ...source, ...getChange(calls) }] }))
        await waitForSettle()
        expect(calls).toEqual(expectedCalls)
        expect(calendar.getEventSources()).toHaveLength(1)
        expect(getEventTitles(calendar)).toEqual(['s'])
      })

      it('with an array, has its new settings', async () => {
        const event = { id: 'a', title: 'a', start: '2024-01-11T10:00:00' }
        const build = (settings) => buildCalendarOptions({
          ...ownOptions, eventSources: [{ id: 'x', events: [event], ...settings }],
        })
        const calendar = initCalendar(build({ className: 'one', defaultAllDay: false }))
        await waitForSettle()
        const el = getEventEls(calendar.el, 'a')[0]
        expect(el.classList.contains('one')).toBe(true)

        calendar.resetOptions(build({ className: 'two' }))
        await waitForSettle()
        expect(getEventEls(calendar.el, 'a')).toEqual([el])
        expect(['one', 'two'].map((name) => el.classList.contains(name))).toEqual([false, true])

        calendar.resetOptions(build({ defaultAllDay: true }))
        expect(calendar.getEventById('a')!.allDay).toBe(true)
      })

      it('with an array, goes through the success callbacks', () => {
        const build = (...titles: string[]) => buildCalendarOptions({
          ...ownOptions,
          eventSources: [{ id: 'x', events: titles.map((title) => ({ title, start: '2024-01-11' })), success }],
          eventSourceSuccess,
        })
        const success = (events) => events.slice(0, 2)
        const eventSourceSuccess = (events) => events.slice(1)
        const calendar = initCalendar(build('a', 'b', 'c', 'd'))
        expect(getEventTitles(calendar)).toEqual(['b', 'c'])
        calendar.resetOptions(build('e', 'f', 'g', 'h'))
        expect(getEventTitles(calendar)).toEqual(['f', 'g'])
      })

      it('is refetched from what was given last, if it\'s equal', () => {
        const events = [{ title: 'a', start: '2024-01-11' }]
        const calendar = initCalendar({ ...ownOptions, eventSources: [{ id: 'x', events }] })
        const newEvents = [...events]
        calendar.resetOptions(buildCalendarOptions({ ...ownOptions, eventSources: [{ id: 'x', events: newEvents }] }))
        events.push({ title: 'old', start: '2024-01-11' })
        newEvents.push({ title: 'new', start: '2024-01-11' })
        calendar.getEventSourceById('x')!.refetch()
        expect(getEventTitles(calendar)).toEqual(['a', 'new'])
      })
    })

    it('an event source changed in place, with eventSources named as changed, has its new settings', async () => {
      const { events: _events, ...ownOptions } = options
      const source: any = { events: [{ id: 'a', title: 'a', start: '2024-01-11T10:00:00' }], defaultAllDay: false }
      const calendar = initCalendar({ ...ownOptions, eventSources: [source] })
      await waitForSettle()

      source.defaultAllDay = true
      calendar.resetOptions({ eventSources: [source] }, ['eventSources'])
      expect(calendar.getEventById('a')!.allDay).toBe(true)

      // to a function and back
      const { events } = source
      source.events = (_info, success) => success([{ id: 'f', title: 'f', start: '2024-01-12' }])
      calendar.resetOptions({ eventSources: [source] }, ['eventSources'])
      await waitForSettle()
      expect(getEventTitles(calendar)).toEqual(['f'])
      source.events = events
      calendar.resetOptions({ eventSources: [source] }, ['eventSources'])
      await waitForSettle()
      calendar.refetchEvents()
      await waitForSettle()
      expect(getEventTitles(calendar)).toEqual(['a'])
    })

    it('a function event source not changed isn\'t fetched again when eventSources is named as changed', async () => {
      let fetchCnt = 0
      const eventSources: any[] = [{ events: (_info, success) => { fetchCnt++; success([]) }, extraParams: {} }, []]
      const calendar = initCalendar({ ...options, eventSources })
      await waitForSettle()
      eventSources[1].push({ id: 'b', title: 'b', start: '2024-01-12' })
      calendar.resetOptions({ eventSources }, ['eventSources'])
      await waitForSettle()
      expect(fetchCnt).toBe(1)
      expect(getEventTitles(calendar)).toEqual(['a', 'b'])
    })

    // as Vue and Angular pass a deep change
    it('an events array changed in place, named as changed, is reparsed', async () => {
      const events = [{ id: 'a', title: 'a', start: '2024-01-11T10:00:00' }]
      const calendar = initCalendar({ ...options, events })
      await waitForSettle()

      events.push({ id: 'b', title: 'b', start: '2024-01-12T10:00:00' })
      calendar.resetOptions({ events }, ['events'])
      await waitForSettle()

      expect(getEventTitles(calendar)).toEqual(['a', 'b'])
    })

    it('an events array changed in place, named as changed, is reparsed, with other sources', async () => {
      const events = [{ id: 'a', title: 'a', start: '2024-01-11T10:00:00' }]
      const eventSources = [[{ id: 's', title: 'from a source', start: '2024-01-12' }]]
      const calendar = initCalendar({ ...options, events, eventSources })
      await waitForSettle()

      events.push({ id: 'b', title: 'b', start: '2024-01-12T10:00:00' })
      calendar.resetOptions({ events }, ['events'])
      await waitForSettle()

      expect(getEventTitles(calendar)).toEqual(['a', 'b', 'from a source'])
    })

    it('an events array not changed keeps changes made with the API when eventSources changes', async () => {
      const calendar = initCalendar({ ...options, eventSources: [] })
      await waitForSettle()
      calendar.getEventById('a')!.setProp('title', 'a, edited')

      calendar.resetOptions(buildCalendarOptions(options))
      await waitForSettle()

      expect(getEventTitles(calendar)).toEqual(['a, edited'])
    })

    it('a new events array keeps its source\'s id when another source is replaced too', async () => {
      const calendar = initCalendar({ ...options, eventSources: [(_arg, success) => success([])] })
      await waitForSettle()
      const sourceId = getSourceIdOfEvent(calendar, 'a')

      calendar.resetOptions(buildCalendarOptions({
        ...options,
        events: [{ id: 'a', title: 'a, changed', start: '2024-01-11T10:00:00' }],
        eventSources: [(_arg, success) => success([])],
      }))
      await waitForSettle()

      expect(getSourceIdOfEvent(calendar, 'a')).toBe(sourceId)
      expect(getEventTitles(calendar)).toEqual(['a, changed'])
    })

    // asserts the current behavior: bugs/addevent-events-on-events-change.md (fullcalendar-architecture)
    describe('events added with addEvent(), when events changes', () => {
      const newEvents = [{ id: 'a', title: 'a, changed', start: '2024-01-11T10:00:00' }]

      it('are removed when events is the only source', async () => {
        const calendar = initCalendar(options)
        await waitForSettle()
        calendar.addEvent({ id: 'added', title: 'added', start: '2024-01-12' })

        calendar.resetOptions(buildCalendarOptions({ ...options, events: newEvents }))
        await waitForSettle()

        expect(getEventTitles(calendar)).toEqual(['a, changed'])
      })

      it('stay when there are other sources', async () => {
        const eventSources = [[{ id: 's', title: 'from a source', start: '2024-01-12' }]]
        const calendar = initCalendar({ ...options, eventSources })
        await waitForSettle()
        calendar.addEvent({ id: 'added', title: 'added', start: '2024-01-12' })

        calendar.resetOptions(buildCalendarOptions({ ...options, events: newEvents, eventSources }))
        await waitForSettle()

        expect(getEventTitles(calendar)).toEqual(['a, changed', 'added', 'from a source'])
      })
    })

    describe('a new events array with one event changed', () => {
      const twoEvents = [
        { id: 'a', title: 'a', start: '2024-01-11' },
        { id: 'b', title: 'b', start: '2024-01-12' },
      ]

      it('re-renders only that event', async () => {
        let contentTitles: string[] = []
        const ownOptions = {
          ...options,
          events: twoEvents,
          eventContent: (arg) => { contentTitles.push(arg.event.title); return arg.event.title },
        }
        const calendar = initCalendar(ownOptions)
        await waitForSettle()
        contentTitles = []

        calendar.resetOptions(buildCalendarOptions({
          ...ownOptions, events: twoEvents.map((event) => event.id === 'b' ? { ...event, title: 'b, changed' } : event),
        }))
        await waitForSettle()

        expect(contentTitles).toEqual(['b, changed'])
      })

      it('keeps the options objects', async () => {
        const calendar = initCalendar({ ...options, events: twoEvents })
        await waitForSettle()
        const { calendarOptions, options: viewOptions } = calendar.getCurrentData()

        calendar.resetOptions(buildCalendarOptions({ ...options, events: [twoEvents[0]] }))
        await waitForSettle()

        expect(calendar.getEvents()).toHaveLength(1)
        expect(calendar.getCurrentData().calendarOptions).toBe(calendarOptions)
        expect(calendar.getCurrentData().options).toBe(viewOptions)
      })

      it('is what getOption gives, from the calendar and the view', async () => {
        const calendar = initCalendar({ ...options, events: twoEvents })
        await waitForSettle()
        const newEvents = [twoEvents[0]]

        calendar.resetOptions(buildCalendarOptions({ ...options, events: newEvents }))
        await waitForSettle()

        expect(calendar.getOption('events')).toBe(newEvents)
        expect(calendar.view.getOption('events')).toBe(newEvents)
      })

      // as when the whole array was parsed again
      it('replaces an event changed with the API by its input', async () => {
        const calendar = initCalendar({ ...options, events: twoEvents })
        await waitForSettle()
        calendar.getEventById('a')!.setProp('title', 'a, edited')

        calendar.resetOptions(buildCalendarOptions({
          ...options, events: twoEvents.map((event) => event.id === 'b' ? { ...event, title: 'b, changed' } : event),
        }))
        await waitForSettle()

        expect(getEventTitles(calendar)).toEqual(['a', 'b, changed'])
      })
    })

    // `events={props.events}` in React, say
    it('events given as undefined, then left out, is no change', async () => {
      const { events, ...optionsWithoutEvents } = options
      const calendar = initCalendar({ ...optionsWithoutEvents, initialEvents: events, events: undefined })
      await waitForSettle()

      calendar.resetOptions(buildCalendarOptions({ ...optionsWithoutEvents, initialEvents: events }))
      await waitForSettle()
      calendar.resetOptions(buildCalendarOptions({ ...optionsWithoutEvents, initialEvents: events, events: undefined }))
      await waitForSettle()

      expect(getEventTitles(calendar)).toEqual(['a'])
    })
  })

  describe('other options', () => {
    it('a view\'s value of undefined is what the view\'s getOption gives', async () => {
      const calendar = initCalendar({ ...options, dayMaxEvents: 2, views: { dayGridMonth: { dayMaxEvents: undefined } } })
      await waitForSettle()

      expect(calendar.view.getOption('dayMaxEvents')).toBe(undefined)
    })

    it('a plugin\'s change handler gets the refined value', async () => {
      const values: any[] = []
      const plugin = {
        name: 'review-count',
        optionRefiners: { reviewCount: Number },
        optionChangeHandlers: { reviewCount: (value: any) => { values.push(value) } },
      }
      const calendar = initCalendar({ ...options, plugins: [plugin], reviewCount: '1' } as any)
      await waitForSettle()

      calendar.setOption('reviewCount' as any, '2')
      await waitForSettle()

      expect(values).toEqual([2])
    })
  })
})
