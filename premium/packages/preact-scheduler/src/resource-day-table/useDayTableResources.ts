import { DateRange, useViewContext } from '@fullcalendar/preact/protected-api'
import { useMemo } from 'react'
import { filterResourceStore } from '../resource/resource-filtering'
import { DEFAULT_RESOURCE_ORDER, flattenResources } from '../resource/resource-hierarchy'
import { ResourceViewProps } from '../resource/view-props'

// Per-date filtering needs the store, while column construction needs the ordered list.
export function useDayTableResources(props: ResourceViewProps, activeDays?: DateRange) {
  const { options, dateEnv: { zone } } = useViewContext()
  const { resourceStore, rawEventStore, dateProfile: { activeRange } } = props
  const filteredStore = useMemo(
    () => filterResourceStore(resourceStore, options.filterResourcesWithEvents, rawEventStore, activeRange, zone, activeDays),
    [resourceStore, options.filterResourcesWithEvents, rawEventStore, activeRange, zone, activeDays],
  )
  const order = options.resourceOrder || DEFAULT_RESOURCE_ORDER
  const resources = useMemo(() => flattenResources(filteredStore, order), [filteredStore, order])

  return { resourceStore: filteredStore, resources }
}
