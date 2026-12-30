import { GridCell } from '@fullcalendar/preact/fullgrid/two-axis'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  DateProfile,
  SplittableProps,
  DayRange,
  ZonedMs,
} from '@fullcalendar/preact/protected-api'
import { memo } from 'react'
import classNames from '@fullcalendar/preact/protected-styles'
import { TimelineDateProfile } from '../../timeline/timeline-date-profile'
import { ResourceRow, TableGroupColCell } from '../rows'
import { ProcessedColSpec, getResourceFieldValue } from '../col-options'
import { renderResourceLaneInner, usePrintResourceLane } from './lane/ResourceLane'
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
  const lane = usePrintResourceLane(resource, props, props.dateProfile, props.tDateProfile)
  const { options, renderProps } = lane

  return (
    <tr className={classNames.breakInsideAvoid}>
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

      <GridCell<'resourceLane', ResourceLaneInfo>
        tag="td"
        part="resourceLane"
        hooks={options}
        info={renderProps}
        attrs={{ 'data-resource-id': resource.id }}
        className={joinClassNames(
          options.resourceRowClass,
          classNames.contentBox,
          classNames.borderlessX,
          classNames.borderlessTop,
          !props.isNotLast && classNames.borderlessBottom,
        )}
      >
        {renderResourceLaneInner(lane, props, props.timeCanvasClipStart)}
      </GridCell>
    </tr>
  )
})
