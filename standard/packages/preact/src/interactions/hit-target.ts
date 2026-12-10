import { Hit } from './hit'
import { ViewContext } from '../context/ViewContext'
import classNames from '../styles.module.css'

/*
What interactions know about a registered element: where it is, and how to query a date at a point.
The calendar's state (the selected event, an event being dragged) comes from its context.
Fields other than uid, el, useEventCenter, layer and disableHits are read live, through getters or a ref,
so they never go stale between re-renders. See planning/hook-toolkit-spec.md §5.4
*/
export interface HitTarget {
  readonly uid: string
  readonly el: HTMLElement
  readonly useEventCenter: boolean // a dragged event's center decides its hit. false for popovers
  readonly layer: number // a higher layer's hits win where targets overlap. 1 for popovers
  readonly disableHits: boolean // no queryHit: no date clicking, selecting, dragging or resizing
  readonly context: ViewContext
  prepareHits(): void
  queryHit(isRtl: boolean, positionLeft: number, positionTop: number, elWidth: number, elHeight: number): Hit | null
}

export type HitTargetStore = { [uid: string]: HitTarget }

// global state, the droppable areas of every calendar. read when dragging between calendars
export const hitTargetStore: HitTargetStore = {}

export function isValidSegDownEl(target: HitTarget, el: HTMLElement): boolean {
  let { eventDrag, eventResize } = target.context.getCurrentData()

  return !eventDrag && !eventResize && // not while one is being rendered
    !el.closest(`.${classNames.internalEventMirror}`)
}

export function isValidDateDownEl(el: HTMLElement): boolean {
  return !el.closest(
    `.${classNames.internalEvent}:not(.${classNames.internalBgEvent})`,
  ) &&
    !el.closest(`.${classNames.internalMoreLink}`) &&
    !el.closest(`.${classNames.internalNavLink}`) &&
    !el.closest(`.${classNames.internalPopover}`) // hack
}
