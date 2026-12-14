import { memoize, memoizeObjArg } from '../util/memoize'
import { Action } from './actions'
import { DateEnv } from '../datelib/env'
import { PlainMs } from '../datelib/marker'
import { joinDateTimeFormatParts } from '../datelib/formatting-utils'
import { CalendarApiImpl } from '../api/CalendarApiImpl'
import { isPropsEqualShallow } from '../util/object'
import { getDateProfileAnchor } from '../date-profile/steps'
import { DateProfile, DateProfileGenerator, DateProfileGeneratorProps, RenderRangeBuilder, buildDateProfileGenerator } from '../date-profile/DateProfileGenerator'
import { reduceViewType } from './reducers/view-type'
import { getInitialDate, reduceCurrentDate } from './reducers/current-date'
import { reduceDynamicOptionOverrides } from './reducers/dynamic-options'
import { reduceDateProfile } from './reducers/date-profile'
import { reduceEventSources, initEventSources, reduceEventSourcesNewTimeZone, computeEventSourcesLoading } from './reducers/event-sources'
import { reduceEventStore } from './reducers/event-store'
import { expandRecurring } from '../events/recurring-event'
import { rereadEvents } from '../events/event-parse'
import { reduceDateSelection } from './reducers/date-selection'
import { reduceSelectedEvent } from './reducers/selected-event'
import { reduceEventDrag } from './reducers/event-drag'
import { reduceEventResize } from './reducers/event-resize'
import { Emitter } from '../util/Emitter'
import { CalendarOptions, CalendarListeners } from '../options/options'
import { rangeContainsMarker } from '../datelib/date-range'
import { ViewImpl } from '../api/ViewImpl'
import { EventStore, createEmptyEventStore } from '../events/event-store'
import { CalendarContext } from '../context/CalendarContext'
import { CalendarDataManagerState, CalendarDerivedData, CalendarOptionsData, CalendarCurrentViewData, CalendarData } from './data-types'
import { buildTitleParts } from './title'
import { buildToolbarProps } from '../toolbar/toolbar-props'
import { buildEventUiBases, buildEventUiBySource, buildViewUiProps, computeIsLoading, parseContextBusinessHours } from './derived-data'
import { isOpenRangeEqual } from '../util/date'
import { createNowManager } from '../now/CalendarNowManager'
import { createNowTimerRunner } from '../now/NowTimerRunner'
import { CalendarController } from '../calendar/CalendarController'
import { createOptionsRefinerCache } from '../options/refiner'

export interface CalendarStoreConfig {
  calendarApi: CalendarApiImpl // the store attaches itself (calendarApi.store)
  // only notify subscribers while mounted. otherwise changes are held until mount().
  // for React, where a render might never commit, or the calendar might be unmounted
  isMountGated?: boolean
}

// what a drain completed. the new data is store.getData()
export interface CalendarStoreChange {
  completedActions: Action[] // non-idle
  isUrgent: boolean // a drag or resize: render synchronously, without rerenderDelay
  isInCommit: boolean // from inside a React commit (a layout effect), where flushSync isn't allowed
}

export type CalendarStoreListener = (change: CalendarStoreChange) => void

export interface CalendarStore {
  /*
  Starts timers, runs effects queued by render-time updates, and delivers data changes held while
  not mounted. Idempotent. Called again after unmount() for remounts (Strict Mode, <Activity>,
  rendering after destroy())
  */
  mount(): void

  /*
  For a mount-gated calendar: the data the committed render showed. Call from each commit, before
  mount(), which compares against it
  */
  setCommittedData(data: CalendarData): void

  unmount(): void
  destroy(): void

  /*
  Will NOT notify subscribers unless there were other actions in the queue.
  With isRendering, called during a render: effects wait for flushEffects(), and subscribers aren't
  called, because the render uses the returned data
  */
  update(optionOverrides: CalendarOptions, isRendering?: boolean): CalendarData

  // runs effects queued by render-time updates. call after each commit
  flushEffects(): void

  /*
  Binds the given controller, unbinding the previous one. Called with committed data: by CalendarInner
  after each commit, before it emits datesSet, and after each reduction when not mount-gated (vanilla)
  */
  syncController(controller: CalendarController | undefined): void

  // WILL notify subscribers
  resetOptions(optionOverrides: CalendarOptions, changedOptionNames?: string[]): void

  // subscribers are called once per drain that completed actions, after it settles. not on
  // initialization, idle-only drains or render-time drains, and, mount-gated, only while mounted
  subscribe(listener: CalendarStoreListener): () => void

  getState(): CalendarDataManagerState // internal state
  getData(): CalendarData // internal state + computed
  getCurrentData(): CalendarData // the same, for passing around
  dispatch(action: Action): void

  // used by CalendarApiImpl
  emitter: Emitter<Required<CalendarListeners>>
  // the last refinement's raw input and refiners. the API reads them (getOption, on), mid-dispatch too
  readonly currentCalendarOptionsRefiners: any
  readonly currentCalendarOptionsInput: CalendarOptions
}

/*
The calendar's state, and the pipeline that reduces actions into it. One per calendar, created together
with its API object (in React, in one useState initializer, so a discarded Strict Mode replay discards
both). See planning/phase-9-store.md

React reduces during render (the driver's update(props, true)), by design: render-time purity can't keep
today's behavior (planning/phase-11b-feasibility.md, option A). What that guarantees:
- replays on a surviving store are idempotent: the same props reduce IDLE, with memo hits, no reparse, no
  new ids, no refetch. Not React 18 Strict Mode's initial double invocation, which makes a second store
- subscribers hear of changes only while mounted, and the controller binds from committed props only
- callbacks a render-time drain queues (`loading`) run at the next drain that may run effects: a
  flushEffects after a commit, or an API dispatch or fetch completion while mounted
- user code runs during render: fetch functions, success callbacks, transforms, range functions. So do
  the emitter's option binding and the now timer's re-arming
- a render that never commits still advanced the store: later API reads see its state, its fetches are
  adopted, its held callbacks run at the next eligible drain

A closure rather than a class, so its private state and stages minify (planning/size-perf-plan.md, St1)
*/
export function createCalendarStore(config: CalendarStoreConfig): CalendarStore {
  const { calendarApi, isMountGated } = config

  const computeCurrentViewDataMemo = memoize(computeCurrentViewData)
  const buildDateProfileGeneratorMemo = memoizeObjArg(buildDateProfileGenerator)
  const buildViewApiMemo = memoize(buildViewApi)
  const buildViewUiPropsMemo = memoizeObjArg(buildViewUiProps)
  const buildEventUiBySourceMemo = memoize(buildEventUiBySource, isPropsEqualShallow)
  const buildEventUiBasesMemo = memoize(buildEventUiBases)
  const parseContextBusinessHoursMemo = memoizeObjArg(parseContextBusinessHours)
  const buildToolbarPropsMemo = memoize(buildToolbarProps)
  const buildTitlePartsMemo = memoize(buildTitleParts)
  const joinTitlePartsMemo = memoize(joinDateTimeFormatParts)

  const nowManager = createNowManager()
  const nowTimer = createNowTimerRunner(handleNowChange)
  const emitter = new Emitter<Required<CalendarListeners>>()
  const optionsRefiner = createOptionsRefinerCache()

  let isDrainingActionQueue = false
  let actionQueue: Action[] = []

  /*
  Side effects that users or other objects can observe (callbacks, bindings). They run after the
  reduction that queued them, except during a render-time update(), where they wait for
  flushEffects() after the commit. A render might never commit (Suspense), so it mustn't have them.
  */
  let effectQueue: (() => void)[] = []
  let isMounted = false
  let isInCommit = false
  let pendingActions: Action[] = [] // completed while not mounted, for isMountGated
  let committedData: CalendarData | undefined // what the latest committed render showed (React)

  /*
  The controller option as of the last commit, and whether unmount() unbound it. Reconciled against
  committed data only, so a render that never commits can't bind its controller
  */
  let committedController: CalendarController | undefined
  let isControllerDetached = false

  let optionOverrides: CalendarOptions = {}
  let listeners: CalendarStoreListener[] = []

  let state: CalendarDataManagerState // internal state
  let data: CalendarData // internal state + computed

  const store: CalendarStore = {
    mount,
    setCommittedData(newCommittedData) {
      committedData = newCommittedData
    },
    unmount,
    destroy: unmount,
    update,
    flushEffects,
    syncController,
    resetOptions,
    subscribe,
    getState: () => state,
    getData: getCurrentData,
    getCurrentData,
    dispatch,
    emitter,
    get currentCalendarOptionsRefiners() {
      return optionsRefiner.currentCalendarOptionsRefiners
    },
    get currentCalendarOptionsInput() {
      return optionsRefiner.currentCalendarOptionsInput
    },
  }

  calendarApi.store = store

  return store

  // Mounting, rendering, options
  // -------------------------------------------------------------------------------------------------

  function mount() {
    if (!isMounted) {
      isMounted = true
      isInCommit = true // before anything that might drain, like the timer catching up
      nowTimer.start()
      // binds initially (vanilla), or rebinds after unmount() unless another calendar took it
      syncController(
        isMountGated ? committedController : data.calendarOptions.controller,
      )

      flushEffects()

      // changes made while not mounted. A committed render that picked them up already shows them,
      // like the one that shows an <Activity> again, so only a change since that commit needs another.
      // Not since the latest render: React may have discarded that one
      const heldActions = pendingActions
      if (heldActions.length) {
        pendingActions = []
        if (data !== committedData) {
          notify(heldActions, true)
        }
      }
      isInCommit = false
    }
  }

  function unmount() {
    if (isMounted) {
      isMounted = false
      nowTimer.stop()
    }

    if (committedController) {
      committedController._unsetApi(calendarApi)
      isControllerDetached = true
    }
  }

  function update(newOptionOverrides: CalendarOptions, isRendering = false): CalendarData {
    optionOverrides = newOptionOverrides
    actionQueue.push({ type: 'IDLE' }) // ensure reducer gets called
    drainActionQueue(isRendering)

    return data
  }

  function flushEffects() {
    if (effectQueue.length && !isDrainingActionQueue) {
      const wasInCommit = isInCommit
      isInCommit = true
      drainActionQueue()
      isInCommit = wasInCommit
    }
  }

  function syncController(controller: CalendarController | undefined) {
    if (controller !== committedController) {
      committedController?._unsetApi(calendarApi) // only if still bound to this calendar
      committedController = controller
      isControllerDetached = false
      controller?._setApi(calendarApi)
    } else if (isControllerDetached) {
      // after unmount(), only take it back if no other calendar has
      isControllerDetached = false
      controller?._restoreApi(calendarApi)
    }
  }

  function queueEffect(effect: () => void) {
    effectQueue.push(effect)
  }

  function resetOptions(newOptionOverrides: CalendarOptions, changedOptionNames?: string[]) {
    if (changedOptionNames === undefined) {
      optionOverrides = newOptionOverrides
    } else {
      optionOverrides = { ...optionOverrides, ...newOptionOverrides }
      for (let optionName of changedOptionNames) {
        if (!(optionName in newOptionOverrides)) {
          delete optionOverrides[optionName] // a named option left out was removed
        }
      }
      optionsRefiner.invalidate(changedOptionNames)
    }

    dispatch({ type: 'RESET_OPTIONS' })
  }

  function subscribe(listener: CalendarStoreListener): () => void {
    listeners.push(listener)

    return () => {
      listeners = listeners.filter((otherListener) => otherListener !== listener)
    }
  }

  function getCurrentData(): CalendarData {
    return data
  }

  // Dispatching, draining the queue, notifying
  // -------------------------------------------------------------------------------------------------

  function handleNowChange() {
    dispatch({ type: 'UPDATE_NOW' })
  }

  function dispatch(action: Action) {
    actionQueue.push(action)

    if (!isDrainingActionQueue) {
      drainActionQueue()
    }
  }

  function drainActionQueue(isRendering = false) {
    const isInit = !state
    const actionsComplete: Action[] = [] // non-idle

    isDrainingActionQueue = true

    // a mount-gated calendar holds effects while not mounted, e.g. ones a render that never committed
    // queued, until a later fetch drains here
    const canRunEffects = !isRendering && (isMounted || !isMountGated)

    // effects run after the reduction that queued them, and may dispatch more actions
    while (actionQueue.length || (canRunEffects && effectQueue.length)) {
      if (actionQueue.length) {
        const action = actionQueue.shift()

        ;({ state, data } = reduce(state, data, action))

        for (const liveApis of calendarApi._liveApis) {
          liveApis.sync(data)
        }

        // outside React, the reduced data is what renders. React's CalendarInner syncs on commit
        if (!isMountGated && isMounted) {
          syncController(data.calendarOptions.controller)
        }

        if (action.type !== 'IDLE') {
          actionsComplete.push(action)
        }
      } else {
        const effects = effectQueue
        effectQueue = []

        for (const effect of effects) {
          effect()
        }
      }
    }

    isDrainingActionQueue = false

    for (const liveApis of calendarApi._liveApis) {
      liveApis.settle()
    }

    if (!isInit && !isRendering && actionsComplete.length) {
      deliverDataChange(actionsComplete)
    }
  }

  function deliverDataChange(actionsComplete: Action[]) {
    if (isMountGated && !isMounted) {
      pendingActions.push(...actionsComplete)
    } else {
      notify(actionsComplete, isInCommit)
    }
  }

  function notify(completedActions: Action[], isChangeInCommit: boolean) {
    const change: CalendarStoreChange = {
      completedActions,
      isUrgent: computeIsUrgent(completedActions),
      isInCommit: isChangeInCommit,
    }

    for (const listener of listeners) {
      listener(change)
    }
  }

  // The reduce pipeline: one action through the stages
  // -------------------------------------------------------------------------------------------------

  /*
  One action through the pipeline's stages, in their dependency order, which is also the order of their
  side effects. Between stages are checkpoints, where those side effects run, at the same points as
  before the split. API reads see the previous data until this returns and the drain installs the new.
  See planning/phase-9-store.md (the staged pipeline)
  */
  function reduce(
    prevState: CalendarDataManagerState | undefined,
    prevData: CalendarData | undefined,
    action: Action,
  ): { state: CalendarDataManagerState; data: CalendarData } {
    // a refresh probed a profile that another action (one the validRange function dispatched, say)
    // has replaced since: its probe is stale, and the new profile was built with the current inputs
    if (action.type === 'REFRESH_DATE_PROFILE' && (!prevState || prevState.dateProfile !== action.probedDateProfile)) {
      action = { type: 'IDLE' }
    }

    // 1. options
    let { dynamicOptionOverrides, optionsData } = reduceOptions(prevState, action)

    // 2. view type and view data (refines the view's options, then gives `now` to the now manager)
    let currentViewType = prevState
      ? reduceViewType(prevState.currentViewType, action)
      : (optionsData.calendarOptions.initialView || optionsData.pluginHooks.initialView)
    let currentViewData = computeCurrentViewDataMemo(currentViewType, optionsData)

    // checkpoint: the emitter calls the view's handlers from here on
    emitter.setThisContext(calendarApi)
    emitter.setOptions(currentViewData.options)

    let calendarContext = buildCalendarContext(optionsData)

    // 3. now (the timer re-arms itself if its inputs changed)
    let nowDate = reduceNowDate(optionsData)

    // 4. current date, date profile
    let { currentDate, dateProfile } = reduceDates(
      prevState, prevData, action, optionsData, currentViewData, nowDate,
    )

    // 5. event sources (checkpoints: each dirty source's fetch)
    // 6. event stores
    let { eventSources, eventStore, renderableEventStore } = reduceEvents(
      prevState, action, optionsData, currentViewData, dateProfile, calendarContext,
    )

    // 7. derived: UI bases, business hours. selection, drag, resize
    let { newState, derived } = reduceUiAndSelection(
      prevState, action, calendarContext, {
        dynamicOptionOverrides,
        currentViewType,
        currentDate,
        dateProfile,
        eventSources,
        eventStore,
        renderableEventStore,
        nowDate,
      },
    )

    // 8. plugin slices
    reducePluginSlices(prevState, action, optionsData, calendarContext, newState, derived)

    // 9. loading transition (checkpoint: queues the deferred `loading` callback)
    captureLoading(prevState, newState, calendarContext)

    // 10. CalendarData
    let newData = buildData(optionsData, currentViewData, derived, newState, currentDate, dateProfile, nowDate)

    // 11. late stage: time zone change, option change handlers (checkpoint: runs the handlers)
    reduceLate(prevData, optionsData, dateProfile, newState, newData)

    return { state: newState, data: newData }
  }

  function reduceOptions(prevState: CalendarDataManagerState | undefined, action: Action) {
    let dynamicOptionOverrides = prevState
      ? reduceDynamicOptionOverrides(prevState.dynamicOptionOverrides, action)
      : {}

    let optionsData = optionsRefiner.computeOptionsData(
      optionOverrides,
      dynamicOptionOverrides,
      calendarApi,
    )

    return { dynamicOptionOverrides, optionsData }
  }

  function buildCalendarContext(optionsData: CalendarOptionsData): CalendarContext {
    return {
      nowManager,
      dateEnv: optionsData.dateEnv,
      options: optionsData.calendarOptions,
      pluginHooks: optionsData.pluginHooks,
      calendarApi,
      dispatch,
      emitter,
      getCurrentData,
    }
  }

  function reduceNowDate(optionsData: CalendarOptionsData): PlainMs {
    return nowTimer.update({
      unit: 'day',
      unitValue: 1,
      nowIndicatorSnap: 'auto',
      nowManager,
      dateEnv: optionsData.dateEnv,
    }).nowDate
  }

  function reduceDates(
    prevState: CalendarDataManagerState | undefined,
    prevData: CalendarData | undefined,
    action: Action,
    optionsData: CalendarOptionsData,
    currentViewData: CalendarCurrentViewData,
    nowDate: PlainMs,
  ) {
    let currentDate = prevState
      ? reduceCurrentDate(prevState.currentDate, action)
      : getInitialDate(optionsData.calendarOptions, optionsData.dateEnv, nowManager)

    let dateProfile: DateProfile
    if (!prevState) {
      dateProfile = currentViewData.dateProfileGenerator.build(currentDate, nowDate)
    } else {
      dateProfile = prevState.dateProfile
      // Check for generator change
      if (prevData && prevData.dateProfileGenerator !== currentViewData.dateProfileGenerator) {
        dateProfile = currentViewData.dateProfileGenerator.build(currentDate, nowDate)
      }
      dateProfile = reduceDateProfile(dateProfile, action, currentDate, nowDate, currentViewData.dateProfileGenerator)

      // a new day, and nothing rebuilt the profile: a now-dependent validRange may have moved
      if (dateProfile === prevState.dateProfile && nowDate !== prevState.nowDate) {
        probeNewDayValidRange(dateProfile, currentViewData.dateProfileGenerator, nowDate)
      }
    }

    // Adjust currentDate if out of range
    if (
      (action && (action.type === 'PREV' || action.type === 'NEXT')) ||
      !rangeContainsMarker(dateProfile.activeRange, currentDate)
    ) {
      currentDate = dateProfile.currentRange.start
    }

    return { currentDate, dateProfile }
  }

  /*
  Calls only the validRange function (once), and only if the range changed by value, rebuilds the profile
  as it was built (reusing this result instead of calling the function again) and installs it through
  REFRESH_DATE_PROFILE: then the events and datesSet follow, as for navigation. A rebuilt profile with no
  valid date (no active range) isn't installed: the views can't render one (the same TypeError as creating
  the calendar that day), so the old profile stays, as before this. Built-in generators only: a custom class
  has no rebuild protocol yet. See planning/phase-10-date-profile.md §4
  */
  function probeNewDayValidRange(dateProfile: DateProfile, generator: DateProfileGenerator, nowDate: PlainMs) {
    let { props } = generator

    if (
      !props.dateProfileGeneratorClass &&
      typeof props.validRangeInput === 'function' &&
      getDateProfileAnchor(dateProfile)
    ) {
      let untrimmedValidRange = generator.buildValidRange(nowDate)

      if (!isOpenRangeEqual(generator.trimHiddenDays(untrimmedValidRange), dateProfile.validRange)) {
        let anchor = getDateProfileAnchor(dateProfile)
        let refreshed = generator.build(
          anchor.date,
          nowDate,
          anchor.direction,
          anchor.forceToValid,
          untrimmedValidRange,
        )

        if (refreshed.activeRange) {
          dispatch({
            type: 'REFRESH_DATE_PROFILE',
            dateProfile: refreshed,
            probedDateProfile: dateProfile,
            dateProfileGenerator: generator,
          })
        }
      }
    }
  }

  function reduceEvents(
    prevState: CalendarDataManagerState | undefined,
    action: Action,
    optionsData: CalendarOptionsData,
    currentViewData: CalendarCurrentViewData,
    dateProfile: DateProfile,
    calendarContext: CalendarContext,
  ) {
    let eventSources = prevState
      ? reduceEventSources(prevState.eventSources, action, dateProfile, prevState.eventStore, calendarContext)
      : initEventSources(optionsRefiner.currentCalendarOptionsInput, dateProfile, calendarContext)

    let eventStore = prevState
      ? reduceEventStore(prevState.eventStore, action, eventSources, dateProfile, calendarContext)
      : createEmptyEventStore()

    let isEventsLoading = computeEventSourcesLoading(eventSources)
    // initially the same empty store, which the next reduction keeps instead of swapping in an equal one
    let renderableEventStore = !prevState
      ? eventStore
      : (isEventsLoading && !currentViewData.options.progressiveEventRendering)
        ? (prevState.renderableEventStore || eventStore)
        : eventStore

    return { eventSources, eventStore, renderableEventStore }
  }

  function reduceUiAndSelection(
    prevState: CalendarDataManagerState | undefined,
    action: Action,
    calendarContext: CalendarContext,
    reduced: Pick<CalendarDataManagerState,
      'dynamicOptionOverrides' | 'currentViewType' | 'currentDate' | 'dateProfile' |
      'eventSources' | 'eventStore' | 'renderableEventStore' | 'nowDate'>,
  ): { newState: CalendarDataManagerState, derived: CalendarDerivedData } {
    // derived (memoized), in the order they were computed when they were state
    let { eventUiSingleBase, selectionConfig } = buildViewUiPropsMemo(calendarContext)
    let eventUiBySource = buildEventUiBySourceMemo(reduced.eventSources)
    // initially too, so the next reduction gets the same object back from the memo
    let eventUiBases = buildEventUiBasesMemo(eventUiSingleBase, eventUiBySource)
    let derived: CalendarDerivedData = {
      selectionConfig,
      eventUiBases,
      businessHours: parseContextBusinessHoursMemo(calendarContext),
    }

    let newState: CalendarDataManagerState = {
      dynamicOptionOverrides: reduced.dynamicOptionOverrides,
      currentViewType: reduced.currentViewType,
      currentDate: reduced.currentDate,
      dateProfile: reduced.dateProfile,
      eventSources: reduced.eventSources,
      eventStore: reduced.eventStore,
      renderableEventStore: reduced.renderableEventStore,
      dateSelection: prevState ? reduceDateSelection(prevState.dateSelection, action) : null,
      eventSelection: prevState ? reduceSelectedEvent(prevState.eventSelection, action) : '',
      eventDrag: prevState ? reduceEventDrag(prevState.eventDrag, action) : null,
      eventResize: prevState ? reduceEventResize(prevState.eventResize, action) : null,
      nowDate: reduced.nowDate,
    }

    return { newState, derived }
  }

  // each plugin reducer gets the same snapshot, taken before the first, and its result is merged in
  function reducePluginSlices(
    prevState: CalendarDataManagerState | undefined,
    action: Action,
    optionsData: CalendarOptionsData,
    calendarContext: CalendarContext,
    newState: CalendarDataManagerState,
    derived: CalendarDerivedData,
  ) {
    let contextAndState = { ...calendarContext, ...derived, ...newState }
    for (let reducer of optionsData.pluginHooks.reducers) {
      Object.assign(newState, reducer(prevState, action, contextAndState))
    }
  }

  // per action, comparing this action's input and output (not settled snapshots)
  function captureLoading(
    prevState: CalendarDataManagerState | undefined,
    newState: CalendarDataManagerState,
    calendarContext: CalendarContext,
  ) {
    let wasLoading = prevState ? computeIsLoading(prevState, calendarContext) : false
    let isLoading = computeIsLoading(newState, calendarContext)

    if (wasLoading !== isLoading) {
      queueEffect(() => emitter.trigger('loading', isLoading))
    }
  }

  function buildData(
    optionsData: CalendarOptionsData,
    currentViewData: CalendarCurrentViewData,
    derived: CalendarDerivedData,
    newState: CalendarDataManagerState,
    currentDate: PlainMs, // the core's, even if a plugin slice returned its own
    dateProfile: DateProfile,
    nowDate: PlainMs,
  ): CalendarData {
    let viewTitleParts = buildTitlePartsMemo(dateProfile, currentViewData.options, optionsData.dateEnv)
    let viewTitle = joinTitlePartsMemo(viewTitleParts)

    let toolbarProps = buildToolbarPropsMemo(
      currentViewData.viewSpec,
      dateProfile,
      currentViewData.dateProfileGenerator,
      currentDate,
      nowDate,
      viewTitle,
    )

    return {
      viewTitle,
      viewTitleParts,
      nowManager,
      calendarApi,
      dispatch,
      syncController,
      emitter,
      getCurrentData,
      toolbarProps,
      ...optionsData,
      ...currentViewData,
      ...derived, // before the slices, which a plugin slice's same-named key overrode when these were state
      ...newState,
    }
  }

  /*
  After the data is built: a time zone change refetches (per source, as in stage 5) and expands the
  recurring events again, since the view's dates are other moments now. An `eventTimeZone` change reads events
  again. Both write into the new state and data. Then the change handlers of the options that changed run with
  the new data (getCurrentData() still returns the previous), each handler once
  */
  function reduceLate(
    prevData: CalendarData | undefined,
    optionsData: CalendarOptionsData,
    dateProfile: DateProfile,
    newState: CalendarDataManagerState,
    newData: CalendarData,
  ) {
    let changeHandlers = optionsData.pluginHooks.optionChangeHandlers

    if (prevData) {
      let { timeZone, eventTimeZone } = optionsData.calendarOptions
      let isNewTimeZone = prevData.calendarOptions.timeZone !== timeZone
      let isNewEventTimeZone = eventTimeZone && prevData.calendarOptions.eventTimeZone !== eventTimeZone

      if (isNewTimeZone) {
        // HACK
        newState.eventSources = newData.eventSources = reduceEventSourcesNewTimeZone(newData.eventSources, dateProfile, newData)
      }

      if (isNewTimeZone || isNewEventTimeZone) {
        let { eventStore, renderableEventStore } = newData
        let expand = (store: EventStore) => expandRecurring(
          isNewEventTimeZone ? rereadEvents(store, newData) : store,
          { kind: 'plain', range: dateProfile.activeRange },
          newData,
          true,
        )

        newState.eventStore = newData.eventStore = expand(eventStore)
        newState.renderableEventStore = newData.renderableEventStore = renderableEventStore === eventStore
          ? newData.eventStore
          : expand(renderableEventStore)
      }

      let calledHandlers = []

      for (let optionName of optionsRefiner.changedCalendarOptionNames) {
        let changeHandler = changeHandlers[optionName]

        if (changeHandler && calledHandlers.indexOf(changeHandler) === -1) {
          calledHandlers.push(changeHandler)
          let { calendarOptions } = optionsData

          changeHandler( // refined, unless it's a data option, which isn't
            optionName in calendarOptions
              ? calendarOptions[optionName]
              : optionsRefiner.currentCalendarOptionsInput[optionName],
            newData,
            optionsRefiner.forcedCalendarOptionNames,
          )
        }
      }
    }
  }

  // memoized: optionsData is the same object while no option changed
  function computeCurrentViewData(viewType: string, optionsData: CalendarOptionsData): CalendarCurrentViewData {
    let viewSpec = optionsData.viewSpecs[viewType]

    if (!viewSpec) {
      throw new Error(`viewType "${viewType}" is not available. Please make sure you've loaded all neccessary plugins`)
    }

    let refinedOptions = optionsRefiner.processRawViewOptions(viewSpec, optionsData)

    nowManager.handleInput(optionsData.dateEnv, refinedOptions.now)

    let generatorProps: DateProfileGeneratorProps = {
      dateProfileGeneratorClass: viewSpec.optionDefaults.dateProfileGeneratorClass as any,
      duration: viewSpec.duration,
      durationUnit: viewSpec.durationUnit,
      usesMinMaxTime: viewSpec.optionDefaults.usesMinMaxTime as any,
      dateEnv: optionsData.dateEnv,
      calendarApi,
      slotMinTime: refinedOptions.slotMinTime,
      slotMaxTime: refinedOptions.slotMaxTime,
      showNonCurrentDates: refinedOptions.showNonCurrentDates,
      dayCount: refinedOptions.dayCount,
      dateAlignment: refinedOptions.dateAlignment,
      dateIncrement: refinedOptions.dateIncrement,
      hiddenDays: refinedOptions.hiddenDays,
      weekends: refinedOptions.weekends,
      validRangeInput: refinedOptions.validRange,
      visibleRangeInput: refinedOptions.visibleRange,
      fixedWeekCount: refinedOptions.fixedWeekCount,
    }

    // the view's render range (the table views'), for the base class only: a custom class keeps today's
    // props exactly (no new key), which are also the memo key
    let renderRange = viewSpec.optionDefaults.dateProfileRenderRange as RenderRangeBuilder | undefined
    if (renderRange && !generatorProps.dateProfileGeneratorClass) {
      generatorProps.renderRange = renderRange
    }

    let dateProfileGenerator = buildDateProfileGeneratorMemo(generatorProps)

    let viewApi = buildViewApiMemo(viewType, getCurrentData, optionsData.dateEnv)

    return { viewSpec, options: refinedOptions, dateProfileGenerator, viewApi }
  }
}

function buildViewApi(type: string, getCurrentData: () => CalendarData, dateEnv: DateEnv) {
  return new ViewImpl(type, getCurrentData, dateEnv)
}

// drags and resizes render synchronously, without rerenderDelay
function computeIsUrgent(actions: Action[]): boolean {
  for (const action of actions) {
    if (
      action.type === 'SET_EVENT_DRAG' ||
      action.type === 'UNSET_EVENT_DRAG' ||
      action.type === 'SET_EVENT_RESIZE' ||
      action.type === 'UNSET_EVENT_RESIZE' ||
      // could happen as a result of a drag or resize and must be part of same sync pipeline
      action.type === 'MERGE_EVENTS'
    ) {
      return true
    }
  }
  return false
}
