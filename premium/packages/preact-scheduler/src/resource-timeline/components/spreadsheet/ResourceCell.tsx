import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent,
  type GridTreeCell,
  ViewContext,
  generateClassName,
  getRevision,
  useRenderHookEl,
  useReportedSize,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { type ReactNode, memo, useMemo } from 'react'
import { getResourceApi } from '../../../resource/api/ResourceApi'
import { Resource } from '../../../resource/resource'
import { ResourceIndent } from './ResourceIndent'
import { ResourceExpander } from './ResourceExpander'
import { ResourceCellInfo } from '../../info-types'
import type { ProcessedColSpec } from '../../col-options'
import { useCellHeight } from '../../useCellHeight'

export interface ResourceCellProps {
  colSpec: ProcessedColSpec
  resource: Resource
  field: string
  fieldValue: any
  indent: number
  expander?: GridTreeCell // when it has rows under it
  indentWidth: number | undefined
  isFirstCol: boolean
  isLastRow: boolean
  reportHeight: (height: number | null) => void
}

const INNER_STYLE = { isolation: 'isolate' } as const // TODO: className

export const ResourceCell = memo(function ResourceCell(props: ResourceCellProps) {
  let context = useViewContext()
  let { colSpec } = props

  let renderProps = useMemo(() => refineRenderProps({
    resource: props.resource,
    field: props.field,
    fieldValue: props.fieldValue,
    index: colSpec.index,
    context,
  }), [props.resource, props.field, props.fieldValue, colSpec.index, context])
  let renderHookEl = useRenderHookEl({
    classGenerator: colSpec.cellClass,
    didMount: colSpec.cellDidMount,
    willUnmount: colSpec.cellWillUnmount,
    renderProps,
  })
  let innerElRef = useReportedSize({ watchHeight: true, heightRef: useCellHeight(props.reportHeight, props.isLastRow) })

  return (
    <div
      data-resource-id={props.resource.id}
      ref={renderHookEl.ref}
      className={joinClassNames(
        renderHookEl.className,
        classNames.noMargin,
        classNames.noPadding,
        classNames.flexCol,
        classNames.alignStart,
        classNames.liquid,
        classNames.borderlessY, // the row has it
        classNames.borderlessEnd,
        props.isFirstCol && classNames.borderlessStart,
        classNames.crop,
      )}
    >
      <div
        ref={innerElRef}
        className={joinClassNames(
          classNames.noShrink,
          classNames.whiteSpaceNoWrap,
          classNames.flexRow,
        )}
        style={INNER_STYLE}
      >
        {colSpec.isMain && Boolean(props.indent) && (
          <ResourceIndent
            level={props.indent}
            indentWidth={props.indentWidth}
            className={classNames.z2}
          >
            {props.expander && <ResourceExpander {...props.expander} />}
          </ResourceIndent>
        )}
        <CustomContent
          tag="div"
          className={joinClassNames(
            generateClassName(colSpec.cellInnerClass, renderProps),
            classNames.z1,
          )}
          renderProps={renderProps}
          revision={getRevision(renderProps)}
          generatorName="resourceCellContent"
          generator={colSpec.cellContent}
          fallback={renderResourceInner}
        />
      </div>
    </div>
  )
})

function renderResourceInner(renderProps: ResourceCellInfo): ReactNode {
  return renderProps.fieldValue || <>&nbsp;</>
}

// Render Props

interface RenderPropsInput {
  resource: Resource
  field: string
  fieldValue: any
  index: number
  context: ViewContext
}

function refineRenderProps(input: RenderPropsInput): ResourceCellInfo {
  return {
    resource: getResourceApi(input.context, input.resource),
    field: input.field,
    fieldValue: input.fieldValue,
    index: input.index,
    view: input.context.viewApi,
  }
}
