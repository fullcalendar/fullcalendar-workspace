import { joinClassNames } from '../../util/html'
import { DayRange } from '../../datelib/date-range'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayTableCell } from '../../day-table/day-grid-range'
import { RowConfig } from '../../day-table/header-tier'
import { RefMap } from '../../util/RefMap'
import { ScrollerInterface } from '../../scrollgrid/scroller-types'
import { createGridScroller } from '../../scrollgrid/grid-scroller'
import { getFooterScrollbarSticky, getTableHeaderSticky, getIsHeightAuto } from '../../scrollgrid/layout-options'
import { generateClassName } from '../../render-hook/render-hook-types'
import { useViewOptions } from '../../context/useGranularContexts'
import { memo, useMemo, useState, type ReactNode, type Ref } from 'react'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { useReportedSize } from '../../layout/useReportedSize'
import { setRef } from '../../util/vdom'
import { computeCellDensity } from '../../day-table/column-sizing'
import { Grid, type GridHandle, type Layout, type Pane, type PaneLane } from '../../fullgrid'
import { DayGridRow } from './DayGridRow'
import { DayGridRows, useDayGridRowContents, type DayGridContentProps } from './DayGridRows'
import { DayGridHeader } from './DayGridHeader'
import classNames from '../../styles.module.css'
import { computeViewBorderless } from '../../views/view-borderless'

export interface DayGridLayoutGridProps extends DayGridContentProps {
  dateProfile: DateProfile
  todayRange: DayRange
  cellRows: DayTableCell[][]
  forPrint: boolean

  // header content
  hasHeader: boolean
  headerTiers: RowConfig<any, { text: string, isDisabled: boolean }>[]

  // body content
  eventSelection: string
  dayMaxEvents: boolean | number | undefined
  dayMaxEventRows: boolean | number | undefined

  // display
  multiMonthColumns: number
  printDensity?: { cellIsNarrow: boolean, cellIsMicro: boolean } // the paper is wide by default

  // refs
  scrollerRef?: Ref<ScrollerInterface | null> // scrolls the weeks vertically
  dayScrollerRef?: Ref<ScrollerInterface | null> // scrolls the days horizontally, with a dayMinWidth
  onScrollRange?: () => void // how far it can scroll might have changed
  rowHeightRefMap?: RefMap<string, number>
}

const WIDE = { cellIsNarrow: false, cellIsMicro: false }

/*
The DayGrid layout, on FullGrid: one pane with a column per day, a header and a body. The body is a
single row, because the weeks share the height among themselves.
In print, all days fit the page, and every week is a row as tall as its events. MultiMonth's
SingleMonth prints with it too
*/
export const DayGridLayoutGrid = memo(function DayGridLayoutGrid(props: DayGridLayoutGridProps) {
  const options = useViewOptions()
  const { forPrint, multiMonthColumns } = props
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const dayMinWidth = forPrint ? undefined : options.dayMinWidth
  const colCount = props.cellRows[0].length

  const verticalScrolling = !forPrint && !getIsHeightAuto(options)
  const tableHeaderSticky = !forPrint && getTableHeaderSticky(options)

  const panes = useMemo((): Pane<any>[] => [{
    id: 'days',
    columns: Array.from({ length: colCount }, (_, i) => ({
      id: String(i),
      width: { min: dayMinWidth || 0, grow: 1 },
    })),
  }], [colCount, dayMinWidth])

  const [handleReady] = useState(() => {
    const bodyScroller = createGridScroller({ section: 'body' })
    const dayScroller = createGridScroller({ pane: 'days' })

    return (grid: GridHandle | null) => {
      bodyScroller.attach(grid)
      dayScroller.attach(grid)
      // body first: scrolling to a date resets the days
      setRef(props.scrollerRef, (grid && bodyScroller) as ScrollerInterface)
      setRef(props.dayScrollerRef, (grid && dayScroller) as ScrollerInterface)
    }
  })

  // what the cells need to know about the columns. undefined sizes until they're measured
  const computeColumns = ({ layout }: { layout?: Layout }) => {
    if (forPrint) {
      return props.printDensity || WIDE
    }

    const days = layout?.panes.days
    const colWidth = days?.x.edge(1)

    return {
      // columns fill their pane by themselves, unless they're wider than it
      colWidth: days && days.x.total > days.width + 0.5 ? colWidth : undefined,
      ...computeCellDensity(colWidth, options),
    }
  }

  return (
    <Grid
      bare
      print={forPrint}
      panes={panes}
      direction={options.direction}
      height={verticalScrolling ? 'auto' : undefined}
      className={verticalScrolling ? classNames.liquid : ''}
      stickyScrollbar={getFooterScrollbarSticky(options)}
      onReady={handleReady}
    >
      {props.hasHeader && (
        <Grid.Group
          kind='head'
          className={joinClassNames(
            generateClassName(options.tableHeaderClass, {
              isSticky: tableHeaderSticky,
              borderlessX,
              borderlessTop,
              borderlessBottom,
              multiMonthColumns,
            }),
            !forPrint && classNames.flexCol, // there it's part of a table
            tableHeaderSticky && classNames.tableHeaderSticky,
          )}
        >
          <Grid.Head
            height='content'
            fillerClassName={() => joinClassNames(
              generateClassName(options.fillerClass, { inTableHeader: true }),
              classNames.borderlessY,
              classNames.borderlessEnd,
            )}
            dividerAfter={{
              className: generateClassName(options.dayHeaderDividerClass, {
                isSticky: tableHeaderSticky,
                multiMonthColumns,
                options: { allDaySlot: Boolean(options.allDaySlot) },
              }),
            }}
            views={{
              days: {
                paneLane: (area) => (
                  <DayGridHeader
                    headerTiers={props.headerTiers}
                    viewportWidth={dayMinWidth ? area.layout?.panes.days.width : undefined}
                    {...computeColumns(area)}
                  />
                ),
              },
            }}
          />
        </Grid.Group>
      )}
      <Grid.Group
        kind='body'
        attrs={forPrint ? ROWGROUP_ATTRS : undefined /* on screen, the weeks bring their own */}
        className={joinClassNames(
          generateClassName(options.tableBodyClass, {
            borderlessX,
            borderlessTop,
            borderlessBottom,
            multiMonthColumns,
          }),
          !forPrint && classNames.flexCol,
        )}
      >
        {forPrint ? (
          <PrintBody {...props} {...(props.printDensity || WIDE)} />
        ) : (
          <Grid.Body
            id='body'
            rows={BODY_ROWS}
            rowKey='key'
            rowHeight='auto'
            height={verticalScrolling ? FILL : undefined}
            views={{
              days: {
                paneLane: (area) => (
                  <FillHeight
                    {...area}
                    minHeight={area.layout?.heights.body}
                    onScrollRange={props.onScrollRange}
                  >
                    <DayGridRows
                      dateProfile={props.dateProfile}
                      todayRange={props.todayRange}
                      cellRows={props.cellRows}
                      className={classNames.grow}
                      dayMaxEvents={props.dayMaxEvents}
                      dayMaxEventRows={props.dayMaxEventRows}

                      // content
                      fgEventSegs={props.fgEventSegs}
                      bgEventSegs={props.bgEventSegs}
                      businessHourSegs={props.businessHourSegs}
                      dateSelectionSegs={props.dateSelectionSegs}
                      eventDrag={props.eventDrag}
                      eventResize={props.eventResize}
                      eventSelection={props.eventSelection}

                      // dimensions
                      visibleWidth={area.layout?.width}
                      {...computeColumns(area)}

                      // refs
                      rowHeightRefMap={props.rowHeightRefMap}
                    />
                  </FillHeight>
                ),
              },
            }}
          />
        )}
      </Grid.Group>
    </Grid>
  )
})

/*
A row of the grid for every week, so pages break between them
*/
function PrintBody(props: DayGridLayoutGridProps & { cellIsNarrow: boolean, cellIsMicro: boolean }) {
  const options = useViewOptions()
  const { cellRows } = props
  const rowCount = cellRows.length
  const rowContents = useDayGridRowContents(props, rowCount)

  return (
    <Grid.Body<DayTableCell[]>
      id='body'
      rows={cellRows}
      rowKey={getRowKey}
      rowHeight='content'
      views={{
        days: {
          rowLane: ({ row, index }) => (
            <DayGridRow
              role='row'
              dateProfile={props.dateProfile}
              todayRange={props.todayRange}
              cells={row}
              cellIsNarrow={props.cellIsNarrow}
              cellIsMicro={props.cellIsMicro}
              showDayNumbers={rowCount > 1}
              showWeekNumbers={rowCount > 1 && options.weekNumbers}
              forPrint
              borderBottom={index < rowCount - 1}
              {...rowContents[index]}
              eventSelection={props.eventSelection}
              dayMaxEvents={props.dayMaxEvents}
              dayMaxEventRows={props.dayMaxEventRows}
              isPrintWeek
            />
          ),
        },
      }}
    />
  )
}

const getRowKey = (cells: DayTableCell[]) => cells[0].key
const BODY_ROWS = [{ key: 'weeks' }]
const ROWGROUP_ATTRS = { role: 'rowgroup' }
const FILL = { grow: 1 }

interface FillHeightProps extends PaneLane {
  minHeight: number | undefined // the visible height. undefined when the body follows its content
  onScrollRange: () => void
  children: ReactNode
}

/*
Fills the visible height, and grows beyond it when its content needs more
*/
function FillHeight({ y, reporter, minHeight = 0, onScrollRange, children }: FillHeightProps) {
  const { reportHeight } = reporter(0)

  const [heightRef, overflowRef] = useMemo(() => {
    let height: number | null = null
    let overflow: number | null = null

    // Only what doesn't fit counts. The visible height would otherwise be a need of its own, which causes
    // a scrollbar once the calendar gets shorter
    const report = () => {
      reportHeight(height == null || overflow == null ? null : overflow > 0.5 ? height : 1)
    }

    return [
      (newHeight: number | null) => {
        height = newHeight
        report()
      },
      // the height alone doesn't tell: once the content fits exactly, it stays the same as the calendar shrinks
      (newOverflow: number | null) => {
        overflow = newOverflow
        report()
      },
    ]
  }, [reportHeight])
  const ref = useReportedSize({ watchHeight: true, heightRef })
  const overflowElRef = useReportedSize({ watchHeight: true, heightRef: overflowRef })

  useIsomorphicLayoutEffect(() => {
    queueMicrotask(onScrollRange) // once the grid has its new range
  }, [y.total, minHeight])

  return (
    <div>
      <div
        ref={ref}
        className={joinClassNames(classNames.flexCol, classNames.rel)}
        style={{ minHeight }}
      >
        {children}
        <div
          ref={overflowElRef}
          style={{ position: 'absolute', top: minHeight, bottom: 0, visibility: 'hidden' }}
        />
      </div>
    </div>
  )
}
