import { describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { appendTestElement, createCalendarElement, initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getMoreLinkEls } from '@fullcalendar-tests/standard/src/lib/models/event-content'
import { getEventEls, queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import {
  describeFocus, getTabStops, getTimedLanes, press, tab,
} from '@fullcalendar-tests/standard/src/lib/keyboard-grid'
import { getAriaCell, getTimeScroller } from '../lib/models/timeline-layout'

/*
In the resource views, a cell is a resource on a day, or a resource's whole lane. SEE ALSO: the standard
tests of the same name
*/
async function init(options: CalendarOptions): Promise<{ calendar: Calendar, buttonEl: HTMLElement }> {
  const buttonEl = appendTestElement(document.createElement('button'))
  const calendar = initCalendar({
    initialDate: '2024-01-03',
    headerToolbar: false,
    displayEventTime: false, // describeFocus() gives the titles
    eventClick() {},
    ...options,
  }, createCalendarElement())
  await waitForSettle()
  return { calendar, buttonEl }
}

const resources = [
  { id: 'a', title: 'Room A' },
  { id: 'b', title: 'Room B' },
]

describe('keyboard navigation in resourceTimeGrid', () => {
  it('has a place for each resource of a day', async () => {
    const { calendar, buttonEl } = await init({
      initialView: 'resourceTimeGridTwoDay',
      views: { resourceTimeGridTwoDay: { type: 'resourceTimeGrid', duration: { days: 2 } } },
      datesAboveResources: true,
      scrollTime: '08:00',
      resources,
      events: [{ id: '1', title: 'one', start: '2024-01-03T09:00:00', resourceId: 'b' }],
    })
    expect(getTimedLanes(calendar.el)).toHaveLength(4)

    buttonEl.focus()
    await tab()
    await press('{ArrowDown}')
    const visited = [describeFocus()]
    for (let i = 0; i < 3; i++) {
      await press('{ArrowRight}')
      visited.push(describeFocus())
      expect(getTabStops(calendar.el)).toEqual([document.activeElement])
    }
    expect(visited).toEqual([
      'Room A, January 3, 2024', 'Room B, January 3, 2024', 'Room A, January 4, 2024', 'Room B, January 4, 2024',
    ])

    await press('{Home}')
    await press('{ArrowRight}')
    await press('{Enter}')
    expect(describeFocus()).toBe('one')
    await press('{Escape}')
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[1])
  })
})

describe('keyboard navigation in resourceTimeline', () => {
  const getLane = (root: HTMLElement, resourceId: string) => getAriaCell(
    queryParts(root, 'resourceLane').find((el) => el.getAttribute('data-resource-id') === resourceId)!,
  )

  it('has a place for each cell and lane, and goes through a lane\'s events', async () => {
    const eventClick = vi.fn()
    const { calendar, buttonEl } = await init({
      initialView: 'resourceTimelineDay',
      scrollTime: '08:00',
      resources,
      eventClick,
      events: [
        { id: '1', title: 'one', start: '2024-01-03T09:00:00', end: '2024-01-03T11:00:00', resourceId: 'b' },
        { id: '2', title: 'two', start: '2024-01-03T10:00:00', end: '2024-01-03T12:00:00', resourceId: 'b' },
      ],
    })
    expect(getTabStops(calendar.el)).toHaveLength(1)

    buttonEl.focus()
    await tab()
    expect(describeFocus()).toBe('Room A')
    await press('{ArrowRight}')
    expect(document.activeElement).toBe(getLane(calendar.el, 'a'))
    expect(describeFocus()).toBe('Room A')
    await press('{ArrowDown}')
    expect(document.activeElement).toBe(getLane(calendar.el, 'b'))

    await press('{Enter}')
    expect(describeFocus()).toBe('one')
    await press('{ArrowRight}')
    expect(describeFocus()).toBe('two')
    await press('{Enter}')
    expect(eventClick.mock.calls.map(([info]) => info.event.id)).toEqual(['2'])

    calendar.getEventById('2')!.remove()
    await waitForSettle()
    expect(document.activeElement).toBe(getLane(calendar.el, 'b'))
    expect(getTabStops(calendar.el)).toEqual([document.activeElement])
  })

  it('goes to more-links that virtualization left out, and not to the events behind them', async () => {
    const { calendar, buttonEl } = await init({
      initialView: 'resourceTimelineMonth',
      slotMinWidth: 150,
      virtualization: true,
      eventMaxStack: 1,
      resources,
      events: [2, 27].flatMap((day) => ['a', 'b', 'c'].map((letter) => {
        const title = letter + day
        return { id: title, title, start: `2024-01-${String(day).padStart(2, '0')}`, resourceId: 'a' }
      })),
    })
    buttonEl.focus()
    await tab()
    await press('{ArrowRight}')
    await press('{Enter}')
    expect(describeFocus()).toBe('a2')
    await press('{ArrowDown}')
    expect(getMoreLinkEls(calendar.el)).toEqual([document.activeElement])
    await press('{ArrowDown}')
    expect(describeFocus()).toBe('a27')
    await press('{ArrowDown}')
    expect(getMoreLinkEls(calendar.el)).toContain(document.activeElement)
    const lastEl = document.activeElement
    await press('{ArrowDown}')
    expect(document.activeElement).toBe(lastEl)
    await press('{Home}')
    expect(describeFocus()).toBe('a2')
  })

  it.each(['ltr', 'rtl'] as const)('goes to events that virtualization left out (%s)', async (direction) => {
    const { calendar, buttonEl } = await init({
      initialView: 'resourceTimelineMonth',
      slotMinWidth: 150,
      virtualization: true,
      direction,
      resources,
      events: [2, 12, 27].map((day) => {
        const date = `2024-01-${String(day).padStart(2, '0')}`
        return { id: date, title: date, start: date, resourceId: 'a' }
      }),
    })
    expect(getEventEls(calendar.el, '2024-01-27')).toHaveLength(0)

    buttonEl.focus()
    await tab()
    await press(direction === 'rtl' ? '{ArrowLeft}' : '{ArrowRight}')
    await press('{Enter}')
    expect(describeFocus()).toBe('2024-01-02')

    for (const date of ['2024-01-12', '2024-01-27']) {
      await press('{ArrowDown}')
      expect(describeFocus()).toBe(date)
      expectInView(document.activeElement!)
    }

    // it stays while someone looks elsewhere
    const focusedEl = document.activeElement
    getTimeScroller(calendar.el).scrollLeft = 0
    await waitForSettle()
    expect(getEventEls(calendar.el, '2024-01-02')).toHaveLength(1)
    expect(document.activeElement).toBe(focusedEl)
    await press('{ArrowUp}')
    expect(describeFocus()).toBe('2024-01-12')
    expectInView(document.activeElement!)
    expect(getEventEls(calendar.el, '2024-01-27')).toHaveLength(0)

    await press('{Escape}')
    expect(document.activeElement).toBe(getLane(calendar.el, 'a'))

    function expectInView(el: Element) {
      const rect = el.getBoundingClientRect()
      const viewport = getTimeScroller(calendar.el).getBoundingClientRect()
      expect(rect.left).toBeGreaterThanOrEqual(viewport.left - 1)
      expect(rect.right).toBeLessThanOrEqual(viewport.right + 1)
    }
  })
})
