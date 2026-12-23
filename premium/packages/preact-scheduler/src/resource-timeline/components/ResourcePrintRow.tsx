import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  DateProfile,
  SplittableProps,
  generateClassName,
  useRenderHookEl,
  useViewOptions,
  DayRange,
  ZonedMs,
} from '@fullcalendar/preact/protected-api'
import { memo, type ReactNode } from 'react'
import classNames from '@fullcalendar/preact/protected-styles'
import {
  TimelinePrintEventBand,
  TimelinePrintMoreLinkBand,
} from '../../timeline/components/TimelinePrintFg'
import { useTimelinePrintBands } from '../../timeline/useTimelinePrintBands'
import { TimelineDateProfile } from '../../timeline/timeline-date-profile'
import { ResourceRow, TableGroupColCell } from '../rows'
import { ProcessedColSpec, getResourceFieldValue } from '../col-options'
import { renderResourceLaneInner, useResourceLane } from './lane/ResourceLane'
import { ResourceLaneInfo } from '../info-types'
import { ResourceCell } from './spreadsheet/ResourceCell'
import { ResourceGroupCell } from './spreadsheet/ResourceGroupCell'

export interface ResourcePrintRowProps extends SplittableProps {
  row: ResourceRow
  indent: number
  groupColCells: (TableGroupColCell | null)[] // this row's, by group column
  rowIndex: number
  rowCount: number
  isNotLast: boolean

  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  nowMs: ZonedMs
  todayRange: DayRange

  colSpecs: ProcessedColSpec[]
  groupColCnt: number
  timeCanvasClipStart: number
  slotWidth: number | undefined
  indentWidth: number | undefined
}

/** Renders one logical resource row whose Timeline bands can fragment across print pages. */
export const ResourcePrintRow = memo(function ResourcePrintRow(props: ResourcePrintRowProps) {
  const { row } = props
  const { entity: resource } = row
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
          colSpec={props.colSpecs[colIndex]}
          fieldValue={cell.group.value}
          rowSpan={cell.rowSpan}
          borderStart={Boolean(colIndex)}
          borderBottom={props.rowIndex + cell.rowSpan < props.rowCount}
          forPrint
        />
      ))}
      {props.colSpecs.slice(props.groupColCnt).map((colSpec, colIndex0) => {
        const colIndex = props.groupColCnt + colIndex0
        const fieldValue = getResourceFieldValue(colSpec, resource, row.resourceFields)

        return (
          <ResourceCell
            key={colIndex}
            colSpec={colSpec}
            resource={resource}
            field={colSpec.field || 'title'}
            fieldValue={fieldValue}
            indent={props.indent}
            hasChildren={row.hasChildren}
            isExpanded={row.isExpanded}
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
