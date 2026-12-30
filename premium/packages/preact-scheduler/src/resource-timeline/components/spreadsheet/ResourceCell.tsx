import { GridCell } from '@fullcalendar/preact/fullgrid/two-axis'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent,
  generateClassName,
  getRevision,
  useStableCallback,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { type ReactNode, memo, useMemo, type Ref } from 'react'
import { getResourceApi } from '../../../resource/api/ResourceApi'
import { Resource } from '../../../resource/resource'
import { ResourceIndent } from './ResourceIndent'
import { ResourceExpander } from './ResourceExpander'
import { ResourceCellInfo } from '../../info-types'
import type { ProcessedColSpec } from '../../col-options'
import { type AriaCellInput, buildAriaCellAttrs, getAriaCellRole } from '../aria'

export interface ResourceCellProps extends AriaCellInput {
  colSpec: ProcessedColSpec
  resource: Resource
  fieldValue: any
  indent: number
  hasChildren: boolean
  isExpanded: boolean
  innerHeightRef?: Ref<number>
  width: number | undefined
  indentWidth: number | undefined
  borderStart: boolean
  rowBorder?: string
  borderBottom?: boolean
  forPrint?: boolean
}

const INNER_STYLE = { isolation: 'isolate' } as const // TODO: className

export const ResourceCell = memo(function ResourceCell(props: ResourceCellProps) {
  let context = useViewContext()
  let { colSpec, forPrint } = props

  const renderProps = useMemo<ResourceCellInfo>(() => ({
    resource: getResourceApi(context, props.resource),
    field: colSpec.field || 'title',
    fieldValue: props.fieldValue,
    index: colSpec.index,
    view: context.viewApi,
  }), [props.resource, props.fieldValue, colSpec.field, colSpec.index, context])

  let onExpanderClick = useStableCallback(() => {
    if (props.hasChildren) {
      context.dispatch({
        type: 'SET_RESOURCE_ENTITY_EXPANDED',
        id: props.resource.id,
        isExpanded: !props.isExpanded,
      })
    }
  })

  return (
    <GridCell<'cell', ResourceCellInfo>
      part="cell"
      hooks={colSpec}
      info={renderProps}
      tag={forPrint ? 'td' : undefined}
      attrs={{
        ...buildAriaCellAttrs(props),
        role: colSpec.isMain ? 'rowheader' : getAriaCellRole(props),
        'data-resource-id': props.resource.id,
        style: forPrint ? undefined : {
          minWidth: 0,
          width: props.width,
        },
      }}
      className={joinClassNames(
        !forPrint && classNames.flexCol,
        classNames.alignStart,
        forPrint && context.options.resourceRowClass,
        classNames.borderlessTop,
        classNames.borderlessEnd,
        !props.borderStart && classNames.borderlessStart,
        !props.borderBottom && classNames.borderlessBottom,
        classNames.crop,
      )}
      heightRef={props.innerHeightRef}
      rowBorder={props.rowBorder}
      innerStyle={INNER_STYLE}
      innerClass={joinClassNames(
        classNames.noShrink,
        classNames.whiteSpaceNoWrap,
        classNames.flexRow,
      )}
    >
      {colSpec.isMain && Boolean(props.indent) && (
        <ResourceIndent
          level={props.indent}
          indentWidth={props.indentWidth}
          className={classNames.z2}
        >
          {props.hasChildren && (
            <ResourceExpander
              isExpanded={props.isExpanded}
              onExpanderClick={onExpanderClick}
            />
          )}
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
        fallback={renderFieldValue}
      />
    </GridCell>
  )
})

export function renderFieldValue({ fieldValue }: { fieldValue: any }): ReactNode {
  return fieldValue || <>&nbsp;</>
}
