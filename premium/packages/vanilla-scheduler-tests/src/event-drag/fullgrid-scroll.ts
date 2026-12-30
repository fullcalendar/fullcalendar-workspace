import { expect, it } from 'vitest'
import { config } from 'fullcalendar/protected-api'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { pointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { queryPart } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { TimelineModel } from '../lib/models/timeline'
import { getHorizontalScroller, getTimeScroller } from '../lib/models/timeline-layout'

it.each(['ltr', 'rtl'] as const)('autoscrolls across header and body in %s', async direction => {
  const sign = direction === 'rtl' ? -1 : 1
  const calendar = initCalendar({
    initialView: 'resourceTimelineDay',
    initialDate: '2027-03-30',
    editable: true, direction,
    scrollTime: '00:00',
    slotMinWidth: 120,
    resources: [{ id: 'a', title: 'West' }],
    events: [{ id: '1', resourceId: 'a', start: '2027-03-30T01:00', end: '2027-03-30T02:00' }],
  })
  await waitForSettle()
  const header = getHorizontalScroller(queryPart(calendar.el, 'slotHeader')!)
  const body = getTimeScroller(calendar.el)
  const { point } = new TimelineModel(calendar.el).pointForEventAt('1', { date: '2027-03-30T01:15', resourceId: 'a' })
  const rect = body.getBoundingClientRect()
  const x = direction === 'rtl' ? rect.left + 10 : rect.right - 10
  const progress = () => Math.min(sign * header.scrollLeft, sign * body.scrollLeft)
  const top = header.getBoundingClientRect().top
  await pointer.press(point, async () => {
    await pointer.move({ x, y: top + 5 })
    await expect.poll(progress).toBeGreaterThan(40)
    const positions: number[] = []
    body.addEventListener('scroll', () => positions.push(sign * body.scrollLeft))
    const fromHeader = Math.max(sign * header.scrollLeft, sign * body.scrollLeft)
    await pointer.move({ x: x + sign * 5, y: point.y })
    await expect.poll(progress).toBeGreaterThan(fromHeader + 40)
    const fromBody = Math.max(sign * header.scrollLeft, sign * body.scrollLeft)
    await pointer.move({ x, y: top + 5 })
    await expect.poll(progress).toBeGreaterThan(fromBody + 40)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })
  await waitForSettle()
  expect(header.scrollLeft).toBe(body.scrollLeft)
  expect(header.tabIndex).toBe(-1)
})

it('retains a requested time after releasing the mouse over a different pane', async () => {
  config.scrollEndWait = 0
  const calendar = initCalendar({
    initialView: 'resourceTimelineDay',
    initialDate: '2027-03-30',
    editable: true,
    scrollTime: '00:00',
    slotDuration: '00:30',
    slotMinWidth: 120,
    resources: [{ id: 'a', title: 'West' }],
    events: [{ id: '1', resourceId: 'a', start: '2027-03-30T01:00', end: '2027-03-30T02:00' }],
  })
  await waitForSettle()
  const header = getHorizontalScroller(queryPart(calendar.el, 'slotHeader')!)
  const body = getTimeScroller(calendar.el)
  const { point } = new TimelineModel(calendar.el).pointForEventAt('1', { date: '2027-03-30T01:15', resourceId: 'a' })
  await pointer.press(point, async () => {
    await pointer.move({ x: point.x, y: header.getBoundingClientRect().top + 5 })
  })
  await waitForSettle()
  calendar.scrollToTime('14:00')
  await waitForSettle()
  expect(body.scrollLeft).toBeCloseTo(28 * 120, -1)
  calendar.setOption('slotMinWidth', 200)
  await waitForSettle()
  expect(body.scrollLeft).toBeCloseTo(28 * 200, -1)
})
