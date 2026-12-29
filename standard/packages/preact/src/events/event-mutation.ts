import { Duration, createDuration, durationsEqual } from '../datelib/duration'
import { diffDays, startOfDay } from '../datelib/marker'
import { DateValue, DateValueRange, joinDates, toPlainMs, toPlainRange, toZonedMs, toZonedRange } from '../datelib/date-value'
import { DateEnv } from '../datelib/env'
import { TimeZone, ZonedMs } from '../datelib/time-zone'
import { EventStore, createEmptyEventStore, getRelevantEvents } from './event-store'
import { EventDef } from './event-def'
import { EventInstance, getEventDates } from './event-instance'
import { computeAlignedDayRange } from '../util/date'
import { EventUiBases, EventUi } from './event-ui'
import { compileEventUis } from '../event-segs/event-ranges'
import { CalendarContext } from '../context/CalendarContext'
import { buildDatesFromStart } from './default-event-end'

/*
How far a date moves: on the clock and the calendar, or in real time
*/
export type DateDelta =
  { kind: 'civil', duration: Duration } |
  { kind: 'elapsed', ms: number }

/*
A data structure for how to modify an EventDef/EventInstance within an EventStore
*/
export interface EventMutation {
  datesDelta?: DateDelta // body start+end moving together. for dragging
  startDelta?: DateDelta // for resizing
  endDelta?: DateDelta // for resizing
  standardProps?: any // for the def. should not include extendedProps
  extendedProps?: any // for the def
}

type EditPermissions = Pick<EventUi, 'startEditable' | 'durationEditable'>
const API_EDIT: EditPermissions = { startEditable: true, durationEditable: true }

/*
The dragged or resized events as they are at the drop, and with the interaction's mutation applied
again. A refetch during the interaction may have changed them (they keep their ids across one). The
snapshots from its start if they're gone
*/
export function rebaseInteractionEvents(
  instanceId: string,
  relevantEvents: EventStore, // at the start
  mutatedRelevantEvents: EventStore,
  mutation: EventMutation,
  context: CalendarContext,
): { relevantEvents: EventStore, mutatedRelevantEvents: EventStore } {
  let { eventStore, eventUiBases } = context.getCurrentData()

  if (eventStore.instances[instanceId]) {
    relevantEvents = getRelevantEvents(eventStore, instanceId)
    mutatedRelevantEvents = applyMutationToEventStore(relevantEvents, eventUiBases, mutation, context)
  }

  return { relevantEvents, mutatedRelevantEvents }
}

// applies the mutation to ALL defs/instances within the event store
export function applyMutationToEventStore(
  eventStore: EventStore,
  eventConfigBase: EventUiBases | null, // API edits bypass gesture permissions
  mutation: EventMutation,
  context: CalendarContext,
  fromZone?: TimeZone, // of the calendar the events come from, if another
): EventStore {
  const eventConfigs = eventConfigBase && compileEventUis(eventStore.defs, eventConfigBase)
  let dest = createEmptyEventStore()

  for (let defId in eventStore.defs) {
    let def = eventStore.defs[defId]

    dest.defs[defId] = applyMutationToEventDef(def, eventConfigs ? eventConfigs[defId] : API_EDIT, mutation, context)
  }

  for (let instanceId in eventStore.instances) {
    let instance = eventStore.instances[instanceId]
    let { defId } = instance

    dest.instances[instanceId] = applyMutationToEventInstance(
      instance, eventStore.defs[defId], dest.defs[defId], eventConfigs ? eventConfigs[defId] : API_EDIT, mutation, context, fromZone,
    )
  }

  return dest
}

export type EventDefMutationApplier = (eventDef: EventDef, mutation: EventMutation, context: CalendarContext) => void

function applyMutationToEventDef(eventDef: EventDef, eventConfig: EditPermissions, mutation: EventMutation, context: CalendarContext): EventDef {
  let standardProps = mutation.standardProps || {}

  // if hasEnd has not been specified, guess a good value based on deltas.
  // if duration will change, there's no way the default duration will persist,
  // and thus, we need to mark the event as having a real end
  if (
    standardProps.hasEnd == null &&
    eventConfig.durationEditable &&
    (mutation.startDelta || mutation.endDelta)
  ) {
    standardProps.hasEnd = true // TODO: is this mutation okay?
  }

  let copy: EventDef = {
    ...eventDef,
    ...standardProps,
    ui: { ...eventDef.ui, ...standardProps.ui }, // the only prop we want to recursively overlay
  }

  if (mutation.extendedProps) {
    copy.extendedProps = Object.freeze({ ...copy.extendedProps, ...mutation.extendedProps })
  }

  // moved, as applyMutationToEventInstance does
  if (!copy.recurringDef && (
    (eventConfig.startEditable && mutation.datesDelta) ||
    (eventConfig.durationEditable && (mutation.startDelta || mutation.endDelta)) ||
    copy.allDay !== eventDef.allDay || copy.hasEnd !== eventDef.hasEnd
  )) {
    copy.zonelessInput = null
  }

  for (let applier of context.pluginHooks.eventDefMutationAppliers) {
    applier(copy, mutation, context)
  }

  if (!copy.hasEnd && context.options.forceEventDuration) {
    copy.hasEnd = true
  }

  return copy
}

export function applyMutationToEventInstance(
  eventInstance: EventInstance,
  oldDef: EventDef,
  newDef: EventDef, // modified by applyMutationToEventDef
  eventConfig: EditPermissions | null, // null if there are no deltas
  mutation: EventMutation,
  context: CalendarContext,
  fromZone?: TimeZone,
): EventInstance {
  let { zone } = context.dateEnv
  let { datesDelta, startDelta, endDelta } = mutation
  let allDay = Boolean(newDef.allDay)
  let dates = getEventDates(oldDef, eventInstance)
  let isEndCleared = mutation.standardProps && mutation.standardProps.hasEnd === false

  if (!datesDelta && !startDelta && !endDelta && !isEndCleared && allDay === Boolean(oldDef.allDay)) {
    return eventInstance
  }

  if (allDay && !oldDef.allDay) {
    dates = { kind: 'plain', range: computeAlignedDayRange(toPlainRange(dates, fromZone || zone)) }
  }

  let start = { kind: dates.kind, ms: dates.range.start } as DateValue
  let end = { kind: dates.kind, ms: dates.range.end } as DateValue
  let move = (date: DateValue, delta: DateDelta | undefined) => moveDate(date, delta, context.dateEnv, fromZone)

  if (eventConfig && eventConfig.startEditable) {
    start = move(start, datesDelta)

    // an all-day event that becomes timed keeps its number of days
    end = datesDelta && datesDelta.kind === 'elapsed' && !allDay && dates.kind === 'plain'
      ? { kind: 'zoned', ms: context.dateEnv.addZoned(
        toZonedMs(start, zone),
        createDuration({ days: diffDays(dates.range.start, dates.range.end) }),
      ) }
      : move(end, datesDelta)
  }

  if (eventConfig && eventConfig.durationEditable) {
    start = move(start, startDelta)
    end = move(end, endDelta)
  }

  let newDates: DateValueRange | null = null

  if (!isEndCleared) {
    newDates = allDay
      ? joinDates(toDay(start, zone), toDay(end, zone), zone) // the event may be all-day but not the deltas
      : joinMovedDates(start, end, zone)
  }

  if (!newDates) { // invalid
    newDates = buildDatesFromStart(start, allDay, null, context)
  }

  return { ...eventInstance, range: allDay ? newDates.range : toZonedRange(newDates, zone) }
}

/*
A moved date is a reading if it moved on the clock, and a moment if it moved in real time. One that didn't
move is the same date, so an event keeps its exact moment when only its resource changes
*/
export function moveDate(
  date: DateValue,
  delta: DateDelta | undefined,
  dateEnv: DateEnv,
  fromZone = dateEnv.zone,
): DateValue {
  if (!delta) {
    return date
  }

  if (delta.kind === 'elapsed') {
    return { kind: 'zoned', ms: toZonedMs(date, fromZone) + delta.ms as ZonedMs }
  }

  let plainMs = toPlainMs(date, fromZone)
  let newMs = dateEnv.add(plainMs, delta.duration)

  return newMs === plainMs && fromZone === dateEnv.zone ? date : { kind: 'plain', ms: newMs }
}

/*
An event's start and end, one or both of which moved, or null if they're not in order. Where a moment can be
told by its reading, it's compared as that, so a start moved into the hour a clock change skips stays
before an end after it
*/
export function joinMovedDates(start: DateValue, end: DateValue, zone: TimeZone): DateValueRange | null {
  return joinDates(toReading(start, zone), toReading(end, zone), zone)
}

function toReading(date: DateValue, zone: TimeZone): DateValue {
  let ms = toPlainMs(date, zone)
  return zone.toZoned(ms) === toZonedMs(date, zone) ? { kind: 'plain', ms } : date
}

function toDay(date: DateValue, zone: TimeZone): DateValue {
  return { kind: 'plain', ms: startOfDay(toPlainMs(date, zone)) }
}

export function isDeltasEqual(delta0: DateDelta, delta1: DateDelta): boolean {
  return delta0.kind === 'elapsed'
    ? delta1.kind === 'elapsed' && delta0.ms === delta1.ms
    : delta1.kind === 'civil' && durationsEqual(delta0.duration, delta1.duration)
}

// for the API's callbacks
export function getDeltaDuration(delta: DateDelta | undefined): Duration {
  if (delta && delta.kind === 'civil') {
    return delta.duration
  }
  return createDuration(delta ? (delta as { ms: number }).ms : 0)
}
