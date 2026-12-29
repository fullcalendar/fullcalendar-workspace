import { EventDef } from './event-def'
import { EventInstance, getEventDates } from './event-instance'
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
  hasMoments?: boolean // other dates that are moments, such as when it ends, whose days depend on the zone
}

export interface RecurringType<RecurringData> {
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
  dayZone: string // the time zone that says which days its moments are on, if it's all-day
}

export function parseRecurring(
  refined: EventRefined,
  defaultAllDay: boolean | null,
  { dateEnv, pluginHooks: { recurringTypes } }: CalendarContext,
  zone: TimeZone,
): { allDay: boolean, hasEnd: boolean, needsZone: boolean, recurringDef: RecurringDef } | null {
  for (let typeId = 0; typeId < recurringTypes.length; typeId += 1) {
    let parsed = recurringTypes[typeId].parse(refined, dateEnv, zone)

    if (parsed) {
      let allDay = refined.allDay ?? defaultAllDay ?? parsed.allDayGuess ?? false

      return {
        allDay,
        hasEnd: Boolean(parsed.duration),
        // a time needs a zone to be a moment, and a moment needs one to be a day
        needsZone: allDay ? Boolean(parsed.clock || parsed.hasMoments) : !parsed.clock,
        recurringDef: {
          typeId,
          typeData: parsed.typeData,
          duration: parsed.duration,
          isClockDuration: parsed.isClockDuration || false,
          clock: parsed.clock || zone.id,
          dayZone: zone.id,
        },
      }
    }
  }

  return null
}

/*
An occurrence's id is its event's and the start its rule gives, so it's the same however often the event is
expanded: its element, its selection and an EventApi object for it stay across navigation, also when the
event becomes all-day.
`keepsEdits`: those already in the store also stay at the dates the API or a drag gave them.
With 'all', keep even those outside the range, adding only missing occurrences.
*/
export function expandRecurring(
  eventStore: EventStore,
  framing: DateValueRange,
  context: CalendarContext,
  keepsEdits?: boolean | 'all',
): EventStore {
  if (!framing.range) {
    return eventStore
  }
  let { defs, instances } = eventStore

  if (keepsEdits !== 'all') {
    // remove existing recurring instances, but those to keep that are still in the range: one that was moved may
    // be there though the rule's start isn't anymore
    instances = filterHash(instances, (instance: EventInstance) => {
      let def = defs[instance.defId]
      return !def.recurringDef ||
        (keepsEdits && dateValueRangesIntersect(getEventDates(def, instance), framing, context.dateEnv.zone))
    })
  }

  for (let defId in defs) {
    if (defs[defId].recurringDef) {
      for (let { instanceId, dates } of expandRecurringDef(defs[defId], framing, context)) {
        if (instances === eventStore.instances) {
          if (instances[instanceId]) {
            continue
          }
          instances = { ...instances }
        }
        instances[instanceId] = (keepsEdits && eventStore.instances[instanceId]) ||
          { instanceId, defId, range: dates.range }
      }
    }
  }

  if (instances === eventStore.instances) {
    return eventStore
  }
  return { defs, instances: keepEqualValues(eventStore.instances, instances, isItemEqual) }
}

// a recurring event's occurrences that touch a range
export function expandRecurringDef(
  def: EventDef,
  framing: DateValueRange,
  context: CalendarContext,
): { instanceId: string, dates: DateValueRange }[] {
  let { dateEnv, options, pluginHooks } = context
  let { allDay } = def
  let { typeId, typeData, duration, isClockDuration, clock: clockId, dayZone } = def.recurringDef
  let clock = getTimeZone(clockId)
  let zone = allDay ? getTimeZone(dayZone) : dateEnv.zone // an all-day one is on the same days in every zone

  if (allDay) {
    framing = { kind: 'plain', range: toPlainRange(framing, dateEnv.zone) }
  }

  let framingMoments: DateValueRange = { kind: 'zoned', range: toZonedRange(framing, zone) }
  let clockRange = toPlainRange(framingMoments, clock)

  if (!def.hasEnd || !duration) { // setAllDay may have cleared the end
    duration = allDay ? options.defaultAllDayEventDuration : options.defaultTimedEventDuration
    isClockDuration = false
  }

  let starts = pluginHooks.recurringTypes[typeId].expand(typeData, {
    // for when it starts before the view and goes into it. A day more, since daylight saving can make it
    // longer, or start later. And three more, since adding a month isn't the reverse of subtracting one
    start: addDays(dateEnv.subtract(clockRange.start, duration), -4),
    end: addDays(clockRange.end, 1),
  })

  let moments = new Set<number>()
  let occurrences: { instanceId: string, dates: DateValueRange }[] = []

  for (let start of starts) {
    let dates: DateValueRange = isClockDuration && !allDay && start.kind === 'plain'
      ? {
        kind: 'zoned',
        range: toZonedRange({ kind: 'plain', range: { start: start.ms, end: dateEnv.add(start.ms, duration) } }, clock),
      }
      : buildDatesFromStart(start, allDay, duration, context, allDay ? zone : clock)

    if (
      dateValueRangesIntersect(dates, allDay ? framing : framingMoments, zone) &&
      (allDay || !moments.has(dates.range.start)) // an hour that's skipped is the same moment as the next
    ) {
      moments.add(dates.range.start)
      occurrences.push({ instanceId: `${def.defId}:${start.kind}${start.ms}`, dates })
    }
  }

  return occurrences
}
