import { describe, expect, it } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'

/*
eventUiBases, selectionConfig and businessHours are memoized derivations, not slices: in the data
(store.getData(), what renders), and given to plugin reducers, but not in store.getState()
(planning/phase-9-store.md).
*/
describe('calendar store derived data', () => {
  const options: CalendarOptions = {
    initialView: 'dayGridMonth',
    initialDate: '2024-01-10',
  }

  const DERIVED = ['eventUiBases', 'selectionConfig', 'businessHours']

  it('is in the data, not the state', () => {
    const calendar = initCalendar({ ...options, businessHours: true })
    const state = calendar.store!.getState()
    const data = calendar.store!.getData() as any

    for (const name of DERIVED) {
      expect(name in state, name).toBe(false)
      expect(data[name], name).toBeTruthy()
    }
  })

  it('keeps its identities while its inputs don\'t change', () => {
    const calendar = initCalendar({ ...options, businessHours: true })
    const data0 = calendar.store!.getData() as any

    calendar.next()
    const data1 = calendar.store!.getData() as any

    for (const name of DERIVED) {
      expect(data1[name], name).toBe(data0[name])
    }

    calendar.setOption('businessHours', { daysOfWeek: [1, 2] })
    expect(calendar.store!.getData().businessHours).not.toBe(data0.businessHours)
  })

  it('is given to plugin reducers', () => {
    const seen: boolean[] = []
    initCalendar({
      ...options,
      plugins: [{
        name: 'read-derived',
        reducers: [(_state: any, _action: any, context: any) => {
          seen.push(DERIVED.every((name) => context[name] !== undefined))
          return {}
        }],
      }],
    })

    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every(Boolean)).toBe(true)
  })
})
