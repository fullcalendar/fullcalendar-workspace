import ICAL from 'ical.js'
import type { DateEnv, DateRange, PlainMs } from '@fullcalendar/core/protected-api'
import { FeedEvent, expandFeed, parseFeed } from './feed'

const MS_PER_DAY = 86400000

export interface ICalFeedMeta {
  url: string
  format: 'ics', // for EventSourceApi
  internalState?: InternalState // HACK. TODO: use classes in future
}

interface InternalState {
  feedPromise: Promise<FeedEvent[]>
  response: Response | null
}

type EventInput = any // TODO

export const eventSourceDef = {

  parseMeta(refined: { url: string, format: string }) {
    if (refined.url && refined.format === 'ics') {
      return {
        url: refined.url,
        format: 'ics',
      }
    }
    return null
  },

  fetch(
    arg: {
      isRefetch: boolean
      range: DateRange
      eventSource: {
        meta: ICalFeedMeta
      }
      context: {
        dateEnv: DateEnv
        options: { eventTimeZone?: string }
      }
    },
    successCallback, // any
    errorCallback, // any
  ) {
    let meta: ICalFeedMeta = arg.eventSource.meta
    let { internalState } = meta
    let { dateEnv, options } = arg.context

    /*
    NOTE: isRefetch is a HACK. we would do the recurring-expanding in a separate plugin hook
    */
    if (!internalState || arg.isRefetch) {
      internalState = meta.internalState = {
        response: null,
        feedPromise: fetch(
          meta.url,
          { method: 'GET' },
        ).then((response) => {
          return response.text().then((icsText) => {
            internalState.response = response
            // floating times are in `eventTimeZone`, which defaults to the calendar's for fetched events. A change of
            // either fetches again
            return parseFeed(icsText, dateEnv, dateEnv.getTimeZone(options.eventTimeZone || dateEnv.timeZone))
          })
        }),
      }
    }

    internalState.feedPromise.then(
      (feedEvents) => {
        successCallback({
          rawEvents: buildRawEvents(feedEvents, arg.range, dateEnv),
          response: internalState.response,
        })
      },
      errorCallback,
    )
  },
}

function buildRawEvents(feedEvents: FeedEvent[], range: DateRange, dateEnv: DateEnv): EventInput[] {
  let clock = dateEnv.getTimeZone(dateEnv.timeZone)

  // a day more on each side
  let rangeStartMs = clock.toZoned(range.start - MS_PER_DAY as PlainMs)
  let rangeEndMs = clock.toZoned(range.end + MS_PER_DAY as PlainMs)

  return expandFeed(feedEvents, rangeStartMs, rangeEndMs).map(({ event, isAllDay, startMs, endMs, hasEnd }) => ({
    ...buildNonDateProps(event),
    allDay: isAllDay,
    start: formatDate(startMs, isAllDay),
    end: hasEnd ? formatDate(endMs, isAllDay) : null,
  }))
}

function formatDate(ms: number, isDay: boolean): string {
  let str = new Date(ms).toISOString()
  return isDay ? str.slice(0, 10) : str.slice(0, 19) + 'Z' // without milliseconds, which iCalendar doesn't have
}

function buildNonDateProps(iCalEvent: ICAL.Event): EventInput {
  return {
    title: iCalEvent.summary,
    url: extractEventUrl(iCalEvent),
    extendedProps: {
      location: iCalEvent.location,
      organizer: iCalEvent.organizer,
      description: iCalEvent.description,
    },
  }
}

function extractEventUrl(iCalEvent: ICAL.Event): string {
  let urlProp = iCalEvent.component.getFirstProperty('url')
  return urlProp ? urlProp.getFirstValue() as string : ''
}
