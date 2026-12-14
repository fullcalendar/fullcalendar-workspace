import { EventDef } from './event-def'
import { EventInstance } from './event-instance'
import { buildDatesFromStart } from './default-event-end'
import { DateRange } from '../datelib/date-range'
import { DateValue, DateValueRange, dateValueRangesIntersect, toPlainRange, toZonedRange } from '../datelib/date-value'
import { DateEnv } from '../datelib/env'
import { Duration } from '../datelib/duration'
import { addDays } from '../datelib/marker'
import { TimeZone, getTimeZone } from '../datelib/time-zone'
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
  isClockDuration?: boolean // it says what the clock reads at the end. Otherwise, it's real time
  clock?: string // the time zone its rule is in, if it names one
}

export interface RecurringType<RecurringData> {
  inputs: string[] // the event's props that say when it recurs

  // `zone`: whose clock its dates are read on, unless they name another
  parse: (refined: EventRefined, dateEnv: DateEnv, zone: TimeZone) => ParsedRecurring<RecurringData> | null // TODO: rename to post-process or something

  // the starts in a range on the rule's clock: readings of it, or moments if it's a clock the rule named
  expand: (typeData: RecurringData, framingRange: DateRange) => DateValue[]
}

export interface RecurringDef {
  typeId: number
  typeData: any
  duration: Duration | null
  isClockDuration: boolean
  clock: string // a time zone
}

export function parseRecurring(
  refined: EventRefined,
  defaultAllDay: boolean | null,
  { dateEnv, pluginHooks: { recurringTypes } }: CalendarContext,
  zone: TimeZone,
): { allDay: boolean, recurringDef: RecurringDef, inputs: unknown[] } | null {
  for (let typeId = 0; typeId < recurringTypes.length; typeId += 1) {
    let { parse, inputs } = recurringTypes[typeId]
    let parsed = parse(refined, dateEnv, zone)

    if (parsed) {
      return {
        allDay: refined.allDay ?? defaultAllDay ?? parsed.allDayGuess ?? false,
        recurringDef: {
          typeId,
          typeData: parsed.typeData,
          duration: parsed.duration,
          isClockDuration: parsed.isClockDuration || false,
          clock: parsed.clock || zone.id,
        },
        inputs: inputs.map((name) => refined[name]),
      }
    }
  }

  return null
}

/*
An occurrence is named by its event and the start its rule gives, so it has the same id, and is the same
object, however often the event is expanded: its element, its selection and an EventApi object for it stay
across navigation, also when the event becomes all-day.
`keepsEdits`: those already in the store also stay at the dates the API or a drag gave them
*/
export function expandRecurring(
  eventStore: EventStore,
  framingRange: DateRange,
  context: CalendarContext,
  keepsEdits?: boolean,
): EventStore {
  let { defs, instances } = eventStore

  // remove existing recurring instances
  // TODO: bad. always expand events as a second step
  instances = filterHash(instances, (instance: EventInstance) => !defs[instance.defId].recurringDef)

  for (let defId in defs) {
    if (defs[defId].recurringDef) {
      for (let { name, dates } of expandRecurringDef(defs[defId], framingRange, context)) {
        let instanceId = `${defId}:${name}`

        instances[instanceId] = (keepsEdits && eventStore.instances[instanceId]) ||
          { instanceId, defId, range: dates.range }
      }
    }
  }

  return { defs, instances: keepEqualValues(eventStore.instances, instances, isItemEqual) }
}

// a recurring event's occurrences in a range on the calendar's clock
export function expandRecurringDef(
  def: EventDef,
  framingRange: DateRange,
  context: CalendarContext,
): { name: number, dates: DateValueRange }[] {
  let { dateEnv, options, pluginHooks } = context
  let { allDay } = def
  let { typeId, typeData, duration, isClockDuration, clock: clockId } = def.recurringDef
  let clock = getTimeZone(clockId)
  let zone = allDay ? getTimeZone(def.readIn) : dateEnv.zone // an all-day one is on the same days in every zone
  let framing: DateValueRange = { kind: 'plain', range: framingRange }
  let clockRange = clock === zone
    ? framingRange
    : toPlainRange({ kind: 'zoned', range: toZonedRange(framing, zone) }, clock)

  if (!def.hasEnd || !duration) { // setAllDay may have cleared the end
    duration = allDay ? options.defaultAllDayEventDuration : options.defaultTimedEventDuration
    isClockDuration = false
  }

  let starts = pluginHooks.recurringTypes[typeId].expand(typeData, {
    // for when it starts before the view and goes into it. And a day more, since daylight saving can make it
    // longer, or start later
    start: addDays(dateEnv.subtract(clockRange.start, duration), -1),
    end: addDays(clockRange.end, 1),
  })

  let moments = new Set<number>()
  let occurrences: { name: number, dates: DateValueRange }[] = []

  for (let start of starts) {
    let dates: DateValueRange = isClockDuration && !allDay && start.kind === 'plain'
      ? {
        kind: 'zoned',
        range: toZonedRange({ kind: 'plain', range: { start: start.ms, end: dateEnv.add(start.ms, duration) } }, clock),
      }
      : buildDatesFromStart(start, allDay, duration, context, allDay ? zone : clock)

    if (
      dateValueRangesIntersect(dates, framing, dateEnv.zone) &&
      (allDay || !moments.has(dates.range.start)) // an hour that's skipped is the same moment as the next
    ) {
      moments.add(dates.range.start)
      occurrences.push({ name: start.ms, dates })
    }
  }

  return occurrences
}
