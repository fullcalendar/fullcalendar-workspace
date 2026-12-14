import { EventInput, EventInputTransformer, EventTuple } from '../events/event-parse'
import { DateRange } from '../datelib/date-range'
import { EventUi } from '../events/event-ui'
import { CalendarContext } from '../context/CalendarContext'
import { CalendarApiImpl } from '../api/CalendarApiImpl'
import { Dictionary } from '../util/object'
import { Source } from '../data-sources/source'
import { Entry } from '../data-sources/reconcile'

/*
TODO: "EventSource" is the same name as a built-in type in TypeScript. Rethink.
*/

export type EventSourceSuccessResponseHandler = (this: CalendarApiImpl, rawData: any, response: any) => EventInput[] | void
export type EventSourceErrorResponseHandler = (error: Error) => void

export interface EventSource<Meta> extends Source<Meta> {
  defaultAllDay: boolean | null
  eventDataTransform: EventInputTransformer // best to have this here?
  ui: EventUi
  success: EventSourceSuccessResponseHandler | null
  failure: EventSourceErrorResponseHandler | null
  extendedProps: Dictionary // undocumented
  entries: Entry<EventTuple>[] // the events it gave. See event-entries.ts
  parseInputs: unknown[] // what else their parsing depended on
}

export type EventSourceHash = { [sourceId: string]: EventSource<any> }

export interface EventSourceFetcherRes {
  rawEvents: EventInput[]
  response?: Response
}

export type EventSourceFetcher<Meta> = (
  data: {
    eventSource: EventSource<Meta>
    range: DateRange
    isRefetch: boolean
    context: CalendarContext
  },
  successCallback: (res: EventSourceFetcherRes) => void,
  errorCallback: (error: Error) => void,
) => void
