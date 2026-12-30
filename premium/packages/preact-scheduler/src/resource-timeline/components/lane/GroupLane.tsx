import { GridCell } from '@fullcalendar/preact/fullgrid/two-axis'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent, generateClassName, useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, type Ref } from 'react'
import { Group } from '../../../resource/resource-hierarchy'
import { GroupSpec } from '../../col-options'
import { ResourceGroupLaneInfo } from '../../info-types'
import { type AriaCellInput, buildAriaCellAttrs, getAriaCellRole } from '../aria'

export interface GroupLaneProps extends AriaCellInput {
  group: Group

  borderBottom: boolean

  // refs
  borderRef?: Ref<number>
  innerHeightRef?: Ref<number>

  // positioning
  height?: number
  forPrint?: boolean
}

/*
parallels the ResourceGroupHeaderCell
*/
export const GroupLane = memo(function GroupLane(props: GroupLaneProps) {
  let context = useViewContext()
  let { group, forPrint } = props
  let groupSpec = group.spec as GroupSpec // type HACK
  let renderProps: ResourceGroupLaneInfo = {
    fieldValue: group.value,
    view: context.viewApi,
  }

  return (
    <GridCell<'lane', ResourceGroupLaneInfo>
      part="lane"
      hooks={groupSpec}
      info={renderProps}
      tag={forPrint ? 'td' : undefined}
      attrs={{
        ...buildAriaCellAttrs(props),
        role: getAriaCellRole(props),
        style: forPrint ? undefined : {
          height: props.height,
        },
      }}
      className={joinClassNames(
        !forPrint && classNames.liquid, // expand to whole row
        !forPrint && classNames.flexCol,
        classNames.borderlessX,
        classNames.borderlessTop,
        !props.borderBottom && classNames.borderlessBottom,
      )}
      heightRef={props.innerHeightRef}
      borderRef={props.borderRef}
      innerClass={joinClassNames(classNames.flexCol, classNames.noShrink)}
    >
      <CustomContent
        tag="div"
        className={joinClassNames(
          generateClassName(groupSpec.laneInnerClass, renderProps),
          classNames.noShrink,
        )}
        renderProps={renderProps}
        generatorName="resourceGroupLaneContent"
        generator={groupSpec.laneContent}
      />
    </GridCell>
  )
})
