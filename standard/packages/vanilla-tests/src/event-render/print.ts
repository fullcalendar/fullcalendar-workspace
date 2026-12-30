import { describe, expect, it } from 'vitest'
import skeletonCss from 'fullcalendar/skeleton.css?inline'
import { createCalendarElement, initCalendar } from '../lib/calendar'
import { getEventIdOfEl, queryParts } from '../lib/models/events'
import { getVisibleEventEls } from '../lib/models/event-content'
import { waitForSettle } from '../lib/settle'

/*
Printed pages follow DOM order, so events must be in DOM order by start time, even when they're
positioned absolutely on screen.
*/
describe('event DOM order for printing', () => {
  const options = {
    initialDate: '2019-04-08',
    scrollTime: '00:00',
    events: [
      { id: '2', start: '2019-04-08T05:00:00' },
      { id: '1', start: '2019-04-08T01:00:00' },
    ],
  }

  it.each([
    { view: 'timeGridDay' },
    { view: 'dayGridDay' },
  ])('orders events by start time in $view', async ({ view }) => {
    const calendar = initCalendar({ ...options, initialView: view })
    await waitForSettle()

    expect(getVisibleEventEls(calendar.el).map(getEventIdOfEl)).toEqual(['1', '2'])
  })

  // https://github.com/fullcalendar/fullcalendar/issues/5709
  it.each([
    { view: 'timeGridWeek' },
    { view: 'dayGridDay' },
  ])('orders events by start time while printing in $view', async ({ view }) => {
    const calendar = initCalendar({ ...options, initialView: view })
    await waitForSettle()

    calendar.trigger('_beforeprint')
    await waitForSettle()

    expect(getVisibleEventEls(calendar.el).map(getEventIdOfEl)).toEqual(['1', '2'])
  })
})

/*
While printing, dayGrid renders a real <table>, which takes over tableClass and the table part from
the screen layout's container.
*/
describe('dayGrid table while printing', () => {
  it('has one table part, the printed table, with tableClass', async () => {
    const calendar = initCalendar({ initialView: 'dayGridMonth', initialDate: '2019-04-08', tableClass: 'my-table' })
    await waitForSettle()

    calendar.trigger('_beforeprint')
    await waitForSettle()

    const tableEls = queryParts(calendar.el, 'table')
    expect(tableEls.map((el) => el.tagName)).toEqual(['TABLE'])
    expect(tableEls[0].classList).toContain('my-table')
    expect(calendar.el.querySelectorAll('.my-table')).toHaveLength(1)
  })
})

it('all-day print bands shrink on a second print of the same row', async () => {
  const calendar = initCalendar({
    initialView: 'timeGridWeek',
    initialDate: '2026-01-05',
    events: Array.from({ length: 3 }, () => ({ start: '2026-01-05' })),
    eventContent: { html: '<div style="height:var(--event-size,40px)"></div>' },
  })
  await waitForSettle()
  const row = queryParts(calendar.el, 'dayRow')[0]
  expect(row).toBeDefined()

  async function printHeights() {
    calendar.trigger('_beforeprint')
    await waitForSettle()
    expect(queryParts(calendar.el, 'dayRow')[0]).toBe(row)
    const events = getVisibleEventEls(row)
    expect(events).toHaveLength(3)
    return events.map((event) => {
      const wrapper = event.parentElement!
      const height = wrapper.parentElement!.getBoundingClientRect().height
      expect(Math.abs(height - wrapper.getBoundingClientRect().height)).toBeLessThan(2)
      return height
    })
  }

  const first = await printHeights()
  calendar.trigger('_afterprint')
  await waitForSettle()
  expect(queryParts(calendar.el, 'dayRow')[0]).toBe(row)
  calendar.el.style.setProperty('--event-size', '15px')
  await waitForSettle()
  const second = await printHeights()
  second.forEach((height, i) => {
    expect(height).toBeLessThan(first[i])
  })
})

it.each(['ltr', 'rtl'] as const)('aligns printed multi-day events at the first column in %s', async direction => {
  const calendar = initCalendar({
    initialView: 'dayGridWeek', initialDate: '2025-01-01', firstDay: 0, direction,
    events: [{ start: '2024-12-29', end: '2025-01-01' }],
  })
  await waitForSettle()
  calendar.trigger('_beforeprint')
  const cells = queryParts(calendar.el, 'dayCell')
  const first = cells[0].getBoundingClientRect()
  const third = cells[2].getBoundingClientRect()
  const event = getVisibleEventEls(calendar.el)[0].getBoundingClientRect()
  expect(Math.abs(event.left - Math.min(first.left, third.left))).toBeLessThan(5)
  expect(Math.abs(event.right - Math.max(first.right, third.right))).toBeLessThan(5)
  calendar.trigger('_afterprint')
})

it('restores the same occurrence after repeated print requests inside a shadow root', async () => {
  const shadow = createCalendarElement().attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = skeletonCss
  const el = document.createElement('div')
  shadow.append(style, el)
  const calendar = initCalendar({
    initialView: 'timeGridDay', initialDate: '2025-01-02', eventInteractive: true,
    events: [{ id: 'first', start: '2025-01-02T08:00' }, { id: 'second', start: '2025-01-02T09:00' }],
  }, el)
  await waitForSettle()
  const booking = () => queryParts(el, 'event').find(node => getEventIdOfEl(node) === 'second')!
  booking().focus({ preventScroll: true })
  expect(shadow.activeElement).toBe(booking())
  calendar.trigger('_beforeprint')
  calendar.trigger('_beforeprint')
  calendar.trigger('_afterprint')
  await waitForSettle()
  expect(shadow.activeElement).toBe(booking())
})
