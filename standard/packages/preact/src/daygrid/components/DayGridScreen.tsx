import { VerticalGrid } from '../../fullgrid/VerticalGrid'
import { Scroller } from '../../fullgrid/Scroller'
import { ScrollerInterface } from '../../fullgrid/scroller-types'
import { getHorizontalGrid, getFooterScrollbarSticky, getTableHeaderSticky, getIsHeightAuto } from '../../scrollgrid/layout-options'
import { generateClassName } from '../../render-hook/render-hook-types'
import { useViewContext } from '../../context/useViewContext'
import { memo, type Ref } from 'react'
import { DayGridRows } from './DayGridRows'
import { DayGridHeader } from './DayGridHeader'
import classNames from '../../styles.module.css'
import { DayGridScreenLayoutProps } from './daygrid-layout-props'
import { computeViewBorderless } from '../../views/view-borderless'

export interface DayGridScreenProps extends DayGridScreenLayoutProps {
  // dimensions, measured by DayGridLayout (see DayGridColumns)
  canvasWidth: number | undefined
  appliedColWidth: number | undefined

  xScrollerRef: Ref<ScrollerInterface> // gets the syncer of the header, body and footer scrollers
}

export const DayGridScreen = memo(function DayGridScreen(props: DayGridScreenProps) {
  const { options, pluginHooks } = useViewContext()
  const borders = { ...computeViewBorderless(options), multiMonthColumns: 0 }
  const { totalWidth, clientWidth, canvasWidth, appliedColWidth, cellIsNarrow, cellIsMicro } = props
  const pannable = Boolean(options.dayMinWidth)
  const Sections = pannable ? getHorizontalGrid(pluginHooks) : VerticalGrid
  const sticky = getTableHeaderSticky(options)
  const measuredGutter = totalWidth != null && clientWidth != null ? totalWidth - clientWidth : undefined
  const gutter = !pannable && measuredGutter < 3 ? 0 : measuredGutter
  const showHeader = Boolean(options.dayHeaders)

  return (
    <Sections
      bounded={!getIsHeightAuto(options)}
      bodyRef={props.scrollerRef as Ref<Scroller>}
      clientWidthRef={props.clientWidthRef}
      canvasWidth={canvasWidth}
      horizontalRef={props.xScrollerRef}
      stickyFooter={getFooterScrollbarSticky(options)}
      stickyHeader={sticky}
      headerClass={showHeader && generateClassName(options.tableHeaderClass, { isSticky: sticky, ...borders })}
      header={showHeader ? (
        <DayGridHeader
          headerTiers={props.headerTiers}
          colWidth={pannable ? appliedColWidth : undefined}
          viewportWidth={pannable ? clientWidth : undefined}
          width={pannable ? canvasWidth : undefined}
          cellIsNarrow={cellIsNarrow}
          cellIsMicro={cellIsMicro}
        />
      ) : undefined}
      endGutter={gutter}
      fillerClass={showHeader && gutter > 0 && generateClassName(options.fillerClass, { inTableHeader: true })}
      dividerClass={showHeader && generateClassName(options.dayHeaderDividerClass, {
        isSticky: sticky,
        multiMonthColumns: 0,
        options: { allDaySlot: Boolean(options.allDaySlot) },
      })}
      bodyClass={generateClassName(options.tableBodyClass, borders)}
    >
      <DayGridRows
        dateProfile={props.dateProfile}
        todayRange={props.todayRange}
        cellRows={props.cellRows}
        forPrint={false}
        className={classNames.grow}
        dayMaxEvents={options.dayMaxEvents}
        dayMaxEventRows={options.dayMaxEventRows}

        // content
        fgEventSegs={props.fgEventSegs}
        bgEventSegs={props.bgEventSegs}
        businessHourSegs={props.businessHourSegs}
        dateSelectionSegs={props.dateSelectionSegs}
        eventDrag={props.eventDrag}
        eventResize={props.eventResize}
        eventSelection={props.eventSelection}

        // dimensions
        colWidth={pannable ? appliedColWidth : undefined}
        width={pannable ? canvasWidth : undefined}
        visibleWidth={totalWidth}
        cellIsNarrow={cellIsNarrow}
        cellIsMicro={cellIsMicro}

        // refs
        rowHeightRefMap={props.rowHeightRefMap}
      />
    </Sections>
  )
})
