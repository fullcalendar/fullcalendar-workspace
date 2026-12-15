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
  periods: Map<number, ICAL.Period> // of RDATEs that also say how long they last, by their start's moment
}

export interface Occurrence {
  event: ICAL.Event // that it's from, which may be an exception
  isAllDay: boolean
  startMs: number // the moment, or for all-day events, midnight as if in UTC
  endMs: number
  hasEnd: boolean // is the end from the feed?
}

// each date and duration can be missing
interface Span {
  start: ICAL.Time
  end: ICAL.Time | null
  duration: ICAL.Duration | null
}

const MS_PER_DAY = 86400000

// `zone`: of times that don't say theirs
export function parseFeed(ics: string, dateEnv: DateEnv, zone: TimeZone): FeedEvent[] {
  let root = new ICAL.Component(ICAL.parse(ics))
  let getZone = buildZoneGetter(root, dateEnv, zone)
  let components = root.getAllSubcomponents('vevent').filter((component) => {
    try {
      setZones(component, getZone)
      getSpan(component)
      return true
    } catch { // has an invalid date, or none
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
    let periods = new Map<number, ICAL.Period>()

    for (let property of component.getAllProperties('rdate')) {
      let values = property.getValues()

      for (let value of values) {
        if (value instanceof ICAL.Period) {
          periods.set(value.start.toUnixTime(), value)
        }
      }
      if (values[0] instanceof ICAL.Period) {
        property.setValues(values.map((period) => period.start)) // ical.js can't repeat an event with periods
      }
    }

    let excluded = component.getAllProperties('exdate').flatMap(getTimes)
    component.removeAllProperties('exdate') // ical.js only compares some of them, and stops after too many

    return {
      periods,
      event,
      exceptions: new Map(Object.values(event.exceptions).map((exception) => [
        exception.recurrenceId.toUnixTime(),
        exception,
      ])),
      excluded: new Set(excluded.map((date) => date.isDate ? date.toString() : date.toUnixTime())),
    }
  })
}

// those that touch the range
export function expandFeed(feedEvents: FeedEvent[], rangeStartMs: number, rangeEndMs: number): Occurrence[] {
  let res: Occurrence[] = []

  // only if it's in the range. Returns whether it is
  function add(event: ICAL.Event, start: ICAL.Time, span?: Span): boolean {
    let occurrence = buildOccurrence(event, start, span)
    let { isAllDay, startMs, endMs } = occurrence
    let isInRange = startMs <= rangeEndMs && endMs - (isAllDay ? 1 : 0) >= rangeStartMs

    if (isInRange) {
      res.push(occurrence)
    }
    return isInRange
  }

  function expand({ event, exceptions, excluded, periods }: FeedEvent): void {
    if (!event.isRecurring()) {
      add(event, event.startDate)
      return
    }

    // an exception can be in the range when what it replaces is after it. One to all that follow moves them too
    let shifts = [...exceptions.values()].filter((exception) => exception.modifiesFuture()).map((exception) => (
      exception.startDate.toUnixTime() - exception.recurrenceId.toUnixTime()
    ))
    let lastTime = Math.max(
      rangeEndMs / 1000 - Math.min(0, ...shifts) + (shifts.length && MS_PER_DAY / 1000), // clocks may change
      ...exceptions.keys(),
    )
    let added = new Set<number>() // when a clock change skips an hour, two starts can be the same moment
    let iterator = event.iterator()
    let isRule = event.component.hasProperty('rrule')

    // ical.js can only go through the occurrences from the first one, however old it is. There's no limit, because
    // then those in the range could be missing. Nothing is kept of those before it
    for (let i = 0; ; i++) {
      let start = i || isRule ? iterator.next() : event.startDate // with only RDATEs, ical.js leaves it out
      let time = start && start.toUnixTime()

      if (!start || (!(time <= lastTime) && i)) { // an RDATE can be before the event's start
        break
      }
      if (added.has(time) || excluded.has(time) || excluded.has(start.toString().slice(0, 10))) {
        continue
      }

      let exception = exceptions.get(time)
      let isAdded: boolean

      if (exception) {
        isAdded = add(exception, exception.startDate)
      } else {
        let item = exceptions.size ? event.getOccurrenceDetails(start).item : event // might be one to all that follow
        isAdded = add(item, item === event ? start : moveStart(start, item), periods.get(time))
      }
      if (isAdded) {
        added.add(time)
      }
    }
  }

  for (let feedEvent of feedEvents) {
    try {
      expand(feedEvent)
    } catch {
      // ical.js can't repeat it. The other events still show
    }
  }

  return res
}

/*
An occurrence's start, moved as far as the exception moves the one it's for, on the event's clock. If only one of
the two events is all-day, it's the exception's start instead, moved as far as the occurrences are apart
*/
function moveStart(start: ICAL.Time, { startDate, recurrenceId }: ICAL.Event): ICAL.Time {
  let [movable, target] = startDate.isDate === start.isDate ? [start, startDate] : [startDate, start]
  let ms = getReading(target, start.zone) - getReading(recurrenceId, start.zone)
  let res = movable.clone()
  res.adjust(Math.trunc(ms / MS_PER_DAY), 0, 0, (ms % MS_PER_DAY) / 1000) // only the days count for an all-day event
  return res
}

// throws an error if something is invalid or missing
function getSpan(component: ICAL.Component): Span {
  let start = component.getFirstPropertyValue('dtstart')
  let end = component.getFirstPropertyValue('dtend')
  let duration = component.getFirstPropertyValue('duration')

  if (
    !(start instanceof ICAL.Time) ||
    (end && !(end instanceof ICAL.Time)) ||
    (duration && !(duration instanceof ICAL.Duration))
  ) {
    throw new Error('Invalid dates')
  }

  return { start, end: end as ICAL.Time, duration: duration as ICAL.Duration }
}

function buildOccurrence(event: ICAL.Event, start: ICAL.Time, span = getSpan(event.component)): Occurrence {
  let { end: endDate, duration } = span
  let isAllDay = start.isDate
  let end = start.clone()
  let endSeconds = 0

  if (endDate) {
    // "the same exact duration will apply to all the members of the generated recurrence set" (3.8.5.3)
    endSeconds = endDate.toUnixTime() - span.start.toUnixTime()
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
    hasEnd: Boolean(endDate || duration),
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
        // an occurrence of a timed event can be replaced by an all-day one, and the other way around
        if (name === 'recurrence-id' ? date.isDate : start.isDate) {
          date.zone = ICAL.Timezone.localTimezone // days have no time zone. ical.js reads them as if in UTC
        } else if (date.isDate) {
          date.zone = start.zone
        } else {
          date.zone = getZone(date, property.getFirstParameter('tzid'))
        }
        if (Number.isNaN(date.toUnixTime())) { // the feed describes the time zone wrongly
          throw new Error('Invalid time zone')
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

function buildZoneGetter(root: ICAL.Component, dateEnv: DateEnv, floatingZone: TimeZone): ZoneGetter {
  let zones = new Map<string, ICAL.Timezone>()

  for (let component of root.getAllSubcomponents('vtimezone')) {
    let feedZone = new ICAL.Timezone(component)
    let { tzid } = feedZone

    if (!tzid || !component.getAllSubcomponents().length) {
      continue
    }

    // the feed describes its time zones, but often only for some years. So for a name like America/New_York,
    // our own data is better. Not for one like EST, which may be described with daylight saving
    if (!tzid.includes('/') || !getNamedZone(tzid, dateEnv)) {
      zones.set(tzid, buildZone(tzid, (reading) => getFeedZoneOffset(feedZone, reading)))
    }
  }

  return ({ zone }, tzid = '') => {
    if (zone === ICAL.Timezone.utcTimezone) {
      return zone
    }

    // without a description, the TZID may be a name we know. Otherwise, it's the clock of floating times
    if (!zones.has(tzid)) {
      let timeZone = tzid && getNamedZone(tzid, dateEnv) || floatingZone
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

// the clock reading, as if in UTC, in another time zone
function getReading(date: ICAL.Time, zone: ICAL.Timezone): number {
  let toMs = ({ year, month, day, hour, minute, second }: ICAL.Time) => (
    Date.UTC(year, month - 1, day, hour, minute, second)
  )

  if (date.zone === zone) {
    return toMs(date)
  }

  let ms = date.toUnixTime() * 1000
  let getOffsetMs = (reading: number) => zone.utcOffset(ICAL.Time.fromJSDate(new Date(reading), true)) * 1000
  let isRight = (reading: number) => reading - getOffsetMs(reading) === ms

  // the readings with the offsets from before and after a clock change that may be near. Just after a change,
  // it's the second, even if the first is right (it's skipped) or the second isn't (it's repeated)
  let before = ms + getOffsetMs(ms - MS_PER_DAY)
  let after = ms + getOffsetMs(ms + MS_PER_DAY)

  return isRight(before) && !isRight(after) ? before : after
}

function getTimes(property: ICAL.Property): ICAL.Time[] {
  return property.getValues().flatMap((value) => (
    value instanceof ICAL.Period ? [value.start, value.end] : value
  )).filter((value) => value instanceof ICAL.Time)
}
