import { expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getEventEls, queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { getRectCenter, pointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { getResourceCells, getResourceLane, getTimeScroller } from '../lib/models/timeline-layout'

const options = {
  initialView: 'resourceTimelineDay',
  initialDate: '2027-03-30',
  resources: [{ id: 'a', title: 'West', children: [{ id: 'b', title: 'Room 1' }] }],
  eventInteractive: true,
  events: [{ resourceId: 'a', title: 'Visit', start: '2027-03-30T09:00' }],
}

it('activates the same disclosure once per pointer, Enter and Space action', async () => {
  const calendar = initCalendar(options)
  await waitForSettle()
  const [button] = calendar.el.querySelectorAll('button[aria-expanded]')
  expect(calendar.el.querySelectorAll('[data-fg-expander]')).toHaveLength(1)
  expect(button.getAttribute('aria-label')).toBe('West')
  expect((button as HTMLElement).tabIndex).toBe(0)
  await pointer.click(getRectCenter(button.getBoundingClientRect()))
  await waitForSettle()
  expect(getResourceCells(calendar.el, 'b')).toHaveLength(0)
  expect(button.getAttribute('aria-expanded')).toBe('false')
  for (const key of ['{Enter}', ' ']) {
    expect(document.activeElement).toBe(button)
    await userEvent.keyboard(key)
    await waitForSettle()
    expect(button.getAttribute('aria-expanded')).toBe(String(key === '{Enter}'))
    expect(getResourceCells(calendar.el, 'b')).toHaveLength(Number(key === '{Enter}'))
  }
  await userEvent.tab()
  expect(document.activeElement).toBe(getEventEls(calendar.el)[0])
})

it('keeps newly mounted bookings and more links tabbable after manual scrolling', async () => {
  const calendar = initCalendar({
    ...options,
    virtualization: true,
    height: 260,
    resources: Array.from({ length: 100 }, (_, i) => ({ id: String(i), title: String(i) })),
    events: Array.from({ length: 4 }, () => ({ ...options.events[0], resourceId: '99' })),
    eventMaxStack: 2,
  })
  await waitForSettle()
  const scroller = getTimeScroller(calendar.el)
  scroller.scrollTop = scroller.scrollHeight
  await waitForSettle()
  const lane = getResourceLane(calendar.el, '99')
  expect(getEventEls(lane)[0].tabIndex).toBe(0)
  expect(queryParts(lane, 'moreLink')[0].tabIndex).toBe(0)
  expect(calendar.el.querySelector('[role=treegrid]')).toBeNull()
})

it('uses one stop in managed mode and returns from a booking to the focused lane', async () => {
  const calendar = initCalendar({ ...options, _gridKeyboard: true, gridFocusClass: 'custom-focus' })
  await waitForSettle()
  expect(calendar.el.querySelector('[role=treegrid]')).not.toBeNull()
  const cell = getResourceCells(calendar.el, 'a')[0]
  const lane = getResourceLane(calendar.el, 'a')
  const event = getEventEls(calendar.el)[0]
  expect(cell.tabIndex).toBe(0)
  expect(cell.querySelector('button')!.tabIndex).toBe(-1)
  expect(event.tabIndex).toBe(-1)
  cell.focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(document.activeElement).toBe(lane)
  expect(lane.classList.contains('custom-focus')).toBe(true)
  expect(cell.tabIndex).toBe(-1)
  await userEvent.keyboard('{Enter}')
  expect(document.activeElement).toBe(event)
  expect(lane.matches(':focus-visible')).toBe(false)
  await userEvent.keyboard('{Escape}')
  expect(document.activeElement).toBe(lane)
  expect(getComputedStyle(lane).outlineStyle).not.toBe('none')
})
