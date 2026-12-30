import { GridCell } from '@fullcalendar/preact/fullgrid/two-axis'
import { renderFieldValue } from './ResourceCell'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent, generateClassName, useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, type Ref } from 'react'
import type { ProcessedColSpec } from '../../col-options'
import { ResourceCellInfo } from '../../info-types'
import { type AriaCellInput, buildAriaCellAttrs } from '../aria'

export interface ResourceGroupCellProps extends AriaCellInput {
  colSpec: ProcessedColSpec
  fieldValue: any
  rowSpan?: number
  borderStart: boolean
  rowBorder?: string
  borderBottom?: boolean
  innerHeightRef?: Ref<number>
  forPrint?: boolean
}

/*
Cell for a resource group that can span multiple logical rows.
*/
export const ResourceGroupCell = memo(function ResourceGroupCell(props: ResourceGroupCellProps) {
  const context = useViewContext()
  const { colSpec, forPrint } = props
  const renderProps: ResourceCellInfo = { // for resourceCellContent, but no resource
    field: colSpec.field || 'title', // as for the column's header
    fieldValue: props.fieldValue,
    index: colSpec.index,
    view: context.viewApi,
  }

  return (
    <GridCell<'cell', ResourceCellInfo>
      part="cell"
      hooks={colSpec}
      info={renderProps}
      tag={forPrint ? 'td' : undefined}
      attrs={{
        ...(forPrint ? {
          rowSpan: props.rowSpan,
        } : {
          ...buildAriaCellAttrs(props),
          role: 'rowheader',
          'aria-rowspan': props.rowSpan,
        }),
      }}
      className={joinClassNames(
        !forPrint && classNames.flexCol,
        classNames.alignStart,
        !forPrint && classNames.liquid,
        forPrint && classNames.crop,
        forPrint && context.options.resourceRowClass,
        classNames.borderlessTop,
        classNames.borderlessEnd,
        !props.borderStart && classNames.borderlessStart,
        !props.borderBottom && classNames.borderlessBottom,
      )}
      heightRef={props.innerHeightRef}
      rowBorder={props.rowBorder}
      innerClass={joinClassNames(
        classNames.noShrink,
        classNames.whiteSpaceNoWrap,
        classNames.flexRow,
        !forPrint && classNames.stickyT,
      )}
    >
      <CustomContent
        tag="div"
        className={generateClassName(colSpec.cellInnerClass, renderProps)}
        renderProps={renderProps}
        generatorName="resourceCellContent"
        generator={colSpec.cellContent}
        fallback={renderFieldValue}
      />
    </GridCell>
  )
})
