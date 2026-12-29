import { expect, it } from 'vitest'
import { initCalendar } from '../lib/calendar'
import { DayGridModel } from '../lib/models/day-grid'
import { waitForSettle } from '../lib/settle'

it('keeps a local drop local when the app changes the color during a drag', async () => {
  const calls: string[] = []
  const calendar = initCalendar({
    initialView: 'dayGridWeek', initialDate: '2026-01-05', editable: true,
    events: [{ id: 'a', start: '2026-01-05' }],
    eventDragStart() {
      calls.push('start')
      calendar.setOption('eventColor', 'green')
    },
    eventDragStop() { calls.push('stop') },
    eventDrop() { calls.push('drop') },
    eventChange() { calls.push('change') },
    eventLeave() { calls.push('leave') },
    eventReceive() { calls.push('receive') },
    eventAdd() { calls.push('add') },
    eventRemove() { calls.push('remove') },
  })
  await waitForSettle()
  await new DayGridModel(calendar.el).dragEvent('a', '2026-01-05', '2026-01-06')
  expect(calls).toEqual(['start', 'stop', 'drop', 'change'])
  expect(calendar.getEvents().map((event) => event.startStr)).toEqual(['2026-01-06'])
})
