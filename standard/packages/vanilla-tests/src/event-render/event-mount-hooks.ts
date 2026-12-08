import { describe, expect, it } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { getElEventRange } from 'fullcalendar/protected-api'
import { initCalendar } from '../lib/calendar'
import { getVisibleEventEls } from '../lib/models/event-content'
import { hasPart } from '../lib/parts'
import { queryPart } from '../lib/models/events'
import { waitForSettle } from '../lib/settle'

/*
Event render hooks across changes to an event that re-render it differently. Found in the phase-4 review
(planning/phase-4-event-pilot.md)
*/
describe('event render hooks when the event changes', () => {
  const options: CalendarOptions = {
    initialView: 'dayGridMonth',
    initialDate: '2014-08-01',
  }

  it('does not remount when switching between list-item and block display', async () => {
    let didMountCnt = 0
    let willUnmountCnt = 0
    const calendar = initCalendar({
      ...options,
      events: [{ id: '1', title: 'event1', start: '2014-08-02T10:00:00' }], // list-item by default
      eventDidMount() {
        didMountCnt += 1
      },
      eventWillUnmount() {
        willUnmountCnt += 1
      },
    })
    await waitForSettle()
    expect(hasPart(getVisibleEventEls(calendar.el)[0], 'listItemEvent')).toBe(true) // sanity check

    calendar.getEventById('1')!.setProp('display', 'block')
    await waitForSettle()
    expect(hasPart(getVisibleEventEls(calendar.el)[0], 'rowEvent')).toBe(true) // sanity check

    calendar.getEventById('1')!.setProp('display', 'list-item')
    await waitForSettle()
    expect(hasPart(getVisibleEventEls(calendar.el)[0], 'listItemEvent')).toBe(true) // sanity check

    expect(didMountCnt).toBe(1)
    expect(willUnmountCnt).toBe(0)
  })

  // as on main. The phase-4 variant bodies remounted it, re-running eventContent under a new id
  it('keeps the content element when switching between list-item and block display', async () => {
    const calendar = initCalendar({
      ...options,
      events: [{ id: '1', title: 'event1', start: '2014-08-02T10:00:00' }], // list-item by default
    })
    await waitForSettle()
    const innerEl = queryPart(getVisibleEventEls(calendar.el)[0], 'eventInner')
    expect(innerEl).toBeTruthy()

    calendar.getEventById('1')!.setProp('display', 'block')
    await waitForSettle()
    expect(hasPart(getVisibleEventEls(calendar.el)[0], 'rowEvent')).toBe(true) // sanity check
    expect(queryPart(getVisibleEventEls(calendar.el)[0], 'eventInner')).toBe(innerEl)
  })

  // interactions read an event's range back from its element. Background events set it after the hook
  it.each([
    ['eventDidMount', 'auto'],
    ['backgroundEventDidMount', 'background'],
  ])('gives the element its event range before %s', async (hookName, display) => {
    const titles: (string | undefined)[] = []
    initCalendar({
      ...options,
      events: [{ id: '1', title: 'event1', start: '2014-08-02', display }],
      [hookName]: (info: { el: HTMLElement }) => {
        titles.push(getElEventRange(info.el)?.def.title)
      },
    })
    await waitForSettle()

    expect(titles).toEqual(['event1'])
  })

  it('passes the current element to eventWillUnmount after the tag changes', async () => {
    let unmountedEl: HTMLElement | undefined
    const calendar = initCalendar({
      ...options,
      events: [{ id: '1', title: 'event1', start: '2014-08-02' }],
      eventWillUnmount(info) {
        unmountedEl = info.el
      },
    })
    await waitForSettle()
    const event = calendar.getEventById('1')!

    event.setProp('url', 'http://example.com/') // the root becomes an <a>
    await waitForSettle()
    event.remove()
    await waitForSettle()

    expect(unmountedEl!.tagName).toBe('A')
  })

  // the Vue/Angular connectors register content on isActive:true, and rely on isActive:false to release it
  it('deactivates custom rendering enabled after mount, with the options of the time', async () => {
    const activeIds = new Set<string>()
    const calendar = initCalendar({
      ...options,
      events: [{ id: '1', title: 'event1', start: '2014-08-02' }],
      handleCustomRendering(info) {
        if (info.isActive) {
          activeIds.add(info.id)
        } else {
          activeIds.delete(info.id)
        }
      },
    })
    await waitForSettle()

    calendar.setOption('customRenderingMetaMap', { eventContent: {} })
    await waitForSettle()
    expect(activeIds.size).toBe(1) // sanity check

    calendar.getEventById('1')!.remove()
    await waitForSettle()
    expect(activeIds.size).toBe(0)
  })
})
