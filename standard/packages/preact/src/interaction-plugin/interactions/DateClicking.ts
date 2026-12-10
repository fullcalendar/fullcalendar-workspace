import { ViewApi } from '../../api/ViewApi'
import type { DatePointApi } from '../../events/date-span'
import type { PointerDragEvent } from '../../interactions/pointer-types'
import type { Hit } from '../../interactions/hit'
import { Interaction } from '../../interactions/interaction'
import { HitTarget, isValidDateDownEl } from '../../interactions/hit-target'
import { FeaturefulElementDragging } from '../dnd/FeaturefulElementDragging'
import { HitDragging, isHitsEqual } from './HitDragging'
import { buildDatePointApiWithContext } from '../callback-info'

export interface DateClickInfo extends DatePointApi {
  dayEl: HTMLElement
  jsEvent: MouseEvent
  view: ViewApi
}

/*
Monitors when the user clicks on a specific date/time of a component.
A pointerdown+pointerup on the same "hit" constitutes a click, unless a selection was dragged away
from it in between.
*/
export class DateClicking extends Interaction {
  dragging: FeaturefulElementDragging
  hitDragging: HitDragging
  isSelectionMoved = false // a selection dragged to other dates and back isn't a click (#6405)

  constructor(target: HitTarget) {
    super(target)

    // we DO want to watch pointer moves because otherwise finalHit won't get populated
    this.dragging = new FeaturefulElementDragging(target.el)
    this.dragging.autoScroller.isEnabled = false

    let hitDragging = this.hitDragging = new HitDragging(this.dragging, target.context.hitTargets.targets)
    hitDragging.emitter.on('pointerdown', this.handlePointerDown)
    hitDragging.emitter.on('hitupdate', this.handleHitUpdate)
    hitDragging.emitter.on('dragend', this.handleDragEnd)
  }

  destroy() {
    this.dragging.destroy()
  }

  handlePointerDown = (pev: PointerDragEvent) => {
    let { dragging } = this
    this.isSelectionMoved = false
    let downEl = pev.origEvent.target as HTMLElement

    /*
    If no dateClick, allow text on dates to be text-selectable
    */
    const canDateClick = this.target.context.emitter.hasHandlers('dateClick') &&
      isValidDateDownEl(downEl)

    if (!canDateClick) {
      dragging.cancel()
    }
  }

  // leaving the first hit only counts as a selection when one is being dragged: selectable, and past
  // selectMinDistance. otherwise, a slight wobble or a scroll under a still pointer would lose the click
  handleHitUpdate = (hit: Hit | null, isFinal: boolean, ev: PointerDragEvent) => {
    let { options } = this.target.context
    let minDistance = options.selectMinDistance || 0

    if (
      !isFinal &&
      options.selectable &&
      ev.deltaX * ev.deltaX + ev.deltaY * ev.deltaY >= minDistance * minDistance &&
      !isHitsEqual(this.hitDragging.initialHit, hit)
    ) {
      this.isSelectionMoved = true
    }
  }

  // won't even fire if moving was ignored
  handleDragEnd = (ev: PointerDragEvent) => {
    let { target } = this
    let { pointer } = this.dragging

    if (!pointer.wasTouchScroll) {
      let { initialHit, finalHit } = this.hitDragging

      if (initialHit && finalHit && isHitsEqual(initialHit, finalHit) && !this.isSelectionMoved) {
        let { context } = target
        let data: DateClickInfo = {
          ...buildDatePointApiWithContext(initialHit.dateSpan, context),
          dayEl: initialHit.getDayEl(),
          jsEvent: ev.origEvent as MouseEvent,
          view: context.viewApi || context.calendarApi.view,
        }

        context.emitter.trigger('dateClick', data)
      }
    }
  }
}
