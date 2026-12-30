import { expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { pointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { queryPart } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { TimelineModel } from '../lib/models/timeline'
import { getHorizontalScroller, getTimeScroller } from '../lib/models/timeline-layout'

it('autoscrolls both panes when dragging over the header and then the body', async () => {
  const calendar = initCalendar({
    initialView: 'resourceTimelineDay',
    initialDate: '2027-03-30',
    editable: true,
    scrollTime: '00:00',
    slotMinWidth: 120,
    resources: [{ id: 'a', title: 'West' }],
    events: [{ id: '1', resourceId: 'a', start: '2027-03-30T01:00', end: '2027-03-30T02:00' }],
  })
  await waitForSettle()
  const header = getHorizontalScroller(queryPart(calendar.el, 'slotHeader')!)
  const body = getTimeScroller(calendar.el)
  const { point } = new TimelineModel(calendar.el).pointForEventAt('1', { date: '2027-03-30T01:15', resourceId: 'a' })
  const x = body.getBoundingClientRect().right - 10
  const top = header.getBoundingClientRect().top
  await pointer.press(point, async () => {
    await pointer.move({ x, y: top + 5 })
    await expect.poll(() => Math.min(header.scrollLeft, body.scrollLeft)).toBeGreaterThan(40)
    const positions: number[] = []
    body.addEventListener('scroll', () => positions.push(body.scrollLeft))
    const fromHeader = Math.max(header.scrollLeft, body.scrollLeft)
    await pointer.move({ x: x + 5, y: point.y })
    await expect.poll(() => Math.min(header.scrollLeft, body.scrollLeft)).toBeGreaterThan(fromHeader + 40)
    const fromBody = Math.max(header.scrollLeft, body.scrollLeft)
    await pointer.move({ x, y: top + 5 })
    await expect.poll(() => Math.min(header.scrollLeft, body.scrollLeft)).toBeGreaterThan(fromBody + 40)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })
  await waitForSettle()
  expect(header.scrollLeft).toBe(body.scrollLeft)
  expect(header.tabIndex).toBe(-1)
})
