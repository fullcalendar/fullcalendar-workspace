import { Emitter } from '../../util/Emitter'
import type { PointerDragEvent } from '../../interactions/pointer-types'
import { isDateSpansEqual } from '../../events/date-span'
import { computeInnerRect, computeRect, getClippingParents } from '../../util/dom-geom'
import { computeElIsRtl } from '../../util/dom-manip'
import {
  constrainPoint, intersectRects, getRectCenter, diffPoints, pointInsideRect, translateRect, type Point,
} from '../../util/geom'
import { rangeContainsRange } from '../../datelib/date-range'
import { toPlainRange } from '../../datelib/date-value'
import type { Hit } from '../../interactions/hit'
import type { HitTarget, HitTargetStore } from '../../interactions/hit-target'
import type { ElementDragging } from '../../interactions/ElementDragging'

/*
Tracks movement over multiple droppable areas (aka "hits")
that exist in one or more hit targets.
Relies on an existing draggable.
Reads each target's position on every query, so a drag survives rows resizing, scrolling, and the
view changing under it.

emits:
- pointerdown
- dragstart
- hitchange - fires initially, even if not over a hit
- pointerup
- (hitchange - again, to null, if ended over a hit)
- dragend
*/
export class HitDragging {
  droppableStore: HitTargetStore
  dragging: ElementDragging
  emitter: Emitter<any>

  // options that can be set by caller
  useSubjectCenter: boolean = false
  requireInitial: boolean = true // if doesn't start out on a hit, won't emit any events
  disablePointCheck: boolean = false
  joinsInitial: boolean = false // the hits join the initial one (selecting, resizing), so only hits like it count

  // internal state
  initialHit: Hit | null = null
  movingHit: Hit | null = null
  finalHit: Hit | null = null // won't ever be populated if shouldIgnoreMove
  coordAdjust?: Point

  constructor(dragging: ElementDragging, droppableStore: HitTargetStore) {
    this.droppableStore = droppableStore

    dragging.emitter.on('pointerdown', this.handlePointerDown)
    dragging.emitter.on('dragstart', this.handleDragStart)
    dragging.emitter.on('dragmove', this.handleDragMove)
    dragging.emitter.on('pointerup', this.handlePointerUp)
    dragging.emitter.on('dragend', this.handleDragEnd)

    this.dragging = dragging
    this.emitter = new Emitter()
  }

  handlePointerDown = (ev: PointerDragEvent) => {
    let { dragging } = this

    this.initialHit = null
    this.movingHit = null
    this.finalHit = null

    this.processFirstCoord(ev)

    if (this.initialHit || !this.requireInitial) {
      // TODO: fire this before computing processFirstCoord, so listeners can cancel. this gets fired by almost every handler :(
      this.emitter.trigger('pointerdown', ev)
    } else {
      dragging.cancel()
    }
  }

  // sets initialHit
  // sets coordAdjust
  processFirstCoord(ev: PointerDragEvent) {
    let origPoint = { left: ev.pageX, top: ev.pageY }
    let adjustedPoint = origPoint
    let subjectEl = ev.subjectEl
    let subjectRect

    if (subjectEl instanceof HTMLElement) { // i.e. not a Document/ShadowRoot
      subjectRect = computeRect(subjectEl)
      adjustedPoint = constrainPoint(adjustedPoint, subjectRect)
    }

    let initialHit = this.initialHit = this.queryHitForOffset(adjustedPoint.left, adjustedPoint.top)
    if (initialHit) {
      if (this.useSubjectCenter && subjectRect) {
        let slicedSubjectRect = intersectRects(subjectRect, initialHit.rect)
        if (slicedSubjectRect) {
          adjustedPoint = getRectCenter(slicedSubjectRect)
        }
      }

      this.coordAdjust = diffPoints(adjustedPoint, origPoint)
    } else {
      this.coordAdjust = { left: 0, top: 0 }
    }
  }

  handleDragStart = (ev: PointerDragEvent) => {
    for (let id in this.droppableStore) {
      this.droppableStore[id].prepareHits()
    }

    this.emitter.trigger('dragstart', ev)
    this.handleMove(ev, true) // force = fire even if initially null
  }

  handleDragMove = (ev: PointerDragEvent) => {
    this.emitter.trigger('dragmove', ev)
    this.handleMove(ev)
  }

  handlePointerUp = (ev: PointerDragEvent) => {
    this.emitter.trigger('pointerup', ev)
  }

  handleDragEnd = (ev: PointerDragEvent) => {
    if (this.movingHit) {
      this.emitter.trigger('hitupdate', null, true, ev)
    }

    this.finalHit = this.movingHit
    this.movingHit = null
    this.emitter.trigger('dragend', ev)
  }

  handleMove(ev: PointerDragEvent, forceHandle?: boolean) {
    let hit = this.queryHitForOffset(
      ev.pageX + this.coordAdjust!.left,
      ev.pageY + this.coordAdjust!.top,
    )

    if (forceHandle || !isHitsEqual(this.movingHit, hit)) {
      this.movingHit = hit
      this.emitter.trigger('hitupdate', hit, false, ev)
    }
  }

  queryHitForOffset(offsetLeft: number, offsetTop: number): Hit | null {
    let point = { left: offsetLeft, top: offsetTop }
    let bestHit: Hit | null = null
    let bestTarget: HitTarget | null = null

    for (let id in this.droppableStore) {
      let target = this.droppableStore[id]

      if (bestTarget && target.layer <= bestTarget.layer) {
        continue // can't beat the hit found already
      }

      let rect = computeRect(target.el)
      let positionLeft = offsetLeft - rect.left
      let positionTop = offsetTop - rect.top
      let width = rect.right - rect.left
      let height = rect.bottom - rect.top

      if (
        // must be within the element's bounds, and visible within its scrolling containers
        positionLeft >= 0 && positionLeft < width &&
        positionTop >= 0 && positionTop < height &&
        isWithinClipping(target.el, point)
      ) {
        let localHit = target.queryHit(computeElIsRtl(target.el), positionLeft, positionTop, width, height)

        if (
          localHit &&
          // make sure the hit is within activeRange, meaning it's not a dead cell. A multiMonth month
          // entirely outside validRange has no activeRange (#8134)
          localHit.dateProfile.activeRange &&
          rangeContainsRange(localHit.dateProfile.activeRange, toPlainRange(localHit.dateSpan, target.context.dateEnv.zone)) &&
          // Ensure the component we are querying for the hit is accessibly my the pointer
          // Prevents obscured calendars (ex: under a modal dialog) from accepting hit
          // https://github.com/fullcalendar/fullcalendar/issues/5026
          (
            this.disablePointCheck ||
            target.el.contains(
              (target.el.getRootNode() as unknown as DocumentOrShadowRoot).elementFromPoint(
                // relative to top-left of window viewport
                offsetLeft - window.scrollX,
                offsetTop - window.scrollY,
              ),
            )
          )
        ) {
          let hit: Hit = {
            ...localHit,
            componentId: id,
            context: target.context,
            layer: target.layer,
            rect: translateRect(localHit.rect, rect.left, rect.top),
          }

          if (!this.joinsInitial || this.isLikeInitial(hit)) {
            bestHit = hit
            bestTarget = target
          }
        }
      }
    }

    return bestHit
  }

  /*
  The same allDay, so TimeGrid's all-day lane and slots stay apart, and the same layer, so a resize
  begun in the more-popover (whose hit is the whole day, not the event's edge) stays there
  */
  private isLikeInitial(hit: Hit): boolean {
    let { initialHit } = this

    return !initialHit || (
      hit.dateSpan.allDay === initialHit.dateSpan.allDay &&
      hit.layer === initialHit.layer
    )
  }
}

/*
Whether two hits are the same place: the same target and dates. The same date in another calendar,
or a day in the more-popover and its cell, are different hits.
*/
export function isHitsEqual(hit0: Hit | null, hit1: Hit | null): boolean {
  return hit0 === hit1 || Boolean(
    hit0 && hit1 &&
    hit0.componentId === hit1.componentId &&
    isDateSpansEqual(hit0.dateSpan, hit1.dateSpan),
  )
}

// the point (page coords) is inside each scrolling container around the element, but not <html> or
// <body>, which never constrain interactions (https://github.com/fullcalendar/fullcalendar/issues/3615)
function isWithinClipping(el: HTMLElement, point: Point): boolean {
  for (let scrollEl of getClippingParents(el)) {
    if (
      scrollEl.tagName !== 'HTML' && scrollEl.tagName !== 'BODY' &&
      !pointInsideRect(point, computeInnerRect(scrollEl))
    ) {
      return false
    }
  }

  return true
}
