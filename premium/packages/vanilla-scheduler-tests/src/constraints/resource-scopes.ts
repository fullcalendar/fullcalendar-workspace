import { expect, it, vi } from 'vitest'
import { CalendarOptions, EventInput } from 'fullcalendar'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { TimeGridModel } from '@fullcalendar-tests/standard/src/lib/models/time-grid'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

const options = {
  initialView: 'timeGridWeek', initialDate: '2026-01-05', editable: true, scrollTime: '07:00',
  resources: [{ id: 'a' }, { id: 'b' }],
}
const from = '2026-01-05T09:00'
const to = '2026-01-05T11:00'

async function tryDrag(moving: EventInput, others: EventInput[], extra: CalendarOptions) {
  const eventDragStart = vi.fn()
  const eventDrop = vi.fn()
  const calendar = initCalendar({
    ...options, eventDragStart, eventDrop,
    events: [{ id: 'move', start: from, ...moving }, ...others],
    ...extra,
  })
  await waitForSettle()
  await new TimeGridModel(calendar.el).dragEvent('move', from, to)
  expect(eventDragStart).toHaveBeenCalledOnce()
  return eventDrop.mock.calls.length
}

it.each([
  ['allow', { eventAllow: () => false }],
  ['constraint', { eventConstraint: { start: from, end: '2026-01-05T10:00' } }],
  ['overlap', { eventOverlap: false }],
] as const)('applies %s to an unloaded room', async (_name, extra) => {
  expect(await tryDrag({ resourceId: 'x' }, [{ start: to, resourceId: 'x' }], extra)).toBe(0)
})

it('visits loaded resources before distinct missing IDs, without supplying a null resource', async () => {
  const seen: string[] = []
  const drops = await tryDrag({ resourceIds: ['x', 'a', 'y', 'x'] }, [], {
    eventAllow(info) {
      if (info.start.getUTCHours() === 11) {
        seen.push('resource' in info ? info.resource!.id : 'missing')
      }
      return true
    },
  })
  expect(drops).toBe(1)
  expect(seen).toEqual(['a', 'missing', 'missing'])
})

it('excludes a grouped unassigned booking when checking the move', async () => {
  expect(await tryDrag({ groupId: 'g', resourceId: 'a' }, [{ groupId: 'g', start: to }], { eventOverlap: false })).toBe(1)
})

