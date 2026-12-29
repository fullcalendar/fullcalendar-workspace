import { describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'

const options: CalendarOptions = { initialView: 'dayGridWeek', initialDate: '2026-06-01' }

describe('recovering after a throw', () => {
  it('rolls back a rejected view map and accepts a later change', () => {
    const views = { custom: { type: 'dayGridWeek' } }
    const calendar = initCalendar({ ...options, views, initialView: 'custom' })
    for (const value of [{}, undefined]) {
      expect(() => calendar.setOption('views', value)).toThrow('viewType "custom"')
      expect(calendar.getOption('views')).toEqual(views)
      calendar.next()
      expect(calendar.view.type).toBe('custom')
    }
    expect(calendar.getDate().getUTCDate()).toBe(14)
  })

  it('keeps an older request’s answer but drops new actions from a rejected option', () => {
    let answer: () => void
    const calendar = initCalendar({
      ...options,
      events(_info, accept) {
        answer = () => accept([{ start: '2026-06-01' }])
      },
    })
    expect(() => calendar.setOption('validRange', () => {
      calendar.setOption('weekends', false)
      answer()
      throw new Error('bad range')
    })).toThrow('bad range')
    expect(calendar.getOption('weekends')).toBe(true)
    expect(calendar.getEvents()).toHaveLength(1)
    calendar.next()
    expect(calendar.getDate().getUTCDate()).toBe(7)
  })

  it('finishes navigation and settles a throwing source before rethrowing', () => {
    const loading = vi.fn()
    const events = vi.fn((_info, accept) => accept([]))
    const calendar = initCalendar({ ...options, loading, events })
    loading.mockClear()
    events.mockImplementationOnce(() => { throw new Error('fetch') })
    expect(() => calendar.next()).toThrow('fetch')
    expect(loading.mock.calls).toEqual([[true], [false]])
    calendar.setOption('selectable', true)
    expect(events).toHaveBeenCalledTimes(2)
    calendar.next()
    expect(events).toHaveBeenCalledTimes(3)
  })

  it('settles even when processing an answer throws', () => {
    const loading = vi.fn()
    let broken = false
    const calendar = initCalendar({
      ...options, loading,
      events: (_info, accept) => accept([{ title: 'item', start: '2026-06-01' }]),
      eventDataTransform(input) {
        if (broken) {
          throw new Error('transform')
        }
        return input
      },
    })
    loading.mockClear()
    broken = true
    expect(() => calendar.refetchEvents()).toThrow('transform')
    expect(loading.mock.calls).toEqual([[true], [false]])
    expect(calendar.getEvents()).toHaveLength(1)
    broken = false
    calendar.refetchEvents()
  })

  it('runs remaining effects and keeps the first error', () => {
    let calendar: Calendar
    const loading = vi.fn((busy) => {
      if (calendar) {
        throw new Error(String(busy))
      }
    })
    calendar = initCalendar({ ...options, events: (_info, accept) => accept([]), loading })
    loading.mockClear()
    expect(() => calendar.next()).toThrow('true')
    expect(loading.mock.calls).toEqual([[true], [false]])
    calendar.setOption('loading', undefined)
    calendar.next()
  })
})

it('restores the event time zone after a rejected change and applies a retry', () => {
  const rejectOnce = vi.fn().mockImplementationOnce(() => { throw new Error('zone') })
  const event = { start: '2026-06-01T09:00' }
  const calendar = initCalendar({
    ...options, timeZone: 'UTC', events: [event],
    plugins: [{ name: 'zone-change', optionChangeHandlers: { eventTimeZone: rejectOnce } }],
  })
  const hours = () => calendar.getEvents().map((item) => item.start!.getUTCHours())
  expect(() => calendar.setOption('eventTimeZone', 'America/New_York')).toThrow('zone')
  calendar.addEvent(event)
  expect(hours()).toEqual([9, 9])
  calendar.setOption('eventTimeZone', 'America/New_York')
  expect(hours()).toEqual([13, 13])
})

it('notifies once for actions completed before an invalid view in the same drain', () => {
  const calendar = initCalendar({
    ...options,
    plugins: [{
      name: 'invalid-view',
      optionChangeHandlers: {
        selectable(_value, context) {
          context.calendarApi.changeView('missing')
        },
      },
    }],
  })
  const subscriber = vi.fn()
  calendar.store!.subscribe(subscriber)
  expect(() => calendar.setOption('selectable', true)).toThrow('viewType "missing"')
  expect(subscriber).toHaveBeenCalledTimes(1)
  expect(calendar.getOption('selectable')).toBe(true)
  calendar.next()
  expect(subscriber).toHaveBeenCalledTimes(2)
})

it.each([false, true])('allows an explicit retry of a rejected array (existing source %s)', (existing) => {
  let broken = false
  const calendar = initCalendar({
    ...options,
    events: existing ? [{ title: 'old', start: '2026-06-01' }] : undefined,
    eventDataTransform(input) {
      if (broken) {
        throw new Error('bad input')
      }
      return input
    },
  })
  const next = [{ title: 'new', start: '2026-06-01' }]
  broken = true
  expect(() => calendar.setOption('events', next)).toThrow('bad input')
  calendar.setOption('editable', true)
  expect(calendar.getEvents()[0]?.title).toBe(existing ? 'old' : undefined)
  broken = false
  calendar.setOption('events', next)
  expect(calendar.getEvents()[0].title).toBe('new')
})
