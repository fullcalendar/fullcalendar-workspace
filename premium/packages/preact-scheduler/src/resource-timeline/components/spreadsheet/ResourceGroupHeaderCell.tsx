import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent, generateClassName, memoWithEquality, useRenderHookEl, useReportedSize, useViewContext,
  type GridTreeCell,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { type ReactNode } from 'react'
import { Group, isGroupsEqual } from '../../../resource/resource-hierarchy'
import { ResourceIndent } from './ResourceIndent'
import { ResourceExpander } from './ResourceExpander'
import { ResourceGroupHeaderInfo } from '../../info-types'
import { GroupSpec } from '../../col-options'
import { useCellHeight } from '../../useCellHeight'

export interface ResourceGroupHeaderCellProps {
  group: Group
  expander: GridTreeCell
  isLastRow: boolean
  indentWidth: number | undefined
  reportHeight: (height: number | null) => void
}

/*
The only cell of a group's own row, across the resource columns
*/
const INNER_STYLE = { isolation: 'isolate' } as const // TODO: className

export const ResourceGroupHeaderCell = memoWithEquality(function ResourceGroupHeaderCell(
  props: ResourceGroupHeaderCellProps,
) {
  let context = useViewContext()
  let renderProps: ResourceGroupHeaderInfo = {
    fieldValue: props.group.value,
    view: context.viewApi,
  }
  let spec = props.group.spec as GroupSpec // type HACK
  let renderHookEl = useRenderHookEl({
    classGenerator: spec.labelClass,
    didMount: spec.labelDidMount,
    willUnmount: spec.labelWillUnmount,
    renderProps,
  })
  let innerElRef = useReportedSize({ watchHeight: true, heightRef: useCellHeight(props.reportHeight, props.isLastRow) })

  return (
    <div
      ref={renderHookEl.ref}
      className={joinClassNames(
        renderHookEl.className,
        classNames.liquid, // expand to whole row
        classNames.noMargin,
        classNames.noPadding,
        classNames.flexCol,
        classNames.alignStart, // h-align
        classNames.crop,
        classNames.borderlessX,
        classNames.borderlessTop,
        props.isLastRow && classNames.borderlessBottom,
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
        <ResourceIndent
          level={1}
          indentWidth={props.indentWidth}
          className={classNames.z2}
        >
          <ResourceExpander {...props.expander} />
        </ResourceIndent>
        <CustomContent
          tag="div"
          className={joinClassNames(
            generateClassName(spec.labelInnerClass, renderProps),
            classNames.z1,
          )}
          renderProps={renderProps}
          generatorName="resourceGroupHeaderContent"
          generator={spec.labelContent}
          fallback={renderCellInner}
        />
      </div>
    </div>
  )
}, {
  // also the spec, which holds the render hooks. unlike a class, a memo that skips a render keeps the
  // old props, which a later context-driven render would use
  group: (group0: Group, group1: Group) => isGroupsEqual(group0, group1) && group0.spec === group1.spec,
})

function renderCellInner(renderProps: ResourceGroupHeaderInfo): ReactNode {
  return renderProps.fieldValue || <>&nbsp;</>
}
