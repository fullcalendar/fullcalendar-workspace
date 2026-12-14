import { EventSource, EventSourceHash } from '../event-sources/event-source'
import { CalendarContext } from '../context/CalendarContext'
import { EventSourceApi } from './EventSourceApi'
import { LiveApi } from './live-api'

export class EventSourceImpl extends LiveApi<EventSourceHash> implements EventSourceApi {
  constructor(
    context: CalendarContext,
    public internalEventSource: EventSource<any>, // rename?
  ) {
    super(context, internalEventSource.sourceId)
  }

  _takeRecord(eventSources: EventSourceHash): boolean {
    let eventSource = eventSources[this._id]

    if (eventSource) {
      this.internalEventSource = eventSource
    }
    return Boolean(eventSource)
  }

  remove(): void {
    this._context.dispatch({
      type: 'REMOVE_EVENT_SOURCE',
      sourceId: this._id,
    })
  }

  refetch(): void {
    this._context.dispatch({
      type: 'FETCH_EVENT_SOURCES',
      sourceIds: [this._id],
      isRefetch: true,
    })
  }

  get id(): string {
    return this.internalEventSource.publicId
  }

  get url(): string {
    return this.internalEventSource.meta.url
  }

  get format(): string {
    return this.internalEventSource.meta.format // TODO: bad. not guaranteed
  }
}

// the source's one live object
export function getEventSourceApi(context: CalendarContext, eventSource: EventSource<any>): EventSourceImpl {
  return context.calendarApi._eventSourceApis.get(
    eventSource.sourceId,
    () => new EventSourceImpl(context, eventSource),
  )
}
