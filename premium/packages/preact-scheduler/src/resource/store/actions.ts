import { Action, DateRange } from '@fullcalendar/preact/protected-api'
import { ResourceHash, ResourceInput } from '../resource'

export type ResourceAction = Action |
  { type: 'FETCH_RESOURCE' } |
  {
    type: 'RECEIVE_RESOURCES'
    rawResources: ResourceInput[]
    mayBeEdited: boolean // the same objects may have changed
    fetchId: string
    fetchRange: DateRange | null
  } |
  { type: 'RECEIVE_RESOURCE_ERROR', isThrown?: boolean, error: Error, fetchId: string, fetchRange: DateRange | null } |
  { type: 'ADD_RESOURCE', resourceHash: ResourceHash } | // use a hash because needs to accept children
  { type: 'REMOVE_RESOURCE', resourceId: string } |
  { type: 'SET_RESOURCE_PROP', resourceId: string, propName: string, propValue: any } |
  { type: 'SET_RESOURCE_EXTENDED_PROP', resourceId: string, propName: string, propValue: any } |
  // if id has a ':' in it, it's a group
  { type: 'SET_RESOURCE_ENTITY_EXPANDED', id: string, isExpanded: boolean } |
  { type: 'RESET_RESOURCE_SOURCE', resourceSourceInput: any, mayBeEdited: boolean } |
  { type: 'REFETCH_RESOURCES' }
