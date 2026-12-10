import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  DateMarker,
  DateProfile,
  DateRange,
  SplittableProps,
  generateClassName,
  useRenderHookEl,
  useViewOptions,
} from '@fullcalendar/preact/protected-api'
import { memo, type ReactNode } from 'react'
import classNames from '@fullcalendar/preact/protected-styles'
import {
  TimelinePrintEventBand,
  TimelinePrintMoreLinkBand,
} from '../../timeline/components/TimelinePrintFg'
import { useTimelinePrintBands } from '../../timeline/useTimelinePrintBands'
import { TimelineDateProfile } from '../../timeline/timeline-date-profile'
import { getPublicId } from '../../resource/resource'
import { ResourceRowLayout, TableGroupColCell } from '../row-layout'
import { ColSpec } from '../col-options'
import { renderResourceLaneInner, useResourceLane } from './lane/ResourceLane'
import { ResourceLaneInfo } from '../info-types'
import { ResourceCell } from './spreadsheet/ResourceCell'
import { ResourceGroupCell } from './spreadsheet/ResourceGroupCell'

export interface ResourcePrintRowProps extends SplittableProps {
  layout: ResourceRowLayout
  groupColCells: (TableGroupColCell | null)[] // this row's, by group column
  rowIndex: number
  rowCount: number
  isNotLast: boolean

  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  nowDate: DateMarker
  nowMs: number
  todayRange: DateRange

  colSpecs: ColSpec[]
  groupColCnt: number
  timeCanvasClipStart: number
  slotWidth: number | undefined
  indentWidth: number | undefined
}

/** Renders one logical resource row whose Timeline bands can fragment across print pages. */
export const ResourcePrintRow = memo(function ResourcePrintRow(props: ResourcePrintRowProps) {
  const { layout } = props
  const { entity: resource } = layout
  const lane = useResourceLane(resource, props, props.dateProfile, props.tDateProfile)
  const { options, slicedProps, renderProps } = lane
  const resourceLaneClassName = generateClassName(options.resourceLaneClass, renderProps)
  const { layout: { eventBands, moreLinkBand }, printHeights } = useTimelinePrintBands(
    slicedProps.fgEventSegs,
    props.tDateProfile,
    props.slotWidth,
  )
  const timelineBandProps = {
    dateProfile: props.dateProfile,
    tDateProfile: props.tDateProfile,
    nowDate: props.nowDate,
    nowMs: props.nowMs,
    todayRange: props.todayRange,
    eventSelection: slicedProps.eventSelection,
    dateSpanProps: lane.dateSpanProps,
    renderProps: lane.eventRenderProps,
    timeCanvasClipStart: props.timeCanvasClipStart,
  }

  return (
    <tr>
      {props.groupColCells.map((cell, colIndex) => cell && (
        <ResourceGroupCell
          key={colIndex}
          colSpec={cell.group.spec}
          fieldValue={cell.group.value}
          rowSpan={cell.rowSpan}
          borderStart={Boolean(colIndex)}
          borderBottom={props.rowIndex + cell.rowSpan < props.rowCount}
          forPrint
        />
      ))}
      {props.colSpecs.slice(props.groupColCnt).map((colSpec, colIndex0) => {
        const colIndex = props.groupColCnt + colIndex0
        const fieldValue = colSpec.field
          ? layout.resourceFields[colSpec.field]
          : (resource.title || getPublicId(resource.id))

        return (
          <ResourceCell
            key={colIndex}
            colSpec={colSpec}
            resource={resource}
            field={colSpec.field || 'title'}
            fieldValue={fieldValue}
            indent={layout.indent}
            hasChildren={layout.hasChildren}
            isExpanded={layout.isExpanded}
            width={undefined}
            indentWidth={props.indentWidth}
            borderStart={Boolean(colIndex)}
            borderBottom={props.isNotLast}
            forPrint
          />
        )
      })}

      <td
        className={joinClassNames(options.resourceColumnDividerClass)}
      />

      <ResourcePrintLaneCell
        resourceId={resource.id}
        renderProps={renderProps}
        className={joinClassNames(
          resourceLaneClassName,
          options.resourceRowClass,
          classNames.noMargin,
          classNames.noPadding,
          classNames.contentBox,
          classNames.borderlessX,
          classNames.borderlessTop,
          !props.isNotLast && classNames.borderlessBottom,
        )}
      >
        {renderResourceLaneInner(
          lane,
          props,
          props.timeCanvasClipStart,
          undefined,
          <>
            {eventBands.map((band) => (
              <TimelinePrintEventBand
                {...timelineBandProps}
                key={band.levelIndex}
                band={band}
                heightRefMap={printHeights.segHeightRefMap}
              />
            ))}
            {moreLinkBand && (
              <TimelinePrintMoreLinkBand
                {...timelineBandProps}
                band={moreLinkBand}
                heightRefMap={printHeights.moreLinkHeightRefMap}
              />
            )}
          </>,
          true,
        )}
      </ResourcePrintLaneCell>
    </tr>
  )
})

interface ResourcePrintLaneCellProps {
  resourceId: string
  className: string
  renderProps: ResourceLaneInfo
  children: ReactNode
}

/*
The lane's cell, with its resourceLane* mount hooks, as a component after the row's other cells, so its
lifecycle callbacks run after theirs, unmounting too. Its class is generated by the row
*/
function ResourcePrintLaneCell({ resourceId, className, renderProps, children }: ResourcePrintLaneCellProps) {
  const options = useViewOptions()
  const renderHookEl = useRenderHookEl({
    classGenerator: undefined,
    didMount: options.resourceLaneDidMount,
    willUnmount: options.resourceLaneWillUnmount,
    renderProps,
  })

  return (
    <td
      data-resource-id={resourceId}
      ref={renderHookEl.ref}
      className={joinClassNames(renderHookEl.className, className)}
    >{children}</td>
  )
}
