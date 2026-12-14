import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { ResourceApi } from 'fullcalendar-scheduler'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getLeafTexts } from '@fullcalendar-tests/standard/src/lib/intl'
import { queryPart, queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { getRectCenter, pointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

/*
Each resource has one ResourceApi object, which is always up to date. The same for events is in
vanilla-tests/src/event-api/live-objects.ts
*/
describe('one live object per resource', () => {
  const options: CalendarOptions = {
    initialView: 'resourceTimelineDay',
    initialDate: '2026-06-10',
    now: '2026-06-10T00:00:00',
    scrollTime: 0,
    resources: [
      { id: 'a', title: 'first' },
      { id: 'b', title: 'parent', children: [{ id: 'b1', title: 'child' }] },
    ],
    events: [
      { id: '1', resourceId: 'a', title: 'event', start: '2026-06-10T01:00:00' },
      { id: 'bg', resourceId: 'a', display: 'background', start: '2026-06-10T01:00:00' },
    ],
  }

  function init(moreOptions: CalendarOptions = {}): Calendar {
    return initCalendar({ ...options, ...moreOptions })
  }

  it('is the same object in every method', () => {
    const calendar = init()
    const [a, b, b1] = calendar.getResources()
    expect(calendar.getResourceById('a')).toBe(a)
    expect(calendar.getTopLevelResources()[0]).toBe(a)
    expect(calendar.getTopLevelResources()[1]).toBe(b)
    expect(b.getChildren()[0]).toBe(b1)
    expect(b1.getParent()).toBe(b)
    expect(calendar.getEventById('1')!.getResources()[0]).toBe(a)
    expect(a.getEvents()[0]).toBe(calendar.getEventById('1'))
  })

  it('is the same object in the callbacks, with the old data in oldResource', () => {
    const resourceAdd = vi.fn()
    const resourceChange = vi.fn()
    const resourceRemove = vi.fn()
    const resourcesSet = vi.fn()
    const calendar = init({ resourceAdd, resourceChange, resourceRemove, resourcesSet })
    const resource = calendar.addResource({ id: 'c', title: 'added' })!
    expect(calendar.getResourceById('c')).toBe(resource)
    expect(resourceAdd.mock.calls[0][0].resource).toBe(resource)
    expect(resourcesSet.mock.lastCall![0]).toContain(resource)

    resource.setProp('title', 'changed')
    resource.setExtendedProp('size', 3)
    expect([resource.title, resource.extendedProps.size]).toEqual(['changed', 3])
    const [[change0], [change1]] = resourceChange.mock.calls
    expect(change0.resource).toBe(resource)
    expect(change0.oldResource).not.toBe(resource)
    expect([change0.oldResource.title, change1.oldResource.title]).toEqual(['added', 'changed'])
    expect(change1.oldResource.extendedProps.size).toBe(undefined)

    change1.revert()
    expect(resource.extendedProps.size).toBe(undefined)

    resource.remove()
    expect(resourceRemove.mock.calls[0][0].resource).toBe(resource)
  })

  it('is the same object after resources are given again with the same ids', () => {
    const calendar = init()
    const resource = calendar.getResourceById('a')!
    calendar.setOption('resources', [{ id: 'a', title: 'second' }])
    expect(calendar.getResourceById('a')).toBe(resource)
    expect(resource.title).toBe('second')
  })

  describe('in rendering', () => {
    const changes: [string, (calendar: Calendar) => void][] = [
      ['with setProp', (calendar) => {
        calendar.getResourceById('a')!.setProp('title', 'second')
      }],
      ['by giving the resources again', (calendar) => {
        calendar.setOption('resources', [{ id: 'a', title: 'second' }, (options.resources as any[])[1]])
      }],
    ]
    const hooks: [string, string][] = [
      ['resourceTimelineDay', 'resourceCellContent'],
      ['resourceTimelineDay', 'resourceLaneTopContent'],
      ['resourceTimelineDay', 'resourceLaneBottomContent'],
      ['resourceTimelineDay', 'eventContent'],
      ['resourceTimelineDay', 'backgroundEventContent'],
      ['resourceTimeGridDay', 'resourceDayHeaderContent'],
      ['resourceTimeGridDay', 'eventContent'],
      ['resourceTimeGridDay', 'backgroundEventContent'],
      ['resourceTimeGridWeek', 'dayHeaderContent'],
      ['resourceDayGridMonth', 'dayCellTopContent'],
      ['resourceDayGridDay', 'eventContent'],
      ['resourceDayGridDay', 'resourceDayHeaderContent'],
    ]

    describe.each(changes)('changed %s', (_desc, change) => {
      it.each(hooks)('in %s, %s gets the same object and is drawn again', async (initialView, hook) => {
        const drawn = new Set<ResourceApi>()
        const calendar = init({
          initialView,
          [hook]: ({ resource }: { resource: ResourceApi }) => {
            if (resource?.id === 'a') {
              drawn.add(resource)
            }
            return `${resource?.id}:${resource?.title}`
          },
        })
        const getTexts = () => [...new Set(getLeafTexts(calendar.el).filter((text) => text.startsWith('a:')))]
        await waitForSettle()
        expect(getTexts()).toEqual(['a:first'])

        change(calendar)
        await waitForSettle()
        expect(getTexts()).toEqual(['a:second'])
        expect([...drawn]).toEqual([calendar.getResourceById('a')])
      })

      it.each([
        'resourceTimelineDay',
        'resourceTimeGridDay',
        'resourceDayGridDay',
      ])('in %s, moreLinkContent is drawn again', async (initialView) => {
        const calendar = init({
          initialView,
          eventMaxStack: 1,
          dayMaxEvents: 1,
          events: [1, 2, 3].map((id) => ({
            id: String(id),
            resourceId: 'a',
            start: '2026-06-10T01:00:00',
            allDay: initialView === 'resourceDayGridDay',
          })),
          moreLinkContent: ((info: { resource: ResourceApi }) => `more:${info.resource.title}`) as any,
        })
        const getTexts = () => getLeafTexts(calendar.el).filter((text) => text.startsWith('more:'))
        await waitForSettle()
        expect(getTexts()).toEqual(['more:first'])

        change(calendar)
        await waitForSettle()
        expect(getTexts()).toEqual(['more:second'])
      })

      it('in an open popover, dayHeaderContent is drawn again', async () => {
        const calendar = init({
          initialView: 'resourceDayGridDay',
          dayMaxEvents: 1,
          events: [1, 2, 3].map((id) => ({ id: String(id), resourceId: 'a', start: '2026-06-10' })),
          dayHeaderContent: ((info: { resource: ResourceApi }) => `header:${info.resource?.title}`) as any,
        })
        await waitForSettle()
        await pointer.click(getRectCenter(queryPart(calendar.el, 'moreLink')!.getBoundingClientRect()))
        await waitForSettle()
        const getTexts = () => (
          getLeafTexts(queryPart(document, 'popover')!).filter((text) => text.startsWith('header:'))
        )
        expect(getTexts()).toEqual(['header:first'])

        change(calendar)
        await waitForSettle()
        expect(getTexts()).toEqual(['header:second'])
      })

      it.each([
        ['resourceTimelineDay', 'resourceCellClass', 'resourceCell'],
        ['resourceTimelineDay', 'resourceLaneClass', 'resourceLane'],
        ['resourceTimelineDay', 'eventClass', 'event'],
        ['resourceTimeGridDay', 'resourceDayHeaderClass', 'resourceDayHeader'],
        ['resourceTimeGridDay', 'dayLaneClass', 'dayLane'],
        ['resourceDayGridDay', 'dayCellClass', 'dayCell'],
      ])('in %s, %s is called again', async (initialView, hook, part) => {
        const calendar = init({
          initialView,
          [hook]: ({ resource }: { resource: ResourceApi }) => `is-${resource?.title}`,
        })
        const getCounts = () => ['first', 'second'].map((title) => (
          queryParts(calendar.el, part).filter((el) => el.classList.contains(`is-${title}`)).length
        ))
        await waitForSettle()
        const [count] = getCounts()
        expect(count).toBeGreaterThan(0)

        change(calendar)
        await waitForSettle()
        expect(getCounts()).toEqual([0, count])
      })
    })
  })

  describe('once removed', () => {
    beforeEach(() => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('keeps its last values, and warns if changed', () => {
      const resourceChange = vi.fn()
      const resourceRemove = vi.fn()
      const calendar = init({ resourceChange, resourceRemove })
      const resource = calendar.getResourceById('a')!
      resource.setProp('title', 'second')
      resource.remove()
      expect(calendar.getResourceById('a')).toBe(null)
      expect(console.warn).not.toHaveBeenCalled()

      resource.setProp('title', 'third')
      resource.setExtendedProp('size', 3)
      resource.remove()
      expect([resource.id, resource.title, resource.extendedProps]).toEqual(['a', 'second', {}])
      expect(console.warn).toHaveBeenCalledTimes(3)
      expect(resourceChange).toHaveBeenCalledTimes(1)
      expect(resourceRemove).toHaveBeenCalledTimes(1)
    })

    it('is live again after being reverted', () => {
      const resourceRemove = vi.fn()
      const calendar = init({ resourceRemove })
      const resource = calendar.getResourceById('a')!
      resource.remove()
      resourceRemove.mock.calls[0][0].revert()
      expect(calendar.getResourceById('a')).toBe(resource)
      resource.setProp('title', 'second')
      expect(calendar.getResourceById('a')!.title).toBe('second')
    })

    it('is live again after being added again', () => {
      const calendar = init()
      const resource = calendar.getResourceById('a')!
      resource.setProp('title', 'second')
      resource.remove()
      expect(calendar.addResource(resource)).toBe(resource)
      expect(calendar.getResourceById('a')).toBe(resource)
      expect(resource.title).toBe('second')
    })

    it('has no parent if that was removed', () => {
      const calendar = init()
      const child = calendar.getResourceById('b1')!
      calendar.getResourceById('b')!.remove()
      expect(child.getParent()).toBe(null)
    })
  })

  it('makes a new object for another calendar\'s resource', () => {
    const resource = init().getResourceById('a')!
    const otherCalendar = init({ resources: [] })
    const otherResource = otherCalendar.addResource(resource)!
    expect(otherResource).not.toBe(resource)
    expect(otherCalendar.getResourceById('a')).toBe(otherResource)
    otherResource.setProp('title', 'second')
    expect(resource.title).toBe('first')
  })
})
