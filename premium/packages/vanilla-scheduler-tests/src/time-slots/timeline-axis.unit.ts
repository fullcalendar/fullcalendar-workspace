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
