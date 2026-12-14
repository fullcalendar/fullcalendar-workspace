import { ViewApi } from '../../api/ViewApi'
import { EventApi } from '../../api/EventApi'
import type { EventChangeInfo } from '../../events/event-crud'
import type { EventRenderRange } from '../../event-segs/event-ranges'
import type { Duration } from '../../datelib/duration'
import type { Hit } from '../../interactions/hit'
import { computeHitDelta } from '../../interactions/hit'
import type { EventMutation } from '../../events/event-mutation'
import { applyMutationToEventStore, getDeltaDuration, joinMovedDates, moveDate, rebaseInteractionEvents } from '../../events/event-mutation'
import { getEventDates } from '../../events/event-instance'
import type { DateValue } from '../../datelib/date-value'
import type { PointerDragEvent } from '../../interactions/pointer-types'
import type { EventStore } from '../../events/event-store'
import { getRelevantEvents, createEmptyEventStore } from '../../events/event-store'
import { enableCursor, disableCursor } from '../../util/dom-manip'
import { getElEventRange } from '../../events/components/el-event-range'
import type { EventInteractionState } from '../../interactions/event-interaction-state'
import { Interaction } from '../../interactions/interaction'
import { HitTarget, isValidSegDownEl } from '../../interactions/hit-target'
import { buildEventApis } from '../../api/EventImpl'
import { isInteractionValid } from '../../validation/validation'
import { EventImpl } from '../../api/EventImpl'
import classNames from '../../styles.module.css'
import { HitDragging } from './HitDragging'
import { isDateSpansEqual } from '../../events/date-span'
import { FeaturefulElementDragging } from '../dnd/FeaturefulElementDragging'

export type EventResizeStartInfo = EventResizeStartStopData
export type EventResizeStopInfo = EventResizeStartStopData

export interface EventResizeStartStopData {
  el: HTMLElement
  event: EventApi
  jsEvent: MouseEvent
  view: ViewApi
}

export interface EventResizeDoneInfo extends EventChangeInfo {
  el: HTMLElement
  startDelta: Duration
  endDelta: Duration
  jsEvent: MouseEvent
  view: ViewApi
}

export class EventResizing extends Interaction {
  dragging: FeaturefulElementDragging
  hitDragging: HitDragging

  // internal state
  draggingSegEl: HTMLElement | null = null
  draggingEventRange: EventRenderRange | null = null // TODO: rename to resizingSeg? subjectSeg?
  eventRange: EventRenderRange | null = null
  relevantEvents: EventStore | null = null
  validMutation: EventMutation | null = null
  mutatedRelevantEvents: EventStore | null = null

  constructor(target: HitTarget) {
    super(target)

    let dragging = this.dragging = new FeaturefulElementDragging(target.el)
    dragging.pointer.selector = `.${classNames.internalEventResizer}`
    dragging.touchScrollAllowed = false
    dragging.autoScroller.isEnabled = target.context.options.dragScroll

    // the whole calendar, so a selection or resize can cross from one target into another (ex: multiMonth's months)
    let hitDragging = this.hitDragging = new HitDragging(this.dragging, target.context.hitTargets.targets)
    hitDragging.joinsInitial = true
    hitDragging.emitter.on('pointerdown', this.handlePointerDown)
    hitDragging.emitter.on('dragstart', this.handleDragStart)
    hitDragging.emitter.on('hitupdate', this.handleHitUpdate)
    hitDragging.emitter.on('dragend', this.handleDragEnd)
  }

  destroy() {
    this.dragging.destroy()
  }

  handlePointerDown = (ev: PointerDragEvent) => {
    let { target } = this
    let segEl = this.querySegEl(ev)
    let eventRange = this.eventRange = getElEventRange(segEl)!

    this.dragging.minDistance = target.context.options.eventDragMinDistance

    const isValid =
      isValidSegDownEl(this.target, ev.origEvent.target as HTMLElement) &&
      !(ev.isTouch && target.context.getCurrentData().eventSelection !== eventRange.instance!.instanceId)

    if (!isValid) {
      this.dragging.cancel()
    }
  }

  handleDragStart = (ev: PointerDragEvent) => {
    let { context } = this.target
    let eventRange = this.eventRange!

    this.relevantEvents = getRelevantEvents(
      context.getCurrentData().eventStore,
      this.eventRange.instance!.instanceId,
    )

    let segEl = this.querySegEl(ev)
    this.draggingSegEl = segEl
    this.draggingEventRange = getElEventRange(segEl)

    context.calendarApi.unselect()
    context.emitter.trigger('eventResizeStart', {
      el: segEl,
      event: new EventImpl(context, eventRange.def, eventRange.instance),
      jsEvent: ev.origEvent as MouseEvent, // Is this always a mouse event? See #4655
      view: context.viewApi,
    } as EventResizeStartInfo)
  }

  handleHitUpdate = (hit: Hit | null, isFinal: boolean, ev: PointerDragEvent) => {
    let { context } = this.target
    let relevantEvents = this.relevantEvents!
    let initialHit = this.hitDragging.initialHit!
    let mutation: EventMutation | null = null
    let mutatedRelevantEvents: EventStore | null = null
    let isInvalid = false
    let interaction: EventInteractionState = {
      affectedEvents: relevantEvents,
      mutatedEvents: createEmptyEventStore(),
      isEvent: true,
    }

    if (hit) {
      if (context.hitTargets.isComboAllowed(initialHit, hit)) {
        mutation = computeMutation(
          initialHit,
          hit,
          (ev.subjectEl as HTMLElement).classList.contains(classNames.internalEventResizerStart),
          this.eventRange,
        )
      }
    }

    if (mutation) {
      mutatedRelevantEvents = applyMutationToEventStore(relevantEvents, context.getCurrentData().eventUiBases, mutation, context)
      interaction.mutatedEvents = mutatedRelevantEvents

      if (!isInteractionValid(interaction, hit.dateProfile, context)) {
        isInvalid = true
        mutation = null
        mutatedRelevantEvents = null
        interaction.mutatedEvents = null
      }
    }

    if (mutatedRelevantEvents) {
      context.dispatch({
        type: 'SET_EVENT_RESIZE',
        state: interaction,
      })
    } else {
      context.dispatch({ type: 'UNSET_EVENT_RESIZE' })
    }

    if (!isInvalid) {
      enableCursor()
    } else {
      disableCursor()
    }

    if (!isFinal) {
      // back on its own dates, from whichever target
      if (hit && isDateSpansEqual(initialHit.dateSpan, hit.dateSpan)) {
        mutation = null
      }

      this.validMutation = mutation
      this.mutatedRelevantEvents = mutatedRelevantEvents
    }
  }

  handleDragEnd = (ev: PointerDragEvent) => {
    let { context } = this.target
    let eventDef = this.eventRange!.def
    let eventInstance = this.eventRange!.instance
    let eventApi = new EventImpl(context, eventDef, eventInstance)
    let relevantEvents = this.relevantEvents!
    let mutatedRelevantEvents = this.mutatedRelevantEvents!

    context.emitter.trigger('eventResizeStop', {
      el: this.draggingSegEl,
      event: eventApi,
      jsEvent: ev.origEvent as MouseEvent, // Is this always a mouse event? See #4655
      view: context.viewApi,
    } as EventResizeStopInfo)

    if (this.validMutation) {
      if (eventInstance) {
        ({ relevantEvents, mutatedRelevantEvents } = rebaseInteractionEvents(
          eventInstance.instanceId, relevantEvents, mutatedRelevantEvents, this.validMutation, context,
        ))
      }

      let updatedEventApi = new EventImpl(
        context,
        mutatedRelevantEvents.defs[eventDef.defId],
        eventInstance ? mutatedRelevantEvents.instances[eventInstance.instanceId] : null,
      )

      context.dispatch({
        type: 'MERGE_EVENTS',
        eventStore: mutatedRelevantEvents,
      })

      let eventChangeData: EventChangeInfo = {
        oldEvent: eventApi,
        event: updatedEventApi,
        relatedEvents: buildEventApis(mutatedRelevantEvents, context, eventInstance),
        revert() {
          context.dispatch({
            type: 'MERGE_EVENTS',
            eventStore: relevantEvents, // the pre-change events
          })
        },
      }

      context.emitter.trigger('eventResize', {
        ...eventChangeData,
        el: this.draggingSegEl,
        startDelta: getDeltaDuration(this.validMutation.startDelta),
        endDelta: getDeltaDuration(this.validMutation.endDelta),
        jsEvent: ev.origEvent as MouseEvent,
        view: context.viewApi,
      })

      context.emitter.trigger('eventChange', eventChangeData)
    } else {
      context.emitter.trigger('_noEventResize')
    }

    // reset all internal state
    this.draggingEventRange = null
    this.relevantEvents = null
    this.validMutation = null

    // okay to keep eventInstance around. useful to set it in handlePointerDown
  }

  querySegEl(ev: PointerDragEvent): HTMLElement {
    return (ev.subjectEl as HTMLElement).closest(`.${classNames.internalEvent}`)
  }
}

function computeMutation(
  hit0: Hit,
  hit1: Hit,
  isFromStart: boolean,
  { def, instance }: EventRenderRange,
): EventMutation | null {
  let { dateEnv } = hit0.context
  let delta = computeHitDelta(hit0, hit1, hit0.largeUnit, def.allDay)
  let { kind, range } = getEventDates(def, instance)
  let start = { kind, ms: range.start } as DateValue
  let end = { kind, ms: range.end } as DateValue

  if (isFromStart) {
    return joinMovedDates(moveDate(start, delta, dateEnv), end, dateEnv.zone) && { startDelta: delta }
  }
  return joinMovedDates(start, moveDate(end, delta, dateEnv), dateEnv.zone) && { endDelta: delta }
}
