import { DateRange, CalendarContext, Entry, Source } from '@fullcalendar/preact/protected-api'
import { Resource, ResourceInput } from '../resource'

export interface ResourceSource<ResourceSourceMeta> extends Source<ResourceSourceMeta> {
  entries: Entry<Resource>[] // the resources it gave. See resource-entries.ts
  parseInputs: unknown[] // what else their parsing depended on
}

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
