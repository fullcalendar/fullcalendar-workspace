import { describe, expect, it } from 'vitest'
import { PluginInput } from 'fullcalendar'
import resourceTimelinePlugin from 'fullcalendar-scheduler/resource-timeline'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'

/*
The resource reducer describes fetches as effects; a runner performs them (planning/phase-9-store.md).
A test plugin's runner records them instead, proving the reducer never fetches on its own
*/
describe('resource fetch effects', () => {
  // the resource plugin's runner, found through the view plugin's dependencies
  function findResourceRunner(plugin: any): any {
    if (plugin.effectRunners && plugin.effectRunners.fetchResourceSource) {
      return plugin.effectRunners.fetchResourceSource
    }
    for (const dep of plugin.deps || []) {
      const runner = findResourceRunner(dep)
      if (runner) {
        return runner
      }
    }
    return null
  }

  // registered after the package's default plugins, so its runner replaces the resource plugin's
  function buildRecordingPlugin(effects: any[], isPassThrough = false): PluginInput {
    const resourceRunner = findResourceRunner(resourceTimelinePlugin)

    return {
      name: 'record-resource-fetch-effects',
      effectRunners: {
        fetchResourceSource: (effect: any) => {
          effects.push(effect)

          if (isPassThrough) {
            resourceRunner(effect)
          }
        },
      },
    } as PluginInput
  }

  it('are the only way a resource source is fetched', () => {
    const effects: any[] = []
    let fetchCnt = 0
    const calendar = initCalendar({
      plugins: [buildRecordingPlugin(effects)],
      initialView: 'resourceTimelineDay',
      resources(_info, successCallback) {
        fetchCnt++
        successCallback([])
      },
    })

    expect(fetchCnt).toBe(0)
    expect(effects).toHaveLength(1)
    expect(effects[0].type).toBe('fetchResourceSource')

    effects.length = 0
    calendar.refetchResources()
    expect(fetchCnt).toBe(0)
    expect(effects).toHaveLength(1)
  })

  it('describe a fetch on navigation with refetchResourcesOnNavigate', () => {
    const effects: any[] = []
    const calendar = initCalendar({
      plugins: [buildRecordingPlugin(effects, true)],
      initialView: 'resourceTimelineDay',
      refetchResourcesOnNavigate: true,
      resources: (_info, successCallback) => successCallback([]),
    })
    const prevSource = (calendar as any).getCurrentData().resourceSource

    effects.length = 0
    calendar.next()
    expect(effects).toHaveLength(1)
    expect(effects[0].resourceSource).toBe(prevSource) // as it was, marked fetching after
    expect((calendar as any).getCurrentData().resourceSource.latestFetchId).toBe(effects[0].fetchId)

    // the same range
    effects.length = 0
    calendar.changeView('resourceTimelineDay')
    expect(effects).toHaveLength(0)
  })

  it('describe no fetch on navigation without refetchResourcesOnNavigate', () => {
    const effects: any[] = []
    const calendar = initCalendar({
      plugins: [buildRecordingPlugin(effects)],
      initialView: 'resourceTimelineDay',
      resources: (_info, successCallback) => successCallback([]),
    })

    effects.length = 0
    calendar.next()
    expect(effects).toHaveLength(0)
  })
})
