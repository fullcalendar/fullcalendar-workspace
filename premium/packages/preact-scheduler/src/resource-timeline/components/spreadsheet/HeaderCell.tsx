import { memo, useRef } from 'react'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent, generateClassName, useRenderHookEl, useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import type { ProcessedColSpec } from '../../col-options'
import { ResourceColumnHeaderInfo } from '../../info-types'
import { useResizeDragging } from '../../useResizeDragging'
import { ResourceIndent } from './ResourceIndent'

export interface ColResizing {
  getGridEl: () => HTMLElement
  getWidth: (colIndex: number) => number
  onResize: (colIndex: number, newWidth: number) => void
}

export interface HeaderCellProps {
  colSpec: ProcessedColSpec
  colIndex: number // among the ones on screen
  indent: boolean
  indentWidth: number | undefined
  resizing?: ColResizing // without it, there's no resizer
}

export const HeaderCell = memo(function HeaderCell(props: HeaderCellProps) {
  let context = useViewContext()
  let { colSpec } = props
  let renderProps: ResourceColumnHeaderInfo = {
    level: 0,
    field: colSpec.field || 'title', // as for the column's cells
    index: colSpec.index,
    view: context.viewApi,
  }
  let renderHookEl = useRenderHookEl({
    classGenerator: colSpec.headerClass,
    didMount: colSpec.headerDidMount,
    willUnmount: colSpec.headerWillUnmount,
    renderProps,
  })

  // need empty inner div for abs positioning for resizer
  return (
    <div
      ref={renderHookEl.ref}
      className={joinClassNames(
        renderHookEl.className,
        classNames.noMargin,
        classNames.noPadding,
        classNames.flexCol,
        classNames.borderlessY,
        classNames.borderlessEnd,
        !props.colIndex && classNames.borderlessStart,
        classNames.liquid,
        classNames.rel, // for resizer abs positioning
        // cannot crop because resizer is allowed to bleed out
      )}
    >
      <div
        className={joinClassNames(
          classNames.crop, // must crop instead of outer
          classNames.flexCol,
          classNames.alignStart,
        )}
      >
        <div
          className={joinClassNames(
            classNames.noShrink,
            classNames.whiteSpaceNoWrap,
            classNames.flexRow,
          )}
        >
          {props.indent && (
            <ResourceIndent
              level={1}
              indentWidth={props.indentWidth}
            />
          )}
          <CustomContent
            tag="div"
            className={generateClassName(colSpec.headerInnerClass, renderProps)}
            renderProps={renderProps}
            generatorName="resourceColumnHeaderContent"
            generator={colSpec.headerContent}
            fallback={colSpec.headerDefault}
          />
        </div>
      </div>
      {props.resizing && (
        <ColResizer
          className={generateClassName(colSpec.headerResizerClass, renderProps)}
          colIndex={props.colIndex}
          {...props.resizing}
        />
      )}
    </div>
  )
})

function ColResizer(props: ColResizing & { className: string, colIndex: number }) {
  const elRef = useRef<HTMLDivElement | null>(null)
  const startWidthRef = useRef(0)

  useResizeDragging(elRef, {
    getGridEl: props.getGridEl,
    onStart() {
      startWidthRef.current = props.getWidth(props.colIndex)
    },
    onMove(delta) {
      props.onResize(props.colIndex, startWidthRef.current + delta)
    },
  })

  return (
    <div
      ref={elRef}
      className={joinClassNames(
        props.className,
        classNames.z1,
        classNames.cursorColResizer,
      )}
    />
  )
}
