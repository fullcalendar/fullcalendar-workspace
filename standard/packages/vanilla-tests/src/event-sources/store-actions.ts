import { describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions, EventChangeInfo, PluginInput } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'

/*
The store's actions are what changes a calendar; the API's methods delegate to them, and a driver's
overridable methods (batchRendering) are still called through the API (planning/phase-9-store.md).
*/
describe('calendar store actions', () => {
  const options: CalendarOptions = {
    initialView: 'dayGridMonth',
    initialDate: '2024-01-10',
  }

  function getActions(calendar: Calendar): any {
    return calendar.store!.actions
  }

  function getDateStr(calendar: Calendar): string {
    return calendar.getDate().toISOString().slice(0, 10)
  }

  it('are what the API methods run', () => {
    const calendar = initCalendar(options)
    const actions = getActions(calendar)
    const names = [
      'changeView', 'zoomTo', 'prev', 'next', 'prevYear', 'nextYear', 'today', 'gotoDate', 'incrementDate',
      'setOption', 'select', 'unselect', 'addEvent', 'removeAllEvents', 'addEventSource',
      'removeAllEventSources', 'refetchEvents', 'scrollToTime',
    ]

    for (const name of names) {
      vi.spyOn(actions, name).mockImplementation(() => {})
    }

    calendar.changeView('dayGridWeek')
    calendar.zoomTo(new Date(), 'day')
    calendar.prev()
    calendar.next()
    calendar.prevYear()
    calendar.nextYear()
    calendar.today()
    calendar.gotoDate('2024-02-01')
    calendar.incrementDate({ days: 1 })
    calendar.setOption('weekends', false)
    calendar.select('2024-01-10')
    calendar.unselect()
    calendar.addEvent({ start: '2024-01-10' })
    calendar.removeAllEvents()
    calendar.addEventSource([])
    calendar.removeAllEventSources()
    calendar.refetchEvents()
    calendar.scrollToTime('01:00')

    for (const name of names) {
      expect(actions[name], name).toHaveBeenCalledTimes(1)
    }
  })

  it('change the calendar as the API did', () => {
    const calendar = initCalendar(options)

    calendar.store!.actions.next()
    expect(getDateStr(calendar)).toBe('2024-02-01')

    const event = calendar.store!.actions.addEvent({ title: 'a', start: '2024-02-10' })
    expect(calendar.getEvents().map((otherEvent) => otherEvent.title)).toEqual(['a'])
    expect(event!.title).toBe('a')
  })

  it('call the driver\'s batchRendering for a view change', () => {
    const calendar = initCalendar(options)
    const batchRenderingSpy = vi.spyOn(calendar, 'batchRendering')

    calendar.store!.actions.changeView('dayGridWeek')
    expect(batchRenderingSpy).toHaveBeenCalledTimes(1)
    expect(calendar.view.type).toBe('dayGridWeek')
  })

  it('are what the event and event source wrappers run', () => {
    const calendar = initCalendar({
      ...options,
      eventSources: [{ id: 's', events: [{ id: 'e', title: 'a', start: '2024-01-10' }] }],
    })
    const actions = getActions(calendar)
    const names = ['mutateEvent', 'removeEvent', 'removeEventSource', 'refetchEventSource']

    for (const name of names) {
      vi.spyOn(actions, name)
    }

    const event = calendar.getEventById('e')!
    const source = calendar.getEventSourceById('s')!
    event.setProp('title', 'b')
    event.remove()
    source.refetch()
    source.remove()

    for (const name of names) {
      expect(actions[name], name).toHaveBeenCalledTimes(1)
    }
  })

  it('mutate an event as EventImpl did: the wrapper updates, and eventChange can revert', () => {
    const changeArgs: EventChangeInfo[] = []
    const calendar = initCalendar({
      ...options,
      events: [{ id: 'e', title: 'a', start: '2024-01-10' }],
      eventChange(arg) {
        changeArgs.push(arg)
      },
    })
    const event = calendar.getEventById('e')!

    event.setProp('title', 'b')
    expect(event.title).toBe('b')
    expect(calendar.getEventById('e')!.title).toBe('b')
    expect(changeArgs.length).toBe(1)
    expect(changeArgs[0].oldEvent.title).toBe('a')
    expect(changeArgs[0].event).toBe(event)

    changeArgs[0].revert()
    expect(calendar.getEventById('e')!.title).toBe('a')
  })

  describe('overrides', () => {
    it('of the API\'s unselect still apply to navigation', () => {
      const calendar = initCalendar(options)
      const unselectSpy = vi.spyOn(calendar, 'unselect')

      calendar.next()
      calendar.today()
      calendar.changeView('dayGridWeek')
      expect(unselectSpy).toHaveBeenCalledTimes(3)
    })

    it('by a plugin\'s action apply to the API and to navigation', () => {
      let unselectCnt = 0
      const calendar = initCalendar({
        ...options,
        plugins: [{
          name: 'override-unselect',
          calendarActions: () => ({
            unselect() {
              unselectCnt++
            },
          }),
        }],
      })

      calendar.unselect()
      calendar.next()
      expect(unselectCnt).toBe(2)
    })

    it('can wrap the action they replace', () => {
      const log: string[] = []
      let actionsDuringBuild: unknown
      const calendar = initCalendar({
        ...options,
        plugins: [{
          name: 'wrap-next',
          calendarActions: (store, _calendarApi, baseActions) => {
            actionsDuringBuild = store.actions // reading them while they're built doesn't recurse
            return {
              next() {
                log.push('plugin')
                baseActions.next()
              },
            }
          },
        }],
      })

      calendar.next()
      expect(actionsDuringBuild).toBeTruthy()
      expect(log).toEqual(['plugin'])
      expect(getDateStr(calendar)).toBe('2024-02-01')
    })
  })

  describe('lifecycle', () => {
    const extraPlugin: PluginInput = {
      name: 'extra-action',
      calendarActions: () => ({
        extra() {
          return 'extra'
        },
      }),
    }

    // the test calendar's plugins (initCalendar's defaults and the given ones), minus extraPlugin
    function getBasePlugins(calendar: Calendar): PluginInput[] {
      return calendar.getOption('plugins')!.filter((plugin) => plugin !== extraPlugin)
    }

    it('are the same object while the plugins don\'t change, and rebuilt when they do', () => {
      const calendar = initCalendar({ ...options, plugins: [extraPlugin] })
      const actions = getActions(calendar)
      expect(getActions(calendar)).toBe(actions)
      expect(actions.extra()).toBe('extra')

      calendar.next()
      expect(getActions(calendar)).toBe(actions)

      calendar.resetOptions({
        ...options,
        plugins: getBasePlugins(calendar),
      })
      expect(getActions(calendar)).not.toBe(actions)
      expect(getActions(calendar).extra).toBeUndefined()
    })

    it('are what resetOptions runs', () => {
      const calendar = initCalendar(options)
      const resetSpy = vi.spyOn(calendar.store!.actions, 'resetOptions')

      calendar.resetOptions({ weekends: false }, ['weekends'])
      expect(resetSpy).toHaveBeenCalledTimes(1)
      expect(calendar.getOption('weekends')).toBe(false)
    })

    it('of new plugins are visible to their own option refiners', () => {
      let seenExtra: unknown
      const calendar = initCalendar(options)

      calendar.resetOptions({
        ...options,
        plugins: [...getBasePlugins(calendar), {
          ...extraPlugin,
          optionRefiners: {
            extraOption(input: unknown) {
              seenExtra = getActions(calendar).extra
              return input
            },
          },
        }],
        extraOption: true,
      } as CalendarOptions)
      expect(typeof seenExtra).toBe('function')
    })

    it('propagate a creator\'s error to the API call, and build again after', () => {
      let shouldThrow = true
      const calendar = initCalendar({
        ...options,
        plugins: [{
          name: 'throwing-creator',
          calendarActions: () => {
            if (shouldThrow) {
              throw new Error('creator failed')
            }
            return {}
          },
        }],
      })

      expect(() => calendar.next()).toThrow('creator failed')
      shouldThrow = false
      calendar.next()
      expect(getDateStr(calendar)).toBe('2024-02-01')
    })
  })
})
