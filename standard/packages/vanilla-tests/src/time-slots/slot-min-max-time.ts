import { describe, expect, it, vi } from 'vitest'
import { TimeGridModel } from '../lib/models/time-grid'
import { initCalendar } from '../lib/calendar'
import { getMajorSlotLabelTexts } from '../lib/models/slots'
import { waitForSettle } from '../lib/settle'

describe('slotMinTime', () => {
  it.each([
    [{}, '12am'],
    [{ slotMinTime: '01:00' }, '1am'],
    [{ slotMinTime: { hours: 9, minutes: 30 } }, '9:30am'],
  ])('with %j, starts at %s', async (options, label) => {
    const calendar = initCalendar({ initialView: 'timeGridWeek', ...options })
    await waitForSettle()

    expect(getMajorSlotLabelTexts(calendar.el)[0]).toBe(label)
  })

  // root cause of https://github.com/fullcalendar/fullcalendar-vue/issues/88
  it('rerenders when changed with setOption', async () => {
    const calendar = initCalendar({ initialView: 'timeGridDay', slotMinTime: '01:00' })
    await waitForSettle()
    expect(getMajorSlotLabelTexts(calendar.el)[0]).toBe('1am')

    calendar.setOption('slotMinTime', '09:00')
    await waitForSettle()

    expect(getMajorSlotLabelTexts(calendar.el)[0]).toBe('9am')
  })
})

describe('slotMaxTime', () => {
  it.each([
    [{}, '11pm'],
    [{ slotMaxTime: { hours: 12 } }, '11am'],
    [{ slotMaxTime: '17:00' }, '4pm'],
    [{ slotMaxTime: { hours: 24 } }, '11pm'],
    // the exclusive end is past the hour, so the last slot starts on the hour
    [{ slotMaxTime: { hours: 15, minutes: 20 } }, '3pm'],
    [{ slotMaxTime: '24:20' }, '12am'],
  ])('with %j, ends with the %s slot', async (options, label) => {
    const calendar = initCalendar({ initialView: 'timeGridWeek', ...options })
    await waitForSettle()

    expect(getMajorSlotLabelTexts(calendar.el).at(-1)).toBe(label)
  })
})

describe('closing halfway through the last TimeGrid slot', () => {
  const options = {
    initialView: 'timeGridDay',
    initialDate: '2026-01-05',
    slotMinTime: '09:00',
    slotMaxTime: '10:15',
    slotDuration: '00:30',
    height: 'auto',
  }

  it('aligns a 10:00 event with the start of the last row', async () => {
    const calendar = initCalendar({
      ...options,
      events: [{ start: '2026-01-05T10:00', end: '2026-01-05T10:30' }],
    })
    await waitForSettle()
    const grid = new TimeGridModel(calendar.el)
    const row = grid.getSlotLanes()[2].getBoundingClientRect()
    const event = grid.getEventEls()[0].getBoundingClientRect()
    expect(Math.abs(event.top - row.top)).toBeLessThan(2)
  })

  it('ends a selection in the last row at closing time', async () => {
    const select = vi.fn()
    const calendar = initCalendar({ ...options, selectable: true, select })
    await waitForSettle()
    await new TimeGridModel(calendar.el).clickDateTime('2026-01-05T10:05')
    expect(select).toHaveBeenCalledOnce()
    expect(select.mock.calls[0][0].endStr).toBe('2026-01-05T10:15:00Z')
  })
})

describe('wall-clock axis', () => {
  it('reads fractional days as time of day without changing the public option', async () => {
    const calendar = initCalendar({
      initialView: 'timeGridDay', initialDate: '2026-01-05',
      slotMinTime: { days: 0.5 }, slotMaxTime: { days: 0.75 },
      events: [{ start: '2026-01-05T09:00' }, { start: '2026-01-05T13:00' }],
    })
    await waitForSettle()
    const grid = new TimeGridModel(calendar.el)
    expect(calendar.getOption('slotMinTime')).toEqual({ days: 0.5 })
    expect(grid.getSlotLanes()).toHaveLength(12)
    expect(getMajorSlotLabelTexts(calendar.el)[0]).toBe('12pm')
    expect(grid.getEventEls()).toHaveLength(1)
  })

  it('clips a minimum-height event without changing its dates and ignores clicks past closing', async () => {
    const dateClick = vi.fn()
    const calendar = initCalendar({
      initialView: 'timeGridDay', initialDate: '2026-01-05',
      slotMinTime: '09:00', slotMaxTime: '10:15', slotDuration: '00:30',
      eventMinHeight: 90, height: 'auto', dateClick,
      events: [{ start: '2026-01-05T10:00', end: '2026-01-05T10:30' }],
    })
    await waitForSettle()
    const grid = new TimeGridModel(calendar.el)
    const row = grid.getSlotLanes()[2].getBoundingClientRect()
    const event = grid.getEventEls()[0].getBoundingClientRect()
    expect(event.bottom).toBeLessThanOrEqual(row.top + row.height / 2 + 1)
    expect(calendar.getEvents()[0].endStr).toBe('2026-01-05T10:30:00Z')
    await grid.clickDateTime('2026-01-05T10:25')
    expect(dateClick).not.toHaveBeenCalled()
  })
})
