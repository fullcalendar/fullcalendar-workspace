import * as rruleLib from 'rrule' // see https://github.com/jakubroztocil/rrule/issues/548
import type {
  DateInput,
  DateEnv,
  DateRange,
  DateMarker,
  DateMarkerMeta,
} from '@fullcalendar/core/protected-api'
import { RRuleInputObject } from './event-refiners'

export interface EventRRuleData {
  rruleSet: rruleLib.RRuleSet

  // if a timezone in dtstart (only Z allowed), it's implicitly stored in the rruleSet
  // if NOT, we need to record the original timezone here
  dateEnv?: DateEnv
}

export const recurringType = {
  parse(eventProps: any, dateEnv: DateEnv) {
    if (eventProps.rrule != null) {
      let eventRRuleData = parseEventRRule(eventProps, dateEnv)

      if (eventRRuleData) {
        return {
          typeData: {
            rruleSet: eventRRuleData.rruleSet,
            dateEnv: eventRRuleData.isTimeZoneSpecified ? undefined : dateEnv,
          },
          allDayGuess: !eventRRuleData.isTimeSpecified,
          duration: eventProps.duration,
        }
      }
    }

    return null
  },
  expand(
    eventRRuleData: EventRRuleData,
    framingRange: DateRange,
    calendarDateEnv: DateEnv,
  ): DateMarker[] {
    return eventRRuleData.rruleSet.between(
      // Add one-day leeway since rrule lib only operates in UTC,
      // but the zoned variant of framingRange is not.
      // Also overcomes this rrule bug:
      // https://github.com/jakubroztocil/rrule/issues/84)
      markerToUtcDate(framingRange.start, -1),
      markerToUtcDate(framingRange.end, 1),
    ).map((date) => {
      let { dateEnv } = eventRRuleData

      return calendarDateEnv.createMarker(
        dateEnv
          // a floating rule's date holds the reading in the original time zone in its UTC fields
          ? dateEnv.toDate(dateEnv.createMarker(utcDateToArray(date)))
          : date, // an exact instant (the rule's dates gave a time zone)
      )
    })
  },
}

function parseEventRRule(eventProps: any, dateEnv: DateEnv) {
  let rruleSet: rruleLib.RRuleSet
  let isTimeSpecified = false
  let isTimeZoneSpecified = false

  if (typeof eventProps.rrule === 'string') {
    let res = parseRRuleString(eventProps.rrule, dateEnv)
    rruleSet = res.rruleSet
    isTimeSpecified = res.isTimeSpecified
    isTimeZoneSpecified = res.isTimeZoneSpecified
  }

  if (typeof eventProps.rrule === 'object' && eventProps.rrule) { // non-null object
    let res = parseRRuleObject(eventProps.rrule, dateEnv)
    rruleSet = new rruleLib.RRuleSet()
    rruleSet.rrule(res.rrule)
    isTimeSpecified = res.isTimeSpecified
    isTimeZoneSpecified = res.isTimeZoneSpecified
  }

  // convery to arrays. TODO: general util?
  let exdateInputs: DateInput[] = [].concat(eventProps.exdate || [])
  let exruleInputs: RRuleInputObject[] = [].concat(eventProps.exrule || [])

  for (let exdateInput of exdateInputs) {
    if (typeof exdateInput === 'string') {
      let res = dateEnv.createMarkerMeta(exdateInput)
      isTimeSpecified = isTimeSpecified || !res.isTimeUnspecified
      isTimeZoneSpecified = isTimeZoneSpecified || res.instantMs !== undefined
      rruleSet.exdate(metaToRRuleDate(res))
    } else {
      rruleSet.exdate(exdateInput as Date) // as a non-string dtstart is. TODO: what about number timestamps?
    }
  }

  // TODO: exrule is deprecated. what to do? (https://icalendar.org/iCalendar-RFC-5545/a-3-deprecated-features.html)
  for (let exruleInput of exruleInputs) {
    let res = parseRRuleObject(exruleInput, dateEnv)
    isTimeSpecified = isTimeSpecified || res.isTimeSpecified
    isTimeZoneSpecified = isTimeZoneSpecified || res.isTimeZoneSpecified
    rruleSet.exrule(res.rrule)
  }

  return { rruleSet, isTimeSpecified, isTimeZoneSpecified }
}

function parseRRuleObject(rruleInput: RRuleInputObject, dateEnv: DateEnv) {
  let isTimeSpecified = false
  let isTimeZoneSpecified = false

  function processDateInput(dateInput: DateInput) {
    if (typeof dateInput === 'string') {
      let markerData = dateEnv.createMarkerMeta(dateInput)
      if (markerData) {
        isTimeSpecified = isTimeSpecified || !markerData.isTimeUnspecified
        isTimeZoneSpecified = isTimeZoneSpecified || markerData.instantMs !== undefined
        return metaToRRuleDate(markerData)
      }
      return null
    }
    return dateInput as Date // TODO: what about number timestamps?
  }

  let rruleOptions: Partial<rruleLib.Options> = {
    ...rruleInput,
    dtstart: processDateInput(rruleInput.dtstart),
    until: processDateInput(rruleInput.until),
    freq: convertConstant(rruleInput.freq),
    wkst: rruleInput.wkst == null
      ? (dateEnv.weekDow - 1 + 7) % 7 // convert Sunday-first to Monday-first
      : convertConstant(rruleInput.wkst),
    byweekday: convertConstants(rruleInput.byweekday),
  }

  return { rrule: new rruleLib.RRule(rruleOptions), isTimeSpecified, isTimeZoneSpecified }
}

function parseRRuleString(str, dateEnv: DateEnv) {
  let rruleSet = rruleLib.rrulestr(str, { forceset: true }) as rruleLib.RRuleSet
  let analysis = analyzeRRuleString(str, dateEnv)

  return { rruleSet, ...analysis }
}

function analyzeRRuleString(str, dateEnv: DateEnv) {
  let isTimeSpecified = false
  let isTimeZoneSpecified = false

  function processMatch(whole: string, introPart: string, datePart: string) {
    let result = dateEnv.createMarkerMeta(datePart)
    isTimeSpecified = isTimeSpecified || !result.isTimeUnspecified
    isTimeZoneSpecified = isTimeZoneSpecified || result.instantMs !== undefined
  }

  str.replace(/\b(DTSTART:)([^\n]*)/, processMatch)
  str.replace(/\b(EXDATE:)([^\n]*)/, processMatch)
  str.replace(/\b(UNTIL=)([^;\n]*)/, processMatch)

  return { isTimeSpecified, isTimeZoneSpecified }
}

/*
The date rrule works with: the exact instant when the input gave an offset, otherwise the wall-clock
reading in UTC fields (the marker as parsed)
*/
function metaToRRuleDate(meta: DateMarkerMeta): Date {
  return meta.instantMs != null ? new Date(meta.instantMs) : markerToUtcDate(meta.marker)
}

// a marker's reading in a Date's UTC fields, as rrule works with it, moved by whole days. Years 0 to 99, which Date.UTC
// reads as 1900s, go 400 years later and back: the Gregorian calendar repeats every 400 years
function markerToUtcDate(m: DateMarker, days = 0): Date {
  let isShifted = m.year >= 0 && m.year < 100
  let year = m.year + (isShifted ? 400 : 0)
  let ms = Date.UTC(year, m.month - 1, m.day + days, m.hour, m.minute, m.second, m.millisecond)
  return new Date(isShifted ? ms - MS_PER_400_YEARS : ms)
}

const MS_PER_400_YEARS = 146097 * 86400000

function utcDateToArray(date: Date): number[] {
  return [
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  ]
}

function convertConstants(input): number | null | number[] | null[] {
  if (Array.isArray(input)) {
    return input.map(convertConstant)
  }
  return convertConstant(input)
}

function convertConstant(input): number | null {
  if (typeof input === 'string') {
    return rruleLib.RRule[input.toUpperCase()]
  }
  return input
}
