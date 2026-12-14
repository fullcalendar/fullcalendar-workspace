import { EventDef } from './event-def'
import { EventInstance } from './event-instance'
import { buildDatesFromStart } from './default-event-end'
import { DateRange } from '../datelib/date-range'
import { DateValueRange, toZonedRange } from '../datelib/date-value'
import { DateEnv } from '../datelib/env'
import { Duration } from '../datelib/duration'
import { PlainMs } from '../datelib/marker'
import { EventStore } from './event-store'
import { CalendarContext } from '../context/CalendarContext'
import { filterHash, keepEqualValues, isItemEqual } from '../util/object'
import { EventRefined } from './event-parse'

/*
The plugin system for defining how a recurring event is expanded into individual instances.
*/

export interface ParsedRecurring<RecurringData> {
  typeData: RecurringData
  allDayGuess: boolean | null
  duration: Duration | null // signals hasEnd
}

export interface RecurringType<RecurringData> {
  parse: (refined: EventRefined, dateEnv: DateEnv) => ParsedRecurring<RecurringData> | null // TODO: rename to post-process or something
  expand: (typeData: any, framingRange: DateRange, dateEnv: DateEnv) => PlainMs[]
}

export function parseRecurring(
  refined: EventRefined,
  defaultAllDay: boolean | null,
  dateEnv: DateEnv,
  recurringTypes: RecurringType<any>[],
) {
  for (let i = 0; i < recurringTypes.length; i += 1) {
    let parsed = recurringTypes[i].parse(refined, dateEnv)

    if (parsed) {
      let { allDay } = refined
      if (allDay == null) {
        allDay = defaultAllDay
        if (allDay == null) {
          allDay = parsed.allDayGuess
          if (allDay == null) {
            allDay = false
          }
        }
      }

      return {
        allDay,
        duration: parsed.duration,
        typeData: parsed.typeData,
        typeId: i,
      }
    }
  }

  return null
}

/*
An occurrence is named by its event and its start, so it has the same id, and is the same object, however
often the event is expanded: its element, its selection and an EventApi object for it stay across navigation.
`keepsEdits`: those already in the store also stay at the dates the API or a drag gave them
*/
export function expandRecurring(
  eventStore: EventStore,
  framingRange: DateRange,
  context: CalendarContext,
  keepsEdits?: boolean,
): EventStore {
  let { defs, instances } = eventStore
  let nameCnts: { [name: string]: number } = {}

  // remove existing recurring instances
  // TODO: bad. always expand events as a second step
  instances = filterHash(instances, (instance: EventInstance) => !defs[instance.defId].recurringDef)

  for (let defId in defs) {
    if (defs[defId].recurringDef) {
      for (let { range } of expandRecurringDef(defs[defId], framingRange, context)) {
        let name = `${defId}:${range.start}`
        let repeatCnt = nameCnts[name] || 0 // a rule may give several all-day ones on one day
        let instanceId = repeatCnt ? `${name}:${repeatCnt}` : name

        nameCnts[name] = repeatCnt + 1
        instances[instanceId] = (keepsEdits && eventStore.instances[instanceId]) || { instanceId, defId, range }
      }
    }
  }

  return { defs, instances: keepEqualValues(eventStore.instances, instances, isItemEqual) }
}

// the dates of a recurring event's occurrences
export function expandRecurringDef(def: EventDef, framingRange: DateRange, context: CalendarContext): DateValueRange[] {
  let { dateEnv, options, pluginHooks } = context
  let { allDay } = def
  let { typeId, typeData, duration } = def.recurringDef

  if (!def.hasEnd || !duration) { // setAllDay may have cleared the end
    duration = allDay ? options.defaultAllDayEventDuration : options.defaultTimedEventDuration
  }

  return pluginHooks.recurringTypes[typeId].expand(
    typeData,
    {
      start: dateEnv.subtract(framingRange.start, duration), // for when event starts before framing range and goes into
      end: framingRange.end,
    },
    (allDay && typeData.dateEnv) || dateEnv, // an all-day one is on the same day in every time zone
  ).map((start) => (
    allDay
      ? buildDatesFromStart({ kind: 'plain', ms: start }, allDay, duration, context)
      : {
        kind: 'zoned',
        range: toZonedRange({ kind: 'plain', range: { start, end: dateEnv.add(start, duration) } }, dateEnv.zone),
      }
  ))
}
