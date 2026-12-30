import { describe, expect, it, vi } from 'vitest'
import { initCalendar } from '../lib/calendar'
import { TimeGridModel } from '../lib/models/time-grid'
import { pointer, touchPointer } from '../lib/pointer'
import { waitForSettle } from '../lib/settle'

describe('dateClick in timeGrid', () => {
  const options = {
    initialView: 'timeGridWeek',
    initialDate: '2014-05-27',
    contentHeight: 500,
    scrollTime: '07:00:00',
  }

  it('reports an all-day click in the all-day row', async () => {
    const dateClick = vi.fn()
    const calendar = initCalendar({ ...options, dateClick })
    await waitForSettle()

    await new TimeGridModel(calendar.el).allDay.clickDate('2014-05-28')

    const info = dateClick.mock.calls[0][0]
    expect(info.dateStr).toBe('2014-05-28')
    expect(info.allDay).toBe(true)
  })

  it.each([
    ['in a slot', {}, '2014-05-28T09:00'],
    // https://github.com/fullcalendar/fullcalendar/issues/2217
    ['in a slot with slotMinTime', { slotMinTime: '02:00:00' }, '2014-05-28T11:00'],
    // https://github.com/fullcalendar/fullcalendar/issues/4539
    ['in one of the last slots', { scrollTime: '23:00:00' }, '2014-05-28T23:30'],
  ])('reports a timed click %s', async (_desc, moreOptions, dateTime) => {
    const dateClick = vi.fn()
    const calendar = initCalendar({ ...options, ...moreOptions, dateClick })
    await waitForSettle()

    await new TimeGridModel(calendar.el).clickDateTime(dateTime)

    const info = dateClick.mock.calls[0][0]
    expect(info.dateStr).toBe(dateTime + ':00Z')
    expect(info.allDay).toBe(false)
  })

  it('reports a timed click in RTL', async () => {
    const dateClick = vi.fn()
    const calendar = initCalendar({ ...options, direction: 'rtl', dateClick })
    await waitForSettle()

    await new TimeGridModel(calendar.el).clickDateTime('2014-05-28T09:00')

    expect(dateClick.mock.calls[0][0].dateStr).toBe('2014-05-28T09:00:00Z')
  })

  it('reports the time and the day under the pointer in a scaled calendar', async () => {
    const dateClick = vi.fn()
    const calendar = initCalendar({ ...options, dateClick })
    calendar.el.style.transform = 'scale(.8)'
    await waitForSettle()

    const timeGrid = new TimeGridModel(calendar.el)
    await timeGrid.clickDateTime('2014-05-30T10:00')
    await timeGrid.allDay.clickDate('2014-05-30')

    expect(dateClick.mock.calls.map(([info]) => info.dateStr)).toEqual(['2014-05-30T10:00:00Z', '2014-05-30'])
  })

  // https://github.com/fullcalendar/fullcalendar/issues/6405 is about a selection dragged away and back.
  // A wobble across a slot edge, too short to start one, is still a click
  it('reports a click after a wobble too short to start a selection', async () => {
    const dateClick = vi.fn()
    const select = vi.fn()
    const calendar = initCalendar({
      ...options,
      selectable: true,
      selectMinDistance: 10,
      snapDuration: '00:05',
      dateClick,
      select,
    })
    await waitForSettle()

    const timeGrid = new TimeGridModel(calendar.el)
    const above = timeGrid.pointForDateTimeEnd('2014-05-28T09:05') // in 09:00's snap
    const below = timeGrid.pointForDateTime('2014-05-28T09:05')
    expect(below.y - above.y).toBeLessThan(10)
    await pointer.press(above, async () => {
      await pointer.move(below, 1)
      await waitForSettle()
      await pointer.move(above, 1)
      await waitForSettle()
    })
    await waitForSettle()

    expect(select).not.toHaveBeenCalled()
    expect(dateClick).toHaveBeenCalledOnce()
    expect(dateClick.mock.calls[0][0].dateStr).toBe('2014-05-28T09:00:00Z')
  })

  // a touch selection needs a long press, so a quick tap that wobbles across a slot edge is a click
  it('reports a click after a touch wobble shorter than the long press', async () => {
    const dateClick = vi.fn()
    const select = vi.fn()
    const calendar = initCalendar({
      ...options,
      selectable: true,
      selectLongPressDelay: 1000,
      snapDuration: '00:05',
      dateClick,
      select,
    })
    await waitForSettle()

    const timeGrid = new TimeGridModel(calendar.el)
    const above = timeGrid.pointForDateTimeEnd('2014-05-28T09:05') // in 09:00's snap
    const below = timeGrid.pointForDateTime('2014-05-28T09:05')
    await touchPointer.press(above, 0, async () => {
      await touchPointer.move(below, 1)
      await touchPointer.move(above, 1)
    })
    await waitForSettle()

    expect(select).not.toHaveBeenCalled()
    expect(dateClick).toHaveBeenCalledOnce()
    expect(dateClick.mock.calls[0][0].dateStr).toBe('2014-05-28T09:00:00Z')
  })

  // the body's scrollbar takes space beside the all-day row's days
  it.each(['ltr', 'rtl'] as const)('reports the day at both edges of every all-day cell in %s', async (direction) => {
    const dateClick = vi.fn()
    const calendar = initCalendar({ ...options, direction, dateClick })
    await waitForSettle()

    const { allDay } = new TimeGridModel(calendar.el)
    for (const date of ['2014-05-25', '2014-05-28', '2014-05-31']) {
      const { left, right, top, height } = allDay.getDayCell(date).getBoundingClientRect()
      for (const x of [left + 3, right - 3]) {
        dateClick.mockClear()
        await pointer.click({ x, y: top + height / 2 })
        await waitForSettle()
        expect(dateClick.mock.calls.map(([info]) => info.dateStr)).toEqual([date])
      }
    }
  })

  it('reports nothing in the space below the last slot', async () => {
    const dateClick = vi.fn()
    const calendar = initCalendar({
      ...options,
      slotMinTime: '09:00',
      slotMaxTime: '11:00',
      expandRows: false,
      dateClick,
    })
    await waitForSettle()

    const timeGrid = new TimeGridModel(calendar.el)
    const { x, y } = timeGrid.pointForDateTimeEnd('2014-05-28T11:00')
    await pointer.click({ x, y: y + 10 })
    await waitForSettle()
    expect(dateClick).not.toHaveBeenCalled()

    await pointer.click({ x, y: y - 3 })
    await waitForSettle()
    expect(dateClick.mock.calls.map(([info]) => info.dateStr)).toEqual(['2014-05-28T10:30:00Z'])
  })
})
