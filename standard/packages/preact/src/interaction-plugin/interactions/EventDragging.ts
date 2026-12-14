import { EventApi } from '../../api/EventApi'
import type { EventDragMutationMassager, EventDropTransformer } from '../../plugins/plugin-types'
import { ViewApi } from '../../api/ViewApi'
import type { EventChangeInfo, EventAddInfo, EventRemoveInfo } from '../../events/event-crud'
import type { EventRenderRange } from '../../event-segs/event-ranges'
import type { PointerDragEvent } from '../../interactions/pointer-types'
import type { Hit } from '../../interactions/hit'
import { computeHitDelta, getHitStart } from '../../interactions/hit'
import type { EventMutation } from '../../events/event-mutation'
import { applyMutationToEventStore, getDeltaDuration, rebaseInteractionEvents } from '../../events/event-mutation'
import { getEventDates } from '../../events/event-instance'
import { DateValue, toPlainMs } from '../../datelib/date-value'
import { startOfDay, timeAsMs } from '../../datelib/marker'
import type { EventStore } from '../../events/event-store'
import { getRelevantEvents, createEmptyEventStore } from '../../events/event-store'
import type { EventInteractionState } from '../../interactions/event-interaction-state'
import { enableCursor, disableCursor } from '../../util/dom-manip'
import { getElEventRange } from '../../events/components/el-event-range'
import { Interaction } from '../../interactions/interaction'
import { HitTarget, hitTargetStore, isValidSegDownEl } from '../../interactions/hit-target'
import type { CalendarContext } from '../../context/CalendarContext'
import { buildEventApis } from '../../api/EventImpl'
import { isInteractionValid } from '../../validation/validation'
import { EventImpl } from '../../api/EventImpl'
import { getAppendableRoot } from '../../util/dom-manip'
import classNames from '../../styles.module.css'
import { HitDragging } from './HitDragging'
import { FeaturefulElementDragging } from '../dnd/FeaturefulElementDragging'
import { buildDatePointApiWithContext } from '../callback-info'
import { isDateSpansEqual } from '../../events/date-span'

export type EventDragStopInfo = EventDragInfo
export type EventDragStartInfo = EventDragInfo

export interface EventDragInfo {
  el: HTMLElement
  event: EventApi
  jsEvent: MouseEvent
  view: ViewApi
}

export class EventDragging extends Interaction { // TODO: rename to EventSelectingAndDragging
  // TODO: test this in IE11
  // QUESTION: why do we need it on the resizable???
  static SELECTOR = `.${classNames.internalEventDraggable}, .${classNames.internalEventResizable}`

  dragging: FeaturefulElementDragging
  hitDragging: HitDragging

  // internal state
  subjectEl: HTMLElement | null = null
  isDragging: boolean = false
  eventRange: EventRenderRange | null = null
  relevantEvents: EventStore | null = null // the events being dragged
  receivingContext: CalendarContext | null = null
  validMutation: EventMutation | null = null
  mutatedRelevantEvents: EventStore | null = null

  constructor(target: HitTarget) {
    super(target)
    let { options } = target.context

    let dragging = this.dragging = new FeaturefulElementDragging(target.el)
    dragging.pointer.selector = EventDragging.SELECTOR
    dragging.touchScrollAllowed = false
    dragging.autoScroller.isEnabled = options.dragScroll

    let hitDragging = this.hitDragging = new HitDragging(this.dragging, hitTargetStore)
    hitDragging.useSubjectCenter = target.useEventCenter
    hitDragging.emitter.on('pointerdown', this.handlePointerDown)
    hitDragging.emitter.on('dragstart', this.handleDragStart)
    hitDragging.emitter.on('hitupdate', this.handleHitUpdate)
    hitDragging.emitter.on('pointerup', this.handlePointerUp)
    hitDragging.emitter.on('dragend', this.handleDragEnd)
  }

  destroy() {
    this.dragging.destroy()
  }

  handlePointerDown = (ev: PointerDragEvent) => {
    let origTarget = ev.origEvent.target as HTMLElement
    let { target, dragging } = this
    let { mirror } = dragging
    let { options } = target.context
    let initialContext = target.context
    this.subjectEl = ev.subjectEl as HTMLElement
    let eventRange = this.eventRange = getElEventRange(ev.subjectEl as HTMLElement)!
    let eventInstanceId = eventRange.instance!.instanceId

    this.relevantEvents = getRelevantEvents(
      initialContext.getCurrentData().eventStore,
      eventInstanceId,
    )

    dragging.minDistance = ev.isTouch ? 0 : options.eventDragMinDistance
    dragging.delay =
      // only do a touch delay if touch and this event hasn't been selected yet
      (ev.isTouch && eventInstanceId !== initialContext.getCurrentData().eventSelection) ?
        getTouchDelay(target) :
        null

    mirror.parentNode = getAppendableRoot(origTarget) as HTMLElement
    mirror.revertDuration = options.dragRevertDuration
    mirror.colorScheme = options.colorScheme || ''

    let isValid =
      isValidSegDownEl(target, origTarget) &&
      !origTarget.closest(`.${classNames.internalEventResizer}`) // NOT on a resizer

    if (!isValid) {
      dragging.cancel()
    } else {
      // disable dragging for elements that are resizable (ie, selectable)
      // but are not draggable
      // TODO: merge this with .cancel() ?
      this.isDragging = (ev.subjectEl as HTMLElement)
        .classList.contains(classNames.internalEventDraggable)
    }
  }

  handleDragStart = (ev: PointerDragEvent) => {
    let initialContext = this.target.context
    let eventRange = this.eventRange!
    let eventInstanceId = eventRange.instance.instanceId

    if (ev.isTouch) {
      // need to select a different event?
      if (eventInstanceId !== initialContext.getCurrentData().eventSelection) {
        initialContext.dispatch({ type: 'SELECT_EVENT', eventInstanceId })
      }
    } else {
      // if now using mouse, but was previous touch interaction, clear selected event
      initialContext.dispatch({ type: 'UNSELECT_EVENT' })
    }

    if (this.isDragging) {
      initialContext.calendarApi.unselect(ev) // unselect *date* selection
      initialContext.emitter.trigger('eventDragStart', {
        el: this.subjectEl,
        event: new EventImpl(initialContext, eventRange.def, eventRange.instance),
        jsEvent: ev.origEvent as MouseEvent, // Is this always a mouse event? See #4655
        view: initialContext.viewApi,
      } as EventDragStartInfo)
    }
  }

  handleHitUpdate = (hit: Hit | null, isFinal: boolean) => {
    if (!this.isDragging) {
      return
    }

    let relevantEvents = this.relevantEvents!
    let initialHit = this.hitDragging.initialHit!
    let initialContext = this.target.context

    // states based on new hit
    let receivingContext: CalendarContext | null = null
    let mutation: EventMutation | null = null
    let mutatedRelevantEvents: EventStore | null = null
    let isInvalid = false
    let interaction: EventInteractionState = {
      affectedEvents: relevantEvents,
      mutatedEvents: createEmptyEventStore(),
      isEvent: true,
    }

    if (hit) {
      receivingContext = hit.context
      let receivingOptions = receivingContext.options

      if (
        initialContext === receivingContext ||
        (receivingOptions.editable && receivingOptions.droppable)
      ) {
        mutation = computeEventMutation(
          initialHit,
          hit,
          this.eventRange,
          receivingContext.getCurrentData().pluginHooks.eventDragMutationMassagers,
        )

        if (mutation) {
          mutatedRelevantEvents = applyMutationToEventStore(
            relevantEvents,
            receivingContext.getCurrentData().eventUiBases,
            mutation,
            receivingContext,
            initialContext.dateEnv.zone,
          )
          interaction.mutatedEvents = mutatedRelevantEvents

          if (!isInteractionValid(interaction, hit.dateProfile, receivingContext)) {
            isInvalid = true
            mutation = null
            mutatedRelevantEvents = null
            interaction.mutatedEvents = createEmptyEventStore()
          }
        }
      } else {
        receivingContext = null
      }
    }

    this.displayDrag(receivingContext, interaction)

    if (!isInvalid) {
      enableCursor()
    } else {
      disableCursor()
    }

    if (!isFinal) {
      // back on its own dates in its own calendar, from whichever target (ex: the more-popover)
      if (
        hit &&
        initialContext === receivingContext &&
        isDateSpansEqual(initialHit.dateSpan, hit.dateSpan)
      ) {
        mutation = null
      }

      this.dragging.setMirrorNeedsRevert(!mutation)

      // render the mirror if no already-rendered mirror
      // TODO: wish we could somehow wait for dispatch to guarantee render
      this.dragging.setMirrorIsVisible(
        !hit || !(this.subjectEl.getRootNode() as ParentNode).querySelector(`.${classNames.internalEventMirror}`),
      )

      // assign states based on new hit
      this.receivingContext = receivingContext
      this.validMutation = mutation
      this.mutatedRelevantEvents = mutatedRelevantEvents
    }
  }

  handlePointerUp = () => {
    if (!this.isDragging) {
      this.cleanup() // because handleDragEnd won't fire
    }
  }

  handleDragEnd = (ev: PointerDragEvent) => {
    if (this.isDragging) {
      let initialContext = this.target.context
      let initialView = initialContext.viewApi
      let { receivingContext, validMutation } = this
      let eventDef = this.eventRange!.def
      let eventInstance = this.eventRange!.instance
      let eventApi = new EventImpl(initialContext, eventDef, eventInstance)
      let relevantEvents = this.relevantEvents!
      let mutatedRelevantEvents = this.mutatedRelevantEvents!
      let { finalHit } = this.hitDragging

      this.clearDrag() // must happen after revert animation

      initialContext.emitter.trigger('eventDragStop', {
        el: this.subjectEl,
        event: eventApi,
        jsEvent: ev.origEvent as MouseEvent, // Is this always a mouse event? See #4655
        view: initialView,
      } as EventDragStopInfo)

      if (validMutation) {
        // dropped within same calendar
        if (receivingContext === initialContext) {
          if (eventInstance) {
            ({ relevantEvents, mutatedRelevantEvents } = rebaseInteractionEvents(
              eventInstance.instanceId, relevantEvents, mutatedRelevantEvents, validMutation, initialContext,
            ))
          }

          let updatedEventApi = new EventImpl(
            initialContext,
            mutatedRelevantEvents.defs[eventDef.defId],
            eventInstance ? mutatedRelevantEvents.instances[eventInstance.instanceId] : null,
          )

          initialContext.dispatch({
            type: 'MERGE_EVENTS',
            eventStore: mutatedRelevantEvents,
          })

          let eventChangeData: EventChangeInfo = {
            oldEvent: eventApi,
            event: updatedEventApi,
            relatedEvents: buildEventApis(mutatedRelevantEvents, initialContext, eventInstance),
            revert() {
              initialContext.dispatch({
                type: 'MERGE_EVENTS',
                eventStore: relevantEvents, // the pre-change data
              })
            },
          }

          let transformed: ReturnType<EventDropTransformer> = {}
          for (let transformer of initialContext.getCurrentData().pluginHooks.eventDropTransformers) {
            Object.assign(transformed, transformer(validMutation, initialContext, eventDef))
          }

          initialContext.emitter.trigger('eventDrop', {
            ...eventChangeData,
            ...transformed,
            el: ev.subjectEl as HTMLElement,
            delta: getDeltaDuration(validMutation.datesDelta),
            jsEvent: ev.origEvent as MouseEvent, // bad
            view: initialView,
          })

          initialContext.emitter.trigger('eventChange', eventChangeData)

        // dropped in different calendar
        } else if (receivingContext) {
          let eventRemoveData: EventRemoveInfo = {
            event: eventApi,
            relatedEvents: buildEventApis(relevantEvents, initialContext, eventInstance),
            revert() {
              initialContext.dispatch({
                type: 'MERGE_EVENTS',
                eventStore: relevantEvents,
              })
            },
          }

          initialContext.emitter.trigger('eventLeave', {
            ...eventRemoveData,
            draggedEl: ev.subjectEl as HTMLElement,
            view: initialView,
          })

          initialContext.dispatch({
            type: 'REMOVE_EVENTS',
            eventStore: relevantEvents,
          })

          initialContext.emitter.trigger('eventRemove', eventRemoveData)

          let addedEventDef = mutatedRelevantEvents.defs[eventDef.defId]
          let addedEventInstance = mutatedRelevantEvents.instances[eventInstance.instanceId]
          let addedEventApi = new EventImpl(receivingContext, addedEventDef, addedEventInstance)

          receivingContext.dispatch({
            type: 'MERGE_EVENTS',
            eventStore: mutatedRelevantEvents,
          })

          let eventAddData: EventAddInfo = {
            event: addedEventApi,
            relatedEvents: buildEventApis(mutatedRelevantEvents, receivingContext, addedEventInstance),
            revert() {
              receivingContext.dispatch({
                type: 'REMOVE_EVENTS',
                eventStore: mutatedRelevantEvents,
              })
            },
          }

          receivingContext.emitter.trigger('eventAdd', eventAddData)

          if (ev.isTouch) {
            receivingContext.dispatch({
              type: 'SELECT_EVENT',
              eventInstanceId: eventInstance.instanceId,
            })
          }

          receivingContext.emitter.trigger('drop', {
            ...buildDatePointApiWithContext(finalHit.dateSpan, receivingContext),
            draggedEl: ev.subjectEl as HTMLElement,
            jsEvent: ev.origEvent as MouseEvent, // Is this always a mouse event? See #4655
            view: finalHit.context.viewApi,
          })

          receivingContext.emitter.trigger('eventReceive', {
            ...eventAddData,
            draggedEl: ev.subjectEl as HTMLElement,
            view: finalHit.context.viewApi,
          })
        }
      } else {
        initialContext.emitter.trigger('_noEventDrop')
      }
    }

    this.cleanup()
  }

  // render a drag state on the next receivingCalendar
  displayDrag(nextContext: CalendarContext | null, state: EventInteractionState) {
    let initialContext = this.target.context
    let prevContext = this.receivingContext

    // does the previous calendar need to be cleared?
    if (prevContext && prevContext !== nextContext) {
      // does the initial calendar need to be cleared?
      // if so, don't clear all the way. we still need to to hide the affectedEvents
      if (prevContext === initialContext) {
        prevContext.dispatch({
          type: 'SET_EVENT_DRAG',
          state: {
            affectedEvents: state.affectedEvents,
            mutatedEvents: createEmptyEventStore(),
            isEvent: true,
          },
        })

      // completely clear the old calendar if it wasn't the initial
      } else {
        prevContext.dispatch({ type: 'UNSET_EVENT_DRAG' })
      }
    }

    if (nextContext) {
      nextContext.dispatch({ type: 'SET_EVENT_DRAG', state })
    }
  }

  clearDrag() {
    let initialCalendar = this.target.context
    let { receivingContext } = this

    if (receivingContext) {
      receivingContext.dispatch({ type: 'UNSET_EVENT_DRAG' })
    }

    // the initial calendar might have an dummy drag state from displayDrag
    if (initialCalendar !== receivingContext) {
      initialCalendar.dispatch({ type: 'UNSET_EVENT_DRAG' })
    }
  }

  cleanup() { // reset all internal state
    this.isDragging = false
    this.eventRange = null
    this.relevantEvents = null
    this.receivingContext = null
    this.validMutation = null
    this.mutatedRelevantEvents = null
  }
}

function computeEventMutation(
  hit0: Hit,
  hit1: Hit,
  eventRange: EventRenderRange,
  massagers: EventDragMutationMassager[],
): EventMutation {
  let { zone } = hit0.context.dateEnv
  let { allDay } = hit1.dateSpan
  let standardProps = {} as any
  let date0 = getHitStart(hit0)

  if (hit0.dateSpan.allDay !== allDay) {
    standardProps.allDay = allDay
    standardProps.hasEnd = hit1.context.options.allDayMaintainDuration

    // Doesn't matter where on the event the drag began. An all-day event's start goes to the slot, and a timed
    // event's day to the day
    let dates = getEventDates(eventRange.def, eventRange.instance)
    let start = { kind: dates.kind, ms: dates.range.start } as DateValue
    let plainStart = toPlainMs(start, zone)

    if (allDay) {
      date0 = { kind: 'plain', ms: startOfDay(plainStart) }
    } else {
      date0 = hit1.dateSpan.kind === 'zoned' ? start : { kind: 'plain', ms: plainStart }
    }
  }

  // moved by more than whole days on the clock
  if (timeAsMs(toPlainMs(date0, zone)) !== timeAsMs(toPlainMs(getHitStart(hit1), hit1.context.dateEnv.zone))) {
    standardProps.allDay = false
  }

  let mutation: EventMutation = {
    datesDelta: computeHitDelta(
      hit0,
      hit1,
      hit0.componentId === hit1.componentId ? hit0.largeUnit : null,
      eventRange.def.allDay && standardProps.allDay == null,
      date0,
    ),
    standardProps,
  }

  for (let massager of massagers) {
    massager(mutation, hit0, hit1)
  }

  return mutation
}

function getTouchDelay(target: HitTarget): number | null {
  let { options } = target.context
  let delay = options.eventLongPressDelay

  if (delay == null) {
    delay = options.longPressDelay
  }

  return delay
}
