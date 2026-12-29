import { describe, expect, it, vi } from 'vitest'
import { DayGridModel } from '../lib/models/day-grid'
import { initCalendar } from '../lib/calendar'
import { waitForSettle } from '../lib/settle'
import { getRenderedEventTitles } from '../lib/event-sources'
import { getEventEls } from '../lib/models/events'
import { getEventTitles } from '../lib/models/event-content'

/*
EventApi.setProp and setExtendedProp.
*/
describe('EventApi.setProp', () => {
  it('sets the id, which getEventById then finds', () => {
    const calendar = initCalendar({
      events: [{ id: '123', start: '2021-01-01' }],
    })
    const event = calendar.getEvents()[0]

    event.setProp('id', '456')

    expect(event.id).toBe('456')
    expect(calendar.getEvents()[0].id).toBe('456')
    expect(calendar.getEventById('456')).not.toBeNull()
    expect(calendar.getEventById('123')).toBeNull()
  })

  it('sets the title, rerenders, and calls eventChange', async () => {
    const eventChange = vi.fn()
    const calendar = initCalendar({
      initialView: 'dayGridMonth',
      initialDate: '2021-01-01',
      events: [{ id: '1', title: 'old', start: '2021-01-01' }],
      eventChange,
    })
    await waitForSettle()
    expect(getRenderedEventTitles(calendar.el)).toEqual(['old'])
    expect(getEventTitles(getEventEls(calendar.el, '1'))).toEqual(['old'])

    calendar.getEventById('1')!.setProp('title', 'new')
    await waitForSettle()

    expect(getRenderedEventTitles(calendar.el)).toEqual(['new'])
    expect(getEventTitles(getEventEls(calendar.el, '1'))).toEqual(['new']) // the visible text, not just the event data
    expect(eventChange).toHaveBeenCalledTimes(1)
    expect(eventChange.mock.calls[0][0].oldEvent.title).toBe('old')
    expect(eventChange.mock.calls[0][0].event.title).toBe('new')
  })

  it('updates the event object in place, which eventChange reports and can revert', () => {
    const eventChange = vi.fn()
    const calendar = initCalendar({
      events: [{ id: '1', title: 'a', start: '2021-01-01' }],
      eventChange,
    })
    const event = calendar.getEventById('1')!

    event.setProp('title', 'b')
    expect(event.title).toBe('b')
    expect(calendar.getEventById('1')!.title).toBe('b')
    expect(eventChange).toHaveBeenCalledTimes(1)
    expect(eventChange.mock.calls[0][0].oldEvent.title).toBe('a')
    expect(eventChange.mock.calls[0][0].event).toBe(event)

    eventChange.mock.calls[0][0].revert()
    expect(calendar.getEventById('1')!.title).toBe('a')
  })

  it('setExtendedProp sets an extended prop', () => {
    const calendar = initCalendar({
      events: [{ id: '1', start: '2021-01-01', extendedProps: { a: 1 } }],
    })
    const event = calendar.getEventById('1')!

    event.setExtendedProp('b', 2)

    expect(calendar.getEventById('1')!.extendedProps).toEqual({ a: 1, b: 2 })
    expect(Object.isFrozen(event.extendedProps)).toBe(true)
  })
})

describe('setProp updates parsed event fields', () => {
  it('replaces the event class in the DOM', async () => {
    const calendar = initCalendar({
      initialDate: '2026-01-05',
      events: [{ id: 'a', start: '2026-01-05', class: 'original' }],
    })
    await waitForSettle()
    expect(getEventEls(calendar.el, 'a')[0].classList.contains('original')).toBe(true)
    calendar.getEventById('a')!.setProp('class', 'updated')
    await waitForSettle()
    const classes = getEventEls(calendar.el, 'a')[0].classList
    expect(classes.contains('updated')).toBe(true)
    expect(classes.contains('original')).toBe(false)
  })

  for (const field of ['allow', 'constraint']) {
    it(`enforces a new ${field} on the next drag`, async () => {
      const eventDrop = vi.fn()
      const eventDragStart = vi.fn()
      const calendar = initCalendar({
        initialView: 'dayGridWeek',
        initialDate: '2026-01-05',
        editable: true,
        events: [{ id: 'a', start: '2026-01-05' }],
        eventDragStart,
        eventDrop,
      })
      const allow = vi.fn(() => false)
      calendar.getEventById('a')!.setProp(field, field === 'allow' ? allow : { start: '2026-01-05', end: '2026-01-06' })
      await waitForSettle()

      await new DayGridModel(calendar.el).dragEvent('a', '2026-01-05', '2026-01-06')
      expect(eventDragStart).toHaveBeenCalledOnce()
      expect(eventDrop).not.toHaveBeenCalled()
      if (field === 'allow') {
        expect(allow).toHaveBeenCalled()
      }
    })
  }
})

it('refuses inherited names, unknown fields and date fields without changing the event', () => {
  const eventChange = vi.fn()
  const calendar = initCalendar({ events: [{ start: '2026-01-05' }], eventChange })
  const event = calendar.getEvents()[0]
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    for (const name of ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty', 'daysOfWeek',
      'extendedProps', 'unknown', 'start', 'end', 'date', 'allDay']) {
      warning.mockClear()
      event.setProp(name, 'ignored')
      expect(warning).toHaveBeenCalledOnce()
    }
    expect(eventChange).not.toHaveBeenCalled()
    expect(event.extendedProps).toEqual({})
  } finally {
    warning.mockRestore()
  }
})

it.each([null, undefined, false, 0, ''])('clears allow with %j before the next drag', async (value) => {
  const calendar = initCalendar({
    initialView: 'dayGridWeek', initialDate: '2026-01-05', editable: true,
    events: [{ id: 'a', start: '2026-01-05', allow: () => false }],
  })
  const event = calendar.getEvents()[0]
  event.setProp('allow', value)
  expect(event.allow).toBeNull()
  await waitForSettle()
  await new DayGridModel(calendar.el).dragEvent('a', '2026-01-05', '2026-01-06')
  expect(event.startStr).toBe('2026-01-06')
})

it('applies field refiners just as at creation and preserves unrelated fields', () => {
  const calendar = initCalendar({ events: [{ start: '2026-01-05', color: 'red' }] })
  const event = calendar.getEvents()[0]
  const allow = () => true
  event.setProp('allow', allow)
  event.setProp('constraint', 'group')
  event.setProp('editable', 'false')
  event.setProp('display', false)
  event.setProp('class', 'highlight')
  expect(event.allow).toBe(allow)
  expect(event.constraint).toBe('group')
  expect(event.startEditable).toBe(true)
  expect(event.durationEditable).toBe(true)
  expect(event.display).toBe('false')
  expect(event.className).toBe('highlight')
  expect(event.color).toBe('red')
  expect(() => event.setProp('constraint', ['a'])).toThrow()
})
