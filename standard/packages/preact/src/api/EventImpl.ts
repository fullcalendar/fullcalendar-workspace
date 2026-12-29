import { EventDef } from '../events/event-def'
import { EVENT_NON_DATE_REFINERS, EVENT_DATE_REFINERS } from '../events/event-parse'
import { EventInstance, getEventDates } from '../events/event-instance'
import { RangeApi, buildRangeApi } from '../events/date-span'
import { createEventUi, EVENT_UI_REFINERS, EventUi, EventUiBases } from '../events/event-ui'
import { DateDelta, EventMutation, applyMutationToEventStore, isDeltasEqual } from '../events/event-mutation'
import { diffDates, computeAlignedDayRange } from '../util/date'
import { parseEventDate } from '../events/event-time-zone'
import { createDuration } from '../datelib/duration'
import { DateValue, toPlainMs, toPlainRange, toZonedMs, toZonedRange } from '../datelib/date-value'
import { joinDateTimeFormatParts } from '../datelib/formatting-utils'
import { createFormatter } from '../datelib/formatting'
import { CalendarContext } from '../context/CalendarContext'
import { EventStore, filterEventStoreDefs, getRelevantEvents, mergeEventStores } from '../events/event-store'
import { EventChangeInfo } from '../events/event-crud'
import { Dictionary, filterHash } from '../util/object'
import { warn } from '../util/warn'
import { EventApi } from './EventApi'
import { EventSourceImpl, getEventSourceApi } from './EventSourceImpl'
import { LiveApi } from './live-api'
import {
  DateInput,
  DurationInput,
  FormatterInput,
} from './public-types'

const EVENT_UI_MEMBERS: { [name: string]: (keyof EventUi)[] } = {
  editable: ['startEditable', 'durationEditable'],
  constraint: ['constraints'],
  allow: ['allows'],
  class: ['className'],
}

/*
With `new`, it's a copy of the event at a moment, like `oldEvent` or a drag's preview. For its one live object, use
getEventApi
*/
export class EventImpl extends LiveApi<EventStore> implements EventApi {
  _def: EventDef
  _instance: EventInstance | null
  // instance will be null if expressing a recurring event that has no current instances,
  // OR if trying to validate an incoming external event that has no dates assigned

  constructor(context: CalendarContext, def: EventDef, instance?: EventInstance | null) {
    super(context, instance ? instance.instanceId : def.defId)
    this._def = def
    this._instance = instance || null
  }

  _takeRecord({ defs, instances }: EventStore): boolean {
    let instance = instances[this._id] || null
    let def = defs[instance ? instance.defId : this._id]

    if (def && (def !== this._def || instance !== this._instance)) {
      this._def = def
      this._instance = instance
      this._revision += 1
    }

    return Boolean(def)
  }

  /*
  Before a change, which is computed from the event as it is now. A copy may be behind. Returns whether the
  event can be changed
  */
  private prepareChange(): boolean {
    let isInCalendar = this._takeRecord(this._context.eventStore)

    if (!isInCalendar) {
      warn('An event that isn\'t in the calendar anymore can\'t be changed.')
    }
    return isInCalendar
  }

  setProp(name: string, val: any): void {
    // first, as today. `in` finds the names every object has in all three tables, so this
    // is also what refuses `constructor`, `toString` and `__proto__`
    if (name in EVENT_DATE_REFINERS) {
      warn(`Cannot set date-related event property \`${name}\`. Use a method instead.`)
    } else if (name in EVENT_NON_DATE_REFINERS) {
      this.mutate({
        standardProps: {
          [name === 'id' ? 'publicId' : name]: val != null
            ? EVENT_NON_DATE_REFINERS[name](val)
            : name === 'interactive' ? undefined : '',
        },
      })
    } else if (name in EVENT_UI_REFINERS) {
      // what an event given only this field has. Null or undefined: what one never given it has.
      // A falsy `allow` too, where parsing would store a value that validation then calls
      let source = createEventUi(
        val == null || (name === 'allow' && !val) ? {} : { [name]: EVENT_UI_REFINERS[name](val, name) },
        this._context,
      )
      const ui: Dictionary = {}

      for (let member of EVENT_UI_MEMBERS[name] || [name]) {
        ui[member] = source[member]
      }

      this.mutate({ standardProps: { ui } })
    } else {
      warn(`Cannot set event property \`${name}\`. Use setExtendedProp instead.`)
    }
  }

  setExtendedProp(name: string, val: any): void {
    this.mutate({
      extendedProps: { [name]: val },
    })
  }

  setStart(startInput: DateInput, options: { granularity?: string, maintainDuration?: boolean } = {}): void {
    // the event as it is now, which may be all-day now, before the date is read for it
    let start = this.prepareChange() && this._instance && parseEventDate(startInput, this._def.allDay, this._context)

    if (start) { // TODO: warning if parsed bad
      let delta = this.computeDelta('start', start, options.granularity)

      this.mutate(options.maintainDuration ? { datesDelta: delta } : { startDelta: delta })
    }
  }

  setEnd(endInput: DateInput | null, options: { granularity?: string } = {}): void {
    if (this.prepareChange() && this._instance) {
      let end = endInput != null ? parseEventDate(endInput, this._def.allDay, this._context) : null

      if (end) {
        this.mutate({ endDelta: this.computeDelta('end', end, options.granularity) })
      } else if (endInput == null) { // TODO: warning if parsed bad
        this.mutate({ standardProps: { hasEnd: false } })
      }
    }
  }

  setDates(startInput: DateInput, endInput: DateInput | null, options: { allDay?: boolean, granularity?: string } = {}): void {
    let { granularity } = options
    let allDay = Boolean(options.allDay)
    let standardProps = { allDay: options.allDay } as any

    if (!this.prepareChange() || !this._instance) {
      return
    }

    let start = parseEventDate(startInput, allDay, this._context)
    let end = endInput != null ? parseEventDate(endInput, allDay, this._context) : null

    if (!start || (endInput != null && !end)) {
      return // TODO: warning if parsed bad
    }

    let startDelta = this.computeDelta('start', start, granularity, allDay)

    if (!end) { // means "clear the end"
      standardProps.hasEnd = false
      this.mutate({ datesDelta: startDelta, standardProps })
      return
    }

    let endDelta = this.computeDelta('end', end, granularity, allDay)

    // an all-day event moved to a moment keeps its number of days, which may not reach this end
    if (isDeltasEqual(startDelta, endDelta) && !(this._def.allDay && startDelta.kind === 'elapsed')) {
      this.mutate({ datesDelta: startDelta, standardProps })
    } else {
      this.mutate({ startDelta, endDelta, standardProps })
    }
  }

  /*
  How far an edge is from where it should be: in real time if that's an exact moment, unless it moves by whole
  units (`granularity`) or will be a day
  */
  private computeDelta(
    edge: 'start' | 'end',
    date: DateValue,
    granularity?: string,
    allDay = this._def.allDay, // of the changed event
  ): DateDelta {
    let { dateEnv } = this._context
    let { zone } = dateEnv
    let dates = getEventDates(this._def, this._instance)

    if (allDay) { // from the days the event is given first (see applyMutationToEventInstance)
      dates = { kind: 'plain', range: computeAlignedDayRange(toPlainRange(dates, zone)) }
    }

    let fromDate = { kind: dates.kind, ms: dates.range[edge] } as DateValue

    return date.kind === 'zoned' && !granularity && !allDay
      ? { kind: 'elapsed', ms: date.ms - toZonedMs(fromDate, zone) }
      : { kind: 'civil', duration: diffDates(toPlainMs(fromDate, zone), toPlainMs(date, zone), dateEnv, granularity) }
  }

  moveStart(deltaInput: DurationInput): void {
    let delta = createDuration(deltaInput)

    if (delta) { // TODO: warning if parsed bad
      this.mutate({ startDelta: { kind: 'civil', duration: delta } })
    }
  }

  moveEnd(deltaInput: DurationInput): void {
    let delta = createDuration(deltaInput)

    if (delta) { // TODO: warning if parsed bad
      this.mutate({ endDelta: { kind: 'civil', duration: delta } })
    }
  }

  moveDates(deltaInput: DurationInput): void {
    let delta = createDuration(deltaInput)

    if (delta) { // TODO: warning if parsed bad
      this.mutate({ datesDelta: { kind: 'civil', duration: delta } })
    }
  }

  setAllDay(allDay: boolean, options: { maintainDuration?: boolean } = {}): void {
    if (!this.prepareChange()) {
      return
    }

    let standardProps = { allDay } as any
    let { maintainDuration } = options

    if (maintainDuration == null) {
      maintainDuration = this._context.options.allDayMaintainDuration
    }

    if (this._def.allDay !== allDay) {
      standardProps.hasEnd = maintainDuration
    }

    this.mutate({ standardProps })
  }

  formatRange(formatInput: FormatterInput): string {
    let { dateEnv } = this._context
    let formatter = createFormatter(formatInput)
    let range = toZonedRange(getEventDates(this._def, this._instance), dateEnv.zone)

    return joinDateTimeFormatParts(
      this._def.hasEnd
        ? dateEnv.formatRangeToParts(range, formatter)
        : dateEnv.formatZonedToParts(range.start, formatter),
    )
  }

  mutate(mutation: EventMutation): void { // meant to be private. but plugins need access
    let instance = this.prepareChange() && this._instance

    if (instance) {
      let def = this._def
      let context = this._context
      let relevantEvents = getRelevantEvents(context.eventStore, instance.instanceId)
      let eventConfigBase: EventUiBases = {
        base: { // HACK. always allow API to mutate events
          display: '',
          startEditable: true,
          durationEditable: true,
          constraints: [],
          overlap: null,
          allows: [],
          color: '',
          contrastColor: '',
          className: '',
        },
        bySource: {}, // a source's editable:false mustn't block the API
      }

      let mutatedRelevantEvents = applyMutationToEventStore(relevantEvents, eventConfigBase, mutation, context)

      this._takeRecord(mutatedRelevantEvents) // if it's a copy
      context.emitter.trigger(
        'eventChange',
        changeEvents(context, def, instance, relevantEvents, mutatedRelevantEvents),
      )
    }
  }

  remove(): void {
    if (!this.prepareChange()) {
      return
    }

    let context = this._context
    let { _def: def } = this
    let event = getEventApi(context, def, this._instance)
    let eventStore = filterEventStoreDefs(context.eventStore, (otherDef) => otherDef === def)
    let revert = buildRemovalRevert(eventStore, context)

    context.dispatch({
      type: 'REMOVE_EVENTS',
      eventStore,
    })

    context.emitter.trigger('eventRemove', {
      event,
      relatedEvents: [],
      revert,
    })
  }

  get source(): EventSourceImpl | null {
    let eventSource = this._context.eventSources[this._def.sourceId]

    return eventSource ? getEventSourceApi(this._context, eventSource) : null
  }

  get start(): Date | null {
    return this._instance ? this.buildRangeApi().start : null
  }

  get end(): Date | null {
    return this._instance && this._def.hasEnd ? this.buildRangeApi().end : null
  }

  get startStr(): string {
    return this._instance ? this.buildRangeApi().startStr : ''
  }

  get endStr(): string {
    return this._instance && this._def.hasEnd ? this.buildRangeApi().endStr : ''
  }

  private buildRangeApi(): RangeApi {
    let { _def: def } = this
    return buildRangeApi(getEventDates(def, this._instance), this._context.dateEnv, def.allDay)
  }

  // computable props that all access the def
  // TODO: find a TypeScript-compatible way to do this at scale
  get id() { return this._def.publicId }
  get groupId() { return this._def.groupId }
  get allDay() { return this._def.allDay }
  get title() { return this._def.title }
  get url() { return this._def.url }
  get display() { return this._def.ui.display || 'auto' } // bad. just normalize the type earlier
  get startEditable() { return this._def.ui.startEditable }
  get durationEditable() { return this._def.ui.durationEditable }
  get constraint() { return this._def.ui.constraints[0] || null }
  get overlap() { return this._def.ui.overlap }
  get allow() { return this._def.ui.allows[0] || null }
  get color() { return this._def.ui.color }
  get contrastColor() { return this._def.ui.contrastColor }

  // NOTE: user can't modify these because Object.freeze was called in event-def parsing
  get className() { return this._def.ui.className }
  get extendedProps() { return this._def.extendedProps }

  toPlainObject(settings: { collapseExtendedProps?: boolean } = {}): Dictionary {
    let def = this._def
    let { ui } = def
    let { startStr, endStr } = this
    let res: Dictionary = {
      allDay: def.allDay,
    }

    if (def.title) {
      res.title = def.title
    }

    if (startStr) {
      res.start = startStr
    }

    if (endStr) {
      res.end = endStr
    }

    if (def.publicId) {
      res.id = def.publicId
    }

    if (def.groupId) {
      res.groupId = def.groupId
    }

    if (def.url) {
      res.url = def.url
    }

    if (ui.display && ui.display !== 'auto') {
      res.display = ui.display
    }

    // TODO: what about recurring-event properties???
    // TODO: include startEditable/durationEditable/constraint/overlap/allow

    if (ui.color) {
      res.color = ui.color
    }

    if (ui.contrastColor) {
      res.contrastColor = ui.contrastColor
    }

    if (ui.className) {
      res.className = ui.className
    }

    if (Object.keys(def.extendedProps).length) {
      if (settings.collapseExtendedProps) {
        Object.assign(res, def.extendedProps)
      } else {
        res.extendedProps = def.extendedProps
      }
    }

    return res
  }

  toJSON(): Dictionary {
    return this.toPlainObject()
  }
}

// the event's one live object
export function getEventApi(context: CalendarContext, def: EventDef, instance?: EventInstance | null): EventImpl {
  return context.calendarApi._eventApis.get(
    instance ? instance.instanceId : def.defId,
    () => new EventImpl(context, def, instance),
  )
}

/*
Puts an event in the calendar as it is after a change, together with those that change along with it. Returns
the data for the callbacks
*/
export function changeEvents(
  context: CalendarContext,
  def: EventDef,
  instance: EventInstance,
  relevantEvents: EventStore,
  mutatedRelevantEvents: EventStore,
): EventChangeInfo {
  let { defs } = mutatedRelevantEvents
  let oldEvent = new EventImpl(
    context, relevantEvents.defs[def.defId] || def, relevantEvents.instances[instance.instanceId] || instance,
  )
  let event = getEventApi(context, def, instance)
  let relatedEvents = buildEventApis(mutatedRelevantEvents, context, instance)

  // a recurring event's other occurrences too, if they change to or from all-day with it (see MERGE_EVENTS)
  let revertedEvents = mergeEventStores(
    relevantEvents,
    filterEventStoreDefs(context.getCurrentData().eventStore, (otherDef) => (
      defs[otherDef.defId] && defs[otherDef.defId].allDay !== otherDef.allDay
    )),
  )

  // now, since a dispatch within another one waits for that
  for (let eventApi of [event, ...relatedEvents]) {
    eventApi._takeRecord(mutatedRelevantEvents)
    context.calendarApi._eventApis.add(eventApi) // if it was removed during a drag
  }

  context.dispatch({ type: 'MERGE_EVENTS', eventStore: mutatedRelevantEvents })

  return {
    oldEvent,
    event,
    relatedEvents,
    revert() {
      let { eventStore } = context.getCurrentData()

      context.dispatch({
        type: 'MERGE_EVENTS',
        eventStore: {
          defs: revertedEvents.defs,
          // a recurring event's occurrences that are out of view by now stay out
          instances: filterHash(revertedEvents.instances, ({ defId, instanceId }) => (
            !eventStore.defs[defId] || Boolean(eventStore.instances[instanceId])
          )),
        },
      })
    },
  }
}

/*
For `revert` after these are removed. Call it before. Their EventApi objects will be live again, and recurring
events have all their occurrences, also if the calendar shows other dates by then
*/
export function buildRemovalRevert(eventStore: EventStore, context: CalendarContext): () => void {
  let { _eventApis: eventApis } = context.calendarApi

  // as they are now, with all their occurrences
  eventStore = mergeEventStores(
    eventStore,
    filterEventStoreDefs(context.getCurrentData().eventStore, ({ defId }) => defId in eventStore.defs),
  )

  let apis = eventApis.getMade([...Object.keys(eventStore.defs), ...Object.keys(eventStore.instances)])

  return () => {
    eventApis.add(...apis)
    context.dispatch({ type: 'ADD_EVENTS', eventStore })
  }
}

export function eventApiToStore(eventApi: EventImpl): EventStore {
  let def = eventApi._def
  let instance = eventApi._instance

  return {
    defs: { [def.defId]: def },
    instances: instance
      ? { [instance.instanceId]: instance }
      : {},
  }
}

export function buildEventApis(eventStore: EventStore, context: CalendarContext, excludeInstance?: EventInstance): EventImpl[] {
  let { defs, instances } = eventStore
  let eventApis: EventImpl[] = []
  let excludeInstanceId = excludeInstance ? excludeInstance.instanceId : ''

  for (let id in instances) {
    let instance = instances[id]
    let def = defs[instance.defId]

    if (instance.instanceId !== excludeInstanceId) {
      eventApis.push(getEventApi(context, def, instance))
    }
  }

  return eventApis
}
