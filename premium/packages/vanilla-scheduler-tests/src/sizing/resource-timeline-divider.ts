import { config } from 'fullcalendar/protected-api'
import { expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getRectCenter, pointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { getElCenter, simulateMouse } from '../lib/dom-snapshot/mouse'

// The time scrolls less far while it's wider. That isn't a scroll by the user, though the mouse is down
it.each([
  ['the scrollTime', false],
  ['where the user just scrolled', true],
])('keeps %s when dragging the divider away and back', async (_desc, isUserScroll) => {
  const calendar = initCalendar({
    initialView: 'resourceTimelineDay',
    initialDate: '2024-01-03',
    scrollTime: isUserScroll ? '00:00' : '23:00',
    slotMinWidth: 40,
    resourceColumnsWidth: 400,
    resources: [{ id: 'a', title: 'a' }],
  })
  await waitForSettle()

  const dividerEl = Array.from(calendar.el.querySelectorAll('.fg-pane-divider'))
    .find((el) => el.getBoundingClientRect().height > 100)!
  const scrollerEl = Array.from(calendar.el.querySelectorAll('.fg-body .fg-port')).pop()!

  if (isUserScroll) {
    await pointer.wheel(getRectCenter(scrollerEl.getBoundingClientRect()), 0, 2000)
    await new Promise((resolve) => setTimeout(resolve, 100)) // not until the scroll ends
  }

  const { scrollLeft } = scrollerEl
  expect(scrollLeft).toBeGreaterThan(100)

  const start = getElCenter(dividerEl)
  const dragBy = async (dx: number) => {
    simulateMouse(document, 'mousemove', { clientX: start.clientX + dx, clientY: start.clientY })
    await waitForSettle()
  }
  const waitForScrollEnd = () => new Promise((resolve) => setTimeout(resolve, config.scrollEndWait + 50))

  simulateMouse(dividerEl, 'mousedown', start)
  await dragBy(-20)
  await dragBy(-300)
  expect(scrollerEl.scrollLeft).toBeLessThan(scrollLeft - 50)

  // a pause, with only some of the way back
  await dragBy(-200)
  await waitForScrollEnd()
  expect(scrollerEl.scrollLeft).toBeLessThan(scrollLeft - 50)

  await dragBy(0)
  simulateMouse(dividerEl, 'mouseup', start)
  await waitForSettle()
  expect(Math.abs(scrollerEl.scrollLeft - scrollLeft)).toBeLessThan(2)

  await waitForScrollEnd()
  expect(Math.abs(scrollerEl.scrollLeft - scrollLeft)).toBeLessThan(2)
})
