import { describe, expect, it, vi } from 'vitest'
import { AllowFunc, PluginInput } from 'fullcalendar'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getRectCenter, pointer, touchPointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { getEventEls, queryPart } from '@fullcalendar-tests/standard/src/lib/models/events'
import { getResizerEl } from '@fullcalendar-tests/standard/src/lib/models/resize'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { TimelineModel } from '../lib/models/timeline'
import { expectElSpansSlots } from '../lib/models/timeline-layout'
import {
  DST_TIMELINE_OPTIONS, FALL_BACK_0200_SLOT, FALL_BACK_FIRST_0130_SLOT, FALL_BACK_SECOND_0100_SLOT,
  FALL_BACK_SECOND_0130_SLOT, SPRING_FORWARD_DAY, SPRING_FORWARD_0300_SLOT, expectCloseTo,
} from '../lib/dst'

describe('event dragging in timeline', () => {
  const options = {
    initialView: 'resourceTimelineDay',
    initialDate: '2015-11-29',
    scrollTime: '00:00',
    editable: true,
    dragScroll: false,
    resources: [
      { id: 'a', title: 'Resource A' },
      { id: 'b', title: 'Resource B' },
      { id: 'c', title: 'Resource C' },
    ],
  }
  const event = { id: '1', start: '2015-11-29T02:00:00', end: '2015-11-29T03:00:00', resourceId: 'b' }

  function getResourceIds(calendar, eventId: string): string[] {
    return calendar.getEventById(eventId)!.getResources().map((resource) => resource.id).sort()
  }

  it('moves an event to another time and resource', async () => {
    const eventDrop = vi.fn()
    const calendar = initCalendar({ ...options, events: [event], eventDrop })
    await waitForSettle()

    await new TimelineModel(calendar.el).dragEvent(
      '1',
      { date: '2015-11-29T02:00', resourceId: 'b' },
      { date: '2015-11-29T05:00', resourceId: 'a' },
    )

    const info = eventDrop.mock.calls[0][0]
    expect(info.event.startStr).toBe('2015-11-29T05:00:00Z')
    expect(info.event.endStr).toBe('2015-11-29T06:00:00Z')
    expect(info.oldResource.id).toBe('b')
    expect(info.newResource.id).toBe('a')
    expect(getResourceIds(calendar, '1')).toEqual(['a'])
  })

  it('moves an event to another time within its resource', async () => {
    const eventDrop = vi.fn()
    const calendar = initCalendar({ ...options, events: [event], eventDrop })
    await waitForSettle()

    await new TimelineModel(calendar.el).dragEvent(
      '1',
      { date: '2015-11-29T02:00', resourceId: 'b' },
      { date: '2015-11-29T05:00', resourceId: 'b' },
    )

    const info = eventDrop.mock.calls[0][0]
    expect(info.event.startStr).toBe('2015-11-29T05:00:00Z')
    expect(info.oldResource).toBeNull()
    expect(info.newResource).toBeNull()
    expect(getResourceIds(calendar, '1')).toEqual(['b'])
  })

  it('gives eventAllow the dragged event with its dates', async () => {
    let draggedStartStr: string | undefined
    const eventAllow = vi.fn<AllowFunc>((_dropInfo, draggedEvent) => {
      draggedStartStr = draggedEvent!.startStr // changes after the drop
      return true
    })
    const calendar = initCalendar({ ...options, events: [event], eventAllow })
    await waitForSettle()

    await new TimelineModel(calendar.el).dragEvent(
      '1',
      { date: '2015-11-29T02:00', resourceId: 'b' },
      { date: '2015-11-29T05:00', resourceId: 'a' },
    )

    expect(eventAllow).toHaveBeenCalled()
    const [dropInfo] = eventAllow.mock.calls.at(-1)!
    expect(draggedStartStr).toBe('2015-11-29T02:00:00Z')
    expect(dropInfo.startStr).toBe('2015-11-29T05:00:00Z')
    expect(dropInfo.resource.id).toBe('a')
  })

  it('moves an event to a time that has to be scrolled into view', async () => {
    const calendar = initCalendar({ ...options, events: [event] })
    await waitForSettle()

    const timeline = new TimelineModel(calendar.el)
    const scrollerRight = calendar.el.getBoundingClientRect().right
    expect(timeline.getSlotLanes()[40].getBoundingClientRect().left).toBeGreaterThan(scrollerRight) // 20:00 is off-screen

    await timeline.dragEvent(
      '1',
      { date: '2015-11-29T02:00', resourceId: 'b' },
      { date: '2015-11-29T20:00', resourceId: 'b' },
    )

    expect(calendar.getEventById('1')!.startStr).toBe('2015-11-29T20:00:00Z')
  })

  it('moves by the dropped time and resource in RTL', async () => {
    const calendar = initCalendar({ ...options, direction: 'rtl', events: [event] })
    await waitForSettle()

    await new TimelineModel(calendar.el).dragEvent(
      '1',
      { date: '2015-11-29T02:00', resourceId: 'b' },
      { date: '2015-11-29T05:00', resourceId: 'a' },
    )

    expect(calendar.getEventById('1')!.startStr).toBe('2015-11-29T05:00:00Z')
    expect(getResourceIds(calendar, '1')).toEqual(['a'])
  })

  it('moves an event after a long touch press', async () => {
    const calendar = initCalendar({ ...options, longPressDelay: 50, events: [event] })
    await waitForSettle()

    const timeline = new TimelineModel(calendar.el)
    const { point } = timeline.pointForEventAt('1', { date: '2015-11-29T02:00', resourceId: 'b' })
    await touchPointer.press(point, 150, async () => {
      await touchPointer.move(timeline.pointForDateTime({ date: '2015-11-29T05:00', resourceId: 'a' }))
      await waitForSettle()
    })
    await waitForSettle()

    expect(calendar.getEventById('1')!.startStr).toBe('2015-11-29T05:00:00Z')
    expect(getResourceIds(calendar, '1')).toEqual(['a'])
  })

  // https://github.com/fullcalendar/fullcalendar/issues/3900
  it('moves an event past midnight when slotMaxTime extends past it', async () => {
    const calendar = initCalendar({
      ...options,
      slotDuration: '04:00',
      slotMaxTime: '36:00',
      events: [{ id: '1', start: '2015-11-29T20:00:00', end: '2015-11-29T24:00:00', resourceId: 'b' }],
    })
    await waitForSettle()

    await new TimelineModel(calendar.el).dragEvent(
      '1',
      { date: '2015-11-29T20:00', resourceId: 'b' },
      { date: '2015-11-30T04:00', resourceId: 'b' },
    )

    expect(calendar.getEventById('1')!.startStr).toBe('2015-11-30T04:00:00Z')
  })

  describe('an event with several resources', () => {
    const multiEvent = { id: '1', start: '2015-11-29T02:00:00', end: '2015-11-29T03:00:00', resourceIds: ['a', 'b'] }

    it.each([
      ['an unassigned resource, replacing the dragged occurrence\'s', 'c', ['b', 'c']],
      ['another of its resources, merging the occurrences', 'b', ['b']],
    ])('moves the dragged occurrence to %s', async (_desc, dropResourceId, expectedResourceIds) => {
      const calendar = initCalendar({ ...options, events: [multiEvent] })
      await waitForSettle()

      await new TimelineModel(calendar.el).dragEvent(
        '1',
        { date: '2015-11-29T02:00', resourceId: 'a' },
        { date: '2015-11-29T05:00', resourceId: dropResourceId },
      )

      expect(calendar.getEventById('1')!.startStr).toBe('2015-11-29T05:00:00Z')
      expect(getResourceIds(calendar, '1')).toEqual(expectedResourceIds)
    })

    it('restores all its resources with revert()', async () => {
      const eventDrop = vi.fn()
      const calendar = initCalendar({ ...options, events: [multiEvent], eventDrop })
      await waitForSettle()

      await new TimelineModel(calendar.el).dragEvent(
        '1',
        { date: '2015-11-29T02:00', resourceId: 'a' },
        { date: '2015-11-29T05:00', resourceId: 'c' },
      )
      expect(getResourceIds(calendar, '1')).toEqual(['b', 'c'])
      eventDrop.mock.calls[0][0].revert()

      expect(calendar.getEventById('1')!.startStr).toBe('2015-11-29T02:00:00Z')
      expect(getResourceIds(calendar, '1')).toEqual(['a', 'b'])
    })
  })

  it('moves events sharing a groupId by the same time, but only the dragged one to the new resource', async () => {
    const calendar = initCalendar({
      ...options,
      events: [
        { groupId: 'g', id: '1', start: '2015-11-29T02:00:00', end: '2015-11-29T03:00:00', resourceId: 'a' },
        { groupId: 'g', id: '2', start: '2015-11-29T02:00:00', end: '2015-11-29T03:00:00', resourceId: 'b' },
      ],
    })
    await waitForSettle()

    const timeline = new TimelineModel(calendar.el)
    const { point } = timeline.pointForEventAt('1', { date: '2015-11-29T02:00', resourceId: 'a' })
    await pointer.press(point, async () => {
      await pointer.move(timeline.pointForDateTime({ date: '2015-11-29T05:00', resourceId: 'c' }))
      await waitForSettle()
      expect(timeline.getMirrorEls()).toHaveLength(2)
    })
    await waitForSettle()

    expect(calendar.getEventById('1')!.startStr).toBe('2015-11-29T05:00:00Z')
    expect(getResourceIds(calendar, '1')).toEqual(['c'])
    expect(calendar.getEventById('2')!.startStr).toBe('2015-11-29T05:00:00Z')
    expect(getResourceIds(calendar, '2')).toEqual(['b'])
  })

  it('moves an event out of a more-link popover to another resource', async () => {
    const calendar = initCalendar({
      ...options,
      initialDate: '2021-05-07',
      eventMaxStack: 2,
      events: [
        { id: '1', start: '2021-05-07T00:00:00', end: '2021-05-07T03:00:00', resourceId: 'a' },
        { id: '2', start: '2021-05-07T00:00:00', end: '2021-05-07T03:00:00', resourceId: 'a' },
        { id: '3', start: '2021-05-07T00:00:00', end: '2021-05-07T03:00:00', resourceId: 'a' }, // in the popover
      ],
    })
    await waitForSettle()

    const timeline = new TimelineModel(calendar.el)
    await pointer.click(getRectCenter(queryPart(timeline.getResourceLane('a'), 'moreLink')!.getBoundingClientRect()))
    await waitForSettle()
    const popoverEventEl = getEventEls(queryPart(document, 'popover')!, '3')[0]
    await pointer.press(getRectCenter(popoverEventEl.getBoundingClientRect()), async () => {
      await pointer.move(timeline.pointForDateTime({ date: '2021-05-07T04:00', resourceId: 'c' }))
      await waitForSettle()
    })
    await waitForSettle()

    const event = calendar.getEventById('3')!
    expect([event.startStr, event.endStr]).toEqual(['2021-05-07T04:00:00Z', '2021-05-07T07:00:00Z'])
    expect(getResourceIds(calendar, '3')).toEqual(['c'])
  })

  /*
  A popover's hit is its whole day, not where an event's edge is, so a resize begun there would land
  off by the difference. It stays in the popover, where it can't change anything (see the planning
  ticket more-popover-events-resizable.md). The day grid's popover has no resize handles at all
  */
  it('doesn\'t resize an event out of a more-link popover', async () => {
    const eventResize = vi.fn()
    const calendar = initCalendar({
      ...options,
      initialDate: '2021-05-07',
      eventMaxStack: 2,
      eventResize,
      events: [
        { id: '1', start: '2021-05-07T00:00:00', end: '2021-05-07T03:00:00', resourceId: 'a' },
        { id: '2', start: '2021-05-07T00:00:00', end: '2021-05-07T03:00:00', resourceId: 'a' },
        { id: '3', start: '2021-05-07T00:00:00', end: '2021-05-07T03:00:00', resourceId: 'a' }, // in the popover
      ],
    })
    await waitForSettle()

    const timeline = new TimelineModel(calendar.el)
    await pointer.click(getRectCenter(queryPart(timeline.getResourceLane('a'), 'moreLink')!.getBoundingClientRect()))
    await waitForSettle()
    const popoverEventEl = getEventEls(queryPart(document, 'popover')!, '3')[0]
    await pointer.move(getRectCenter(popoverEventEl.getBoundingClientRect()), 1)
    await waitForSettle()
    await pointer.press(getRectCenter(getResizerEl(popoverEventEl, 'end')!.getBoundingClientRect()), async () => {
      await pointer.move(timeline.pointForDateTime({ date: '2021-05-07T06:00', resourceId: 'c' }))
      await waitForSettle()
    })
    await waitForSettle()

    expect(eventResize).not.toHaveBeenCalled()
    expect(calendar.getEventById('3')!.endStr).toBe('2021-05-07T03:00:00Z')
  })

  /*
  Drags move events by exact elapsed time (slots dragged x real slot duration), not wall-clock
  arithmetic, so a drop across a DST transition lands right under the pointer.
  */
  describe('across DST', () => {
    const dstEvent = { id: '1', start: '2024-11-03T00:00:00', end: '2024-11-03T00:30:00' }

    async function dragToSlot(calendarOptions: object, slotIndex: number, resourceId?: string) {
      const calendar = initCalendar({ ...DST_TIMELINE_OPTIONS, editable: true, dragScroll: false, ...calendarOptions })
      await waitForSettle()

      const timeline = new TimelineModel(calendar.el)
      const grabDate = (calendar.getEventById('1')!.startStr).slice(0, 16)
      await timeline.dragEvent('1', { date: grabDate, resourceId }, () => timeline.pointForSlot(slotIndex, resourceId))

      const event = calendar.getEventById('1')!
      const eventLeft = timeline.getEventEls('1')[0].getBoundingClientRect().left
      const slotLeft = timeline.getSlotLanes()[slotIndex].getBoundingClientRect().left
      return { calendar, event, eventLeft, slotLeft }
    }

    it('moves across the fall-back transition by elapsed time', async () => {
      const { event, eventLeft, slotLeft } = await dragToSlot({ events: [dstEvent] }, FALL_BACK_0200_SLOT)

      // 6 slots = 3 real hours: 04:00Z -> 07:00Z (02:00 EST)
      expect(event.start!.toISOString()).toBe('2024-11-03T07:00:00.000Z')
      expect(event.end!.toISOString()).toBe('2024-11-03T07:30:00.000Z')
      expectCloseTo(eventLeft, slotLeft)
    })

    it('drops onto the second copy of a repeated wall-clock time and stays there', async () => {
      const { calendar, event, eventLeft, slotLeft } = await dragToSlot({ events: [dstEvent] }, FALL_BACK_SECOND_0130_SLOT)

      expect(event.start!.toISOString()).toBe('2024-11-03T06:30:00.000Z') // the second 01:30 (EST)
      expect(event.end!.toISOString()).toBe('2024-11-03T07:00:00.000Z')
      expect([event.startStr, event.endStr]).toEqual(['2024-11-03T01:30:00-05:00', '2024-11-03T02:00:00-05:00'])
      expectCloseTo(eventLeft, slotLeft)

      // feeding the emitted strings back in, as an app saving and reloading its state would, renders the same
      const { startStr, endStr } = event
      event.remove()
      calendar.addEvent({ id: '2', start: startStr, end: endStr })
      await waitForSettle()

      const reAddedEls = getEventEls(calendar.el, '2')
      expect(getEventEls(calendar.el, '1')).toHaveLength(0)
      expect(reAddedEls).toHaveLength(1)
      expectElSpansSlots(calendar.el, reAddedEls[0], FALL_BACK_SECOND_0130_SLOT, FALL_BACK_0200_SLOT)
    })

    it('moves across the spring-forward gap by elapsed time', async () => {
      const { event, eventLeft, slotLeft } = await dragToSlot({
        initialDate: SPRING_FORWARD_DAY,
        events: [{ id: '1', start: '2024-03-10T00:00:00', end: '2024-03-10T00:30:00' }],
      }, SPRING_FORWARD_0300_SLOT)

      // 4 slots = 2 real hours: 05:00Z -> 07:00Z (03:00 EDT)
      expect(event.start!.toISOString()).toBe('2024-03-10T07:00:00.000Z')
      expectCloseTo(eventLeft, slotLeft)
    })

    // exercises resource timeline's separate hit-testing
    it('moves across the fall-back transition in a resource timeline', async () => {
      const { event } = await dragToSlot({
        initialView: 'resourceTimelineDay',
        resources: [{ id: 'a', title: 'Resource A' }],
        events: [{ ...dstEvent, resourceId: 'a' }],
      }, FALL_BACK_0200_SLOT, 'a')

      expect(event.start!.toISOString()).toBe('2024-11-03T07:00:00.000Z')
    })

    it('gives eventAllow the exact instant of a drop onto the second copy of a repeated time', async () => {
      const eventAllow = vi.fn<AllowFunc>(() => true)
      const { event } = await dragToSlot({ events: [dstEvent], eventAllow }, FALL_BACK_SECOND_0130_SLOT)

      expect(event.startStr).toBe('2024-11-03T01:30:00-05:00')
      expect(eventAllow.mock.calls.at(-1)![0].startStr).toBe('2024-11-03T01:30:00-05:00')
    })

    /*
    Both copies of the repeated hour read the same wall-clock times, but overlap is checked by
    exact instants. The rejected drop is made with the same event after the allowed one, so the
    event already has an exact instant from that drop.
    */
    it('with eventOverlap:false, allows a drop onto the free first copy of a repeated time but not onto the occupied second', async () => {
      const eventDrop = vi.fn()
      const { calendar, event } = await dragToSlot({
        eventOverlap: false,
        eventDrop,
        events: [
          dstEvent,
          { id: 'est', start: '2024-11-03T01:30:00-05:00', end: '2024-11-03T02:00:00-05:00' },
        ],
      }, FALL_BACK_FIRST_0130_SLOT)
      const timeline = new TimelineModel(calendar.el)

      expect(eventDrop).toHaveBeenCalledTimes(1)
      expect(event.start!.toISOString()).toBe('2024-11-03T05:30:00.000Z')
      expectElSpansSlots(calendar.el, timeline.getEventEls('1')[0], FALL_BACK_FIRST_0130_SLOT, FALL_BACK_SECOND_0100_SLOT)

      // grabbed by its element, since a wall-clock spot can't tell the two copies of 01:30 apart
      await pointer.press(getRectCenter(timeline.getEventEls('1')[0].getBoundingClientRect()), async () => {
        await pointer.move(timeline.pointForSlot(FALL_BACK_SECOND_0130_SLOT))
        await waitForSettle()
      })
      await waitForSettle()

      const movedEvent = calendar.getEventById('1')!
      expect(eventDrop).toHaveBeenCalledTimes(1)
      expect(movedEvent.start!.toISOString()).toBe('2024-11-03T05:30:00.000Z')
      expect(movedEvent.end!.toISOString()).toBe('2024-11-03T06:00:00.000Z')
      expectElSpansSlots(calendar.el, timeline.getEventEls('1')[0], FALL_BACK_FIRST_0130_SLOT, FALL_BACK_SECOND_0100_SLOT)
    })

    it('keeps the time of an event in the repeated hour that only moves to another resource', async () => {
      const eventDrop = vi.fn()
      const calendar = initCalendar({
        ...DST_TIMELINE_OPTIONS,
        initialView: 'resourceTimelineDay',
        resources: [{ id: 'a', title: 'Resource A' }, { id: 'b', title: 'Resource B' }],
        editable: true,
        dragScroll: false,
        eventDrop,
        events: [{ id: '1', resourceId: 'a', start: '2024-11-03T01:30:00-05:00', end: '2024-11-03T02:00:00-05:00' }],
      })
      await waitForSettle()

      const timeline = new TimelineModel(calendar.el)
      await pointer.press(getRectCenter(timeline.getEventEls('1')[0].getBoundingClientRect()), async () => {
        await pointer.move(timeline.pointForSlot(FALL_BACK_SECOND_0130_SLOT, 'b'))
        await waitForSettle()
      })
      await waitForSettle()

      const { event } = eventDrop.mock.calls[0][0]
      expect(getResourceIds(calendar, '1')).toEqual(['b'])
      expect([event.startStr, event.endStr]).toEqual(['2024-11-03T01:30:00-05:00', '2024-11-03T02:00:00-05:00'])
    })

    it('moves an event within a recurring constraint in the second copy of the repeated hour', async () => {
      // like an rrule in UTC: each start is a moment
      const exactRule = {
        name: 'exact-rule',
        recurringTypes: [{
          inputs: ['id'],
          parse: ({ id }) => (
            id === 'exact' ? { typeData: null, allDayGuess: false, duration: null, clock: 'UTC' } : null
          ),
          expand: () => [{ kind: 'zoned', ms: Date.UTC(2024, 10, 3, 6) }], // 01:00 again
        }],
      } as unknown as PluginInput
      const calendar = initCalendar({
        ...DST_TIMELINE_OPTIONS,
        plugins: [exactRule],
        initialView: 'resourceTimelineDay',
        resources: [{ id: 'a', title: 'Resource A' }, { id: 'b', title: 'Resource B' }],
        editable: true,
        dragScroll: false,
        eventConstraint: { id: 'exact' },
        events: [{ id: '1', resourceId: 'a', start: '2024-11-03T01:15:00-05:00', end: '2024-11-03T01:45:00-05:00' }],
      })
      await waitForSettle()

      const timeline = new TimelineModel(calendar.el)
      await pointer.press(getRectCenter(timeline.getEventEls('1')[0].getBoundingClientRect()), async () => {
        await pointer.move(timeline.pointForSlot(FALL_BACK_SECOND_0130_SLOT, 'b'))
        await waitForSettle()
      })
      await waitForSettle()
      expect(getResourceIds(calendar, '1')).toEqual(['b'])
    })

    it('drops an all-day event onto the second copy of a repeated time', async () => {
      const calendar = initCalendar({
        ...DST_TIMELINE_OPTIONS,
        editable: true,
        dragScroll: false,
        events: [{ id: '1', start: '2024-11-03' }],
      })
      await waitForSettle()

      const timeline = new TimelineModel(calendar.el)
      await timeline.dragEvent('1', { date: '2024-11-03T00:00' }, () => timeline.pointForSlot(FALL_BACK_SECOND_0130_SLOT))

      const event = calendar.getEventById('1')!
      expect([event.startStr, event.allDay]).toEqual(['2024-11-03T01:30:00-05:00', false])
    })

    it('moves an all-day event by a day that\'s shorter than others', async () => {
      const calendar = initCalendar({
        ...DST_TIMELINE_OPTIONS,
        initialView: 'timeline',
        duration: { days: 3 },
        initialDate: '2024-03-08',
        slotDuration: '01:00',
        editable: true,
        dragScroll: false,
        events: [{ id: '1', start: '2024-03-09', end: '2024-03-10' }],
      })
      await waitForSettle()

      const timeline = new TimelineModel(calendar.el)
      await timeline.dragEvent('1', { date: '2024-03-09T12:00' }, { date: '2024-03-10T12:00' }) // 23 hours
      const movedEvent = calendar.getEventById('1')!
      expect([movedEvent.startStr, movedEvent.endStr, movedEvent.allDay]).toEqual(['2024-03-10', '2024-03-11', true])
    })
  })
})
