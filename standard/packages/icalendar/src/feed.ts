import ICAL from 'ical.js'
import type { DateEnv, PlainMs, TimeZone } from '@fullcalendar/core/protected-api'

/*
Reads the events of an iCalendar feed, as the standard says (RFC 5545). ical.js parses the feed and repeats the
rules, on the clock of each event's DTSTART. Its own time zone math is only right outside of clock changes, and
knows only the time zones that the feed describes. So each date gets a time zone from here, and then ical.js's
`toUnixTime` and comparisons are right too
*/

// a single event, or the first of those that repeat
export interface FeedEvent {
  event: ICAL.Event
  exceptions: Map<number, ICAL.Event> // events that replace an occurrence, by the moment it would've started
  excluded: Set<number | string> // the moments, or whole days, of EXDATEs
}

export interface Occurrence {
  event: ICAL.Event // that it's from, which may be an exception
  isAllDay: boolean
  startMs: number // the moment, or for all-day events, midnight as if in UTC
  endMs: number
}

const MS_PER_DAY = 86400000
const MAX_ITERATIONS = 1000 // for each event

export function parseFeed(ics: string, dateEnv: DateEnv): FeedEvent[] {
  let root = new ICAL.Component(ICAL.parse(ics))
  let getZone = buildZoneGetter(root, dateEnv)
  let components = root.getAllSubcomponents('vevent').filter((component) => {
    try {
      setZones(component, getZone)
      return true
    } catch { // has an invalid date
      return false
    }
  })
  let isException = (component: ICAL.Component) => component.hasProperty('recurrence-id')
  let exceptions = components.filter(isException)

  return components.filter((component) => !isException(component)).map((component) => {
    let uid = component.getFirstPropertyValue('uid')
    let event = new ICAL.Event(component, {
      exceptions: exceptions.filter((exception) => exception.getFirstPropertyValue('uid') === uid),
    })

    return {
      event,
      exceptions: new Map(Object.values(event.exceptions).map((exception) => [
        exception.recurrenceId.toUnixTime(),
        exception,
      ])),
      excluded: new Set(component.getAllProperties('exdate').flatMap(getTimes).map((date) => (
        date.isDate ? date.toString() : date.toUnixTime()
      ))),
    }
  })
}

// those that touch the range
export function expandFeed(feedEvents: FeedEvent[], rangeStartMs: number, rangeEndMs: number): Occurrence[] {
  let res: Occurrence[] = []

  function add(event: ICAL.Event, start: ICAL.Time): void {
    let occurrence = buildOccurrence(event, start)
    let { isAllDay, startMs, endMs } = occurrence

    if (startMs <= rangeEndMs && endMs - (isAllDay ? 1 : 0) >= rangeStartMs) {
      res.push(occurrence)
    }
  }

  for (let { event, exceptions, excluded } of feedEvents) {
    if (!event.isRecurring()) {
      add(event, event.startDate)
      continue
    }

    // an exception can be in the range when what it replaces is after it
    let lastTime = Math.max(rangeEndMs / 1000, ...exceptions.keys())
    let seen = new Set<number>() // when a clock change skips an hour, two starts can be the same moment
    let iterator = event.iterator()
    let isRule = event.component.hasProperty('rrule')

    for (let i = 0; i < MAX_ITERATIONS; i++) {
      let start = i || isRule ? iterator.next() : event.startDate // with only RDATEs, ical.js leaves it out
      let time = start && start.toUnixTime()

      if (!start || time > lastTime) {
        break
      }
      if (seen.has(time) || excluded.has(time) || excluded.has(start.toString().slice(0, 10))) {
        continue
      }
      seen.add(time)

      let exception = exceptions.get(time)

      if (exception) {
        add(exception, exception.startDate)
      } else {
        let { item, startDate } = event.getOccurrenceDetails(start) // for an exception to all that follow
        add(item, startDate)
      }
    }
  }

  return res
}

function buildOccurrence(event: ICAL.Event, start: ICAL.Time): Occurrence {
  let { component } = event
  let isAllDay = start.isDate
  let endDate = component.getFirstPropertyValue('dtend') as ICAL.Time | null
  let duration = component.getFirstPropertyValue('duration') as ICAL.Duration | null
  let end = start.clone()
  let endSeconds = 0

  if (endDate) {
    // "the same exact duration will apply to all the members of the generated recurrence set" (3.8.5.3)
    endSeconds = endDate.toUnixTime() - event.startDate.toUnixTime()
  } else if (duration) {
    // days go by the clock, then the time is real time (3.3.6)
    let sign = duration.isNegative ? -1 : 1
    end.adjust(sign * (duration.weeks * 7 + duration.days), 0, 0, 0)
    endSeconds = sign * (duration.hours * 3600 + duration.minutes * 60 + duration.seconds)
  } else if (isAllDay) {
    endSeconds = MS_PER_DAY / 1000
  }

  return {
    event,
    isAllDay,
    startMs: start.toUnixTime() * 1000,
    endMs: (end.toUnixTime() + endSeconds) * 1000,
  }
}

// Time zones
// -------------------------------------------------------------------------------------------------

type ZoneGetter = (date: ICAL.Time, tzid: string | undefined) => ICAL.Timezone

// throws an error if a date is invalid
function setZones(component: ICAL.Component, getZone: ZoneGetter): void {
  let start = component.getFirstPropertyValue('dtstart') as ICAL.Time

  for (let name of ['dtstart', 'dtend', 'recurrence-id', 'rdate', 'exdate']) {
    for (let property of component.getAllProperties(name)) {
      for (let date of getTimes(property)) {
        if (start.isDate) {
          date.zone = ICAL.Timezone.localTimezone // days have no time zone. ical.js reads them as if in UTC
        } else if (date.isDate) {
          date.zone = start.zone
        } else {
          date.zone = getZone(date, property.getFirstParameter('tzid'))
        }
      }
    }
  }

  for (let property of component.getAllProperties('rrule')) {
    let { until } = property.getFirstValue() as ICAL.Recur

    if (until && until.zone === ICAL.Timezone.localTimezone) {
      until.zone = start.zone
    }
  }
}

function buildZoneGetter(root: ICAL.Component, dateEnv: DateEnv): ZoneGetter {
  let calendarZone = dateEnv.getTimeZone(dateEnv.timeZone)
  let zones = new Map<string, ICAL.Timezone>()

  for (let component of root.getAllSubcomponents('vtimezone')) {
    let feedZone = new ICAL.Timezone(component)
    let { tzid } = feedZone

    // the feed describes its time zones, but often only for some years. So for a name like America/New_York,
    // our own data is better. Not for one like EST, which may be described with daylight saving
    if (tzid && !(tzid.includes('/') && getNamedZone(tzid, dateEnv))) {
      zones.set(tzid, buildZone(tzid, (reading) => getFeedZoneOffset(feedZone, reading)))
    }
  }

  return ({ zone }, tzid = '') => {
    if (zone === ICAL.Timezone.utcTimezone) {
      return zone
    }

    // without a description, the TZID may be a name we know. Otherwise, it's the calendar's clock
    if (!zones.has(tzid)) {
      let timeZone = tzid && getNamedZone(tzid, dateEnv) || calendarZone
      zones.set(tzid, buildZone(tzid, (reading) => (reading - timeZone.toZoned(reading)) / 1000))
    }

    return zones.get(tzid)
  }
}

function buildZone(tzid: string, getOffset: (reading: PlainMs) => number): ICAL.Timezone {
  let zone = new ICAL.Timezone({ tzid })
  zone.utcOffset = ({ year, month, day, hour, minute, second }) => (
    getOffset(Date.UTC(year, month - 1, day, hour, minute, second) as PlainMs)
  )
  return zone
}

function getNamedZone(tzid: string, dateEnv: DateEnv): TimeZone | null {
  let timeZone = dateEnv.getTimeZone(tzid)

  try {
    timeZone.toZoned(0 as PlainMs)
    return timeZone
  } catch { // not a name of a time zone
    return null
  }
}

/*
The offset at a clock reading, in seconds. For one that's repeated or skipped by a clock change, the standard
wants the offset from before the change (3.3.5), but ical.js gives the one from after. So it's asked about a
reading that's earlier by the length of the change, which is only after the change if this one really is
*/
function getFeedZoneOffset(zone: ICAL.Timezone, reading: PlainMs): number {
  let getOffset = (ms: number) => zone.utcOffset(ICAL.Time.fromJSDate(new Date(ms), true))
  let change = getOffset(reading + MS_PER_DAY) - getOffset(reading - MS_PER_DAY)

  return getOffset(reading - Math.abs(change) * 1000)
}

function getTimes(property: ICAL.Property): ICAL.Time[] {
  return property.getValues().filter((value) => value instanceof ICAL.Time)
}
