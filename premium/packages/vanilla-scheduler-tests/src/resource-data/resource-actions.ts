import { describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions, PluginInput } from 'fullcalendar'
import dayGridPlugin from 'fullcalendar/daygrid'
import { createCalendarElement, initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'

/*
The resource plugin registers its actions (the calendarActions hook), which the CalendarApi patches and
ResourceApi run (planning/phase-9-store.md)
*/
describe('resource actions', () => {
  const options: CalendarOptions = {
    initialView: 'resourceTimelineDay',
    initialDate: '2024-01-10',
  }

  // initCalendar always adds the resource plugins, through the package's defaults. teardown destroys it
  function initCalendarWithoutResources(plugins: PluginInput[]): Calendar {
    const calendar = new Calendar(createCalendarElement(), {
      plugins: [dayGridPlugin, ...plugins],
      initialView: 'dayGridMonth',
    })
    calendar.render()
    return calendar
  }

  it('are in store.actions, and are what the API and ResourceApi run', () => {
    const calendar = initCalendar({
      ...options,
      resources: [{ id: 'a', title: 'A' }],
    })
    const actions = (calendar as any).store.actions
    const names = ['addResource', 'refetchResources', 'setResourceProp', 'setResourceExtendedProp', 'removeResource']

    for (const name of names) {
      vi.spyOn(actions, name)
    }

    calendar.addResource({ id: 'b', title: 'B' })
    calendar.refetchResources()
    const resource = calendar.getResourceById('a')!
    resource.setProp('title', 'A2')
    resource.setExtendedProp('x', 1)
    resource.remove()

    for (const name of names) {
      expect(actions[name], name).toHaveBeenCalledTimes(1)
    }
  })

  // resource-data/crud.ts covers the change itself and resourceChange's revert
  it('report the ResourceApi that changed to resourceChange, updated in place', () => {
    const resourceChange = vi.fn()
    const calendar = initCalendar({
      ...options,
      resources: [{ id: 'a', title: 'A' }],
      resourceChange,
    })
    const resource = calendar.getResourceById('a')!

    resource.setProp('title', 'A2')

    expect(resourceChange).toHaveBeenCalledTimes(1)
    expect(resourceChange.mock.calls[0][0].resource).toBe(resource)
    expect(resource.title).toBe('A2')
  })

  // the patches exist whenever the scheduler bundle is imported, and have always run without the plugin
  it('still run for a calendar without the resource plugin', () => {
    const calendar = initCalendarWithoutResources([])

    expect((calendar as any).store.actions.addResource).toBeUndefined()
    const resource = calendar.addResource({ id: 'b', title: 'B' })
    expect(resource.id).toBe('b')
    expect(() => calendar.refetchResources()).not.toThrow()
  })

  // without the resource plugin, each action is a registered one if there is one, else the unregistered one
  it('resolve per action when a plugin registers only some', () => {
    let refetchCnt = 0
    const calendar = initCalendarWithoutResources([{
      name: 'partial-resource-actions',
      calendarActions: () => ({
        refetchResources() {
          refetchCnt++
        },
      }),
    } as PluginInput])

    calendar.refetchResources()
    expect(refetchCnt).toBe(1)
    expect(calendar.addResource({ id: 'b', title: 'B' }).id).toBe('b')
  })

  it('are the current ones for a ResourceApi from before the plugins changed', () => {
    const calendar = initCalendar({
      ...options,
      resources: [{ id: 'a', title: 'A' }],
    })
    const resource = calendar.getResourceById('a')!
    let setPropCnt = 0

    calendar.resetOptions({
      ...options,
      resources: [{ id: 'a', title: 'A' }],
      plugins: [...(calendar as any).getCurrentData().calendarOptions.plugins, {
        name: 'count-set-resource-prop',
        calendarActions: (_store: unknown, _calendarApi: unknown, baseActions: any) => ({
          setResourceProp(...args: unknown[]) {
            setPropCnt++
            baseActions.setResourceProp(...args)
          },
        }),
      }],
    })

    resource.setProp('title', 'A2')
    expect(setPropCnt).toBe(1)
    expect(calendar.getResourceById('a')!.title).toBe('A2')
  })
})
