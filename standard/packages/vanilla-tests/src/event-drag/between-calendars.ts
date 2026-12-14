import { describe, expect, it, vi } from 'vitest'
import { DropInfo, EventLeaveInfo, EventReceiveInfo } from 'fullcalendar'
import { createCalendarElement, initCalendar } from '../lib/calendar'
import { DayGridModel } from '../lib/models/day-grid'
import { TimeGridModel } from '../lib/models/time-grid'
import { Point, pointer } from '../lib/pointer'
import { waitForSettle } from '../lib/settle'

describe('dragging events between calendars', () => {
  function createSideBySideEls(): [HTMLElement, HTMLElement] {
    const els = [createCalendarElement(), createCalendarElement()] as [HTMLElement, HTMLElement]
    for (const el of els) {
      el.style.width = '50%'
      el.style.cssFloat = 'left'
    }
    return els
  }

  /*
  Starts the drag with a short move that stays on the grabbed date, then jumps to `drop` in one
  move, so no hit in between: the way a fast drag reaches a neighboring calendar.
  */
  async function dragThenJump(grab: Point, drop: () => Point): Promise<void> {
    await pointer.press(grab, async () => {
      await pointer.move({ x: grab.x + 10, y: grab.y }, 2)
      await waitForSettle()
      await pointer.move(drop(), 1)
      await waitForSettle()
    })
    await waitForSettle()
  }

  const options = {
    initialDate: '2019-01-01',
    editable: true,
    dragScroll: false,
  }

  it('fires eventLeave, drop, then eventReceive, and moves the event', async () => {
    const calls: string[] = []
    const eventLeave = vi.fn((_info: EventLeaveInfo) => { calls.push('eventLeave') })
    const drop = vi.fn((_info: DropInfo) => { calls.push('drop') })
    const eventReceive = vi.fn((_info: EventReceiveInfo) => { calls.push('eventReceive') })
    const eventAllow = vi.fn(() => true)
    const [el0, el1] = createSideBySideEls()
    const calendar0 = initCalendar({
      ...options,
      initialView: 'dayGridMonth',
      events: [{ id: 'a', start: '2019-01-01' }],
      eventLeave,
    }, el0)
    const calendar1 = initCalendar({
      ...options,
      initialView: 'dayGridMonth',
      droppable: true,
      drop,
      eventAllow,
      eventReceive,
    }, el1)
    await waitForSettle()

    const dayGrid0 = new DayGridModel(calendar0.el)
    const dayGrid1 = new DayGridModel(calendar1.el)
    const eventEl = dayGrid0.getEventEls('a')[0]
    await dayGrid0.dragEvent('a', '2019-01-01', () => dayGrid1.pointForDate('2019-01-05'))

    expect(calls).toEqual(['eventLeave', 'drop', 'eventReceive'])
    expect(eventAllow).toHaveBeenCalled()

    const leaveInfo = eventLeave.mock.calls[0][0]
    expect(leaveInfo.draggedEl).toBe(eventEl)
    expect(leaveInfo.event.id).toBe('a')

    const dropInfo = drop.mock.calls[0][0]
    expect(dropInfo.draggedEl).toBe(eventEl)
    expect(dropInfo.dateStr).toBe('2019-01-05')
    expect(dropInfo.allDay).toBe(true)

    const receiveInfo = eventReceive.mock.calls[0][0]
    expect(receiveInfo.draggedEl).toBe(eventEl)
    expect(receiveInfo.event.startStr).toBe('2019-01-05')

    expect(calendar0.getEventById('a')).toBeNull()
    expect(calendar1.getEventById('a')!.startStr).toBe('2019-01-05')
  })

  it('moves an event between timeGrid views', async () => {
    const [el0, el1] = createSideBySideEls()
    const calendar0 = initCalendar({
      ...options,
      initialView: 'timeGridDay',
      scrollTime: '00:00',
      events: [{ id: 'a', start: '2019-01-01T00:00:00' }],
    }, el0)
    const calendar1 = initCalendar({
      ...options,
      initialView: 'timeGridDay',
      scrollTime: '00:00',
      droppable: true,
    }, el1)
    await waitForSettle()

    const timeGrid1 = new TimeGridModel(calendar1.el)
    await new TimeGridModel(calendar0.el).dragEvent('a', '2019-01-01T00:00', () => timeGrid1.pointForDateTime('2019-01-01T05:00'))

    expect(calendar0.getEventById('a')).toBeNull()
    expect(calendar1.getEventById('a')!.startStr).toBe('2019-01-01T05:00:00Z')
  })

  /*
  https://github.com/fullcalendar/fullcalendar/issues/8126
  https://github.com/fullcalendar/fullcalendar/issues/4740
  Moving straight from a date in one calendar to the same date in another is a new hit: hits compare
  their targets as well as their dates.
  */
  it('moves an event to the same time in a calendar beside it', async () => {
    const eventReceive = vi.fn()
    const [el0, el1] = createSideBySideEls()
    const calendar0 = initCalendar({
      ...options,
      initialView: 'timeGridDay',
      scrollTime: '00:00',
      events: [{ id: 'a', start: '2019-01-01T05:00:00' }],
    }, el0)
    const calendar1 = initCalendar({
      ...options,
      initialView: 'timeGridDay',
      scrollTime: '00:00',
      droppable: true,
      eventReceive,
    }, el1)
    await waitForSettle()

    const timeGrid1 = new TimeGridModel(calendar1.el)
    const { point } = new TimeGridModel(calendar0.el).pointForEventAt('a', '2019-01-01T05:00')
    await dragThenJump(point, () => timeGrid1.pointForDateTime('2019-01-01T05:00'))

    expect(eventReceive).toHaveBeenCalledOnce()
    expect(calendar0.getEventById('a')).toBeNull()
    expect(calendar1.getEventById('a')!.startStr).toBe('2019-01-01T05:00:00Z')
  })

  it('moves an event to the same day in a calendar below it', async () => {
    const eventReceive = vi.fn()
    const calendar0 = initCalendar({
      ...options,
      initialView: 'dayGridMonth',
      height: 350,
      events: [{ id: 'a', start: '2019-01-09' }],
    })
    const calendar1 = initCalendar({
      ...options,
      initialView: 'dayGridMonth',
      height: 350,
      droppable: true,
      eventReceive,
    })
    await waitForSettle()

    const dayGrid1 = new DayGridModel(calendar1.el)
    const { point } = new DayGridModel(calendar0.el).pointForEventOnDate('a', '2019-01-09')
    await dragThenJump(point, () => dayGrid1.pointForDate('2019-01-09'))

    expect(eventReceive).toHaveBeenCalledOnce()
    expect(calendar0.getEventById('a')).toBeNull()
    expect(calendar1.getEventById('a')!.startStr).toBe('2019-01-09')
  })

  it('gives each calendar its own event object, and both can revert', async () => {
    const eventLeave = vi.fn()
    const eventReceive = vi.fn()
    const [el0, el1] = createSideBySideEls()
    const calendar0 = initCalendar({
      ...options,
      initialView: 'dayGridMonth',
      events: [{ id: 'a', start: '2019-01-01' }],
      eventLeave,
    }, el0)
    const calendar1 = initCalendar({
      ...options,
      initialView: 'dayGridMonth',
      droppable: true,
      eventReceive,
    }, el1)
    await waitForSettle()
    const event0 = calendar0.getEventById('a')!

    const dayGrid1 = new DayGridModel(calendar1.el)
    await new DayGridModel(calendar0.el).dragEvent('a', '2019-01-01', () => dayGrid1.pointForDate('2019-01-05'))

    const leaveInfo = eventLeave.mock.calls[0][0]
    const receiveInfo = eventReceive.mock.calls[0][0]
    expect(leaveInfo.event).toBe(event0)
    expect(event0.startStr).toBe('2019-01-01')
    expect(receiveInfo.event).not.toBe(event0)
    expect(calendar1.getEventById('a')).toBe(receiveInfo.event)

    receiveInfo.revert()
    leaveInfo.revert()
    expect(calendar1.getEvents()).toEqual([])
    expect(calendar0.getEventById('a')).toBe(event0)
    event0.setProp('title', 'changed')
    expect(calendar0.getEventById('a')!.title).toBe('changed')
  })

  it('gives back every occurrence\'s event object when eventLeave is reverted', async () => {
    const eventLeave = vi.fn()
    const [el0, el1] = createSideBySideEls()
    const calendar0 = initCalendar({
      ...options,
      initialView: 'dayGridMonth',
      events: [{ id: 'a', daysOfWeek: [2], startRecur: '2019-01-01', endRecur: '2019-01-10' }],
      eventDragStop: () => calendar0.getEvents()[1].moveDates({ days: 2 }),
      eventLeave,
    }, el0)
    const calendar1 = initCalendar({ ...options, initialView: 'dayGridMonth', droppable: true }, el1)
    await waitForSettle()
    const events = calendar0.getEvents()
    expect(events.map((event) => event.startStr)).toEqual(['2019-01-01', '2019-01-08'])

    const dayGrid1 = new DayGridModel(calendar1.el)
    await new DayGridModel(calendar0.el).dragEvent('a', '2019-01-01', () => dayGrid1.pointForDate('2019-01-05'))
    expect(calendar0.getEvents()).toEqual([])

    eventLeave.mock.calls[0][0].revert()
    expect(calendar0.getEvents()).toHaveLength(2)
    expect(calendar0.getEvents()[0]).toBe(events[0])
    expect(calendar0.getEvents()[1]).toBe(events[1])
    expect(events.map((event) => event.startStr)).toEqual(['2019-01-01', '2019-01-10'])
  })
})
