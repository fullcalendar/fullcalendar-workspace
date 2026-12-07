import { describe, expect, it } from 'vitest'
import { Calendar } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'
import { queryPart } from '../lib/models/events'
import { getVerticalScroller } from '../lib/models/slots'
import { waitForSettle } from '../lib/settle'
import { wheelScroll } from '../lib/user-scroll'

/*
Leaving print re-applies where the user had scrolled (the initial-scroll target), not the initial date.
With dayMinWidth: vanilla-scheduler-tests src/misc/print-scroll-pannable.ts
*/
describe('scroll position across printing', () => {
  const options = {
    initialDate: '2024-01-03',
    height: 250,
  }

  // the screen rows remount with their events unmeasured, so the position is reachable only later
  it('keeps where the user scrolled a dayGrid whose events measure after print', async () => {
    const events = []

    for (let i = 0; i < 40; i++) {
      events.push({ title: `event ${i}`, start: '2024-01-03' })
    }

    const calendar = initCalendar({
      ...options,
      initialView: 'dayGridDay',
      events,
    })
    await testScrollAcrossPrint(calendar, 'dayCell')
  })

  it('keeps where the user scrolled a timeGrid', async () => {
    const calendar = initCalendar({
      ...options,
      initialView: 'timeGridWeek',
      scrollTime: '00:00',
    })
    await testScrollAcrossPrint(calendar, 'slotLane')
  })

  it('keeps where the user scrolled a multiMonth', async () => {
    const calendar = initCalendar({
      ...options,
      initialView: 'multiMonthYear',
      multiMonthMaxColumns: 1, // tall enough to scroll
    })
    await testScrollAcrossPrint(calendar, 'singleMonth')
  })

  // `partInScroller`: a part inside the vertical scroller
  async function testScrollAcrossPrint(calendar: Calendar, partInScroller: string) {
    const getScrollerEl = () => getVerticalScroller(queryPart(calendar.el, partInScroller)!)
    await waitForSettle()
    const scrollerEl = getScrollerEl()
    expect(scrollerEl.scrollTop).toBe(0) // the initial scroll
    expect(scrollerEl.scrollHeight).toBeGreaterThan(scrollerEl.clientHeight + 100)

    await wheelScroll(scrollerEl, 80)
    const scrolledTop = scrollerEl.scrollTop
    expect(scrolledTop).toBeGreaterThan(0)

    calendar.trigger('_beforeprint')
    await waitForSettle()
    calendar.trigger('_afterprint')
    await waitForSettle()

    expect(getScrollerEl().scrollTop).toBe(scrolledTop)
  }
})
