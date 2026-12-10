import { describe, expect, it, vi } from 'vitest'
import { initCalendar } from '../lib/calendar'
import { DayGridModel } from '../lib/models/day-grid'
import { queryPart } from '../lib/models/events'
import { getRectCenter, pointer } from '../lib/pointer'
import { waitForSettle } from '../lib/settle'

describe('dateClick in dayGrid', () => {
  const options = {
    initialView: 'dayGridMonth',
    initialDate: '2014-05-27',
  }

  it.each([
    ['not selectable', false],
    ['selectable', true],
  ])('reports the clicked day when %s', async (_desc, selectable) => {
    const dateClick = vi.fn()
    const calendar = initCalendar({ ...options, selectable, dateClick })
    await waitForSettle()

    await new DayGridModel(calendar.el).clickDate('2014-05-07')

    expect(dateClick).toHaveBeenCalledOnce()
    const info = dateClick.mock.calls[0][0]
    expect(info.dateStr).toBe('2014-05-07')
    expect(info.date).toEqual(new Date('2014-05-07T00:00:00Z'))
    expect(info.allDay).toBe(true)
    expect(info.dayEl).toBe(new DayGridModel(calendar.el).getDayCell('2014-05-07'))
    expect(info.jsEvent).toBeInstanceOf(MouseEvent)
    expect(info.view.type).toBe('dayGridMonth')
  })

  it('reports the clicked day in RTL', async () => {
    const dateClick = vi.fn()
    const calendar = initCalendar({ ...options, direction: 'rtl', dateClick })
    await waitForSettle()

    await new DayGridModel(calendar.el).clickDate('2014-05-07')

    expect(dateClick.mock.calls[0][0].dateStr).toBe('2014-05-07')
  })

  it('fires when the click is on a background event', async () => {
    const dateClick = vi.fn()
    const calendar = initCalendar({
      ...options,
      events: [{ start: '2014-05-06', display: 'background' }],
      dateClick,
    })
    await waitForSettle()

    const bgEventEl = queryPart(calendar.el, 'backgroundEvent')!
    await pointer.click(getRectCenter(bgEventEl.getBoundingClientRect()))
    await waitForSettle()

    expect(dateClick).toHaveBeenCalledOnce()
    expect(dateClick.mock.calls[0][0].dateStr).toBe('2014-05-06')
  })

  /*
  https://github.com/fullcalendar/fullcalendar/issues/6405
  KNOWN BUG (it.fails until fixed): a selection dragged to other days and back to the first day is a
  click too, because DateClicking only compares the first and last hits.
  */
  it.fails('reports no click after a selection leaves the day and comes back', async () => {
    const dateClick = vi.fn()
    const select = vi.fn()
    const calendar = initCalendar({ ...options, selectable: true, dateClick, select })
    await waitForSettle()

    const dayGrid = new DayGridModel(calendar.el)
    await pointer.press(dayGrid.pointForEmptyDate('2014-05-07'), async () => {
      await pointer.move(dayGrid.pointForDate('2014-05-09'))
      await waitForSettle()
      await pointer.move(dayGrid.pointForEmptyDate('2014-05-07'))
      await waitForSettle()
    })
    await waitForSettle()

    expect(select).toHaveBeenCalledOnce()
    expect(dateClick).not.toHaveBeenCalled()
  })
})
