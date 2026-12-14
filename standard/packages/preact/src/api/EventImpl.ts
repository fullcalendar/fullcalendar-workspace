import { EventDef } from '../events/event-def'
import { EVENT_NON_DATE_REFINERS, EVENT_DATE_REFINERS } from '../events/event-parse'
import { EventInstance, getEventDates } from '../events/event-instance'
import { RangeApi, buildRangeApi } from '../events/date-span'
import { EVENT_UI_REFINERS, EventUiBases } from '../events/event-ui'
import { DateDelta, EventMutation, applyMutationToEventStore, isDeltasEqual } from '../events/event-mutation'
import { diffDates, computeAlignedDayRange } from '../util/date'
import { createDuration } from '../datelib/duration'
import { DateValue, toPlainMs, toPlainRange, toZonedMs, toZonedRange } from '../datelib/date-value'
import { joinDateTimeFormatParts } from '../datelib/formatting-utils'
import { createFormatter } from '../datelib/formatting'
import { CalendarContext } from '../context/CalendarContext'
import { EventStore, getRelevantEvents } from '../events/event-store'
import { Dictionary } from '../util/object'
import { warn } from '../util/warn'
import { EventApi } from './EventApi'
import { EventSourceImpl } from './EventSourceImpl'
import {
  DateInput,
  DurationInput,
  FormatterInput,
} from './public-types'

export class EventImpl implements EventApi {
  _context: CalendarContext
  _def: EventDef
  _instance: EventInstance | null
  // instance will be null if expressing a recurring event that has no current instances,
  // OR if trying to validate an incoming external event that has no dates assigned

  constructor(context: CalendarContext, def: EventDef, instance?: EventInstance) {
    this._context = context
    this._def = def
    this._instance = instance || null
  }

  /*
  Takes the event as it is in the calendar now, if it's still there, so a change is computed from it.
  This object may be from before another EventApi object, or a refetch (which keeps the event's ids),
  changed it
  */
  private takeCurrent(): void {
    let { eventStore, dateEnv } = this._context.getCurrentData()
    let instance = this._instance && eventStore.instances[this._instance.instanceId]

    if (instance) {
      this._instance = instance
      this._def = eventStore.defs[instance.defId]
    }

    if (this._context.dateEnv !== dateEnv) { // ex: the time zone changed
      this._context = { ...this._context, dateEnv }
    }
  }

  /*
  TODO: make event struct more responsible for this
  */
  setProp(name: string, val: any): void {
    if (name in EVENT_DATE_REFINERS) {
      warn(`Cannot set date-related event property \`${name}\`. Use a method instead.`)
    // TODO: make proper aliasing system?
    } else if (name === 'id') {
      val = EVENT_NON_DATE_REFINERS[name](val)

      this.mutate({
        standardProps: { publicId: val }, // hardcoded internal name
      })
    } else if (name in EVENT_NON_DATE_REFINERS) {
      val = EVENT_NON_DATE_REFINERS[name](val)

      this.mutate({
        standardProps: { [name]: val },
      })
    } else if (name in EVENT_UI_REFINERS) {
      let ui = EVENT_UI_REFINERS[name](val)

      if (name === 'editable') {
        ui = { startEditable: val, durationEditable: val }
      } else {
        ui = { [name]: val }
      }

      this.mutate({
        standardProps: { ui },
      })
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
    this.takeCurrent()
    let start = this._context.dateEnv.createMarkerMeta(startInput)

    if (start && this._instance) { // TODO: warning if parsed bad
      let delta = this.computeDelta('start', start, options.granularity)

      this.mutate(options.maintainDuration ? { datesDelta: delta } : { startDelta: delta })
    }
  }

  setEnd(endInput: DateInput | null, options: { granularity?: string } = {}): void {
    this.takeCurrent()
    let end = endInput != null ? this._context.dateEnv.createMarkerMeta(endInput) : null

    if (this._instance) {
      if (end) {
        this.mutate({ endDelta: this.computeDelta('end', end, options.granularity) })
      } else if (endInput == null) { // TODO: warning if parsed bad
        this.mutate({ standardProps: { hasEnd: false } })
      }
    }
  }

  setDates(startInput: DateInput, endInput: DateInput | null, options: { allDay?: boolean, granularity?: string } = {}): void {
    this.takeCurrent()
    let { dateEnv } = this._context
    let { allDay, granularity } = options
    let standardProps = { allDay } as any
    let start = dateEnv.createMarkerMeta(startInput)
    let end = endInput != null ? dateEnv.createMarkerMeta(endInput) : null

    if (!start || (endInput != null && !end) || !this._instance) {
      return // TODO: warning if parsed bad
    }

    let startDelta = this.computeDelta('start', start, granularity, Boolean(allDay))

    if (!end) { // means "clear the end"
      standardProps.hasEnd = false
      this.mutate({ datesDelta: startDelta, standardProps })
      return
    }

    let endDelta = this.computeDelta('end', end, granularity, Boolean(allDay))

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
    this.takeCurrent()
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
    this.takeCurrent()
    let instance = this._instance

    if (instance) {
      let def = this._def
      let context = this._context
      let { eventStore } = context.getCurrentData()
      let relevantEvents = getRelevantEvents(eventStore, instance.instanceId)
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

      relevantEvents = applyMutationToEventStore(relevantEvents, eventConfigBase, mutation, context)

      let oldEvent = new EventImpl(context, def, instance) // snapshot
      this._def = relevantEvents.defs[def.defId]
      this._instance = relevantEvents.instances[instance.instanceId]

      context.dispatch({
        type: 'MERGE_EVENTS',
        eventStore: relevantEvents,
      })

      context.emitter.trigger('eventChange', {
        oldEvent,
        event: this,
        relatedEvents: buildEventApis(relevantEvents, context, instance),
        revert() {
          context.dispatch({
            type: 'RESET_EVENTS',
            eventStore, // the ORIGINAL store
          })
        },
      })
    }
  }

  remove(): void {
    this.takeCurrent()
    let context = this._context
    let asStore = eventApiToStore(this)

    context.dispatch({
      type: 'REMOVE_EVENTS',
      eventStore: asStore,
    })

    context.emitter.trigger('eventRemove', {
      event: this,
      relatedEvents: [],
      revert() {
        context.dispatch({
          type: 'MERGE_EVENTS',
          eventStore: asStore,
        })
      },
    })
  }

  get source(): EventSourceImpl | null {
    let { sourceId } = this._def

    if (sourceId) {
      return new EventSourceImpl(
        this._context,
        this._context.getCurrentData().eventSources[sourceId],
      )
    }
    return null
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
      eventApis.push(new EventImpl(context, def, instance))
    }
  }

  return eventApis
}
