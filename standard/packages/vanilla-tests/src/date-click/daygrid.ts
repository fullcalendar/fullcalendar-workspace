import { describe, expect, it, vi } from 'vitest'
import { appendTestElement, initCalendar } from '../lib/calendar'
import { DayGridModel } from '../lib/models/day-grid'
import { getEventEls, queryPart, queryParts } from '../lib/models/events'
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
  A selection dragged to other days and back to the first day isn't a click
  */
  it('reports no click after a selection leaves the day and comes back', async () => {
    const dateClick = vi.fn()
    const select = vi.fn()
    const calendar = initCalendar({ ...options, selectable: true, dateClick, select })
    await waitForSettle()

    const dayGrid = new DayGridModel(calendar.el)
    await pointer.press(dayGrid.pointForEmptyDate('2014-05-07'), async () => {
      const farPoint = dayGrid.pointForDate('2014-05-09')
      await pointer.move(farPoint)
      await waitForSettle()
      // the selection reached the far day
      expect(queryParts(calendar.el, 'highlight').some((el) => {
        const rect = el.getBoundingClientRect()
        return rect.left <= farPoint.x && farPoint.x <= rect.right && rect.top <= farPoint.y && farPoint.y <= rect.bottom
      })).toBe(true)
      await pointer.move(dayGrid.pointForEmptyDate('2014-05-07'))
      await waitForSettle()
    })
    await waitForSettle()

    expect(select).toHaveBeenCalledOnce()
    expect(select.mock.calls[0][0].startStr).toBe('2014-05-07')
    expect(select.mock.calls[0][0].endStr).toBe('2014-05-08')
    expect(dateClick).not.toHaveBeenCalled()
  })
})

it.each([false, true])('finds the last row with a crowded first row (missing measurement %s)', async (hide) => {
  const style = appendTestElement(document.createElement('style'))
  if (hide) {
    style.textContent = '[role=listitem]:has(.pending-measurement) { display: none }'
  }
  const dateClick = vi.fn()
  const calendar = initCalendar({
    initialView: 'dayGridMonth', initialDate: '2026-02-01', height: 600, dayMaxEvents: true,
    events: Array.from({ length: 14 }, (_, i) => ({
      id: String(i), start: '2026-02-01', class: i ? '' : 'pending-measurement',
    })),
    dateClick,
  })
  await waitForSettle()
  const grid = new DayGridModel(calendar.el)
  const date = '2026-03-11'
  if (hide) {
    expect(getEventEls(calendar.el, '0')[0].closest('[role=listitem]')!.getClientRects()).toHaveLength(0)
  }
  await grid.clickDate(date)
  expect(dateClick.mock.calls[0][0].dateStr).toBe(date)
  if (hide) {
    style.remove()
    await waitForSettle()
    await grid.clickDate(date)
    expect(dateClick.mock.calls[1][0].dateStr).toBe(date)
  }
})
