import * as rruleLib from 'rrule'
import type { DateEnv } from '@fullcalendar/core/protected-api'
import type { RuleDate, RuleInput, RuleSetInput } from './recurring-type'

/*
Reads a rule written as iCalendar lines:

  DTSTART;TZID=America/New_York:20260105T210000
  RRULE:FREQ=WEEKLY;UNTIL=20260301T000000Z
  EXDATE;TZID=America/New_York:20260112T210000,20260119T210000

rrule.js reads what's in an RRULE, except for dates: it loses whether they have a time, a Z or a time zone
*/
export function parseRRuleString(str: string, dateEnv: DateEnv): RuleSetInput {
  let set: RuleSetInput = { rules: [], rdates: [], exrules: [], exdates: [] }

  for (let line of str.trim().split(/\s+/)) {
    let [, name, params, value] = line.match(/^(?:([A-Z-]+)(;[^:]*)?:)?(.*)$/i)
    let [, tzid] = /;TZID="?([^;"]+)/i.exec(params) || []
    let parseDates = () => value.split(',').map((text): RuleDate => {
      let date = parseDate(text, dateEnv)
      return date.isTimeUnspecified ? date : { ...date, tzid } // a day is the same in every time zone
    })

    switch (name ? name.toUpperCase() : 'RRULE') {
      case 'DTSTART':
        set.start = parseDate(value, dateEnv)
        set.tzid = tzid
        break
      case 'RRULE':
        pushRule(value, set.rules, set, dateEnv)
        break
      case 'EXRULE':
        pushRule(value, set.exrules, set, dateEnv)
        break
      case 'RDATE':
        set.rdates.push(...parseDates())
        break
      case 'EXDATE':
        set.exdates.push(...parseDates())
        break
      default:
        throw new Error(`Unsupported rrule line: ${line}`)
    }
  }

  return set
}

// `text` is like FREQ=WEEKLY;BYDAY=MO
function pushRule(text: string, rules: RuleInput[], set: RuleSetInput, dateEnv: DateEnv): void {
  let until: RuleDate | null = null

  let parts = text.split(';').filter((part) => {
    let [key, value] = part.split('=')

    switch (key.toUpperCase()) {
      case 'UNTIL':
        until = parseDate(value, dateEnv)
        return false
      case 'DTSTART': // not standard, but rrule.js accepts it. The string's first one is for all rules
        set.start ||= parseDate(value, dateEnv)
        return false
    }
    return true
  })

  if (parts.length) {
    rules.push({ options: rruleLib.RRule.parseString(parts.join(';')), until })
  }
}

function parseDate(text: string, dateEnv: DateEnv): RuleDate {
  let date = dateEnv.createMarkerMeta(text)

  if (!date) {
    throw new Error(`Invalid date in an rrule: ${text}`)
  }
  if (date.offset) {
    throw new Error(
      `An rrule string can't have a date with an offset: ${text}. ` +
      'Use a time zone instead, like DTSTART;TZID=America/New_York:20260105T210000',
    )
  }
  return date
}
