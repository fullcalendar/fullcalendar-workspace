import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  generateClassName,
  Grid,
  ViewContainer,
  computeViewBorderless,
  useViewContext,
  warn,
  type GridPane,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { ResourceTimelineLayoutProps } from './resource-timeline-layout-props'
import { memo, useMemo } from 'react'
import { ESTIMATED_SLOT_WIDTH } from '../../timeline/slot-estimate'
import { TimelineHeaderRow } from '../../timeline/components/TimelineHeaderRow'
import { TimelineBg } from '../../timeline/components/TimelineBg'
import { TimelineSlats } from '../../timeline/components/TimelineSlats'
import { DimConfig, toGridBasis } from '../col-positioning'
import { isResourceRow, type ResourceRow, type Row } from '../rows'
import { AriaProxyRows, buildAriaBodyRows, buildAriaCellAttrs, getAriaTableRole } from './aria'
import { GroupLane } from './lane/GroupLane'
import { ResourcePrintLane } from './lane/ResourcePrintLane'
import { ResourceGroupHeaderCell } from './spreadsheet/ResourceGroupHeaderCell'
import { ResourceGroupSubrow } from './spreadsheet/ResourceGroupSubrow'
import { ResourceSubrow } from './spreadsheet/ResourceSubrow'
import { HeaderCells } from './spreadsheet/HeaderCells'
import { SuperHeaderCell } from './spreadsheet/SuperHeaderCell'

export interface ResourceTimelineLayoutPrintProps extends ResourceTimelineLayoutProps {
  spreadsheetWidthConfig: DimConfig
  timeScrollX: number // the screen's horizontal scroll. where the paper starts
}

/*
The ResourceTimeline layout for print, on FullGrid. Every row is one of the grid's, as tall as its
content. Pages break between them, and within one only when it's taller than a page. Nothing is virtualized
*/
export const ResourceTimelineLayoutPrint = memo(function ResourceTimelineLayoutPrint(props: ResourceTimelineLayoutPrintProps) {
  const context = useViewContext()
  const { options, viewSpec } = context
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const { dateProfile, tDateProfile, nowDate, nowMs, todayRange } = props
  const { splitProps, bgSlicedProps, superHeaderRendering, groupColCnt, colSpecs } = props
  const { spreadsheetWidthConfig, spreadsheetColWidths, timeScrollX } = props
  const { cellRows } = tDateProfile
  const slotWidth = props.slotWidth ?? ESTIMATED_SLOT_WIDTH
  const timeCanvasWidth = props.timeCanvasWidth ?? slotWidth * tDateProfile.slotCnt

  // every row, collapsed ones too
  const { rows, groupCols, hasNesting } = props.rowModel
  const { printMaxRows } = options
  const printRows = useMemo(() => {
    if (rows.length > printMaxRows) {
      warn(`Rows truncated for print. Only included the first ${printMaxRows} rows.`)

      return rows.slice(0, printMaxRows)
    }

    return rows
  }, [rows, printMaxRows])
  const isRowLast = (rowIndex: number) => rowIndex === printRows.length - 1

  // each group column's cell beside every row
  const groupCellsByRow = useMemo(
    () => groupCols.map((cells) => cells.flatMap((cell) => rows.slice(cell.start, cell.end).map(() => cell))),
    [groupCols, rows],
  )

  // rows for screen readers and tagged PDFs, as on screen. a group column's cell is in its first row
  const cellIdPrefix = `${context.baseId}rt`
  const superHeaderRowSpan = superHeaderRendering ? 1 : 0
  const totalHeaderRowSpan = 1 + superHeaderRowSpan
  const getAriaProps = (row: Row, colIndex: number) => ({
    cellIdPrefix,
    cellRowIndex: 1 + totalHeaderRowSpan + row.index,
    cellColIndex: colIndex,
    inTreeGrid: hasNesting,
  })
  const ariaBodyRows = useMemo(() => buildAriaBodyRows(
    rows,
    groupCols.map((cells) => cells.filter((cell) => cell.start < printRows.length).map((item) => ({ item }))),
    printRows.map((item) => ({ item })),
    groupColCnt,
    colSpecs.length,
  ), [rows, groupCols, printRows, groupColCnt, colSpecs.length])

  // the screen's proportions, or equal ones when it wasn't measured
  const colFracs = useMemo(() => {
    const total = (spreadsheetColWidths || []).reduce((sum, width) => sum + width, 0)

    return colSpecs.map((_colSpec, i) => total ? spreadsheetColWidths[i] / total : 1 / colSpecs.length)
  }, [spreadsheetColWidths, colSpecs])
  const colWidths = colFracs.map((frac) => `${frac * 100}%`)

  const { resourceColumnDividerClass } = options
  const panes = useMemo((): GridPane<Row>[] => [
    {
      id: 'resources',
      width: toGridBasis(spreadsheetWidthConfig),
      columns: colFracs.map((frac, colIndex) => ({
        id: String(colIndex),
        width: { basis: 0, grow: frac },
        mergeBy: groupCellsByRow[colIndex] && ((row: Row) => groupCellsByRow[colIndex][row.index].key),
      })),
      dividerAfter: { className: joinClassNames(resourceColumnDividerClass) },
    },
    {
      id: 'time',
      columns: [{ id: 'slots', width: timeCanvasWidth }],
      printStart: timeScrollX,
    },
  ], [spreadsheetWidthConfig, colFracs, groupCellsByRow, resourceColumnDividerClass, timeCanvasWidth, timeScrollX])

  const tableDisplayInfo = {
    borderlessX,
    borderlessTop,
    borderlessBottom,
    multiMonthColumns: 0,
  }
  const headerDividerClass = generateClassName(options.slotHeaderDividerClass, {
    inTableHeader: true,
    options: { dayMinWidth: options.dayMinWidth },
  })

  // a resource's cells for some of the columns
  const renderResourceCells = (row: ResourceRow, rowIndex: number, colStartIndex: number, colEndIndex: number, widths: string[]) => (
    <ResourceSubrow
      cellIdPrefix={cellIdPrefix}
      cellRowIndex={1 + totalHeaderRowSpan + row.index}
      inTreeGrid={hasNesting}
      resource={row.entity}
      resourceFields={row.resourceFields}
      indent={row.depth + Number(hasNesting) /* in a tree, room for the expander */}
      hasChildren={row.hasChildren}
      isExpanded={row.isExpanded}
      colStartIndex={colStartIndex}
      colSpecs={colSpecs.slice(0, colEndIndex)}
      colWidths={widths}
      borderStart={false}
      borderBottom={!isRowLast(rowIndex)}
      indentWidth={props.indentWidth}
    />
  )

  return (
    <ViewContainer
      viewSpec={viewSpec}
      attrs={{
        role: getAriaTableRole(hasNesting),
        'aria-rowcount': totalHeaderRowSpan + props.rowModel.totalCnt,
        'aria-colcount': colSpecs.length + 1,
        'aria-label': props.labelStr,
        'aria-labelledby': props.labelId,
      }}
      className={joinClassNames(
        props.className,
        generateClassName(options.tableClass, tableDisplayInfo),
      )}
    >
      <AriaProxyRows
        cellIdPrefix={cellIdPrefix}
        bodyRows={ariaBodyRows}
        resourceColCnt={colSpecs.length}
        superHeaderRowSpan={superHeaderRowSpan}
        hasNesting={hasNesting}
        isAllExpanded
      />
      <Grid print bare panes={panes} direction={options.direction}>
        <Grid.Group
          kind='head'
          className={generateClassName(options.tableHeaderClass, { ...tableDisplayInfo, isSticky: false })}
        >
          <Grid.Head
            height='content'
            views={{
              resources: {
                paneLane: () => (
                  <div className={classNames.flexCol}>
                    {Boolean(superHeaderRendering) && (
                      <div
                        className={joinClassNames(
                          options.resourceHeaderRowClass,
                          classNames.flexRow,
                          classNames.grow,
                          classNames.borderlessX,
                          classNames.borderlessTop,
                        )}
                      >
                        <SuperHeaderCell
                          cellIdPrefix={cellIdPrefix}
                          cellRowIndex={1}
                          cellColIndex={0}
                          renderHooks={superHeaderRendering}
                          indent={hasNesting && !groupColCnt /* group-cols are leftmost, making expander alignment irrelevant */}
                          colSpan={colSpecs.length}
                          indentWidth={props.indentWidth}
                        />
                      </div>
                    )}
                    <div
                      className={joinClassNames(
                        options.resourceHeaderRowClass,
                        classNames.flexRow,
                        classNames.grow,
                        classNames.borderless,
                      )}
                    >
                      <HeaderCells
                        colSpecs={colSpecs}
                        colWidths={colWidths}
                        indent={hasNesting}
                        indentWidth={props.indentWidth}
                        rowIndex={superHeaderRowSpan}
                        cellIdPrefix={cellIdPrefix}
                      />
                    </div>
                  </div>
                ),
              },
              time: {
                paneLane: () => (
                  <div className={joinClassNames(classNames.flexCol, classNames.rel)}>
                    {/* for screen reader users. zero-height */}
                    <div
                      {...buildAriaCellAttrs({ cellIdPrefix, cellRowIndex: 1, cellColIndex: colSpecs.length })}
                      role='columnheader'
                      aria-rowspan={totalHeaderRowSpan}
                      className={classNames.srOnly}
                    >
                      {options.eventsHint}
                    </div>

                    {/* for sighted users */}
                    <div aria-hidden className={joinClassNames(classNames.flexCol, classNames.grow)}>
                      {cellRows.map((cells, rowIndex) => {
                        const rowLevel = cellRows.length - rowIndex - 1

                        return (
                          <TimelineHeaderRow
                            key={rowLevel}
                            className={joinClassNames(classNames.grow, classNames.contentBox)}
                            dateProfile={dateProfile}
                            tDateProfile={tDateProfile}
                            nowDate={nowDate}
                            nowMs={nowMs}
                            todayRange={todayRange}
                            rowLevel={rowLevel}
                            cells={cells}
                            slotWidth={slotWidth}
                          />
                        )
                      })}
                    </div>
                  </div>
                ),
              },
            }}
          />
          {/* the line under the header, up to the divider between the panes on both sides */}
          <Grid.Head
            id='head-divider'
            height='content'
            views={{
              resources: { paneLane: () => <div className={headerDividerClass} /> },
              time: { paneLane: () => <div className={headerDividerClass} /> },
            }}
          />
        </Grid.Group>
        <Grid.Group kind='body' className={generateClassName(options.tableBodyClass, tableDisplayInfo)}>
          <Grid.Body<Row>
            id='body'
            rows={printRows}
            rowKey='key'
            rowHeight='content'
            rowClassName={classNames.breakInsideAvoid}
            views={{
              resources: groupColCnt ? {
                // every row is a resource
                cell({ row, index, column }) {
                  const colIndex = Number(column.id)
                  const groupCell = groupCellsByRow[colIndex]?.[row.index]

                  return groupCell ? (
                    <ResourceGroupSubrow
                      {...getAriaProps(row, colIndex)}
                      rowSpan={Math.min(groupCell.end, printRows.length) - groupCell.start}
                      colSpec={colSpecs[colIndex]}
                      fieldValue={groupCell.group.value}
                      borderStart={Boolean(colIndex)}
                      borderBottom={groupCell.end < printRows.length}
                    />
                  ) : renderResourceCells(row as ResourceRow, index, colIndex, colIndex + 1, colSpecs.map(() => '100%'))
                },
              } : {
                rowLane: ({ row, index }) => isResourceRow(row) ? (
                  renderResourceCells(row, index, 0, colSpecs.length, colWidths)
                ) : (
                  <ResourceGroupHeaderCell
                    {...getAriaProps(row, 0)}
                    group={row.entity}
                    isExpanded={row.isExpanded}
                    colSpan={colSpecs.length}
                    borderBottom={!isRowLast(index)}
                    indentWidth={props.indentWidth}
                  />
                ),
              },
              time: {
                background: () => (
                  <>
                    <TimelineSlats
                      dateProfile={dateProfile}
                      tDateProfile={tDateProfile}
                      nowDate={nowDate}
                      nowMs={nowMs}
                      todayRange={todayRange}
                      slotWidth={slotWidth}
                    />
                    <TimelineBg
                      tDateProfile={tDateProfile}
                      nowMs={nowMs}
                      todayRange={todayRange}
                      bgEventSegs={bgSlicedProps.bgEventSegs}
                      businessHourSegs={props.hasResourceBusinessHours ? null : bgSlicedProps.businessHourSegs}
                      dateSelectionSegs={null}
                      eventResizeSegs={null}
                      slotWidth={slotWidth}
                    />
                  </>
                ),
                rowLane: ({ row, index }) => isResourceRow(row) ? (
                  <ResourcePrintLane
                    {...getAriaProps(row, colSpecs.length)}
                    {...splitProps[row.entity.id]}
                    resource={row.entity}
                    dateProfile={dateProfile}
                    tDateProfile={tDateProfile}
                    nowMs={nowMs}
                    todayRange={todayRange}
                    slotWidth={props.slotWidth}
                    borderBottom={!isRowLast(index)}
                    businessHours={props.hasResourceBusinessHours ? splitProps[row.entity.id].businessHours : null}
                    dateSelection={null}
                    eventDrag={null}
                    eventResize={null}
                  />
                ) : (
                  <GroupLane {...getAriaProps(row, colSpecs.length)} group={row.entity} borderBottom={!isRowLast(index)} />
                ),
              },
            }}
          />
        </Grid.Group>
      </Grid>
    </ViewContainer>
  )
})
