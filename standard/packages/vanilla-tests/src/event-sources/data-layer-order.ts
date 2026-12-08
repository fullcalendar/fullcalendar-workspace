import { describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions, EventApi } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'
import { createDeferred, whenLoaded } from '../lib/event-sources'

/*
Behavior locks for phase 9 (planning/phase-9-store.md), which restructures the data layer without
changing what's observable. These record today's ordering: when synchronous sources resolve, what
loading reports, when API reads see new state, and how option resets apply mid-dispatch.
SEE ALSO: event-sources/function.ts, for loading with an async source
*/
describe('data layer ordering', () => {
  const options: CalendarOptions = {
    initialView: 'dayGridMonth',
    initialDate: '2024-01-10',
  }

  function getDateStr(calendar: Calendar): string {
    return calendar.getDate().toISOString().slice(0, 10)
  }

  describe('a synchronous function source', () => {
    it('gives the first eventsSet its events', () => {
      const eventsSetCounts: number[] = []

      initCalendar({
        ...options,
        events(_info, successCallback) {
          successCallback([{ title: 'a', start: '2024-01-10' }])
        },
        eventsSet(events) {
          eventsSetCounts.push(events.length)
        },
      })

      expect(eventsSetCounts).toEqual([1])
    })

    it('reads the previous date when called during navigation', () => {
      const datesRead: string[] = []
      let calendar: Calendar | undefined
      calendar = initCalendar({
        ...options,
        events(_info, successCallback) {
          datesRead.push(calendar ? getDateStr(calendar) : 'init')
          successCallback([])
        },
      })

      calendar.next()
      expect(datesRead).toEqual(['init', '2024-01-10'])
    })

    it('reads the new option, but the previous date, when called during an option change', () => {
      let reads: string[] = []
      let calendar: Calendar | undefined
      calendar = initCalendar({
        ...options,
        timeZone: 'UTC',
        events(_info, successCallback) {
          if (calendar) {
            reads.push(`${calendar.getOption('timeZone')} ${getDateStr(calendar)}`)
          }
          successCallback([])
        },
      })

      calendar.gotoDate('2024-03-10') // a range not yet fetched, so the option change refetches
      reads = []
      calendar.setOption('timeZone', 'America/New_York')
      expect(reads).toEqual(['America/New_York 2024-03-10'])
    })
  })

  describe('loading', () => {
    it('reports an array source, though it resolves at once', () => {
      const loadings: boolean[] = []

      initCalendar({
        ...options,
        events: [{ title: 'a', start: '2024-01-10' }],
        loading(isLoading) {
          loadings.push(isLoading)
        },
      })

      expect(loadings).toEqual([true, false])
    })

    it('reports a settled async source refetching for a time zone change', async () => {
      let loadings: boolean[] = []
      let deferred = createDeferred()
      const calendar = initCalendar({
        ...options,
        timeZone: 'UTC',
        events(_info, successCallback) {
          deferred.promise.then(() => successCallback([]))
        },
        loading(isLoading) {
          loadings.push(isLoading)
        },
      })

      let loaded = whenLoaded(calendar)
      deferred.resolve()
      await loaded

      loadings = []
      deferred = createDeferred()
      loaded = whenLoaded(calendar)
      calendar.setOption('timeZone', 'local')
      deferred.resolve()
      await loaded
      // only the end: the refetch is marked after the loading transition was captured
      expect(loadings).toEqual([false])
    })
  })

  describe('fetching', () => {
    function getSources(calendar: Calendar) {
      return calendar.getCurrentData().eventSources
    }

    it('fetches each dirty source once when navigating', () => {
      const events0 = vi.fn((_info, successCallback) => successCallback([]))
      const events1 = vi.fn((_info, successCallback) => successCallback([]))
      const calendar = initCalendar({ ...options, eventSources: [events0, events1] })

      calendar.next()
      expect(events0).toHaveBeenCalledTimes(2)
      expect(events1).toHaveBeenCalledTimes(2)
    })

    // ids come from one counter: an event the first source adds while it's fetched gets an id between
    // the two fetches' ids only if the second fetch id is allocated after the first fetch ran
    it('fetches the sources one at a time', () => {
      let isNavigating = false
      let addedEvent: EventApi | null = null
      let calendar: Calendar | undefined
      calendar = initCalendar({
        ...options,
        eventSources: [
          (_info, successCallback) => {
            if (isNavigating && !addedEvent) {
              addedEvent = calendar!.addEvent({ title: 'added', start: '2024-02-10' })
            }
            successCallback([])
          },
          (_info, successCallback) => successCallback([]),
        ],
      })

      isNavigating = true
      calendar.next()
      expect(addedEvent).toBeTruthy()

      const [fetchId0, fetchId1] = Object.values(getSources(calendar)).map((source) => Number(source.latestFetchId))
      const addedId = Number((addedEvent as any)._def.defId)
      expect(fetchId0).toBeLessThan(addedId)
      expect(addedId).toBeLessThan(fetchId1)
    })

    it('skips clean sources: an array source never refetches, a function source only outside its range', () => {
      const events = vi.fn((_info, successCallback) => successCallback([]))
      const calendar = initCalendar({
        ...options,
        eventSources: [[{ title: 'static', start: '2024-01-10' }], events],
      })
      const arraySource = Object.values(getSources(calendar)).find((source) => Array.isArray(source.meta))!

      calendar.changeView('dayGridWeek') // within the fetched range
      expect(events).toHaveBeenCalledTimes(1)

      calendar.gotoDate('2024-03-10')
      expect(events).toHaveBeenCalledTimes(2)
      expect(getSources(calendar)[arraySource.sourceId]).toBe(arraySource)
    })

    it('refetches only the non-static sources after a time zone change', () => {
      const events = vi.fn((_info, successCallback) => successCallback([]))
      const calendar = initCalendar({
        ...options,
        timeZone: 'UTC',
        eventSources: [[{ title: 'static', start: '2024-01-10' }], events],
      })
      const arraySource = Object.values(getSources(calendar)).find((source) => Array.isArray(source.meta))!

      calendar.setOption('timeZone', 'America/New_York')
      expect(events).toHaveBeenCalledTimes(2)
      expect(events.mock.calls[1][0].timeZone).toBe('America/New_York')
      expect(getSources(calendar)[arraySource.sourceId].latestFetchId).toBe(arraySource.latestFetchId)
    })
  })

  describe('resetOptions', () => {
    it('refines a named option again when the same object was mutated (Vue)', () => {
      const events = [{ title: 'a', start: '2024-01-10' }]
      const calendarOptions = { ...options, events }
      const calendar = initCalendar(calendarOptions)

      events.push({ title: 'b', start: '2024-01-11' })
      calendar.resetOptions(calendarOptions, ['events'])

      expect(calendar.getEvents().map((event) => event.title).sort()).toEqual(['a', 'b'])
    })

    it('applies a reset made by a source mid-dispatch to events already received', () => {
      let shouldReset = false
      let calendar: Calendar | undefined
      calendar = initCalendar({
        ...options,
        eventSources: [
          (_info, successCallback) => {
            successCallback([{ title: 'a', start: '2024-01-10' }])
          },
          (_info, successCallback) => {
            if (shouldReset) {
              shouldReset = false
              calendar!.resetOptions({
                eventDataTransform: (input) => ({ ...input, title: input.title + '!' }),
              }, ['eventDataTransform'])
            }
            successCallback([{ title: 'b', start: '2024-01-11' }])
          },
        ],
      })

      shouldReset = true
      calendar.refetchEvents()

      expect(calendar.getEvents().map((event) => event.title).sort()).toEqual(['a!', 'b!'])
    })
  })
})
