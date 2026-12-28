import { afterSize } from '../../layout/resize-observer'
import { DayRange } from '../../datelib/date-range'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayTableCell, DayGridRange } from '../../day-table/day-grid-range'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { RefMap } from '../../util/RefMap'
import { ScrollerInterface } from '../../scrollgrid/scroller-types'
import { ViewContainer } from '../../views/ViewContainer'
import { EventRangeProps } from '../../event-segs/event-ranges'
import { joinClassNames } from '../../util/html'
import { generateClassName } from '../../render-hook/render-hook-types'
import { useViewContext } from '../../context/useViewContext'
import { useViewOptions } from '../../context/useGranularContexts'
import { assertDayMinWidth } from '../../scrollgrid/layout-options'
import { useDayScroller } from '../../scrollgrid/useDayScroller'
import { useInitialScroll } from '../../scrollgrid/useInitialScroll'
import { memo, useRef, useState } from 'react'
import { DayGridLayoutGrid } from './DayGridLayoutGrid'
import { computeTopFromDate } from '../../day-table/grid-positions'
import { RowConfig } from '../../day-table/header-tier'
import classNames from '../../styles.module.css'
import { computeViewBorderless } from '../../views/view-borderless'

export interface DayGridLayoutProps {
  labelId: string | undefined
  labelStr: string | undefined

  dateProfile: DateProfile
  todayRange: DayRange
  cellRows: DayTableCell[][]
  forPrint: boolean
  className: string

  // header content
  headerTiers: RowConfig<any, { text: string, isDisabled: boolean }>[]

  // body content
  fgEventSegs: (DayGridRange & EventRangeProps)[]
  bgEventSegs: (DayGridRange & EventRangeProps)[]
  businessHourSegs: (DayGridRange & EventRangeProps)[]
  dateSelectionSegs: (DayGridRange & EventRangeProps)[]
  eventDrag: SlicedEventInteraction<DayGridRange> | null
  eventResize: SlicedEventInteraction<DayGridRange> | null
  eventSelection: string
}

/*
The shell of the DayGrid layout. Owns the initial scroll
*/
export const DayGridLayout = memo(function DayGridLayout(props: DayGridLayoutProps) {
  const context = useViewContext()
  const { options } = context
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)

  return (
    <ViewContainer
      viewSpec={context.viewSpec}
      attrs={{
        role: 'table',
        'aria-rowcount': props.headerTiers.length + props.cellRows.length,
        'aria-colcount': props.cellRows[0].length,
        'aria-labelledby': props.labelId,
        'aria-label': props.labelStr,
      }}
      className={joinClassNames(
        props.className,
        !props.forPrint && classNames.flexCol,
        generateClassName(options.tableClass, {
          borderlessX,
          borderlessTop,
          borderlessBottom,
          multiMonthColumns: 0,
        }),
      )}
    >
      <DayGridLayoutBody {...props} />
    </ViewContainer>
  )
})

/*
Inside the ViewContainer, so measurements re-render only this, as when the layouts held them
*/
function DayGridLayoutBody(props: DayGridLayoutProps) {
  const { pluginHooks } = useViewContext()
  const options = useViewOptions()
  const { forPrint } = props

  assertDayMinWidth(options, pluginHooks)

  const scrollerRef = useRef<ScrollerInterface | null>(null) // the body scroller
  const [dayScrollerRef, handleDayScroller] = useDayScroller(props.dateProfile, options.scrollTimeReset)
  const rowHeightRefMapRef = useRef<RefMap<string, number>>(null)
  const scroll = useInitialScroll({
    scrollerRef,
    resetXScrollerRef: dayScrollerRef,
    isEnabled: !props.forPrint,
    createInitial: () => props.dateProfile.currentDate,
    resetKey: props.dateProfile,
    isResetOnChange: options.scrollTimeReset,
    project(scrollDate) {
      let scrollTop = computeTopFromDate(scrollDate, props.cellRows, rowHeightRefMapRef.current.current)

      if (scrollTop != null) {
        if (scrollTop) {
          scrollTop++ // clear top border
        }
        return { y: scrollTop }
      }
    },
    isUserScroll: (isDevice) => isDevice,
    readPosition: (scroller) => ({ y: scroller.y }), // the days have their own scroller
  })
  // the grid hands out its scroller once it's measured, after this component's commit
  const [handleBodyScroller] = useState(() => (scroller: ScrollerInterface | null) => {
    scrollerRef.current = scroller
    scroll.handleScroller()
  })
  rowHeightRefMapRef.current ??= new RefMap<string, number>(() => {
    // after the commit that uses the heights, when the scroller has its new range, but before the paint
    afterSize(() => queueMicrotask(scroll.handleGeometry))
  })
  const rowHeightRefMap = rowHeightRefMapRef.current

  return (
    <DayGridLayoutGrid
      dateProfile={props.dateProfile}
      todayRange={props.todayRange}
      cellRows={props.cellRows}
      forPrint={forPrint}

      // header content
      hasHeader={Boolean(options.dayHeaders)}
      headerTiers={props.headerTiers}

      // body content
      fgEventSegs={props.fgEventSegs}
      bgEventSegs={props.bgEventSegs}
      businessHourSegs={props.businessHourSegs}
      dateSelectionSegs={forPrint ? NO_SEGS : props.dateSelectionSegs}
      eventDrag={forPrint ? null : props.eventDrag}
      eventResize={forPrint ? null : props.eventResize}
      eventSelection={props.eventSelection}
      dayMaxEvents={forPrint ? undefined : options.dayMaxEvents}
      dayMaxEventRows={options.dayMaxEventRows}
      multiMonthColumns={0}

      // refs
      scrollerRef={handleBodyScroller}
      dayScrollerRef={handleDayScroller}
      onScrollRange={scroll.handleRange}
      rowHeightRefMap={rowHeightRefMap}
    />
  )
}

const NO_SEGS = []
