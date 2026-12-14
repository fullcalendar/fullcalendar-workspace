import { describe, expect, it } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { ResourceInput } from 'fullcalendar-scheduler'
import { buildCalendarOptions, initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

/*
Which resources change when an app gives its resources again, having changed some. The views draw those
whose object in the store is new.
SEE ALSO: standard's event-sources/changed-events.ts
*/
describe('resources given again', () => {
  const options: CalendarOptions = { initialView: 'resourceTimelineDay', initialDate: '2015-11-17' }

  // the ids of those whose object in the store is new since the last call
  function trackChanged(calendar: Calendar): () => string[] {
    let prevStore = {}
    const getChanged = () => {
      const { resourceStore } = calendar.getCurrentData()
      const ids = Object.keys(resourceStore).filter((id) => resourceStore[id] !== prevStore[id])
      prevStore = resourceStore
      return ids
    }
    getChanged()
    return getChanged
  }

  function giveResources(calendar: Calendar, resources: ResourceInput[], otherOptions = {}) {
    calendar.resetOptions(buildCalendarOptions({ ...options, ...otherOptions, resources }))
  }

  it('changes only the one that did, with business hours and nested values in others', () => {
    const resources = [
      { id: 'a', title: 'a', businessHours: { startTime: '10:00', endTime: '12:00' } },
      { id: 'b', title: 'b', dept: { name: 'x' } },
      { id: 'c', title: 'c' },
    ]
    const calendar = initCalendar({ ...options, resources })
    const getChanged = trackChanged(calendar)
    giveResources(calendar, resources.map((resource) => resource.id === 'c' ? { ...resource, title: 'd' } : { ...resource }))
    expect(getChanged()).toEqual(['c'])
    expect(calendar.getResourceById('c')!.title).toBe('d')
  })

  it('drops an edit made in place, of the list or inside a resource, given again as it was first', () => {
    const buildResources = () => [{ id: 'a', tags: ['x'] }]
    const resources = buildResources()
    const calendar = initCalendar({ ...options, resources })
    resources[0].tags.push('y')
    resources.push({ id: 'b', tags: [] })
    giveResources(calendar, buildResources())
    expect(calendar.getResources().map((resource) => [resource.id, resource.extendedProps.tags])).toEqual([['a', ['x']]])
  })

  it.each([
    ['a flat list', {}],
    ['one with children', { children: [{ id: 'p1' }] }],
  ])('doesn\'t show an edit made in place, given in a new array with another, for %s', (_desc, extra) => {
    const resources = [{ id: 'a', title: 'a' }, { id: 'p', title: 'p', ...extra }]
    const calendar = initCalendar({ ...options, resources })
    const getChanged = trackChanged(calendar)
    resources[0].title = 'changed'
    resources[1].title = 'changed'
    giveResources(calendar, [...resources, { id: 'b' }])
    expect(getChanged()).toEqual(['b'])
    expect(calendar.getResourceById('a')!.title).toBe('a')
  })

  it('keeps one without an id, given as the same object', () => {
    const resources = [{ title: 'a', children: [{ title: 'a1' }] }, { title: 'b' }]
    const calendar = initCalendar({ ...options, resources })
    const getChanged = trackChanged(calendar)
    giveResources(calendar, [...resources, { id: 'c' }])
    expect(getChanged()).toEqual(['c'])
    expect(calendar.getResources()[1].getParent()!.title).toBe('a')
  })

  describe('with children', () => {
    const build = (title: string): ResourceInput[] => [
      { id: 'a', title: 'a', children: [{ id: 'a1', title, children: [{ id: 'a11', title: 'a11' }] }, { id: 'a2', title: 'a2' }] },
      { id: 'b', title: 'b' },
    ]

    it('changes only the nested one that did', () => {
      const calendar = initCalendar({ ...options, resources: build('a1') })
      const getChanged = trackChanged(calendar)
      giveResources(calendar, build('a1'))
      expect(getChanged()).toEqual([])
      giveResources(calendar, build('changed'))
      expect(getChanged()).toEqual(['a1'])
      expect(calendar.getResourceById('a11')!.getParent()!.title).toBe('changed')
    })

    it('moves one, the same object, to another parent and to the top', () => {
      const child = { id: 'x', title: 'x' }
      const calendar = initCalendar({ ...options, resources: [{ id: 'a', children: [child] }, { id: 'b' }] })
      const getParentId = () => calendar.getResourceById('x')!.getParent()?.id
      expect(getParentId()).toBe('a')
      giveResources(calendar, [{ id: 'a' }, { id: 'b', children: [child] }])
      expect(getParentId()).toBe('b')
      giveResources(calendar, [{ id: 'a' }, { id: 'b' }, child])
      expect(getParentId()).toBe(undefined)
    })

    it('a parentId wins over the parent it\'s nested in', () => {
      const calendar = initCalendar({ ...options, resources: [{ id: 'a' }, { id: 'b', children: [{ id: 'x', parentId: 'a' }] }] })
      expect(calendar.getResourceById('x')!.getParent()!.id).toBe('a')
    })

    it('leaves out one with an id given before, and its children', () => {
      const calendar = initCalendar({
        ...options, resources: [{ id: '0', title: 'first' }, { id: 0 as any, title: 'second', children: [{ id: 'x' }] }],
      })
      expect(calendar.getResources().map((resource) => resource.title)).toEqual(['first'])
    })
  })

  describe('changed in place', () => {
    const build = () => [
      { id: 'a', title: 'a' },
      { id: 'b', title: 'b', tags: ['x'] },
      { id: 'c', title: 'c', dept: { name: 'x' }, children: [{ id: 'c1', title: 'c1', dept: { name: 'x' } }] },
    ]

    // as Vue's deep watchers and Angular's deepChangeDetection report it
    it('with the option named: shown, at any depth', () => {
      const resources = build()
      const calendar = initCalendar({ ...options, resources })
      const getChanged = trackChanged(calendar)
      resources[0].title = 'a, edited'
      resources[1].tags!.push('y')
      resources[2].children![0].dept.name = 'y'
      calendar.resetOptions({ resources }, ['resources'])
      expect(getChanged()).toEqual(['a', 'b', 'c', 'c1']) // c may have, inside its dept
      expect(calendar.getResourceById('c1')!.extendedProps.dept.name).toBe('y')
      calendar.resetOptions({ resources }, ['resources'])
      expect(getChanged()).toEqual(['c', 'c1'])
    })

    it('then given in a new array with another: not shown', () => {
      const resources = [{ id: 'a', title: 'a' }]
      const calendar = initCalendar({ ...options, resources })
      resources[0].title = 'a, edited'
      giveResources(calendar, [...resources, { id: 'b' }])
      expect(calendar.getResourceById('a')!.title).toBe('a')
    })

    it.each([
      ['a function that gives the same objects', (resources) => ((_info, success) => success(resources))],
      ['an array', (resources) => resources],
    ])('then refetched: shown, for %s', async (_desc, getInput) => {
      const resources = [{ id: 'a', title: 'a' }]
      const calendar = initCalendar({ ...options, resources: getInput(resources) })
      await waitForSettle()
      resources[0].title = 'a, edited'
      calendar.refetchResources()
      await waitForSettle()
      expect(calendar.getResourceById('a')!.title).toBe('a, edited')
    })

    it('the array, then a copy of it: shown', () => {
      const resources = [{ id: 'a' }]
      const calendar = initCalendar({ ...options, resources })
      resources.push({ id: 'b' })
      giveResources(calendar, [...resources])
      expect(calendar.getResources()).toHaveLength(2)
    })
  })

  it('undoes changes made with the API when another resource changes', () => {
    const resources = [{ id: 'a', title: 'a' }, { id: 'b', title: 'b' }, { id: 'c', title: 'c' }]
    const calendar = initCalendar({ ...options, resources })
    calendar.getResourceById('a')!.setProp('title', 'edited')
    calendar.getResourceById('b')!.remove()
    calendar.addResource({ id: 'd', children: [{ id: 'd1' }] })
    expect(calendar.getResourceById('d1')!.getParent()!.id).toBe('d')
    giveResources(calendar, [resources[0], resources[1], { ...resources[2], title: 'changed' }])
    expect(calendar.getResources().map((resource) => resource.title)).toEqual(['a', 'b', 'changed'])
  })

  it('parses business hours again after the time zone changed', () => {
    const resources = [{ id: 'a', businessHours: { startTime: '10:00', endTime: '12:00' } }, { id: 'b' }]
    const calendar = initCalendar({ ...options, timeZone: 'America/New_York', resources })
    const getChanged = trackChanged(calendar)
    const otherOptions = { timeZone: 'Asia/Tokyo' }
    giveResources(calendar, resources, otherOptions)
    getChanged()
    giveResources(calendar, [...resources, { id: 'c' }], otherOptions)
    expect(getChanged()).toEqual(['a', 'c'])
  })
})
