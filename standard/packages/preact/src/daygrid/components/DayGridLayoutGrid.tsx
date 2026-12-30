import { joinClassNames } from '../../util/html'
import { DayRange } from '../../datelib/date-range'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayTableCell } from '../../day-table/day-grid-range'
import { RowConfig } from '../../day-table/header-tier'
import { ScrollerInterface } from '../../scrollgrid/scroller-types'
import { createGridScroller, type GridScroller } from '../../scrollgrid/grid-scroller'
import { getFooterScrollbarSticky, getTableHeaderSticky, getIsHeightAuto } from '../../scrollgrid/layout-options'
import { generateClassName } from '../../render-hook/render-hook-types'
import { useViewContext } from '../../context/useViewContext'
import { memo, useCallback, useMemo, useRef, useState, type Ref, type RefObject } from 'react'
import { setRef } from '../../util/vdom'
import { computeCellDensity, type CellDensity } from '../../day-table/column-sizing'
import { buildDayAttrs, useDayColumns } from '../../day-table/day-columns'
import { buildDayHeaderView } from '../../day-table/day-header-view'
import { useDayHits } from '../../day-table/useDayHits'
import { Grid, type GridHandle, type Layout, type ColumnGroup } from '../../fullgrid'
import { buildDateStr } from '../../views/nav-link'
import { resolveDayGridPlacementMode } from '../seg-placement-adapter'
import { DayGridRowCell, DayGridRowScope } from './DayGridRow'
import { computeRowBasis, useDayGridRowContents, type DayGridContentProps } from './DayGridRows'
import { MoreLinkProbe } from './MoreLinkProbe'
import classNames from '../../styles.module.css'
import { computeViewBorderless } from '../../views/view-borderless'

export interface DayGridLayoutGridProps extends DayGridContentProps {
  labelId: string | undefined
  labelStr: string | undefined
  idSuffix?: string // when a page has several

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
  scrollerRef?: Ref<GridScroller | null> // scrolls the weeks vertically
  dayScrollerRef?: Ref<ScrollerInterface | null> // scrolls the days horizontally, with a dayMinWidth
}

const WIDE = { cellIsNarrow: false, cellIsMicro: false }

/*
The DayGrid layout, on FullGrid: one pane with a column per day, and a row per week. FullGrid tells screen
readers about them. In print, all days fit the page. MultiMonth's SingleMonth prints with it too
*/
export const DayGridLayoutGrid = memo(function DayGridLayoutGrid(props: DayGridLayoutGridProps) {
  const { options, baseId } = useViewContext()
  const { forPrint, multiMonthColumns, headerTiers, todayRange } = props
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const dayMinWidth = forPrint ? undefined : options.dayMinWidth
  const colCount = props.cellRows[0].length

  const verticalScrolling = !forPrint && !getIsHeightAuto(options)
  const tableHeaderSticky = !forPrint && getTableHeaderSticky(options)

  const dayColumns = useDayColumns<Week>(
    Array.from({ length: colCount }, (_, i) => String(i)),
    dayMinWidth,
    useCallback((col, week) => buildDayAttrs(week.cells[col], todayRange), [todayRange]),
  )
  const columnGroups = useMemo((): ColumnGroup<any>[] => [{ id: 'days', columns: dayColumns }], [dayColumns])
  const gridRef = useRef<GridHandle | null>(null)

  const [handleReady] = useState(() => {
    const bodyScroller = createGridScroller({ section: 'body' })
    const dayScroller = createGridScroller({ pane: 'days' })

    return (grid: GridHandle | null) => {
      gridRef.current = grid
      bodyScroller.attach(grid)
      dayScroller.attach(grid)
      // body first: scrolling to a date resets the days
      setRef(props.scrollerRef, grid && bodyScroller)
      setRef(props.dayScrollerRef, grid && dayScroller)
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
      semantics
      id={baseId + 'grid' + (props.idSuffix || '')}
      label={props.labelStr}
      labelledBy={props.labelId}
      print={forPrint}
      columnGroups={columnGroups}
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
          {headerTiers.map((rowConfig, tierNum) => (
            <Grid.Head
              key={tierNum}
              id={'head-' + tierNum}
              height='content'
              fillerClassName={() => joinClassNames(
                generateClassName(options.fillerClass, { inTableHeader: true }),
                classNames.borderlessY,
                classNames.borderlessEnd,
              )}
              dividerAfter={tierNum === headerTiers.length - 1 ? {
                className: generateClassName(options.dayHeaderDividerClass, {
                  isSticky: tableHeaderSticky,
                  multiMonthColumns,
                  options: { allDaySlot: Boolean(options.allDaySlot) },
                }),
              } : undefined}
              views={{
                days: buildDayHeaderView(
                  rowConfig,
                  options.dayHeaderRowClass,
                  headerTiers.length - tierNum - 1,
                  (area) => ({
                    viewportWidth: dayMinWidth ? area.layout?.panes.days.width : undefined,
                    ...computeColumns(area),
                  }),
                ),
              }}
            />
          ))}
        </Grid.Group>
      )}
      <Grid.Group
        kind='body'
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
        <DayGridWeeks
          {...props}
          gridRef={gridRef}
          verticalScrolling={verticalScrolling}
          computeColumns={computeColumns}
        />
      </Grid.Group>
    </Grid>
  )
})

interface Week {
  key: string
  cells: DayTableCell[]
}

interface DayGridWeeksProps extends DayGridLayoutGridProps {
  gridRef: RefObject<GridHandle | null>
  verticalScrolling: boolean
  computeColumns: (area: { layout?: Layout }) => CellDensity
}

/*
A row for each week, with a cell for each day. They're at least as tall as their content. Unless the
height is auto, they share the rest of it
*/
function DayGridWeeks(props: DayGridWeeksProps) {
  const context = useViewContext()
  const { options } = context
  const { cellRows, forPrint, computeColumns } = props
  const rowCount = cellRows.length
  const rowContents = useDayGridRowContents(props, rowCount)
  const isHeightAuto = getIsHeightAuto(options)
  const [moreLinkHeight, setMoreLinkHeight] = useState<number | undefined>(undefined)
  const needsMoreLinkProbe = !forPrint && resolveDayGridPlacementMode(
    props.dayMaxEvents,
    props.dayMaxEventRows,
  ) === 'auto'

  // Another month's rows are in the same places, so the scroll position stays. Only the days in them are new
  const weeks = useMemo(() => cellRows.map((cells, row): Week => ({ key: String(row), cells })), [cellRows])
  const monthKey = cellRows[0]?.[0]?.key

  const canvasRef = useRef<HTMLDivElement | null>(null)
  useDayHits(canvasRef, props.gridRef, 'body', props.dateProfile, cellRows)

  return (
    <Grid.Body<Week>
      id='body'
      rows={weeks}
      rowKey='key'
      rowHeight={forPrint ? 'content' : {
        min: (layout) => computeRowBasis(layout.width, rowCount, isHeightAuto, options),
      }}
      expandRows={!isHeightAuto}
      height={props.verticalScrolling ? FILL : undefined}
      rowClassName={({ rowIndex }) => joinClassNames(
        options.dayRowClass,
        classNames.rel, // origin for the inline week number
        classNames.borderlessX,
        classNames.borderlessTop,
        rowIndex === rowCount - 1 && classNames.borderlessBottom,
        classNames.isolate,
      )}
      rowAttrs={({ row }) => ({ 'aria-label': buildDateStr(context, row.cells[0].date, 'week') })}
      views={{
        days: {
          canvasRef,
          cell: ({ column }) => <DayGridRowCell col={Number(column.id)} />,
          row: ({ row, index, children, ...area }) => {
            const { cellIsNarrow, cellIsMicro } = computeColumns(area)

            return (
              <DayGridRowScope
                key={monthKey}
                dateProfile={props.dateProfile}
                todayRange={props.todayRange}
                cells={row.cells}
                cellIsNarrow={cellIsNarrow}
                cellIsMicro={cellIsMicro}
                showDayNumbers={rowCount > 1}
                showWeekNumbers={rowCount > 1 && options.weekNumbers}
                forPrint={forPrint}
                isPrintWeek={forPrint}

                // content
                {...rowContents[index]}
                eventSelection={props.eventSelection}
                dayMaxEvents={props.dayMaxEvents}
                dayMaxEventRows={props.dayMaxEventRows}

                // dimensions
                moreLinkHeight={moreLinkHeight}
              >
                {children}
                {needsMoreLinkProbe && !index && (
                  <MoreLinkProbe isNarrow={cellIsNarrow} isMicro={cellIsMicro} onHeight={setMoreLinkHeight} />
                )}
              </DayGridRowScope>
            )
          },
        },
      }}
    />
  )
}

const FILL = { grow: 1 }
