import { expect, it, vi } from 'vitest'
import { initCalendar } from '../lib/calendar'

it.each([null, undefined])('ignores %j in known fields while retaining custom data', (missing) => {
  const calendar = initCalendar({ initialDate: '2026-01-05' })
  const event = calendar.addEvent({
    start: '2026-01-05', custom: missing, ...Object.fromEntries([
      'id', 'groupId', 'title', 'url', 'editable', 'color', 'contrastColor', 'allDay', 'display', 'class',
    ].map((key) => [key, missing])),
  })!
  expect(event).toMatchObject({
    id: '', groupId: '', title: '', url: '', color: '', contrastColor: '', display: 'auto', className: '',
    allDay: true, startEditable: undefined, durationEditable: undefined,
  })
  expect(event.extendedProps).toStrictEqual({ custom: missing })
  for (const name of ['id', 'title', 'url', 'groupId', 'color', 'className', 'contrastColor']) {
    event.setProp(name, 'a')
    event.setProp(name, missing)
    expect(event[name]).toBe('')
  }
  calendar.addEventSource({ url: missing, events: [{ id: 'new', start: '2026-01-05' }] } as any)
  expect(calendar.getEventById('new')).toBeTruthy()
})

it('reads a known getter just once while parsing an added event', () => {
  const title = vi.fn().mockReturnValueOnce('first').mockReturnValue('second')
  const event = initCalendar().addEvent({ start: '2026-01-05', get title() { return title() } })!
  expect(title).toHaveBeenCalledOnce()
  expect(event.title).toBe('first')
})
