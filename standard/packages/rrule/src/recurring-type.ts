import * as rruleLib from 'rrule' // see https://github.com/jakubroztocil/rrule/issues/548
import type {
  DateInput,
  DateEnv,
  DateRange,
  DateValue,
  ParsedDate,
  PlainMs,
  TimeZone,
  ZonedMs,
} from '@fullcalendar/core/protected-api'
import { RRuleInput, RRuleInputObject } from './event-refiners'
import { parseRRuleString } from './rrule-string'

/*
As the iCalendar standard says (RFC 5545), a rule repeats on one clock: the one its DTSTART names, or else the
calendar's. Then each result is a moment, in that clock's time zone. rrule.js does the first part. Its dates
have readings of the clock in their UTC fields
*/
interface Rule {
  rrule: rruleLib.RRule // its UNTIL is a day late
  clock: TimeZone
  until: ZonedMs | null // the real one
}

export interface EventRRuleData {
  clock: TimeZone
  isExact: boolean // the clock is named, so the starts are moments, not readings of the calendar's clock
  rules: Rule[]
  rdates: DateValue[]
  exrules: Rule[]
  exdates: ZonedMs[]
}

// a date as it's written in a rule
export type RuleDate = ParsedDate & {
  tzid?: string
  isDateObject?: boolean // its UTC fields are a reading, as rrule.js has it. It doesn't tell whether it has a time
}

// a rule as it's written. `start` and `tzid` only if it has its own
export interface RuleInput {
  options: Partial<rruleLib.Options>
  start?: RuleDate | null
  tzid?: string | null
  until?: RuleDate | null
}

export interface RuleSetInput {
  start?: RuleDate | null
  tzid?: string | null
  rules: RuleInput[]
  rdates: RuleDate[]
  exrules: RuleInput[]
  exdates: RuleDate[]
}

const MS_PER_DAY = 86400000

export const recurringType = {
  inputs: ['rrule', 'exrule', 'exdate'],

  parse(
    { rrule, exrule, exdate, duration }: {
      rrule?: RRuleInput
      exrule?: RRuleInputObject | RRuleInputObject[]
      exdate?: DateInput | DateInput[]
      duration?: any
    },
    dateEnv: DateEnv,
    calendarClock: TimeZone,
  ) {
    if (rrule == null) {
      return null
    }

    let input: RuleSetInput

    if (typeof rrule === 'string') {
      input = parseRRuleString(rrule, dateEnv)
    } else {
      let rule = parseRuleObject(rrule, dateEnv)
      input = { start: rule.start, tzid: rule.tzid, rules: [rule], rdates: [], exrules: [], exdates: [] }
    }

    for (let exruleInput of toArray(exrule)) {
      input.exrules.push(parseRuleObject(exruleInput, dateEnv))
    }
    for (let exdateInput of toArray(exdate)) {
      input.exdates.push(parseDate(exdateInput, dateEnv))
    }

    input.exdates = input.exdates.filter(Boolean) // without the invalid

    let typeData = buildRuleData(input, dateEnv, calendarClock)

    return {
      typeData,
      clock: typeData.clock.id,
      allDayGuess: ![
        input.start,
        ...input.exdates,
        ...[...input.rules, ...input.exrules].flatMap((rule) => [rule.start, rule.until]),
      ].some((date) => date && !date.isTimeUnspecified),
      duration,
    }
  },

  // the range is on the rule's clock
  expand({ clock, isExact, rules, rdates, exrules, exdates }: EventRRuleData, range: DateRange): DateValue[] {
    let starts: [ZonedMs, DateValue][] = [] // each with its moment. A start can be here twice
    let excluded = new Set(exdates)

    for (let rule of rules) {
      for (let [zonedMs, plainMs] of expandRule(rule, range, clock)) {
        starts.push([zonedMs, isExact ? { kind: 'zoned', ms: zonedMs } : { kind: 'plain', ms: plainMs }])
      }
    }

    for (let rdate of rdates) {
      let zonedMs = rdate.kind === 'zoned' ? rdate.ms : clock.toZoned(rdate.ms)
      let plainMs = clock.toPlain(zonedMs)

      if (plainMs >= range.start && plainMs < range.end) {
        starts.push([zonedMs, rdate])
      }
    }

    // TODO: exrule is deprecated. what to do? (https://icalendar.org/iCalendar-RFC-5545/a-3-deprecated-features.html)
    for (let exrule of exrules) {
      for (let [zonedMs] of expandRule(exrule, range, clock)) {
        excluded.add(zonedMs)
      }
    }

    return starts
      .filter(([zonedMs]) => !excluded.has(zonedMs))
      .sort(([zonedMs0], [zonedMs1]) => zonedMs0 - zonedMs1)
      .map(([, start]) => start)
  },
}

function buildRuleData(input: RuleSetInput, dateEnv: DateEnv, calendarClock: TimeZone): EventRRuleData {
  let { start } = input
  let namedClock = getNamedClock(input, dateEnv)
  let clock = namedClock || calendarClock

  // with a start that's a moment, and no time zone, other Date objects are moments too
  let dateObjectClock = start && start.kind === 'zoned' && !input.tzid ? dateEnv.getTimeZone('UTC') : clock

  let toMoment = (date: RuleDate, ruleClock: TimeZone): ZonedMs => {
    // days have no moments to compare with, so it's what the text reads (ex: UNTIL=20260110T235959Z)
    if (isDay(start) && date.kind === 'zoned') {
      return ruleClock.toZoned(date.ms + date.offset * 60000 as PlainMs)
    }
    if (date.kind === 'zoned') {
      return date.ms
    }
    if (date.tzid) {
      return dateEnv.getTimeZone(date.tzid).toZoned(date.ms)
    }
    return (date.isDateObject ? dateObjectClock : ruleClock).toZoned(date.ms)
  }

  let buildRule = (rule: RuleInput): Rule => {
    let ruleStart = rule.start || start
    let ruleClock = rule.start && getNamedClock(rule, dateEnv) || clock
    let until = rule.until ? toMoment(rule.until, ruleClock) : null

    return {
      rrule: new rruleLib.RRule({
        ...rule.options,
        dtstart: ruleStart && new Date(ruleStart.kind === 'zoned' ? ruleClock.toPlain(ruleStart.ms) : ruleStart.ms),
        until: until === null ? null : new Date(ruleClock.toPlain(until) + MS_PER_DAY),
      }),
      clock: ruleClock,
      until,
    }
  }

  return {
    clock,
    isExact: Boolean(namedClock),
    rules: input.rules.map(buildRule),
    rdates: input.rdates.map((date) => (
      namedClock || date.tzid || date.kind === 'zoned'
        ? { kind: 'zoned', ms: toMoment(date, clock) }
        : { kind: 'plain', ms: date.ms as PlainMs }
    )),
    exrules: input.exrules.map(buildRule),
    exdates: input.exdates.map((date) => toMoment(date, clock)),
  }
}

// the clock that a rule's start names. A day is the same in every time zone, so it doesn't name one
function getNamedClock({ start, tzid }: RuleInput | RuleSetInput, dateEnv: DateEnv): TimeZone | null {
  if (tzid && !isDay(start)) {
    return dateEnv.getTimeZone(tzid)
  }
  return start && start.offset != null ? dateEnv.getTimeZone(start.offset) : null
}

function isDay(date: RuleDate | null | undefined): boolean {
  return Boolean(date && date.isTimeUnspecified && !date.isDateObject)
}

// a rule's results in a range that's on another clock, each as a moment and as the rule's reading
function expandRule({ rrule, clock, until }: Rule, range: DateRange, rangeClock: TimeZone): [ZonedMs, PlainMs][] {
  let toRuleClock = (ms: PlainMs) => new Date(clock === rangeClock ? ms : clock.toPlain(rangeClock.toZoned(ms)))

  return rrule
    .between(toRuleClock(range.start), toRuleClock(range.end))
    .map((date): [ZonedMs, PlainMs] => {
      let plainMs = date.valueOf() as PlainMs
      return [clock.toZoned(plainMs), plainMs]
    })
    .filter(([zonedMs]) => until === null || zonedMs <= until)
}

function parseRuleObject(input: RRuleInputObject, dateEnv: DateEnv): RuleInput {
  let { dtstart, until, tzid, ...options } = input

  return {
    options: {
      ...options,
      freq: convertConstant(options.freq),
      wkst: options.wkst == null
        ? (dateEnv.weekDow - 1 + 7) % 7 // convert Sunday-first to Monday-first
        : convertConstant(options.wkst),
      byweekday: convertConstants(options.byweekday),
    },
    start: parseDate(dtstart, dateEnv),
    tzid,
    until: parseDate(until, dateEnv),
  }
}

function parseDate(input: DateInput | null | undefined, dateEnv: DateEnv): RuleDate | null {
  if (input == null) {
    return null
  }
  if (typeof input === 'string' || Array.isArray(input)) {
    return dateEnv.createMarkerMeta(input)
  }
  return { kind: 'plain', ms: input.valueOf() as PlainMs, isTimeUnspecified: true, isDateObject: true }
}

function toArray<Item>(input: Item | Item[] | null | undefined): Item[] {
  return [].concat(input ?? [])
}

function convertConstants(input): any {
  if (Array.isArray(input)) {
    return input.map(convertConstant)
  }
  return convertConstant(input)
}

function convertConstant(input): any {
  if (typeof input === 'string') {
    return rruleLib.RRule[input.toUpperCase()]
  }
  return input
}
