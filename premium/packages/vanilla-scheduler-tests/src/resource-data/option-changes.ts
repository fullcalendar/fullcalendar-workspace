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
})
