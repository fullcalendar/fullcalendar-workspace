import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import dayGridPlugin from 'fullcalendar/daygrid'
import {
  CalendarApiImpl,
  CalendarData,
  CalendarStore,
  CalendarStoreChange,
  createCalendarStore,
  markerKey,
} from 'fullcalendar/protected-api'
import { initCalendar } from '../lib/calendar'

/*
The store notifies its subscribers once per drain that completed actions, after it settles, with what
the drain completed (planning/phase-9-store.md, the store).
*/
describe('calendar store subscribe', () => {
  const options: CalendarOptions = {
    initialView: 'dayGridMonth',
    initialDate: '2024-01-10',
  }

  function subscribe(calendar: Calendar) {
    const changes: CalendarStoreChange[] = []
    const data: CalendarData[] = []
    calendar.store!.subscribe((change) => {
      changes.push(change)
      data.push(calendar.store!.getData())
    })
    return { changes, data }
  }

  function getActionTypes(change: CalendarStoreChange): string[] {
    return change.completedActions.map((action) => action.type)
  }

  it('notifies once per drain, with all its completed actions', () => {
    const calendar = initCalendar({
      ...options,
      events: (_info, successCallback) => successCallback([]),
    })
    const { changes, data } = subscribe(calendar)

    calendar.next() // the source's synchronous result is received in the same drain
    expect(changes.length).toBe(1)
    expect(getActionTypes(changes[0])).toEqual(['NEXT', 'RECEIVE_EVENTS'])
    expect(changes[0].isUrgent).toBe(false)
    expect(changes[0].isInCommit).toBe(false)
    expect(data[0]).toBe(calendar.getCurrentData())
    expect(markerKey(data[0].currentDate).slice(0, 10)).toBe('2024-02-01')
  })

  it('marks drags, resizes and merges as urgent', () => {
    const calendar = initCalendar(options)
    const { changes } = subscribe(calendar)
    const emptyStore = { defs: {}, instances: {} }
    const interactionState = { affectedEvents: emptyStore, mutatedEvents: emptyStore, isEvent: true } as any

    calendar.dispatch({ type: 'SET_EVENT_DRAG', state: interactionState })
    calendar.dispatch({ type: 'UNSET_EVENT_DRAG' })
    calendar.dispatch({ type: 'SET_EVENT_RESIZE', state: interactionState })
    calendar.dispatch({ type: 'UNSET_EVENT_RESIZE' })
    calendar.dispatch({ type: 'MERGE_EVENTS', eventStore: emptyStore })
    calendar.dispatch({ type: 'UNSELECT_DATES' })
    expect(changes.map((change) => change.isUrgent)).toEqual([true, true, true, true, true, false])
  })

  it('stops notifying after unsubscribing', () => {
    const calendar = initCalendar(options)
    let cnt = 0
    const unsubscribe = calendar.store!.subscribe(() => {
      cnt++
    })

    calendar.next()
    unsubscribe()
    calendar.next()
    expect(cnt).toBe(1)
  })

  // a mount-gated store, as React's driver makes, subscribed before its first update
  describe('when mount-gated', () => {
    let store: CalendarStore
    let changes: CalendarStoreChange[]

    beforeEach(() => {
      store = createCalendarStore({ calendarApi: new CalendarApiImpl(), isMountGated: true })
      changes = []
      store.subscribe((change) => {
        changes.push(change)
      })
    })

    afterEach(() => {
      store.destroy()
    })

    const storeOptions: CalendarOptions = {
      ...options,
      plugins: [dayGridPlugin],
    }

    it('does not notify for initialization, idle drains or render-time drains', () => {
      // a synchronous source, so initialization also completes a RECEIVE_EVENTS
      const sourceOptions: CalendarOptions = {
        ...storeOptions,
        events: (_info, successCallback) => successCallback([]),
      }
      store.update(sourceOptions) // initialization
      store.update(sourceOptions) // only IDLE
      store.mount()
      store.update(sourceOptions)
      // the events option's change handler dispatches, so this render-time drain completes actions
      store.update({
        ...sourceOptions,
        events: (_info, successCallback) => successCallback([]),
      }, /* isRendering = */ true)
      store.flushEffects()
      expect(changes.length).toBe(0)
    })

    it('holds changes while not mounted, and delivers them together on mount', () => {
      store.update(storeOptions, true)
      store.dispatch({ type: 'NEXT' })
      store.dispatch({ type: 'MERGE_EVENTS', eventStore: { defs: {}, instances: {} } })
      expect(changes.length).toBe(0)

      store.mount()
      expect(changes.length).toBe(1)
      expect(getActionTypes(changes[0])).toEqual(['NEXT', 'MERGE_EVENTS'])
      expect(changes[0].isUrgent).toBe(true)
      expect(changes[0].isInCommit).toBe(true)

      store.dispatch({ type: 'PREV' })
      expect(changes.length).toBe(2)
      expect(changes[1].isInCommit).toBe(false)
    })

    it('holds changes again after unmounting', () => {
      store.update(storeOptions, true)
      store.mount()
      store.unmount()
      store.dispatch({ type: 'NEXT' })
      expect(changes.length).toBe(0)

      store.mount()
      expect(changes.map((change) => change.completedActions[0].type)).toEqual(['NEXT'])
    })
  })
})
