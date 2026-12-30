import {
  computeElIsRtl,
  computeScale,
  type PointerDragEvent,
  useIsomorphicLayoutEffect,
  useLatest,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import { type RefObject } from 'react'

export interface ResizeDraggingInput {
  getGridEl: () => HTMLElement
  onStart: (el: HTMLElement) => void
  onMove: (delta: number) => void // since the start, toward the end of the line, in the layout's pixels
  onEnd?: () => void
}

/*
Dragging an element that resizes what's before it
*/
export function useResizeDragging(elRef: RefObject<HTMLElement | null>, input: ResizeDraggingInput): void {
  const { pluginHooks } = useViewContext()
  const latestRef = useLatest(input)

  useIsomorphicLayoutEffect(() => {
    const el = elRef.current
    const ElementDraggingImpl = pluginHooks.elementDraggingImpl

    if (el && ElementDraggingImpl) {
      const dragging = new ElementDraggingImpl(el)
      let factor = 1

      dragging.emitter.on('dragstart', () => {
        const gridEl = latestRef.current.getGridEl()
        const { width, height } = gridEl.getBoundingClientRect()

        factor = (computeElIsRtl(el) ? -1 : 1) / computeScale(gridEl, width, height).x
        latestRef.current.onStart(el)
        dragging.setAutoScrollEnabled(false) // because gets weird with auto-scrolling time area
      })
      dragging.emitter.on('dragmove', (pev: PointerDragEvent) => {
        latestRef.current.onMove(pev.deltaX * factor)
      })
      dragging.emitter.on('dragend', () => {
        latestRef.current.onEnd?.()
      })

      return () => {
        dragging.destroy()
      }
    }
  }, [])
}
