import { afterSize, BaseComponent, computeElIsRtl, ElementDragging, PointerDragEvent, RefMap, setRef } from '@fullcalendar/preact/protected-api'
import type { Ref } from 'react'
import type { ProcessedColSpec } from '../../col-options'
import { HeaderCell } from './HeaderCell'

export interface HeaderCellsProps {
  colSpecs: ProcessedColSpec[]
  colWidths: number[] | undefined
  indent?: boolean // only for the 'main' cell
  indentWidth: number | undefined
  rowIndex?: number // 0-based
  cellIdPrefix?: string
  forPrint?: boolean

  // refs
  innerHeightRef?: Ref<number>

  // handlers
  onColResize?: (colIndex: number, newWidth: number) => void
}

export class HeaderCells extends BaseComponent<HeaderCellsProps> {
  // refs
  private resizerElRefMap = new RefMap<number, HTMLDivElement>((resizerEl, index) => {
    let { colDraggings } = this

    if (!resizerEl) {
      let dragging = colDraggings[index]

      if (dragging) {
        dragging.destroy()
        delete colDraggings[index]
      }
    } else {
      let dragging = this.initColResizing(resizerEl, index)

      if (dragging) {
        colDraggings[index] = dragging
      }
    }
  })
  private innerHeightRefMap = new RefMap<number, number>(() => {
    afterSize(this.handleInnerHeights)
  })
  private currentInnerHeight?: number

  // internal
  private _isUnmounting: boolean
  private colDraggings: { [index: string]: ElementDragging } = {}

  render() {
    const { props, innerHeightRefMap, resizerElRefMap } = this
    const { colSpecs } = props
    const colWidths = props.colWidths || []

    return (
      <>
        {colSpecs.map((colSpec, colIndex) => (
          <HeaderCell
            key={colIndex}
            cellIdPrefix={props.cellIdPrefix}
            cellRowIndex={props.rowIndex != null ? 1 + props.rowIndex : undefined}
            cellColIndex={props.cellIdPrefix ? colIndex : undefined}
            width={colWidths[colIndex]}
            colSpec={colSpec}
            resizer={colIndex < colSpecs.length - 1}
            indent={colSpec.isMain && props.indent}
            resizerElRef={resizerElRefMap.createRef(colIndex)}
            innerHeightRef={innerHeightRefMap.createRef(colIndex)}
            borderStart={Boolean(colIndex)}
            indentWidth={props.indentWidth}
            forPrint={props.forPrint}
          />
        ))}
      </>
    )
  }

  componentDidMount(): void {
    this._isUnmounting = false
  }

  private handleInnerHeights = () => {
    if (this._isUnmounting) return
    const { innerHeightRefMap } = this
    let max = 0

    for (const innerHeight of innerHeightRefMap.current.values()) {
      max = Math.max(max, innerHeight)
    }

    if (this.currentInnerHeight !== max) {
      this.currentInnerHeight = max
      setRef(this.props.innerHeightRef, max)
    }
  }

  componentWillUnmount(): void {
    this._isUnmounting = true
    this.currentInnerHeight = undefined
    setRef(this.props.innerHeightRef, null)
  }

  // Dragging
  // -----------------------------------------------------------------------------------------------

  initColResizing(resizerEl: HTMLElement, colIndex: number) {
    let { pluginHooks } = this.context
    let ElementDraggingImpl = pluginHooks.elementDraggingImpl

    if (ElementDraggingImpl) {
      let dragging = new ElementDraggingImpl(resizerEl)
      let isRtl = false
      let startWidth = 0

      dragging.emitter.on('dragstart', () => {
        isRtl = computeElIsRtl(resizerEl)
        startWidth = this.props.colWidths[colIndex]

        // because gets weird with auto-scrolling time area
        dragging.setAutoScrollEnabled(false)
      })

      dragging.emitter.on('dragmove', (pev: PointerDragEvent) => {
        if (this.props.onColResize) {
          this.props.onColResize(
            colIndex,
            startWidth + pev.deltaX * (isRtl ? -1 : 1),
          )
        }
      })

      return dragging
    }

    return null
  }
}
