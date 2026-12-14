import { DateInput } from '../datelib/env'
import { startOfDay } from '../datelib/marker'
import { DateValue, OpenDateValueRange, joinDates, toPlainMs, toZonedRange } from '../datelib/date-value'
import { TimeZone } from '../datelib/time-zone'
import { EventRefiners, RefinedOptionsFromRefiners, RawOptionsFromRefiners } from '@fullcalendar/core/protected-api'
import { guid } from '../util/misc'
import { parseRecurring } from './recurring-event'
import { CalendarContext } from '../context/CalendarContext'
import { EventDef } from './event-def'
import { EventInstance } from './event-instance'
import { buildDatesFromStart } from './default-event-end'
import { EventOrigin, getEventTimeZone, needsTimeZone } from './event-time-zone'
import { EventSource } from '../event-sources/event-source'
import { identity, Identity, refineProps, GenericRefiners } from '../options/refine'
import { EventStore } from './event-store'
import { Dictionary } from '../util/object'
import { EVENT_UI_REFINERS, createEventUi, EventUiInput, EventUiRefined } from './event-ui'

export const EVENT_NON_DATE_REFINERS = {
  id: String,
  groupId: String,
  title: String,
  url: String,
  interactive: Boolean,
}

export const EVENT_DATE_REFINERS = {
  start: identity as Identity<DateInput>,
  end: identity as Identity<DateInput>,
  date: identity as Identity<DateInput>,
  allDay: Boolean,
}

const EVENT_REFINERS = { // does NOT include EVENT_UI_REFINERS
  ...EVENT_NON_DATE_REFINERS,
  ...EVENT_DATE_REFINERS,
  extendedProps: identity as Identity<Dictionary>,
}

type BuiltInEventRefiners = typeof EVENT_REFINERS

declare module '@fullcalendar/core/protected-api' {
  interface EventRefiners extends BuiltInEventRefiners {}
}

export type EventInput =
  EventUiInput &
  RawOptionsFromRefiners<Required<EventRefiners>> & // Required hack
  { [extendedProp: string]: any }

export type EventRefined =
  EventUiRefined &
  RefinedOptionsFromRefiners<Required<EventRefiners>> // Required hack

export interface EventTuple { // TODO: not an array-style tuple!
  def: EventDef
  instance: EventInstance | null
}

export type EventInputTransformer = (input: EventInput) => EventInput | false // false leaves it out
export type EventDefMemberAdder = (refined: EventRefined) => Partial<EventDef>

// an event as it was given: a wall-clock one isn't resolved to moments, and an edge may be missing
export interface ParsedEvent {
  def: EventDef
  dates: OpenDateValueRange | null // null for a recurring one
  zone: TimeZone // that its dates are read in
}

export function parseEvent(
  raw: EventInput,
  eventSource: EventSource<any> | null,
  context: CalendarContext,
  refiners?: GenericRefiners,
  id?: string, // of the def, and of a single event's instance
  origin?: EventOrigin,
): EventTuple | null {
  let parsed = parseEventDates(raw, eventSource, context, false, refiners, id, origin)

  if (!parsed) {
    return null
  }

  let { def, dates, zone } = parsed
  let { defId } = def

  return {
    def,
    instance: dates && {
      instanceId: defId,
      defId,
      range: buildInstanceRange(dates, def.allDay, zone),
    },
  }
}

export function parseEventDates(
  raw: EventInput,
  eventSource: EventSource<any> | null,
  context: CalendarContext,
  allowOpenRange: boolean,
  refiners = buildEventRefiners(context),
  id = guid(),
  origin?: EventOrigin, // none for business hours and constraints, which are on the calendar's clock
): ParsedEvent | null {
  let { refined, extra } = refineEventDef(raw, context, refiners)
  let sourceId = eventSource ? eventSource.sourceId : ''
  let zone = origin ? getEventTimeZone(context, origin) : context.dateEnv.zone
  let defaultAllDay = computeIsDefaultAllDay(eventSource, context)
  let recurringRes = parseRecurring(refined, defaultAllDay, context, zone)
  let singleRes = recurringRes ? null : parseSingle(refined, defaultAllDay, context, zone, allowOpenRange)

  if (!recurringRes && !singleRes) {
    return null
  }

  let { allDay } = recurringRes || singleRes
  let hasEnd = recurringRes ? Boolean(recurringRes.recurringDef.duration) : singleRes.hasEnd
  let def = parseEventDef(refined, extra, sourceId, allDay, hasEnd, context, id)

  if (recurringRes) {
    def.recurringDef = recurringRes.recurringDef
  }

  if (origin && (recurringRes ? allDay === recurringRes.recurringDef.isClockNamed : singleRes.needsZone)) {
    def.zonelessInput = refined

    if (origin === 'given') {
      context.calendarApi._eventTimeZone = zone
    }
  }

  return { def, dates: singleRes && singleRes.dates, zone }
}

function buildInstanceRange(dates: OpenDateValueRange, allDay: boolean, zone: TimeZone): EventInstance['range'] {
  return (allDay ? dates.range : toZonedRange(dates, zone)) as EventInstance['range']
}

/*
Reads the dates again that were read in `eventTimeZone`, which changed. A single event that was moved since then
stays where it is. A recurring event has to be expanded again, without its occurrences' changes
*/
export function rereadEvents(eventStore: EventStore, context: CalendarContext): EventStore {
  let zone = context.calendarApi._eventTimeZone = getEventTimeZone(context)
  let defs = { ...eventStore.defs }
  let instances: EventStore['instances'] = {}

  for (let instanceId in eventStore.instances) {
    let instance = eventStore.instances[instanceId]
    let { zonelessInput, recurringDef, allDay } = defs[instance.defId]

    if (!zonelessInput) {
      instances[instanceId] = instance
    } else if (!recurringDef) {
      let { dates } = parseSingle(zonelessInput, allDay, context, zone, false)
      instances[instanceId] = { ...instance, range: buildInstanceRange(dates, allDay, zone) }
    }
  }

  for (let defId in defs) {
    let def = defs[defId]

    if (def.recurringDef && def.zonelessInput) {
      defs[defId] = { ...def, recurringDef: parseRecurring(def.zonelessInput, def.allDay, context, zone).recurringDef }
    }
  }

  return { defs, instances }
}

export function refineEventDef(raw: EventInput, context: CalendarContext, refiners = buildEventRefiners(context)): {
  refined: RefinedOptionsFromRefiners<GenericRefiners>,
  extra: Dictionary,
} {
  return refineProps(raw, refiners)
}

export function buildEventRefiners(context: CalendarContext): GenericRefiners {
  return { ...EVENT_UI_REFINERS, ...EVENT_REFINERS, ...context.pluginHooks.eventRefiners }
}

/*
Will NOT populate extendedProps with the leftover properties.
Will NOT populate date-related props.
*/
export function parseEventDef(
  refined: EventRefined,
  extra: Dictionary,
  sourceId: string,
  allDay: boolean,
  hasEnd: boolean,
  context: CalendarContext,
  defId = guid(),
): EventDef {
  let def: EventDef = {
    title: refined.title || '',
    groupId: refined.groupId || '',
    publicId: refined.id || '',
    url: refined.url || '',
    recurringDef: null,
    zonelessInput: null,
    defId,
    sourceId,
    allDay,
    hasEnd,
    interactive: refined.interactive,
    ui: createEventUi(refined, context),
    extendedProps: {
      ...(refined.extendedProps || {}),
      ...extra,
    },
  }

  for (let memberAdder of context.pluginHooks.eventDefMemberAdders) {
    Object.assign(def, memberAdder(refined))
  }

  // help out EventImpl from having user modify props
  Object.freeze(def.ui.className) // might be simple string, but freeze still works
  Object.freeze(def.extendedProps)

  return def
}

function parseSingle(
  refined: EventRefined,
  defaultAllDay: boolean | null,
  context: CalendarContext,
  zone: TimeZone,
  allowOpenRange: boolean,
): { allDay: boolean, hasEnd: boolean, dates: OpenDateValueRange, needsZone: boolean } | null {
  let { dateEnv, options } = context
  let startInput = dateEnv.createMarkerMeta(refined.start ?? refined.date)
  let endInput = refined.end != null ? dateEnv.createMarkerMeta(refined.end) : null

  if (!startInput && !allowOpenRange) {
    return null
  }

  // fall back to the date props LAST
  let allDay = refined.allDay ?? defaultAllDay ?? (
    (!startInput || startInput.isTimeUnspecified) &&
    (!endInput || endInput.isTimeUnspecified)
  )
  let needsZone = needsTimeZone(startInput, allDay) || needsTimeZone(endInput, allDay)
  let start: DateValue | null = startInput
  let end: DateValue | null = endInput

  if (allDay) {
    start = start && { kind: 'plain', ms: startOfDay(toPlainMs(start, zone)) }
    end = end && { kind: 'plain', ms: startOfDay(toPlainMs(end, zone)) }
  }

  if (start && end) {
    let dates = joinDates(start, end, zone)

    if (dates) {
      return { allDay, hasEnd: true, dates, needsZone }
    }
  }

  if (allowOpenRange) {
    let { kind } = start || end || { kind: 'plain' }

    return {
      allDay,
      hasEnd: !start && Boolean(end),
      dates: { kind, range: { start: start && start.ms, end: start ? null : end && end.ms } } as OpenDateValueRange,
      needsZone,
    }
  }

  return {
    allDay,
    hasEnd: options.forceEventDuration || false,
    dates: buildDatesFromStart(start, allDay, null, context, zone),
    needsZone,
  }
}

function computeIsDefaultAllDay(eventSource: EventSource<any> | null, context: CalendarContext): boolean | null {
  let res = null

  if (eventSource) {
    res = eventSource.defaultAllDay
  }

  if (res == null) {
    res = context.options.defaultAllDay
  }

  return res
}
