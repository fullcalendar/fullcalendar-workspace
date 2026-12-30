import { joinClassNames } from '@fullcalendar/preact/public-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { useRef } from 'react'
import { type DimConfig, resizeDimConfig } from '../col-positioning'
import { useResizeDragging } from '../useResizeDragging'

export interface PaneResizerProps {
  getGridEl: () => HTMLElement
  getConfig: () => DimConfig
  getWidths: () => { pane: number, view: number }
  onResize: (config: DimConfig) => void
  onResizeEnd: () => void
}

/*
Over the divider between the panes. Dragging it resizes the spreadsheet
*/
export function PaneResizer(props: PaneResizerProps) {
  const elRef = useRef<HTMLDivElement | null>(null)
  const startRef = useRef<{ config: DimConfig, pane: number, view: number } | null>(null)

  useResizeDragging(elRef, {
    getGridEl: props.getGridEl,
    onStart(el) {
      const { pane, view } = props.getWidths()

      startRef.current = { config: props.getConfig(), pane, view: view - el.offsetWidth }
    },
    onMove(delta) {
      const { config, pane, view } = startRef.current

      props.onResize(resizeDimConfig(config, Math.min(pane + delta, view), view))
    },
    onEnd: props.onResizeEnd,
  })

  return (
    <div
      ref={elRef}
      className={joinClassNames(
        classNames.fill,
        classNames.cursorColResizer,
        classNames.internalPaneResizer,
      )}
    >
      <div className={joinClassNames(classNames.hitXSkinny, classNames.z1)} />
    </div>
  )
}
