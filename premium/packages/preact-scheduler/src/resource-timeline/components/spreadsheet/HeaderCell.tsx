import { GridCell } from '@fullcalendar/preact/fullgrid/two-axis'
import { memo, type Ref } from 'react'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent, generateClassName, useReportedSize, useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import type { ColHeaderRenderHooks, ProcessedColSpec } from '../../col-options'
import { ResourceColumnHeaderInfo } from '../../info-types'
import { ResourceIndent } from './ResourceIndent'
import { type AriaCellInput, buildAriaCellAttrs } from '../aria'

interface HeaderCellProps extends AriaCellInput {
  indent?: boolean
  indentWidth: number | undefined
  innerHeightRef?: Ref<number>
  forPrint?: boolean
}

interface ColumnHeaderProps extends HeaderCellProps {
  colSpec: ProcessedColSpec
  width: number | undefined
  borderStart: boolean
  resizer: boolean
  resizerElRef?: Ref<HTMLDivElement>
}

interface SpanningHeaderProps extends HeaderCellProps {
  renderHooks: ColHeaderRenderHooks
  colSpan: number
}

export const HeaderCell = memo(function HeaderCell(props: ColumnHeaderProps | SpanningHeaderProps) {
  const { viewApi, options } = useViewContext()
  const { forPrint } = props
  const spanning = 'colSpan' in props
  const hooks = spanning ? props.renderHooks : props.colSpec
  const renderProps: ResourceColumnHeaderInfo = spanning
    ? { level: 1, view: viewApi }
    : { level: 0, field: props.colSpec.field || 'title', index: props.colSpec.index, view: viewApi }
  const innerElRef = useReportedSize({ watchHeight: true, heightRef: props.innerHeightRef })
  const attrs = { ...buildAriaCellAttrs(props), role: 'columnheader' }
  const label = (
    <div
      ref={innerElRef}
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
        className={generateClassName(hooks.headerInnerClass, renderProps)}
        renderProps={renderProps}
        generatorName="resourceColumnHeaderContent"
        generator={hooks.headerContent}
        fallback={hooks.headerDefault}
      />
    </div>
  )

  return (
    <GridCell<'header', ResourceColumnHeaderInfo>
      part="header"
      hooks={hooks}
      info={renderProps}
      tag={forPrint ? 'th' : undefined}
      attrs={{
        ...attrs,
        'aria-colspan': spanning ? props.colSpan : undefined,
        colSpan: forPrint && spanning ? props.colSpan : undefined,
        style: forPrint || spanning ? undefined : { minWidth: 0, width: props.width },
      }}
      className={joinClassNames(
        forPrint && options.resourceHeaderRowClass,
        !forPrint && classNames.flexCol,
        spanning ? joinClassNames(
          !forPrint && classNames.liquid,
          classNames.alignStart,
          classNames.borderlessX,
          classNames.borderlessTop,
          !forPrint && classNames.borderlessBottom,
          !forPrint && classNames.crop,
        ) : joinClassNames(
          classNames.borderlessY,
          classNames.borderlessEnd,
          !props.borderStart && classNames.borderlessStart,
          classNames.rel,
        ),
      )}
    >
      {spanning ? label : (
        <div className={joinClassNames(classNames.crop, classNames.flexCol, classNames.alignStart)}>
          {label}
        </div>
      )}
      {!spanning && props.resizer && !forPrint && (
        <div
          ref={props.resizerElRef}
          className={joinClassNames(
            generateClassName(hooks.headerResizerClass, renderProps),
            classNames.z1,
            classNames.cursorColResizer,
          )}
        />
      )}
    </GridCell>
  )
})
