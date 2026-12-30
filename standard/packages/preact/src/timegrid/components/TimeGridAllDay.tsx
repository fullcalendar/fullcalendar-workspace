import { memo, useRef, useState, type RefObject } from 'react'
import { useViewOptions } from '../../context/useGranularContexts'
import { type CellDensity } from '../../day-table/column-sizing'
import { useDayHits } from '../../day-table/useDayHits'
import { DayGridRowCell, DayGridRowScope } from '../../daygrid/components/DayGridRow'
import { MoreLinkProbe } from '../../daygrid/components/MoreLinkProbe'
import { resolveDayGridPlacementMode } from '../../daygrid/seg-placement-adapter'
import { Grid, type GridHandle, type Layout } from '../../fullgrid'
import { joinClassNames } from '../../util/html'
import classNames from '../../styles.module.css'
import { type TimeGridLayoutGridProps } from './TimeGridLayoutGrid'
import { TimeGridAllDayHeader } from './TimeGridAllDayHeader'

export interface TimeGridAllDayProps extends TimeGridLayoutGridProps {
  gridRef: RefObject<GridHandle | null>
  fillerClassName: (place: 'bottom' | 'end') => string
  computeColumns: (area: { layout?: Layout }) => CellDensity
}

/*
The all-day row, with a cell for each day
*/
export const TimeGridAllDay = memo(function TimeGridAllDay(props: TimeGridAllDayProps) {
  const options = useViewOptions()
  const { cells, forPrint, computeColumns } = props
  const [moreLinkHeight, setMoreLinkHeight] = useState<number | undefined>(undefined)
  const needsMoreLinkProbe = !forPrint && resolveDayGridPlacementMode(
    props.dayMaxEvents,
    props.dayMaxEventRows,
  ) === 'auto'
  const canvasRef = useRef<HTMLDivElement | null>(null)

  useDayHits(canvasRef, props.gridRef, 'all-day', props.dateProfile, [cells])

  return (
    <Grid.Body
      id='all-day'
      rows={ALL_DAY_ROWS}
      rowKey='key'
      rowHeight='content'
      className={classNames.z1}
      rowClassName={joinClassNames(
        options.dayRowClass,
        classNames.borderless,
        classNames.isolate,
      )}
      fillerClassName={props.fillerClassName}
      dividerAfter={{ className: joinClassNames(options.allDayDividerClass, classNames.z2) }}
      views={{
        axis: {
          rowLane: ({ reporter, ...area }) => (
            <TimeGridAllDayHeader
              innerWidthRef={reporter(0).reportWidth}
              isNarrow={computeColumns(area).cellIsNarrow}
            />
          ),
        },
        days: {
          canvasRef,
          cell: ({ column }) => <DayGridRowCell col={cells.findIndex((cell) => cell.key === column.id)} />,
          row: ({ children, ...area }) => {
            const { cellIsNarrow, cellIsMicro } = computeColumns(area)

            return (
              <DayGridRowScope
                dateProfile={props.dateProfile}
                todayRange={props.todayRange}
                cells={cells}
                cellIsNarrow={cellIsNarrow}
                cellIsMicro={cellIsMicro}
                showDayNumbers={false}
                forPrint={forPrint}

                // content
                fgEventSegs={props.fgEventSegs}
                bgEventSegs={props.bgEventSegs}
                businessHourSegs={props.businessHourSegs}
                dateSelectionSegs={props.dateSelectionSegs}
                eventSelection={props.eventSelection}
                eventDrag={props.eventDrag}
                eventResize={props.eventResize}
                dayMaxEvents={props.dayMaxEvents}
                dayMaxEventRows={props.dayMaxEventRows}

                // dimensions
                moreLinkHeight={moreLinkHeight}
              >
                {children}
                {needsMoreLinkProbe && (
                  <MoreLinkProbe isNarrow={cellIsNarrow} isMicro={cellIsMicro} onHeight={setMoreLinkHeight} />
                )}
              </DayGridRowScope>
            )
          },
        },
      }}
    />
  )
})

const ALL_DAY_ROWS = [{ key: 'all-day' }]
