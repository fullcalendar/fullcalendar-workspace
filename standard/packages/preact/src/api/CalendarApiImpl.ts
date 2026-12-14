import { markerFromUtcDate, PlainMs, startOfDay } from '../datelib/marker'
import { FormatterInput, createFormatter } from '../datelib/formatting'
import { createDuration } from '../datelib/duration'
import { toPlainMs, toZonedMs } from '../datelib/date-value'
import { formatDayString, joinDateTimeFormatParts } from '../datelib/formatting-utils'
import { TimeZone } from '../datelib/time-zone'
import { PointerDragEvent } from '../interactions/pointer-types'
import type { CalendarStore } from '../store/CalendarStore'
import { Action } from '../store/actions'
import { buildEventApis, eventApiToStore, EventImpl, getEventApi } from './EventImpl'
import { DateSpanInput, parseDateSpan } from '../events/date-span'
import { parseEventSource } from '../event-sources/event-source-parse'
import { EventSource, EventSourceHash } from '../event-sources/event-source'
import { parseEvent } from '../events/event-parse'
import { EventStore, eventTupleToStore } from '../events/event-store'
import { ViewSpec } from '../views/view-spec'
import { triggerDateSelect, triggerDateUnselect } from '../interactions/date-callbacks'
import { hashValuesToArray } from '../util/object'
import { CalendarData } from '../store/data-types'
import { CalendarApi } from './CalendarApi'
import { ViewImpl } from './ViewImpl'
import { EventSourceImpl, getEventSourceApi } from './EventSourceImpl'
import { LiveApis } from './live-api'
import { warn } from '../util/warn'
import {
  CalendarOptions,
  CalendarListeners,
  DateInput,
  DurationInput,
  DateRangeInput,
  EventSourceInput,
  EventInput,
} from './public-types'
import { NavButtonState, ButtonStateMap } from '../toolbar/button-state'
import { formatWithOrdinals } from '../util/misc'
import { CalendarOptionsRefined } from '../options/options'

export class CalendarApiImpl implements CalendarApi {
  store?: CalendarStore // set by the store, which is created together with this
  _liveApis: LiveApis<any, any>[] = [] // each adds itself
  _eventApis = new LiveApis<EventStore, EventImpl>(this, (data) => data.eventStore)
  _eventSourceApis = new LiveApis<EventSourceHash, EventSourceImpl>(this, (data) => data.eventSources)
  _eventTimeZone?: TimeZone // see getEventTimeZone

  getCurrentData(): CalendarData {
    return this.store!.getData()
  }

  dispatch(action: Action): void {
    this.store!.dispatch(action)
  }

  get view(): ViewImpl { return this.getCurrentData().viewApi }

  batchRendering(callback: () => void): void { // subclasses should implement
    callback()
  }

  // Options
  // -----------------------------------------------------------------------------------------------------------------

  setOption<OptionName extends keyof CalendarOptions>(name: OptionName, val: CalendarOptions[OptionName]): void {
    this.dispatch({
      type: 'SET_OPTION',
      optionName: name,
      rawOptionValue: val,
    })
  }

  getOption<OptionName extends keyof CalendarOptions>(name: OptionName): CalendarOptions[OptionName] {
    return this.store!.currentCalendarOptionsInput[name]
  }

  getAvailableLocaleCodes(): string[] {
    return Object.keys(this.getCurrentData().availableRawLocales)
  }

  // Trigger
  // -----------------------------------------------------------------------------------------------------------------

  on<ListenerName extends keyof CalendarListeners>(handlerName: ListenerName, handler: Required<CalendarListeners>[ListenerName]): void {
    let { store } = this

    if (store.currentCalendarOptionsRefiners[handlerName]) {
      store.emitter.on(handlerName, handler)
    } else {
      warn(`Unknown listener \`${handlerName}\`.`)
    }
  }

  off<ListenerName extends keyof CalendarListeners>(handlerName: ListenerName, handler?: Required<CalendarListeners>[ListenerName]): void {
    this.store!.emitter.off(handlerName, handler)
  }

  // not meant for public use
  trigger<ListenerName extends keyof CalendarListeners>(handlerName: ListenerName, ...args: Parameters<Required<CalendarListeners>[ListenerName]>): void {
    this.store!.emitter.trigger(handlerName, ...args)
  }

  // View
  // -----------------------------------------------------------------------------------------------------------------

  changeView(viewType: string, dateOrRange?: DateRangeInput | DateInput): void {
    this.batchRendering(() => {
      this.unselect()

      if (dateOrRange != null) {
        if ((dateOrRange as DateRangeInput).start != null && (dateOrRange as DateRangeInput).end != null) { // a range
          this.dispatch({
            type: 'CHANGE_VIEW_TYPE',
            viewType,
          })
          this.dispatch({ // not very efficient to do two dispatches
            type: 'SET_OPTION',
            optionName: 'visibleRange',
            rawOptionValue: dateOrRange,
          })
        } else {
          let { dateEnv } = this.getCurrentData()

          this.dispatch({
            type: 'CHANGE_VIEW_TYPE',
            viewType,
            dateMarker: dateEnv.createMarker(dateOrRange as DateInput),
          })
        }
      } else {
        this.dispatch({
          type: 'CHANGE_VIEW_TYPE',
          viewType,
        })
      }
    })
  }

  // Forces navigation to a view for the given date: a Date whose UTC fields hold the date.
  // `viewType` can be a specific view name or a generic one like "week" or "day".
  // needs to change
  zoomTo(date: Date, viewType?: string): void {
    this.zoomToMarker(markerFromUtcDate(date), viewType)
  }

  zoomToMarker(dateMarker: PlainMs, viewType?: string): void {
    let state = this.getCurrentData()
    let spec

    viewType = viewType || 'day' // day is default zoom
    spec = state.viewSpecs[viewType] || getUnitViewSpec(state, viewType)

    this.unselect()

    if (spec) {
      this.dispatch({
        type: 'CHANGE_VIEW_TYPE',
        viewType: spec.type,
        dateMarker,
      })
    } else {
      this.dispatch({
        type: 'CHANGE_DATE',
        dateMarker,
      })
    }
  }

  // Current Date
  // -----------------------------------------------------------------------------------------------------------------

  prev(): void {
    this.unselect()
    this.dispatch({ type: 'PREV' })
  }

  next(): void {
    this.unselect()
    this.dispatch({ type: 'NEXT' })
  }

  prevYear(): void {
    let state = this.getCurrentData()
    this.unselect()
    this.dispatch({
      type: 'CHANGE_DATE',
      dateMarker: state.dateEnv.addYears(state.currentDate, -1),
    })
  }

  nextYear(): void {
    let state = this.getCurrentData()

    this.unselect()
    this.dispatch({
      type: 'CHANGE_DATE',
      dateMarker: state.dateEnv.addYears(state.currentDate, 1),
    })
  }

  today(): void {
    let state = this.getCurrentData()

    this.unselect()
    this.dispatch({
      type: 'CHANGE_DATE',
      dateMarker: state.nowManager.getDateMarker(),
    })
  }

  gotoDate(zonedDateInput: DateInput): void {
    let state = this.getCurrentData()

    this.unselect()
    this.dispatch({
      type: 'CHANGE_DATE',
      dateMarker: state.dateEnv.createMarker(zonedDateInput),
    })
  }

  incrementDate(deltaInput: DurationInput): void {
    let state = this.getCurrentData()
    let delta = createDuration(deltaInput)

    if (delta) { // else, warn about invalid input?
      this.unselect()
      this.dispatch({
        type: 'CHANGE_DATE',
        dateMarker: state.dateEnv.add(state.currentDate, delta),
      })
    }
  }

  getDate(): Date {
    let state = this.getCurrentData()
    return state.dateEnv.toDate(state.currentDate)
  }

  // Date Formatting Utils
  // -----------------------------------------------------------------------------------------------------------------

  formatDate(d: DateInput, formatter: FormatterInput): string {
    let { dateEnv } = this.getCurrentData()

    return joinDateTimeFormatParts(
      dateEnv.formatZonedToParts(toZonedMs(dateEnv.createMarkerMeta(d), dateEnv.zone), createFormatter(formatter)),
    )
  }

  // `settings` is for formatter AND isEndExclusive
  formatRange(d0: DateInput, d1: DateInput, settings: any): string { // TODO: settings type
    let { dateEnv } = this.getCurrentData()

    return joinDateTimeFormatParts(
      dateEnv.formatRangeToParts(
        {
          start: toZonedMs(dateEnv.createMarkerMeta(d0), dateEnv.zone),
          end: toZonedMs(dateEnv.createMarkerMeta(d1), dateEnv.zone),
        },
        createFormatter(settings),
        settings.isEndExclusive,
      ),
    )
  }

  formatIso(d: DateInput, omitTime?: boolean): string {
    let { dateEnv } = this.getCurrentData()
    let date = dateEnv.createMarkerMeta(d)
    let plainMs = toPlainMs(date, dateEnv.zone)

    return omitTime && startOfDay(plainMs) === plainMs // a midnight that's skipped is still a day
      ? formatDayString(plainMs)
      : dateEnv.formatZonedIso(toZonedMs(date, dateEnv.zone))
  }

  // Date Selection / Event Selection / DayClick
  // -----------------------------------------------------------------------------------------------------------------

  select(dateOrObj: DateInput | any, endDate?: DateInput): void {
    let selectionInput: DateSpanInput

    if (endDate == null) {
      if (dateOrObj.start != null) {
        selectionInput = dateOrObj as DateSpanInput
      } else {
        selectionInput = {
          start: dateOrObj,
          end: null,
        }
      }
    } else {
      selectionInput = {
        start: dateOrObj,
        end: endDate,
      } as DateSpanInput
    }

    let state = this.getCurrentData()
    let selection = parseDateSpan(
      selectionInput,
      state.dateEnv,
      createDuration({ days: 1 }), // TODO: cache this?
    )

    if (selection) { // throw parse error otherwise?
      this.dispatch({ type: 'SELECT_DATES', selection })
      triggerDateSelect(selection, null, state)
    }
  }

  unselect(pev?: PointerDragEvent): void {
    let state = this.getCurrentData()

    if (state.dateSelection) {
      this.dispatch({ type: 'UNSELECT_DATES' })
      triggerDateUnselect(pev, state)
    }
  }

  // Public Events API
  // -----------------------------------------------------------------------------------------------------------------

  addEvent(eventInput: EventInput, sourceInput?: EventSourceImpl | string | boolean): EventImpl | null {
    if (eventInput instanceof EventImpl) {
      let currentData = this.getCurrentData()
      let { _def: def, _instance: instance } = eventInput

      // already present? don't want to add an old snapshot
      if (currentData.eventStore.defs[def.defId]) {
        return getEventApi(currentData, def, instance)
      }

      return addParsedEvent(
        this,
        eventInput._calendarApi === this ? eventInput : new EventImpl(currentData, def, instance),
        eventApiToStore(eventInput),
      )
    }

    let state = this.getCurrentData()
    let eventSource: EventSource<any>

    if (sourceInput instanceof EventSourceImpl) {
      eventSource = sourceInput.internalEventSource
    } else if (typeof sourceInput === 'boolean') {
      if (sourceInput) { // true. part of the first event source
        [eventSource] = hashValuesToArray(state.eventSources)
      }
    } else if (sourceInput != null) { // an ID. accepts a number too
      let sourceApi = this.getEventSourceById(sourceInput) // TODO: use an internal function

      if (!sourceApi) {
        warn(`Unknown event source ID \`${sourceInput}\`.`) // TODO: test
        return null
      }
      eventSource = sourceApi.internalEventSource
    }

    let tuple = parseEvent(eventInput, eventSource, state, undefined, undefined, 'given')

    if (tuple) {
      return addParsedEvent(this, new EventImpl(state, tuple.def, tuple.instance), eventTupleToStore(tuple))
    }

    return null
  }

  // TODO: optimize
  getEventById(id: string): EventImpl | null {
    let state = this.getCurrentData()
    let { defs, instances } = state.eventStore
    id = String(id)

    for (let defId in defs) {
      let def = defs[defId]

      if (def.publicId === id) {
        if (def.recurringDef) {
          return getEventApi(state, def)
        }

        for (let instanceId in instances) {
          let instance = instances[instanceId]

          if (instance.defId === def.defId) {
            return getEventApi(state, def, instance)
          }
        }
      }
    }

    return null
  }

  getEvents(): EventImpl[] {
    let currentData = this.getCurrentData()

    return buildEventApis(currentData.eventStore, currentData)
  }

  removeAllEvents(): void {
    this.dispatch({ type: 'REMOVE_ALL_EVENTS' })
  }

  // Public Event Sources API
  // -----------------------------------------------------------------------------------------------------------------

  getEventSources(): EventSourceImpl[] {
    let state = this.getCurrentData()
    let sourceHash = state.eventSources
    let sourceApis: EventSourceImpl[] = []

    for (let internalId in sourceHash) {
      sourceApis.push(getEventSourceApi(state, sourceHash[internalId]))
    }

    return sourceApis
  }

  getEventSourceById(id: string): EventSourceImpl | null {
    let state = this.getCurrentData()
    let sourceHash = state.eventSources
    id = String(id)

    for (let sourceId in sourceHash) {
      if (sourceHash[sourceId].publicId === id) {
        return getEventSourceApi(state, sourceHash[sourceId])
      }
    }

    return null
  }

  addEventSource(sourceInput: EventSourceInput): EventSourceImpl {
    let state = this.getCurrentData()

    let sourceApi = sourceInput instanceof EventSourceImpl && sourceInput._calendarApi === this ? sourceInput : null
    let eventSource = sourceInput instanceof EventSourceImpl
      ? sourceInput.internalEventSource
      : parseEventSource(sourceInput, state)

    if (!eventSource) { // TODO: error?
      return null
    }

    // not already present? don't want to add an old snapshot
    if (!state.eventSources[eventSource.sourceId]) {
      this._eventSourceApis.add(sourceApi || new EventSourceImpl(state, eventSource))
      this.dispatch({ type: 'ADD_EVENT_SOURCES', sources: [eventSource] })
    }

    return getEventSourceApi(this.getCurrentData(), eventSource)
  }

  removeAllEventSources(): void {
    this.dispatch({ type: 'REMOVE_ALL_EVENT_SOURCES' })
  }

  refetchEvents(): void {
    this.dispatch({ type: 'FETCH_EVENT_SOURCES', isRefetch: true })
  }

  // Scroll
  // -----------------------------------------------------------------------------------------------------------------

  scrollToTime(timeInput: DurationInput): void {
    let time = createDuration(timeInput)

    if (time) {
      this.store!.emitter.trigger('_timeScrollRequest', time)
    }
  }

  // Button State
  // -----------------------------------------------------------------------------------------------------------------

  getButtonState(): ButtonStateMap {
    const currentData = this.getCurrentData()
    const { toolbarProps } = currentData

    const options = currentData.calendarOptions
    const buttonConfigs = options.buttons || {}
    const viewSpecs = currentData.viewSpecs

    const currentUnit = currentData.viewSpec.singleUnit
    const currentHintOrdinal = [
      currentUnit ? getSingleUnitText(currentUnit, options) : '',
      currentUnit,
    ]

    const buttonState: ButtonStateMap = {
      today: {
        text: options.todayText,
        hint: formatWithOrdinals(options.todayHint, currentHintOrdinal, options.todayText),
        isDisabled: !toolbarProps.isTodayEnabled,
      } as NavButtonState,

      prev: {
        text: options.prevText,
        hint: formatWithOrdinals(options.prevHint, currentHintOrdinal, options.prevText),
        isDisabled: !toolbarProps.isPrevEnabled,
      } as NavButtonState,

      next: {
        text: options.nextText,
        hint: formatWithOrdinals(options.nextHint, currentHintOrdinal, options.nextText),
        isDisabled: !toolbarProps.isNextEnabled,
      } as NavButtonState,

      prevYear: {
        text: options.prevYearText,
        hint: formatWithOrdinals(options.prevHint, [options.yearText, 'year'], options.prevYearText),
        isDisabled: false,
      } as NavButtonState,

      nextYear: {
        text: options.prevYearText,
        hint: formatWithOrdinals(options.nextHint, [options.yearText, 'year'], options.nextYearText),
        isDisabled: false,
      } as NavButtonState,
    }

    for (const viewSpecName in viewSpecs) {
      const viewSpec = viewSpecs[viewSpecName]
      const { singleUnit } = viewSpec
      const buttonTextKey = viewSpec.optionDefaults.buttonTextKey

      const buttonText =
        buttonConfigs[viewSpecName]?.text ||
        (buttonTextKey ? options[buttonTextKey] : '') ||
        (singleUnit ? getSingleUnitText(singleUnit, options) : '') ||
        viewSpecName

      const buttonHint = formatWithOrdinals(
        options.viewHint,
        [buttonText, viewSpecName], // ordinal arguments
        buttonText, // fallback text
      )

      buttonState[viewSpecName] = {
        text: buttonText,
        hint: buttonHint,
      }
    }

    return buttonState
  }
}

// with the object that will be its live one
function addParsedEvent(calendarApi: CalendarApiImpl, eventApi: EventImpl, eventStore: EventStore): EventImpl {
  calendarApi._eventApis.add(eventApi)
  calendarApi.dispatch({ type: 'ADD_EVENTS', eventStore })

  calendarApi.getCurrentData().emitter.trigger('eventAdd', {
    event: eventApi,
    relatedEvents: [],
    revert: () => {
      calendarApi.dispatch({
        type: 'REMOVE_EVENTS',
        eventStore: eventApiToStore(eventApi),
      })
    },
  })

  return eventApi
}

// Given a duration singular unit, like "week" or "day", finds a matching view spec.
// Preference is given to views that have corresponding buttons.
function getUnitViewSpec(data: CalendarData, unit: string): ViewSpec | null {
  let { viewSpecs, toolbarConfig } = data
  let viewTypes = [].concat(
    toolbarConfig.header ? toolbarConfig.header.viewsWithButtons : [],
    toolbarConfig.footer ? toolbarConfig.footer.viewsWithButtons : [],
  )
  let i
  let spec

  for (let viewType in viewSpecs) {
    viewTypes.push(viewType)
  }

  for (i = 0; i < viewTypes.length; i += 1) {
    spec = viewSpecs[viewTypes[i]]
    if (spec) {
      if (spec.singleUnit === unit) {
        return spec
      }
    }
  }

  return null
}

function getSingleUnitText(singleUnit: string, options: CalendarOptionsRefined): string {
  return options[singleUnit + 'TextLong'] || options[singleUnit + 'Text']
}
