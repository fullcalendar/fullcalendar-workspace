import { describe, expect, it } from 'vitest'
import { buildCalendarOptions, initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { getTimelineResourceIds } from '../lib/models/resource-columns'

/*
The `resources` option given again, as the framework connectors give all the options each time.
SEE ALSO: standard's options/option-changes.ts
*/
describe('resources option changes', () => {
  const options = {
    initialView: 'resourceTimelineDay',
    initialDate: '2015-11-17',
  }
  const resources = [{ id: 'a', title: 'room a' }, { id: 'b', title: 'room b' }]

  it('an equal but new array is no change', async () => {
    const calendar = initCalendar({ ...options, resources })
    await waitForSettle()
    const { resourceStore } = calendar.getCurrentData()

    calendar.resetOptions(buildCalendarOptions({ ...options, resources: [...resources] }))
    await waitForSettle()

    expect(calendar.getCurrentData().resourceStore).toBe(resourceStore)
  })

  it('a changed array replaces the resources', async () => {
    const calendar = initCalendar({ ...options, resources })
    await waitForSettle()

    calendar.resetOptions(buildCalendarOptions({ ...options, resources: [{ id: 'c', title: 'room c' }] }))
    await waitForSettle()

    expect(getTimelineResourceIds(calendar.el)).toEqual(['c'])
  })

  it('resources given later are shown', async () => {
    const calendar = initCalendar(options)
    await waitForSettle()
    expect(getTimelineResourceIds(calendar.el)).toEqual([])

    calendar.resetOptions(buildCalendarOptions({ ...options, resources }))
    await waitForSettle()

    expect(getTimelineResourceIds(calendar.el)).toEqual(['a', 'b'])
  })

  it('resources left out are removed', async () => {
    const calendar = initCalendar({ ...options, resources })
    await waitForSettle()

    calendar.resetOptions(buildCalendarOptions(options))
    await waitForSettle()

    expect(getTimelineResourceIds(calendar.el)).toEqual([])
    expect(calendar.getResources()).toEqual([])
  })

  it('resources left out while being fetched are removed', async () => {
    let finishFetch: () => void
    const fetchResources = (_arg, success) => {
      finishFetch = () => success(resources)
    }
    const calendar = initCalendar({ ...options, resources: fetchResources })
    await waitForSettle()

    calendar.resetOptions(buildCalendarOptions(options))
    await waitForSettle()
    finishFetch!()
    await waitForSettle()

    expect(getTimelineResourceIds(calendar.el)).toEqual([])
  })

  it('resources left out don\'t bring back initialResources', async () => {
    const calendar = initCalendar({ ...options, initialResources: [{ id: 'i' }], resources })
    await waitForSettle()
    expect(getTimelineResourceIds(calendar.el)).toEqual(['i']) // initialResources wins at first

    calendar.resetOptions(buildCalendarOptions({ ...options, initialResources: [{ id: 'i' }] }))
    await waitForSettle()
    calendar.next()
    await waitForSettle()

    expect(getTimelineResourceIds(calendar.el)).toEqual([])
  })

  it('resources no source type takes are none, and resources given later are shown', async () => {
    const calendar = initCalendar({ ...options, resources: {} as any })
    await waitForSettle()
    expect(getTimelineResourceIds(calendar.el)).toEqual([])

    calendar.resetOptions(buildCalendarOptions({ ...options, resources }))
    await waitForSettle()

    expect(getTimelineResourceIds(calendar.el)).toEqual(['a', 'b'])
  })

  // as Vue passes a deep change
  it('a resources array changed in place, named as changed, is shown', async () => {
    const ownResources = [{ id: 'a', title: 'room a' }]
    const calendar = initCalendar({ ...options, resources: ownResources })
    await waitForSettle()

    ownResources.push({ id: 'b', title: 'room b' })
    calendar.resetOptions({ resources: ownResources }, ['resources'])
    await waitForSettle()

    expect(getTimelineResourceIds(calendar.el)).toEqual(['a', 'b'])
  })

  it('a new array with one resource changed re-renders only its events', async () => {
    let contentTitles: string[] = []
    const ownOptions = {
      ...options,
      resources,
      events: [
        { title: 'in a', start: '2015-11-17T10:00:00', resourceId: 'a' },
        { title: 'in b', start: '2015-11-17T10:00:00', resourceId: 'b' },
      ],
      eventContent: (arg) => { contentTitles.push(arg.event.title); return arg.event.title },
    }
    const calendar = initCalendar(ownOptions)
    await waitForSettle()
    contentTitles = []

    calendar.resetOptions(buildCalendarOptions({
      ...ownOptions, resources: resources.map((resource) => resource.id === 'b' ? { ...resource, title: 'room b, changed' } : resource),
    }))
    await waitForSettle()

    expect(contentTitles).toEqual(['in b'])
  })

  it('a new array with the same resources reordered reorders them', async () => {
    const calendar = initCalendar({ ...options, resources })
    await waitForSettle()

    calendar.resetOptions(buildCalendarOptions({ ...options, resources: [resources[1], resources[0]] }))
    await waitForSettle()

    expect(calendar.getResources().map((resource) => resource.id)).toEqual(['b', 'a'])
  })

  it('gives a resource the new value under a symbol key', async () => {
    const key = Symbol('key')
    const calendar = initCalendar({ ...options, resources: [{ id: 'a', extendedProps: { [key]: 'old' } }] })
    await waitForSettle()

    calendar.resetOptions(buildCalendarOptions({ ...options, resources: [{ id: 'a', extendedProps: { [key]: 'new' } }] }))
    await waitForSettle()

    expect(calendar.getResourceById('a')!.extendedProps[key as any]).toBe('new')
  })

  it('resources that now share an object share it', async () => {
    const calendar = initCalendar({
      ...options,
      resources: [{ id: 'a', department: { name: 'Ops' } }, { id: 'b', department: { name: 'Ops' } }],
    })
    await waitForSettle()

    const department = { name: 'Ops' }
    calendar.resetOptions(buildCalendarOptions({
      ...options,
      resources: [{ id: 'a', department }, { id: 'b', title: 'room b', department }],
    }))
    await waitForSettle()

    expect(calendar.getResourceById('a')!.extendedProps.department).toBe(department)
    expect(calendar.getResourceById('b')!.extendedProps.department).toBe(department)
  })

  it('resources given as undefined, then left out, is no change', async () => {
    const calendar = initCalendar({ ...options, initialResources: resources, resources: undefined })
    await waitForSettle()

    calendar.resetOptions(buildCalendarOptions({ ...options, initialResources: resources }))
    await waitForSettle()
    calendar.resetOptions(buildCalendarOptions({ ...options, initialResources: resources, resources: undefined }))
    await waitForSettle()

    expect(getTimelineResourceIds(calendar.el)).toEqual(['a', 'b'])
  })
})
