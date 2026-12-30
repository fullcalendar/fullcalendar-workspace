import { DayRange } from '../../datelib/date-range'
import { type Ref } from 'react'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayTableCell, DayGridRange } from '../../day-table/day-grid-range'
import { RowConfig } from '../../day-table/header-tier'
import { EventRangeProps } from '../../event-segs/event-ranges'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { ScrollerInterface } from '../../fullgrid/scroller-types'
import { RefMap } from '../../util/RefMap'

// Content shared by DayGrid's screen and print layouts, including MultiMonth's print rows.
export interface DayGridContentProps {
  dateProfile: DateProfile
  todayRange: DayRange
  cellRows: DayTableCell[][]

  // header content
  headerTiers: RowConfig<any, { text: string, isDisabled: boolean }>[]

  // body content
  fgEventSegs: (DayGridRange & EventRangeProps)[]
  bgEventSegs: (DayGridRange & EventRangeProps)[]
  businessHourSegs: (DayGridRange & EventRangeProps)[]
  eventSelection: string

  // dimensions, measured by DayGridLayout (see DayGridColumns)
  cellIsNarrow: boolean
  cellIsMicro: boolean
}

export interface DayGridScreenProps extends DayGridContentProps {
  // interaction content
  dateSelectionSegs: (DayGridRange & EventRangeProps)[]
  eventDrag: SlicedEventInteraction<DayGridRange> | null
  eventResize: SlicedEventInteraction<DayGridRange> | null

  // dimensions, measured by DayGridLayout
  totalWidth: number | undefined
  clientWidth: number | undefined
  canvasWidth: number | undefined
  appliedColWidth: number | undefined

  // refs
  clientWidthRef: Ref<number>
  scrollerRef: Ref<ScrollerInterface> // gets the body scroller, the only one that scrolls vertically
  xScrollerRef: Ref<ScrollerInterface> // horizontal syncer for the header, body and footer
  rowHeightRefMap: RefMap<string, number>
}
