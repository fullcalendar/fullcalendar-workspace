import { computeDateSlotCoverage } from '../../../preact-scheduler/src/timeline/slot-coverage'
import { expect, it } from 'vitest'
import { DateEnv, type DateProfileGenerator, type PlainMs, createDuration, addDays } from '@fullcalendar/preact/protected-api'
import type { TimelineDateProfile } from '../../../preact-scheduler/src/timeline/timeline-date-profile'
import { computeTimelineHitData } from '../../../preact-scheduler/src/timeline/timeline-positioning'

it.each([false, true])('keeps the day just inside a fractional slot boundary, RTL %s', (rtl) => {
  const start = Date.UTC(2024, 6, 24) as PlainMs
  const width = 33.3
  const duration = createDuration({ days: 1.5 })
  const slots = Array.from({ length: 34 }, (_, i) => ({
    date: addDays(start, i), endDate: addDays(start, i + 1), activeDate: addDays(start, i),
  }))
  const axis = {
    slots, slotDuration: duration, snapDuration: duration, snapsPerSlot: 1,
    dayBounds: { start, end: addDays(start, slots.length) },
  } as unknown as TimelineDateProfile
  const canvas = width * slots.length
  const edge = width * 19
  const hit = computeTimelineHitData(
    rtl ? canvas - edge : edge, canvas, width, rtl, axis,
    DateEnv.prototype, { isHiddenDay: () => false } as unknown as DateProfileGenerator,
  )
  expect(hit!.dateSpan.range.start).toBe(Date.UTC(2024, 7, 12))
})

it('keeps adjacent day edges bit-identical at a minimum event width', () => {
  const start = Date.UTC(2026, 0, 5) as PlainMs
  const axis = {
    slots: [0, 3].map((i) => ({
      date: addDays(start, i), endDate: addDays(start, i + 3),
      days: [0, 1, 2].map((d) => addDays(start, i + d)),
    })),
    slotDuration: createDuration({ days: 3 }), usesVisibleDayGroups: true, snapDiffToIndex: [],
  } as unknown as TimelineDateProfile
  const x = (day: number) => computeDateSlotCoverage(addDays(start, day), axis, DateEnv.prototype) * 60
  expect(x(4) + 20).toBe(x(5))
})
