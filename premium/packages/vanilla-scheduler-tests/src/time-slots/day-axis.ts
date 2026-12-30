import hebrew from 'fullcalendar/calendar-systems/hebrew'
import { describe, expect, it, vi } from 'vitest'
import { pointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { TimelineModel } from '../lib/models/timeline'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getEventEls, queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { expectElAtX, getSlotDates, getSlotEdgeX, getSlotHeaderDates } from '../lib/models/timeline-layout'

const options = {
  initialView: 'timeline', firstDay: 1,
  initialDate: '2026-01-05', duration: { days: 14 }, weekends: false,
}

describe('whole-day timeline slots', () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    it('pairs Friday with Monday independently of snapDuration in ' + direction, async () => {
      const calendar = initCalendar({
        ...options, slotDuration: { days: 2 }, direction,
        events: [
          { id: 'friday', start: '2026-01-09' },
          { id: 'monday', start: '2026-01-12' },
          { id: 'saturday', start: '2026-01-10' },
        ],
      })
      const dates = ['05', '07', '09', '13', '15'].map((day) => '2026-01-' + day)
      for (const snap of [undefined, { days: 1 }, { hours: 12 }]) {
        calendar.setOption('snapDuration', snap)
        await waitForSettle()
        expect(getSlotDates(calendar.el)).toEqual(dates)
        expect(getSlotHeaderDates(calendar.el)).toEqual(dates)
        const x = getSlotEdgeX(calendar.el, 2)
        const y = getSlotEdgeX(calendar.el, 3)
        const rtl = direction === 'rtl'
        expectElAtX(getEventEls(calendar.el, 'friday')[0], rtl, x, (x + y) / 2, 3)
        expectElAtX(getEventEls(calendar.el, 'monday')[0], rtl, (x + y) / 2, y, 3)
        expect(getEventEls(calendar.el, 'saturday')).toHaveLength(0)
      }
    })
  }

  it.each(['ltr', 'rtl'] as const)('changes display precision without modifying the event in %s', async (direction) => {
    const calendar = initCalendar({
      ...options, direction, slotDuration: { weeks: 1 }, eventMinWidth: 0,
      events: [{ id: 'wed', start: '2026-01-07T12:00', end: '2026-01-07T18:00' }],
    })
    for (const [precision, left, right] of [
      ['auto', 0, 5], ['day', 2, 3], ['time', 2.5, 2.75], ['slot', 0, 5],
    ] as const) {
      calendar.setOption('slotPrecision', precision)
      await waitForSettle()
      const x = getSlotEdgeX(calendar.el, 0)
      const day = (getSlotEdgeX(calendar.el, 1) - x) / 5
      expectElAtX(getEventEls(calendar.el)[0], direction === 'rtl', x + left * day, x + right * day, 3)
      expect(calendar.getEventById('wed')!.start!.getUTCHours()).toBe(12)
    }
  })

  it('fills only the touched slot and stacks overlapping display ranges', async () => {
    const calendar = initCalendar({
      ...options, slotPrecision: 'slot', slotDuration: { days: 2 },
      events: [
        { id: 'first', start: '2026-01-09' },
        { id: 'second', start: '2026-01-12', end: '2026-01-13' },
      ],
    })
    await waitForSettle()
    const els = getEventEls(calendar.el)
    for (const el of els) {
      expectElAtX(el, false, getSlotEdgeX(calendar.el, 2), getSlotEdgeX(calendar.el, 3), 3)
    }
    expect(els[0].getBoundingClientRect().top).not.toBe(els[1].getBoundingClientRect().top)
  })

  it('retains calendar spans for seven days without rounding Wednesday to a week', async () => {
    const calendar = initCalendar({
      ...options, slotDuration: { days: 7 }, events: [{ start: '2026-01-07' }],
    })
    await waitForSettle()
    expect(getSlotDates(calendar.el)).toEqual(['2026-01-05', '2026-01-12'])
    const start = getSlotEdgeX(calendar.el, 0)
    const day = (getSlotEdgeX(calendar.el, 1) - start) / 5
    expectElAtX(getEventEls(calendar.el)[0], false, start + 2 * day, start + 3 * day, 3)
  })
})

for (const direction of ['ltr', 'rtl'] as const) {
  it('picks visible days and rejects last-column padding in ' + direction, async () => {
    const dateClick = vi.fn()
    const calendar = initCalendar({
      ...options, direction, dateClick, duration: { days: 9 },
      slotDuration: { days: 2 }, snapDuration: { days: 1 },
    })
    await waitForSettle()
    const timeline = new TimelineModel(calendar.el)
    for (const index of [2, 3]) {
      const { y } = timeline.pointForSlot(index)
      const start = getSlotEdgeX(calendar.el, index)
      const width = getSlotEdgeX(calendar.el, index + 1) - start
      for (const fraction of [0.25, 0.75]) {
        await pointer.click({ x: start + width * fraction, y })
        await waitForSettle()
      }
    }
    expect(dateClick.mock.calls.map(([info]) => info.dateStr)).toEqual(['2026-01-09', '2026-01-12', '2026-01-13'])
  })

  it('accepts only in-view dates of a last week in ' + direction, async () => {
    const select = vi.fn()
    const calendar = initCalendar({
      initialView: 'timeline', initialDate: '2026-03-01', firstDay: 0, direction,
      duration: { months: 1 }, slotDuration: { weeks: 1 }, selectable: true, select,
    })
    await waitForSettle()
    const { y } = new TimelineModel(calendar.el).pointForSlot(4)
    const start = getSlotEdgeX(calendar.el, 4)
    const width = getSlotEdgeX(calendar.el, 5) - start
    for (const fraction of [0.2, 0.8]) {
      await pointer.click({ x: start + width * fraction, y })
      await waitForSettle()
    }
    expect(select).toHaveBeenCalledOnce()
    expect(select.mock.calls[0][0]).toMatchObject({ startStr: '2026-03-29', endStr: '2026-04-01' })
  })
}

it('preserves business days and inverts the expanded event on a daily Timeline', async () => {
  const calendar = initCalendar({
    ...options, duration: { days: 7 }, weekends: true, slotDuration: { days: 1 },
    slotPrecision: 'slot', businessHours: true,
    events: [{ display: 'inverse-background', start: '2026-01-05T09:00', end: '2026-01-05T17:00' }],
  })
  await waitForSettle()
  const nonBusiness = queryParts(calendar.el, 'nonBusinessHours')
  expect(nonBusiness).toHaveLength(1)
  expect(Math.abs(nonBusiness[0].getBoundingClientRect().left - getSlotEdgeX(calendar.el, 5))).toBeLessThan(3)
  const bg = queryParts(calendar.el, 'backgroundEvent')
  expect(bg).toHaveLength(1)
  expect(Math.abs(bg[0].getBoundingClientRect().left - getSlotEdgeX(calendar.el, 1))).toBeLessThan(3)
})

describe('hours owned by the edge days', () => {
  it.each([
    [{ days: 1 }, 'auto'], [{ weeks: 1 }, 'auto'], [{ months: 1 }, 'auto'],
    [{ weeks: 1 }, 'day'], [{ weeks: 1 }, 'slot'], [{ weeks: 1 }, 'time'],
  ] as const)('checks actual hours before rounding %j with %s precision', async (slotDuration, slotPrecision) => {
    const calendar = initCalendar({
      initialView: 'timeline', initialDate: '2026-04-01', firstDay: 3, duration: { months: 1 },
      slotMinTime: '-02:00', slotMaxTime: '26:00', slotDuration, slotPrecision,
      events: [
        { id: 'early', start: '2026-03-31T23:00', end: '2026-03-31T23:30' },
        { id: 'late', start: '2026-05-01T01:00', end: '2026-05-01T01:30' },
        { start: '2026-03-31T12:00' }, { start: '2026-05-01T12:00' },
        { start: '2026-03-31' }, { start: '2026-05-01' },
      ],
    })
    await waitForSettle()
    expect(getEventEls(calendar.el, 'early')).toHaveLength(1)
    expect(getEventEls(calendar.el, 'late')).toHaveLength(1)
    expect(getEventEls(calendar.el)).toHaveLength(2)
  })

  it('allows Monday evening through 02:00 while rejecting Sunday night, even after midnight', async () => {
    const select = vi.fn()
    const disabled = new Map<string, boolean>()
    const calendar = initCalendar({
      initialView: 'timeline', initialDate: '2026-01-05', firstDay: 0, duration: { weeks: 1 },
      validRange: { start: '2026-01-05', end: '2026-01-06' },
      slotMinTime: '08:00', slotMaxTime: '26:00', slotDuration: '01:00',
      selectable: true, select,
      slotLaneClass(info) {
        disabled.set(info.date.toISOString(), info.isDisabled)
        return ''
      },
    })
    await waitForSettle()
    const timeline = new TimelineModel(calendar.el)
    for (const date of ['2026-01-05T01:00', '2026-01-06T01:00']) {
      expect(disabled.get(date + ':00.000Z')).toBe(date === '2026-01-05T01:00')
      await pointer.click(timeline.pointForDateTime(date))
      await waitForSettle()
    }
    expect(select).toHaveBeenCalledOnce()
    expect(select.mock.calls[0][0]).toMatchObject({ startStr: '2026-01-06T01:00:00Z', endStr: '2026-01-06T02:00:00Z' })
  })
})

it.each(['auto', 'day', 'slot', 'time'] as const)('clips crossing events at the actual overnight limits with %s precision', async (slotPrecision) => {
  const eventDidMount = vi.fn()
  const calendar = initCalendar({
    initialView: 'timeline', initialDate: '2026-04-01', duration: { months: 1 },
    slotMinTime: '-02:00', slotMaxTime: '26:00', slotDuration: { weeks: 1 }, slotPrecision,
    nextDayThreshold: '09:00', eventDidMount,
    events: [
      { id: 'early', start: '2026-03-31T18:00', end: '2026-03-31T23:00' },
      { id: 'late', start: '2026-05-01T01:00', end: '2026-05-01T09:00' },
    ],
  })
  await waitForSettle()
  expect(getEventEls(calendar.el)).toHaveLength(2)
  const info = eventDidMount.mock.calls.map(([arg]) => arg)
  expect(info.find((arg) => arg.event.id === 'early')).toMatchObject({ isStart: false, isEnd: true })
  expect(info.find((arg) => arg.event.id === 'late')).toMatchObject({ isStart: true, isEnd: false })
})

it('uses the same scale for the line and events while keeping actual times for event hooks', async () => {
  const eventDidMount = vi.fn()
  const calendar = initCalendar({
    initialView: 'timeline', initialDate: '2026-04-01', duration: { days: 2 },
    slotDuration: { days: 1 }, slotMinTime: '-02:00', slotPrecision: 'time',
    nowIndicator: true, now: '2026-04-01T10:30', eventMinWidth: 0, eventDidMount,
    events: [
      { id: 'past', start: '2026-04-01T09:00', end: '2026-04-01T10:00' },
      { id: 'now', start: '2026-04-01T10:30', end: '2026-04-01T11:30' },
    ],
  })
  await waitForSettle()
  expect(eventDidMount.mock.calls.find(([arg]) => arg.event.id === 'past')![0].isPast).toBe(true)
  const line = queryParts(calendar.el, 'nowIndicatorLine')[0].getBoundingClientRect()
  const bar = getEventEls(calendar.el, 'now')[0].getBoundingClientRect()
  expect(Math.abs(line.left - bar.left)).toBeLessThan(3)
})

it('reports the current overnight slot and header as today, outside the nominal day', async () => {
  const slotLaneClass = vi.fn(() => '')
  const slotHeaderClass = vi.fn(() => '')
  initCalendar({
    initialView: 'timelineDay', initialDate: '2026-01-05', now: '2026-01-06T01:15',
    slotDuration: '01:00', slotHeaderInterval: '01:00', slotMaxTime: '26:00', slotLaneClass, slotHeaderClass,
  })
  await waitForSettle()
  for (const hook of [slotLaneClass, slotHeaderClass]) {
    const infos = hook.mock.calls.map((args: any[]) => args[0])
    expect(infos.find((info) => info.date.toISOString() === '2026-01-06T01:00:00.000Z'))
      .toMatchObject({ isDisabled: false, isToday: true, isOther: true })
  }
})

it('keeps the partial last group shaded when an inverse event touches only the first', async () => {
  const calendar = initCalendar({
    ...options, duration: { days: 7 }, weekends: true, slotDuration: { days: 3 }, slotPrecision: 'slot',
    events: [{ display: 'inverse-background', start: '2026-01-05' }],
  })
  await waitForSettle()
  const [fill] = queryParts(calendar.el, 'backgroundEvent')
  const third = getSlotEdgeX(calendar.el, 2)
  expectElAtX(fill, false, getSlotEdgeX(calendar.el, 1), third + (getSlotEdgeX(calendar.el, 3) - third) / 3, 3)
})

it('keeps the threshold end when only the start of the view is extended', async () => {
  const eventDidMount = vi.fn()
  initCalendar({
    initialView: 'timeline', initialDate: '2026-04-01', duration: { months: 1 },
    slotMinTime: '-02:00', nextDayThreshold: '09:00', slotDuration: { days: 1 }, eventDidMount,
    events: [{ start: '2026-04-30T20:00', end: '2026-05-01T05:00' }],
  })
  await waitForSettle()
  expect(eventDidMount.mock.calls[0][0].isEnd).toBe(true)
})

it.each([true, false])('inverts mixed overnight groups in one scale, all-day first %s', async (allDayFirst) => {
  const group = { display: 'inverse-background', groupId: 'g' }
  const events = [
    { ...group, start: '2026-01-05' },
    { ...group, start: '2026-01-06T13:00', end: '2026-01-07T02:00' },
  ]
  const calendar = initCalendar({
    ...options, duration: { days: 2 }, slotDuration: { days: 1 }, slotPrecision: 'time',
    slotMinTime: '-02:00', slotMaxTime: '26:00', events: allDayFirst ? events : events.reverse(),
  })
  await waitForSettle()
  const fills = queryParts(calendar.el, 'backgroundEvent')
  expect(fills).toHaveLength(1)
  const start = getSlotEdgeX(calendar.el, 1)
  expectElAtX(fills[0], false, start, (start + getSlotEdgeX(calendar.el, 2)) / 2, 3)
})

it('allocates Adar II one thirteenth of a Hebrew leap-year slot', async () => {
  const calendar = initCalendar({
    initialView: 'resourceTimeline', initialDate: '2024-03-25', calendarSystem: hebrew,
    duration: { years: 1 }, slotDuration: { years: 1 }, slotPrecision: 'day',
    resources: [{ id: 'a' }],
    events: [{ resourceId: 'a', start: '2024-03-11', end: '2024-04-09' }],
  })
  await waitForSettle()
  expect(queryParts(calendar.el, 'slotHeader')[0].textContent).toContain('5784')
  const left = getSlotEdgeX(calendar.el, 0)
  const month = (getSlotEdgeX(calendar.el, 1) - left) / 13
  expectElAtX(getEventEls(calendar.el)[0], false, left + 6 * month, left + 7 * month, 3)
})
