import { listenToHoverBySelector } from '../util/dom-event'
import { EventImpl, getEventApi } from '../api/EventImpl'
import { getElEventRange } from '../events/components/el-event-range'
import { Interaction } from './interaction'
import { HitTarget, isValidSegDownEl } from './hit-target'
import { ViewApi } from '../api/ViewApi'
import classNames from '../styles.module.css'

export interface EventHoveringInfo {
  el: HTMLElement
  event: EventImpl
  jsEvent: MouseEvent
  view: ViewApi
}

/*
Triggers events and adds/removes core classNames when the user's pointer
enters/leaves event-elements of a component.
*/
export class EventHovering extends Interaction {
  removeHoverListeners: () => void

  currentSegEl: HTMLElement

  constructor(target: HitTarget) {
    super(target)

    this.removeHoverListeners = listenToHoverBySelector(
      target.el,
      `.${classNames.internalEvent}`, // on both fg and bg events
      this.handleSegEnter,
      this.handleSegLeave,
    )
  }

  destroy() {
    this.removeHoverListeners()
  }

  // for simulating an eventMouseLeave when the event el is destroyed while mouse is over it
  handleEventElRemove = (el: HTMLElement) => {
    if (el === this.currentSegEl) {
      this.handleSegLeave(null, this.currentSegEl)
    }
  }

  // not while an event is being dragged or resized. then the leave isn't reported either
  handleSegEnter = (ev: Event, segEl: HTMLElement) => {
    if (
      getElEventRange(segEl) && // TODO: better way to make sure not hovering over more+ link or its wrapper
      isValidSegDownEl(this.target, ev.target as HTMLElement)
    ) {
      this.currentSegEl = segEl
      this.triggerEvent('eventMouseEnter', ev, segEl)
    }
  }

  handleSegLeave = (ev: Event | null, segEl: HTMLElement) => {
    if (this.currentSegEl) {
      this.currentSegEl = null
      this.triggerEvent('eventMouseLeave', ev, segEl)
    }
  }

  triggerEvent(publicEvName: 'eventMouseEnter' | 'eventMouseLeave', ev: Event | null, segEl: HTMLElement) {
    let { context } = this.target
    let eventRange = getElEventRange(segEl)!

    context.emitter.trigger(publicEvName, {
      el: segEl,
      event: getEventApi(
        context,
        eventRange.def,
        eventRange.instance,
      ),
      jsEvent: ev as MouseEvent, // Is this always a mouse event? See #4655
      view: context.viewApi,
    } as EventHoveringInfo)
  }
}
