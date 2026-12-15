import { ViewApi } from '@fullcalendar/preact/public-api'
import { CalendarContext } from '@fullcalendar/preact/protected-api'
import { ResourceApi } from '../resource/api/ResourceApi'
import { Resource } from '../resource/resource'

export interface ResourceColumnHeaderInfo {
  level: number // 0 for a column's header, 1 for the super-header above the columns
  field?: string // the column's, as for its cells. Only for level 0
  index?: number // the column's position in resourceColumns as written, not on screen. Only for level 0
  view: ViewApi
}

export interface ResourceCellInfo {
  resource?: ResourceApi
  field: string
  fieldValue: any
  index: number // the column's position in resourceColumns as written, not on screen
  view: ViewApi
}

export interface ResourceGroupHeaderInfo {
  fieldValue: any
  view: ViewApi
}

export interface ResourceGroupLaneInfo {
  fieldValue: any
  view: ViewApi
}

export interface ResourceLaneContentArgInput {
  resource: Resource
  context: CalendarContext
  eventOverlap: boolean
}

export interface ResourceLaneInfo {
  resource: ResourceApi
  options: { eventOverlap: boolean }
}

export interface ResourceExpanderInfo {
  isExpanded: boolean
}
