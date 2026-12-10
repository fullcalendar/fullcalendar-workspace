import { joinClassNames } from '../../util/html'
import { Scroller } from '../../scrollgrid/Scroller'
import { ScrollerInterface } from '../../scrollgrid/scroller-types'
import { getFooterScrollbarSticky, getTableHeaderSticky, getIsHeightAuto } from '../../scrollgrid/layout-options'
import { FooterScrollbar } from '../../scrollgrid/FooterScrollbar'
import { generateClassName } from '../../render-hook/render-hook-types'
import { useViewOptions } from '../../context/useGranularContexts'
import { useScrollerSyncer } from '../../scrollgrid/useScrollerSyncer'
import { memo, useRef, useState, type Ref } from 'react'
import { setRef } from '../../util/vdom'
import { DayGridRows } from './DayGridRows'
import { DayGridHeader } from './DayGridHeader'
import classNames from '../../styles.module.css'
import { DayGridScreenLayoutProps } from './daygrid-layout-props'
import { computeViewBorderless } from '../../views/view-borderless'

export interface DayGridLayoutPannableProps extends DayGridScreenLayoutProps {
  // dimensions, measured by DayGridLayout (see DayGridColumns)
  canvasWidth: number | undefined
  appliedColWidth: number | undefined

  xScrollerRef: Ref<ScrollerInterface> // gets the syncer of the header, body and footer scrollers
}

export const DayGridLayoutPannable = memo(function DayGridLayoutPannable(props: DayGridLayoutPannableProps) {
  const options = useViewOptions()
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const { totalWidth, clientWidth, canvasWidth, appliedColWidth, cellIsNarrow, cellIsMicro } = props

  const headerScrollerRef = useRef<Scroller | null>(null)
  const bodyScrollerRef = useRef<Scroller | null>(null)
  const footerScrollerRef = useRef<Scroller | null>(null)
  useScrollerSyncer(
    /* isHorizontal = */ true,
    [headerScrollerRef, bodyScrollerRef, footerScrollerRef],
    props.xScrollerRef,
  )
  const scrollerRefRef = useRef(props.scrollerRef) // assigned during render, for the ref callback
  scrollerRefRef.current = props.scrollerRef
  const [handleBodyScroller] = useState(() => (scroller: Scroller | null) => {
    bodyScrollerRef.current = scroller
    setRef(scrollerRefRef.current, scroller)
  })

  const endScrollbarWidth = (totalWidth != null && clientWidth != null)
    ? totalWidth - clientWidth
    : undefined

  const verticalScrollbars = !getIsHeightAuto(options)
  const tableHeaderSticky = getTableHeaderSticky(options)
  const footerScrollbarSticky = getFooterScrollbarSticky(options)

  return (
    <>
      {options.dayHeaders && (
        <div className={joinClassNames(
          generateClassName(options.tableHeaderClass, {
            isSticky: tableHeaderSticky,
            borderlessX,
            borderlessTop,
            borderlessBottom,
            multiMonthColumns: 0,
          }),
          classNames.flexCol,
          tableHeaderSticky && classNames.tableHeaderSticky,
        )}>
          <Scroller
            horizontal
            hideScrollbars
            className={classNames.flexRow}
            ref={headerScrollerRef}
          >
            <DayGridHeader
              headerTiers={props.headerTiers}
              colWidth={appliedColWidth}
              viewportWidth={clientWidth}
              width={canvasWidth}
              cellIsNarrow={cellIsNarrow}
              cellIsMicro={cellIsMicro}
            />
            {Boolean(endScrollbarWidth) && (
              <div
                className={joinClassNames(
                  generateClassName(options.fillerClass, { inTableHeader: true }),
                  classNames.borderlessY,
                  classNames.borderlessEnd,
                )}
                style={{ minWidth: endScrollbarWidth }}
              />
            )}
          </Scroller>
          <div
            className={generateClassName(options.dayHeaderDividerClass, {
              isSticky: tableHeaderSticky,
              multiMonthColumns: 0,
              options: { allDaySlot: Boolean(options.allDaySlot) },
            })}
          />
        </div>
      )}
      <Scroller
        vertical={verticalScrollbars}
        horizontal
        hideScrollbars={footerScrollbarSticky}
        className={joinClassNames(
          generateClassName(options.tableBodyClass, {
            borderlessX,
            borderlessTop,
            borderlessBottom,
            multiMonthColumns: 0,
          }),
          // HACK for Safari. Can't do break-inside:avoid with flexbox items, likely b/c it's not standard:
          // https://stackoverflow.com/a/60256345
          classNames.flexCol,
          verticalScrollbars && classNames.liquid,
        )}
        ref={handleBodyScroller}
        clientWidthRef={props.clientWidthRef}
      >
        <DayGridRows
          dateProfile={props.dateProfile}
          todayRange={props.todayRange}
          cellRows={props.cellRows}
          forPrint={false}
          isHitComboAllowed={props.isHitComboAllowed}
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
          colWidth={appliedColWidth}
          width={canvasWidth}
          visibleWidth={totalWidth}
          cellIsNarrow={cellIsNarrow}
          cellIsMicro={cellIsMicro}

          // refs
          rowHeightRefMap={props.rowHeightRefMap}
        />
      </Scroller>

      {Boolean(footerScrollbarSticky) && (
        <FooterScrollbar
          isSticky
          canvasWidth={canvasWidth}
          scrollerRef={footerScrollerRef}
        />
      )}

    </>
  )
})
