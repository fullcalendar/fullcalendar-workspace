import { DateRange, CalendarContext, Source } from '@fullcalendar/preact/protected-api'
import { ResourceInput } from '../resource'

export type ResourceSource<ResourceSourceMeta> = Source<ResourceSourceMeta>

export interface RequestFetcherRes {
  rawResources: ResourceInput[]
  response?: Response
}

export type ResourceFetcher<ResourceSourceMeta> = (
  data: {
    resourceSource: ResourceSource<ResourceSourceMeta>
    range: DateRange | null
    context: CalendarContext
  },
  successCallback: (res: RequestFetcherRes) => void,
  errorCallback: (error: Error) => void,
) => void
