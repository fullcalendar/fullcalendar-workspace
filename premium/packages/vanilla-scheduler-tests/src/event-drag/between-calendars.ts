import { describe, expect, it, vi } from 'vitest'
import { createCalendarElement, initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { DayGridModel } from '@fullcalendar-tests/standard/src/lib/models/day-grid'
import { TimelineModel } from '../lib/models/timeline'
import { DST_TIMELINE_OPTIONS, FALL_BACK_DAY, FALL_BACK_SECOND_0130_SLOT } from '../lib/dst'

describe('dragging events between resource timelines', () => {
  it('moves an event onto a resource of the other calendar', async () => {
    const els = [createCalendarElement(), createCalendarElement()]
    for (const el of els) {
      el.style.width = '50%'
      el.style.cssFloat = 'left'
    }

    const options = {
      initialView: 'resourceTimelineDay',
      initialDate: '2019-01-01',
      scrollTime: '00:00',
      editable: true,
      dragScroll: false,
    }
    const eventReceive = vi.fn()
    const calendar0 = initCalendar({
      ...options,
      resources: [{ id: 'a' }],
      events: [{ id: '1', resourceId: 'a', start: '2019-01-01T00:00:00', end: '2019-01-01T01:00:00' }],
    }, els[0])
    const calendar1 = initCalendar({ ...options, droppable: true, resources: [{ id: 'b' }], eventReceive }, els[1])
    await waitForSettle()

    const timeline1 = new TimelineModel(calendar1.el)
    await new TimelineModel(calendar0.el).dragEvent(
      '1',
      { date: '2019-01-01T00:00', resourceId: 'a' },
      () => timeline1.pointForDateTime({ date: '2019-01-01T02:00', resourceId: 'b' }),
    )

    expect(eventReceive).toHaveBeenCalledOnce()
    const event = calendar1.getEventById('1')!
    expect(event.startStr).toBe('2019-01-01T02:00:00Z')
    expect(event.getResources().map((resource) => resource.id)).toEqual(['b'])
    expect(calendar0.getEventById('1')).toBeNull()
  })

  it('drops an all-day event from another calendar onto the second copy of a time repeated by daylight saving', async () => {
    const els = [createCalendarElement(), createCalendarElement()]
    const options = { ...DST_TIMELINE_OPTIONS, editable: true, droppable: true, dragScroll: false }
    const calendar0 = initCalendar({
      ...options,
      initialView: 'dayGridDay',
      height: 150,
      events: [{ id: '1', start: FALL_BACK_DAY }],
    }, els[0])
    const calendar1 = initCalendar({ ...options, height: 200 }, els[1])
    await waitForSettle()

    const timeline = new TimelineModel(calendar1.el)
    await new DayGridModel(calendar0.el).dragEvent(
      '1',
      FALL_BACK_DAY,
      () => timeline.pointForSlot(FALL_BACK_SECOND_0130_SLOT),
    )

    const event = calendar1.getEventById('1')!
    expect([event.startStr, event.allDay]).toEqual(['2024-11-03T01:30:00-05:00', false])
  })

  it('drops an event in the second copy of a repeated hour at the pointer\'s time', async () => {
    const els = [createCalendarElement(), createCalendarElement()]
    const options = { ...DST_TIMELINE_OPTIONS, editable: true, droppable: true, dragScroll: false }
    const calendar0 = initCalendar({
      ...options,
      initialView: 'dayGridDay',
      height: 150,
      events: [{ id: '1', start: '2024-11-03T01:30:00-05:00' }],
    }, els[0])
    const calendar1 = initCalendar({ ...options, timeZone: 'UTC', height: 200 }, els[1])
    await waitForSettle()

    const timeline = new TimelineModel(calendar1.el)
    await new DayGridModel(calendar0.el).dragEvent(
      '1',
      FALL_BACK_DAY,
      () => timeline.pointForDateTime({ date: '2024-11-03T10:00' }),
    )

    expect(calendar1.getEventById('1')!.startStr).toBe('2024-11-03T10:00:00Z')
  })
})
