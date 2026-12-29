import { expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getEventEls } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { getTimelineResourceTitles } from '../lib/models/resource-columns'
import { TimelineModel } from '../lib/models/timeline'

const base = { initialDate: '2026-01-05', initialView: 'resourceTimelineDay' }

it('does not find inherited resources before or after a store change', () => {
  const calendar = initCalendar({
    ...base, events: [{ start: '2026-01-05', resourceId: 'constructor' }],
  })
  const event = calendar.getEvents()[0]
  expect(calendar.getResourceById('constructor')).toBeNull()
  expect(event.getResources()).toEqual([])
  const resource = calendar.addResource({ id: 'constructor', title: 'Workshop' })
  expect(event.getResources()).toEqual([resource])
  resource.remove()
  expect(event.getResources()).toEqual([])
})

it.each(['constructor', '__proto__', 'toString', 'valueOf'])('keeps %s collapsed by default', async (id) => {
  const calendar = initCalendar({
    ...base, resourcesInitiallyExpanded: false,
    resources: [{ id, title: 'Workshop', children: [{ id: 'child', title: 'Bench' }] }],
  })
  await waitForSettle()
  expect(getTimelineResourceTitles(calendar.el)).toEqual(['Workshop'])
  expect(calendar.getResources().map((room) => room.id)).toEqual([id, 'child'])
})

it('keeps __proto__ through updates and filtered event rendering', async () => {
  const id = '__proto__'
  const calendar = initCalendar({
    ...base, filterResourcesWithEvents: true, resources: [{ id, title: 'A' }, { id: 'constructor', title: 'B' }],
    events: [{ id: 'e', resourceId: id, start: '2026-01-05T10:00' }],
  })
  const resource = calendar.getResourceById(id)!
  resource.setProp('title', 'Room')
  resource.setExtendedProp('key', 2)
  await waitForSettle()
  expect(getTimelineResourceTitles(calendar.el)).toEqual(['Room'])
  expect(new TimelineModel(calendar.el).getEventEls('e', id)).toHaveLength(1)
  expect(calendar.getResources()).toHaveLength(2)
  expect(resource.extendedProps.key).toBe(2)
})

it('updates the event style of a __proto__ room outside a resource view', async () => {
  const id = '__proto__'
  const calendar = initCalendar({
    ...base, initialView: 'timeGridDay', resources: [{ id, eventClass: 'before' }],
    events: [{ id: 'one', start: '2026-01-05T11:00', resourceId: id }],
  })
  await waitForSettle()
  expect(getEventEls(calendar.el, 'one')[0].classList.contains('before')).toBe(true)
  calendar.setOption('resources', [{ id, eventClass: 'after' }])
  await waitForSettle()
  expect(getEventEls(calendar.el, 'one')[0].classList.contains('after')).toBe(true)
})
