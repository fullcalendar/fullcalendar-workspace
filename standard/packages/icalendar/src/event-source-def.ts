import ICAL from 'ical.js'
import type { DateMarker, DateRange } from '@fullcalendar/core/protected-api'
import { IcalExpander } from './ical-expander/IcalExpander'

export interface ICalFeedMeta {
  url: string
  format: 'ics', // for EventSourceApi
  internalState?: InternalState // HACK. TODO: use classes in future
}

interface InternalState {
  iCalExpanderPromise: Promise<IcalExpander>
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
    },
    successCallback, // any
    errorCallback, // any
  ) {
    let meta: ICalFeedMeta = arg.eventSource.meta
    let { internalState } = meta

    /*
    NOTE: isRefetch is a HACK. we would do the recurring-expanding in a separate plugin hook,
    but we couldn't leverage built-in allDay-guessing, among other things.
    */
    if (!internalState || arg.isRefetch) {
      internalState = meta.internalState = {
        response: null,
        iCalExpanderPromise: fetch(
          meta.url,
          { method: 'GET' },
        ).then((response) => {
          return response.text().then((icsText) => {
            internalState.response = response
            return new IcalExpander({
              ics: icsText,
              skipInvalidDates: true,
            })
          })
        }),
      }
    }

    internalState.iCalExpanderPromise.then(
      (iCalExpander) => {
        successCallback({
          rawEvents: expandICalEvents(iCalExpander, arg.range),
          response: internalState.response,
        })
      },
      errorCallback,
    )
  },
}

function expandICalEvents(iCalExpander: IcalExpander, range: DateRange): EventInput[] {
  // expand the range. because our `range` is timeZone-agnostic UTC
  // or maybe because ical.js always produces dates in local time? i forget
  let rangeStart = markerToUtcDate(range.start, -1)
  let rangeEnd = markerToUtcDate(range.end, 1)

  let iCalRes = iCalExpander.between(rangeStart, rangeEnd) // end inclusive. will give extra results
  let expanded: EventInput[] = []

  // TODO: instead of using startDate/endDate.toString to communicate allDay,
  // we can query startDate/endDate.isDate. More efficient to avoid formatting/reparsing.

  // single events
  for (let iCalEvent of iCalRes.events) {
    expanded.push({
      ...buildNonDateProps(iCalEvent),
      start: iCalEvent.startDate.toString(),
      end: (specifiesEnd(iCalEvent) && iCalEvent.endDate)
        ? iCalEvent.endDate.toString()
        : null,
    })
  }

  // recurring event instances
  for (let iCalOccurence of iCalRes.occurrences) {
    let iCalEvent = iCalOccurence.item
    expanded.push({
      ...buildNonDateProps(iCalEvent),
      start: iCalOccurence.startDate.toString(),
      end: (specifiesEnd(iCalEvent) && iCalOccurence.endDate)
        ? iCalOccurence.endDate.toString()
        : null,
    })
  }

  return expanded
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

function specifiesEnd(iCalEvent: ICAL.Event) {
  return Boolean(iCalEvent.component.getFirstProperty('dtend')) ||
    Boolean(iCalEvent.component.getFirstProperty('duration'))
}

// a marker's reading in a Date's UTC fields, moved by whole days. Years 0 to 99, which Date.UTC
// reads as 1900s, go 400 years later and back: the Gregorian calendar repeats every 400 years
function markerToUtcDate(m: DateMarker, days = 0): Date {
  let isShifted = m.year >= 0 && m.year < 100
  let year = m.year + (isShifted ? 400 : 0)
  let ms = Date.UTC(year, m.month - 1, m.day + days, m.hour, m.minute, m.second, m.millisecond)
  return new Date(isShifted ? ms - MS_PER_400_YEARS : ms)
}

const MS_PER_400_YEARS = 146097 * 86400000
