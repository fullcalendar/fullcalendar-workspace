import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { appendTestElement, createCalendarElement, initCalendar } from '../lib/calendar'
import { getEventEls, getMirrorEls, queryPart } from '../lib/models/events'
import { getMoreLinkEls } from '../lib/models/event-content'
import { getVerticalScroller } from '../lib/models/slots'
import { waitForSettle } from '../lib/settle'
import {
  describeFocus, getTabStops, getTimedLanes, press, tab,
} from '../lib/keyboard-grid'

/*
TimeGrid is one tab stop. The arrow keys move between its days, each of which is one place whatever the
slots, and the Enter key goes into a day's list of events
*/
describe('keyboard navigation in timeGrid', () => {
  const options: CalendarOptions = {
    initialView: 'timeGridWeek',
    initialDate: '2023-04-12',
    now: '2023-04-12',
    scrollTime: '09:00',
    headerToolbar: false,
    displayEventTime: false, // describeFocus() gives the titles
    eventClick() {},
  }
  const events = [
    { id: 'long', title: 'long', start: '2023-04-10T09:00:00', end: '2023-04-10T12:00:00' },
    { id: 'overlap', title: 'overlap', start: '2023-04-10T10:00:00', end: '2023-04-10T11:00:00' },
    { id: 'later', title: 'later', start: '2023-04-10T13:00:00', interactive: false },
    { id: 'link', title: 'link', start: '2023-04-11T09:00:00', url: '#a11y-grid' },
  ]

  async function init(moreOptions: CalendarOptions = {}): Promise<{ calendar: Calendar, buttonEl: HTMLElement }> {
    const buttonEl = appendTestElement(document.createElement('button'))
    const calendar = initCalendar({ ...options, ...moreOptions }, createCalendarElement())
    appendTestElement(document.createElement('button')) // so that focus never leaves the page
    await waitForSettle()
    return { calendar, buttonEl }
  }

  // into the grid, and down to the timed part's first day
  async function goToTimed(calendar: Calendar, buttonEl: HTMLElement): Promise<void> {
    buttonEl.focus()
    await tab()
    await press('{ArrowDown}')
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[0])
  }

  it.each(['00:30:00', '00:15:00'])('has a place for each day with slots of %s, and one tab stop', async (slotDuration) => {
    const { calendar, buttonEl } = await init({ slotDuration, events })
    const laneEls = getTimedLanes(calendar.el)
    expect(laneEls).toHaveLength(7)
    expect(laneEls.map((el) => el.tabIndex)).toEqual(Array(7).fill(-1))
    expect(getTabStops(calendar.el)).toHaveLength(1) // the first all-day cell

    await goToTimed(calendar, buttonEl)
    expect(getTabStops(calendar.el)).toEqual([laneEls[0]])

    const visited = [describeFocus()]
    for (let i = 0; i < 6; i++) {
      await press('{ArrowRight}')
      visited.push(describeFocus())
      expect(getTabStops(calendar.el)).toEqual([document.activeElement])
    }
    expect(visited).toEqual([
      'April 9, 2023', 'April 10, 2023', 'April 11, 2023', 'April 12, 2023', 'April 13, 2023', 'April 14, 2023', 'April 15, 2023',
    ])

    await press('{ArrowRight}') // none after the last
    expect(document.activeElement).toBe(laneEls[6])
    await press('{Home}')
    expect(document.activeElement).toBe(laneEls[0]) // not the axis
    await press('{ArrowLeft}')
    expect(document.activeElement).toBe(laneEls[0])

    // the tab key leaves
    await tab()
    expect(calendar.el.contains(document.activeElement)).toBe(false)
    await tab(true)
    expect(document.activeElement).toBe(laneEls[0])
  })

  it('goes through a day\'s events as a list, and back to the day', async () => {
    const eventClick = vi.fn()
    const { calendar, buttonEl } = await init({ events, eventClick })
    await goToTimed(calendar, buttonEl)

    await press('{Enter}') // no events
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[0])

    await press('{ArrowRight}')
    await press('{Enter}')
    expect(describeFocus()).toBe('long')
    await press('{ArrowDown}')
    expect(describeFocus()).toBe('overlap')
    await press('{ArrowDown}')
    expect(describeFocus()).toBe('later') // though it has no action
    await press('{ArrowDown}')
    expect(describeFocus()).toBe('later')
    await press('{ArrowUp}')
    expect(eventClick).not.toHaveBeenCalled()

    await press('{Enter}')
    expect(eventClick).toHaveBeenCalledOnce()
    expect(eventClick.mock.calls[0][0].event.id).toBe('overlap')
    expect(describeFocus()).toBe('overlap')

    await press('{Escape}')
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[1])

    // a single event, with a url
    await press('{ArrowRight}')
    await press('{Enter}')
    expect(describeFocus()).toBe('link')
    expect(document.activeElement!.tagName).toBe('A')
  })

  it('follows the reading direction', async () => {
    const { calendar, buttonEl } = await init({ direction: 'rtl', events })
    await goToTimed(calendar, buttonEl)
    await press('{ArrowLeft}')
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[1])
    await press('{ArrowRight}')
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[0])
  })

  it('doesn\'t scroll when the focus goes to a day', async () => {
    const { calendar, buttonEl } = await init({ events, height: 400 })
    const scrollerEl = getVerticalScroller(getTimedLanes(calendar.el)[0])
    const { scrollTop } = scrollerEl
    expect(scrollTop).toBeGreaterThan(100)

    await goToTimed(calendar, buttonEl)
    await press('{ArrowRight}')
    expect(scrollerEl.scrollTop).toBe(scrollTop)

    // but does for an event out of view
    await press('{Enter}')
    await press('{End}')
    expect(describeFocus()).toBe('later')
    const rect = document.activeElement!.getBoundingClientRect()
    const viewport = scrollerEl.getBoundingClientRect()
    expect(rect.top).toBeGreaterThanOrEqual(viewport.top - 1)
    expect(rect.top).toBeLessThan(viewport.bottom)

    const scrolledTop = scrollerEl.scrollTop
    await press('{Escape}')
    expect(scrollerEl.scrollTop).toBe(scrolledTop)

    // nor when it comes back
    buttonEl.focus()
    await tab()
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[1])
    expect(scrollerEl.scrollTop).toBe(scrolledTop)
  })

  it('keeps the focus when events change, and gives a removed event\'s to its day', async () => {
    const { calendar, buttonEl } = await init({ events })
    await goToTimed(calendar, buttonEl)
    await press('{ArrowRight}')
    calendar.addEvent({ id: 'new', title: 'new', start: '2023-04-10T08:00:00' })
    await waitForSettle()
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[1])

    await press('{Enter}')
    expect(describeFocus()).toBe('new')
    await press('{ArrowDown}')
    calendar.getEventById('long')!.setProp('title', 'renamed')
    await waitForSettle()
    expect(describeFocus()).toBe('renamed')

    calendar.getEventById('long')!.remove()
    await waitForSettle()
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[1])
  })

  it('includes more-links, and returns from their popover, where events are tab stops', async () => {
    const { calendar, buttonEl } = await init({
      eventMaxStack: 1,
      events: ['a', 'b', 'c'].map((id) => ({ id, title: id, start: '2023-04-09T09:00:00', end: '2023-04-09T10:00:00' })),
    })
    const [moreLinkEl] = getMoreLinkEls(calendar.el)
    expect(moreLinkEl.tabIndex).toBe(-1)

    await goToTimed(calendar, buttonEl)
    await press('{Enter}')
    expect(describeFocus()).toBe('a')
    await press('{ArrowDown}')
    expect(document.activeElement).toBe(moreLinkEl)

    await press('{Enter}')
    const popoverEl = queryPart(document, 'popover')!
    expect(popoverEl.contains(document.activeElement)).toBe(true)
    expect(getEventEls(popoverEl).map((el) => el.tabIndex)).toEqual([0, 0]) // the hidden ones

    await tab()
    const focusedEl = document.activeElement
    await press('{ArrowDown}') // the grid isn't around it
    expect(document.activeElement).toBe(focusedEl)

    await press('{Escape}')
    expect(queryPart(document, 'popover')).toBeNull()
    expect(document.activeElement).toBe(moreLinkEl)
    await press('{Escape}')
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[0])
  })

  it('goes between the all-day row and the timed days', async () => {
    const { calendar, buttonEl } = await init({
      events: [{ id: 'allday', title: 'allday', start: '2023-04-10' }],
    })
    buttonEl.focus()
    await tab()
    expect(describeFocus()).toBe('April 9, 2023')
    expect(document.activeElement).not.toBe(getTimedLanes(calendar.el)[0])

    await press('{ArrowRight}')
    const cellEl = document.activeElement
    await press('{Enter}')
    expect(describeFocus()).toBe('allday')
    await press('{Escape}')
    expect(document.activeElement).toBe(cellEl)

    await press('{ArrowDown}')
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[1])
    await press('{ArrowUp}')
    expect(document.activeElement).toBe(cellEl)
  })

  it('passes over a mirror', async () => {
    const { calendar, buttonEl } = await init({ selectMirror: true })
    calendar.select('2023-04-09T09:00:00', '2023-04-09T10:00:00')
    await waitForSettle()
    const [mirrorEl] = getMirrorEls(calendar.el)
    expect(mirrorEl.getAttribute('role')).toBe('button')
    expect(mirrorEl.closest('[aria-hidden=true]')).not.toBeNull()
    expect(getTabStops(calendar.el)).toHaveLength(1)

    await goToTimed(calendar, buttonEl)
    await press('{Enter}')
    expect(document.activeElement).toBe(getTimedLanes(calendar.el)[0])
  })

  it('leaves the keys to content that types', async () => {
    const eventClick = vi.fn()
    const { calendar, buttonEl } = await init({
      eventClick,
      events: events.slice(0, 1),
      eventContent: () => {
        const inputEl = document.createElement('input')
        inputEl.value = 'text'
        return { domNodes: [inputEl] }
      },
    })
    await goToTimed(calendar, buttonEl)
    await press('{ArrowRight}')
    await press('{Enter}')
    await press('{ArrowDown}')
    const inputEl = document.activeElement as HTMLInputElement
    expect(inputEl.tagName).toBe('INPUT')
    await userEvent.keyboard('{ArrowLeft}')
    expect(document.activeElement).toBe(inputEl)
    expect(inputEl.selectionStart).toBe(3)
    await userEvent.keyboard(' {Enter}')
    expect(inputEl.value).toBe('tex t')
    expect(eventClick).not.toHaveBeenCalled()
  })
})
