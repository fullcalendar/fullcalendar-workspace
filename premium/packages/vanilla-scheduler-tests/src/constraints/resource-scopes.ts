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

it.each([
  ['a', 'b', 1], ['a', 'a', 0], ['a', '', 0], ['', 'a', 0], ['', '', 0],
  ['x', 'y', 1], ['x', '', 0], ['', 'x', 0], ['constructor', 'constructor', 0],
] as const)('checks a move from "%s" over "%s"', async (moving, other, count) => {
  const drops = await tryDrag({ resourceId: moving }, [{ start: to, resourceId: other }], { eventOverlap: false })
  expect(drops).toBe(count)
})

it('asks once for each unassigned overlap candidate in event order', async () => {
  const seen: string[] = []
  await tryDrag({}, [
    { start: to, id: 'multi', resourceIds: ['a', 'b'] },
    { start: to, id: 'unassigned' },
    { start: to, id: 'missing', resourceId: 'x' },
  ], {
    eventOverlap(still, moving) {
      // The pointer passes through an overlapping 10:30 proposal on the way to 11:00.
      if (moving!.start!.getUTCHours() === 11) {
        seen.push(still.id)
      }
      return true
    },
  })
  expect(seen).toEqual(['multi', 'unassigned', 'missing'])
})

it('checks assigned events during an unassigned selection', async () => {
  const select = vi.fn()
  const calendar = initCalendar({
    ...options, selectable: true, select, selectOverlap: false,
    events: [{ start: '2026-01-05T10:00', resourceId: 'a' }],
  })
  await waitForSettle()
  await new TimeGridModel(calendar.el).selectRange(from, to)
  expect(select).not.toHaveBeenCalled()
})

it('does not collide with itself when eventDragStart reassigns the event', async () => {
  const eventDrop = vi.fn()
  const calendar = initCalendar({
    ...options, initialView: 'resourceTimeGridDay', eventOverlap: false, eventDrop,
    events: [{ id: 'move', start: from, resourceId: 'a' }],
    eventDragStart({ event }) { event.setResources(['b']) },
  })
  await waitForSettle()
  await new TimeGridModel(calendar.el).dragEvent('move',
    { date: from, resourceId: 'a' }, { date: from, resourceId: 'b' })
  expect(eventDrop).toHaveBeenCalledOnce()
  expect(calendar.getEventById('move')!.getResources().map((room) => room.id)).toEqual(['b'])
})

for (const assignedMoves of [true, false]) {
  it.each([
    [['a'], undefined, undefined, 0],
    [['a'], true, undefined, 0],
    [['b', 'a'], undefined, undefined, 0],
    [['a'], true, true, 1],
  ] as const)('applies room overlap to %j with overrides %s and %s, assigned moves ' + assignedMoves, async (ids, assignedOverride, otherOverride, count) => {
    const assigned = { resourceIds: [...ids], overlap: assignedOverride }
    const other = { overlap: otherOverride }
    const drops = await tryDrag(assignedMoves ? assigned : other, [{ start: to, ...(assignedMoves ? other : assigned) }], {
      resources: [{ id: 'a', eventOverlap: false }, { id: 'b' }],
    })
    expect(drops).toBe(count)
  })
}
