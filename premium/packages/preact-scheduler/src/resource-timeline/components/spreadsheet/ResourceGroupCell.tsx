import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent, generateClassName, useRenderHookEl, useReportedSize, useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { type ReactNode, memo } from 'react'
import type { ProcessedColSpec } from '../../col-options'
import { ResourceCellInfo } from '../../info-types'
import { useCellHeight } from '../../useCellHeight'

export interface ResourceGroupCellProps {
  colSpec: ProcessedColSpec
  fieldValue: any
  isFirstCol: boolean
  isLastRow: boolean
  reportHeight: (height: number | null) => void
}

/*
Cell for a resource group that can span multiple logical rows.
*/
export const ResourceGroupCell = memo(function ResourceGroupCell(props: ResourceGroupCellProps) {
  const context = useViewContext()
  const { colSpec } = props
  const renderProps: ResourceCellInfo = { // for resourceCellContent, but no resource
    field: colSpec.field || 'title', // as for the column's header
    fieldValue: props.fieldValue,
    index: colSpec.index,
    view: context.viewApi,
  }
  const renderHookEl = useRenderHookEl({
    classGenerator: colSpec.cellClass,
    didMount: colSpec.cellDidMount,
    willUnmount: colSpec.cellWillUnmount,
    renderProps,
  })
  const innerElRef = useReportedSize({ watchHeight: true, heightRef: useCellHeight(props.reportHeight, props.isLastRow) })

  return (
    <div
      ref={renderHookEl.ref}
      className={joinClassNames(
        renderHookEl.className,
        classNames.noMargin,
        classNames.noPadding,
        classNames.flexCol,
        classNames.alignStart,
        classNames.liquid,
        classNames.borderlessY, // the rows have it
        classNames.borderlessEnd,
        props.isFirstCol && classNames.borderlessStart,
      )}
    >
      <div
        ref={innerElRef}
        className={joinClassNames(
          classNames.noShrink,
          classNames.whiteSpaceNoWrap,
          classNames.flexRow,
          classNames.stickyT,
        )}
      >
        <CustomContent
          tag="div"
          className={generateClassName(colSpec.cellInnerClass, renderProps)}
          renderProps={renderProps}
          generatorName="resourceCellContent"
          generator={colSpec.cellContent}
          fallback={renderGroupInner}
        />
      </div>
    </div>
  )
})

function renderGroupInner(renderProps: ResourceCellInfo): ReactNode {
  return renderProps.fieldValue || <>&nbsp;</>
}
