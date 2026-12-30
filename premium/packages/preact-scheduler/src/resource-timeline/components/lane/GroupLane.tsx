import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent, generateClassName, useRenderHookEl, useReportedSize, useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo } from 'react'
import { Group } from '../../../resource/resource-hierarchy'
import { GroupSpec } from '../../col-options'
import { ResourceGroupLaneInfo } from '../../info-types'
import { useCellHeight } from '../../useCellHeight'

export interface GroupLaneProps {
  group: Group
  isLastRow: boolean
  reportHeight: (height: number | null) => void
}

/*
parallels the ResourceGroupHeaderCell
*/
export const GroupLane = memo(function GroupLane(props: GroupLaneProps) {
  let context = useViewContext()
  let { group } = props
  let groupSpec = group.spec as GroupSpec // type HACK
  let renderProps: ResourceGroupLaneInfo = {
    fieldValue: group.value,
    view: context.viewApi,
  }
  let renderHookEl = useRenderHookEl({
    classGenerator: groupSpec.laneClass,
    didMount: groupSpec.laneDidMount,
    willUnmount: groupSpec.laneWillUnmount,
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
        classNames.borderlessX,
        classNames.borderlessTop,
        props.isLastRow && classNames.borderlessBottom,
      )}
    >
      <CustomContent
        tag="div"
        elRef={innerElRef}
        className={joinClassNames(
          generateClassName(groupSpec.laneInnerClass, renderProps),
          classNames.noShrink,
          classNames.noMargin,
        )}
        renderProps={renderProps}
        generatorName="resourceGroupLaneContent"
        generator={groupSpec.laneContent}
      />
    </div>
  )
})
