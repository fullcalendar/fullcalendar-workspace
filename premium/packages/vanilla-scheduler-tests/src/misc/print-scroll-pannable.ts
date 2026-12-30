import { describe, expect, it } from 'vitest'
import { getHorizontalScroller } from '../lib/models/timeline-layout'
import { Calendar } from 'fullcalendar'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { queryPart } from '@fullcalendar-tests/standard/src/lib/models/events'
import { getVerticalScroller } from '@fullcalendar-tests/standard/src/lib/models/slots'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { wheelScroll } from '@fullcalendar-tests/standard/src/lib/user-scroll'

/*
The vertical scroller holding the part: with dayMinWidth, the body's main scroller, which scrolls both
ways (the header, footer and timeGrid axis scrollers are synced to it)
*/
function getScrollerEl(calendar: Calendar, partInScroller: string): HTMLElement {
  return getVerticalScroller(queryPart(calendar.el, partInScroller)!)
}

// where the user's scroll put it, after asserting it moved
async function userScroll(scrollerEl: HTMLElement, deltaY: number): Promise<number> {
  const prevTop = scrollerEl.scrollTop
  await wheelScroll(scrollerEl, deltaY)
  expect(scrollerEl.scrollTop).not.toBe(prevTop)
  return scrollerEl.scrollTop
}

/*
Leaving print re-applies where the user had scrolled. With dayMinWidth, the header, body and footer
scrollers are synced horizontally, and only the body scrolls vertically.
Without dayMinWidth: vanilla-tests src/view-render/print-scroll.ts
*/
describe('scroll position across printing, with dayMinWidth', () => {
  const options = {
    initialDate: '2024-01-03',
    height: 250,
    dayMinWidth: 150,
  }

  it('keeps where the user scrolled a dayGrid', async () => {
    const calendar = initCalendar({ ...options, initialView: 'dayGridYear' })
    await testScrollAcrossPrint(calendar, 'dayCell')
  })

  it('keeps where the user scrolled a timeGrid', async () => {
    const calendar = initCalendar({ ...options, initialView: 'timeGridWeek', scrollTime: '00:00' })
    await testScrollAcrossPrint(calendar, 'slotLane')
  })

  it.each(['timeGridWeek', 'dayGridMonth'])('keeps horizontal scroll in %s', async (initialView) => {
    const calendar = initCalendar({ ...options, initialView, dayMinWidth: 300 })
    const body = () => getHorizontalScroller(queryPart(calendar.el, initialView === 'timeGridWeek' ? 'dayLane' : 'dayCell')!)
    await waitForSettle()
    await wheelScroll(body(), 0, 300)
    const x = body().scrollLeft
    expect(x).toBeGreaterThan(0)
    calendar.trigger('_beforeprint')
    await waitForSettle()
    calendar.trigger('_afterprint')
    await waitForSettle()
    expect(body().scrollLeft).toBe(x)
    expect(getHorizontalScroller(queryPart(calendar.el, 'dayHeader')!).scrollLeft).toBe(x)
    if (initialView === 'timeGridWeek') {
      expect(getHorizontalScroller(queryPart(calendar.el, 'dayCell')!).scrollLeft).toBe(x)
    }
  })

  it('keeps a horizontal position changed without a wheel before scroll end', async () => {
    const calendar = initCalendar({ ...options, initialView: 'timeGridWeek', dayMinWidth: 300 })
    const body = () => getHorizontalScroller(queryPart(calendar.el, 'dayLane')!)
    await waitForSettle()
    const scrolled = new Promise<void>(resolve => {
      body().addEventListener('scroll', () => resolve(), { once: true })
    })
    body().scrollLeft = 275
    await scrolled
    calendar.trigger('_beforeprint')
    await waitForSettle()
    calendar.trigger('_afterprint')
    await waitForSettle()
    expect(body().scrollLeft).toBe(275)
  })

  async function testScrollAcrossPrint(calendar: Calendar, partInScroller: string) {
    await waitForSettle()
    const scrollerEl = getScrollerEl(calendar, partInScroller)
    expect(scrollerEl.scrollHeight).toBeGreaterThan(scrollerEl.clientHeight + 100)
    const scrolledTop = await userScroll(scrollerEl, 80)

    calendar.trigger('_beforeprint')
    await waitForSettle()
    calendar.trigger('_afterprint')
    await waitForSettle()

    expect(getScrollerEl(calendar, partInScroller).scrollTop).toBe(scrolledTop)
  }
})

/*
Toggling dayMinWidth swaps the layout, and with it the scroller, which starts at 0
*/
describe('scroll position across a dayMinWidth change', () => {
  const options = {
    initialDate: '2024-01-03',
    height: 250,
    scrollTime: '00:00',
  }

  it('keeps where the user scrolled a timeGrid, into pannable and back', async () => {
    const calendar = initCalendar({ ...options, initialView: 'timeGridWeek' })
    await waitForSettle()

    let scrolledTop = await userScroll(getScrollerEl(calendar, 'slotLane'), 80)
    calendar.setOption('dayMinWidth', 150)
    await waitForSettle()
    expect(getScrollerEl(calendar, 'slotLane').scrollTop).toBe(scrolledTop)

    scrolledTop = await userScroll(getScrollerEl(calendar, 'slotLane'), 40)
    calendar.setOption('dayMinWidth', null as any)
    await waitForSettle()
    expect(getScrollerEl(calendar, 'slotLane').scrollTop).toBe(scrolledTop)
  })

  it('keeps where the user scrolled a dayGrid, into pannable', async () => {
    const calendar = initCalendar({ ...options, initialView: 'dayGridYear' })
    await waitForSettle()

    const scrolledTop = await userScroll(getScrollerEl(calendar, 'dayCell'), 80)
    calendar.setOption('dayMinWidth', 150)
    await waitForSettle()
    expect(getScrollerEl(calendar, 'dayCell').scrollTop).toBe(scrolledTop)
  })
})
