import { DateRange } from '@full-ui/headless-calendar'
import { type Ref } from 'react'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayTableCell, DayGridRange } from '../../day-table/day-grid-range'
import { RowConfig } from '../../day-table/header-tier'
import { EventRangeProps } from '../../event-segs/event-ranges'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { Hit } from '../../interactions/hit'
import { ScrollerInterface } from '../../scrollgrid/scroller-types'
import { RefMap } from '../../util/RefMap'

/*
What every DayGrid layout version renders: Normal, Pannable (dayMinWidth), and Print, which MultiMonth's
SingleMonth renders too
*/
export interface DayGridContentProps {
  dateProfile: DateProfile
  todayRange: DateRange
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

// what the screen versions, Normal and Pannable, render besides: interactions, and their scrollers
export interface DayGridScreenLayoutProps extends DayGridContentProps {
  isHitComboAllowed?: (hit0: Hit, hit1: Hit) => boolean

  // interaction content
  dateSelectionSegs: (DayGridRange & EventRangeProps)[]
  eventDrag: SlicedEventInteraction<DayGridRange> | null
  eventResize: SlicedEventInteraction<DayGridRange> | null

  // dimensions, measured by DayGridLayout
  totalWidth: number | undefined
  clientWidth: number | undefined

  // refs
  clientWidthRef: Ref<number>
  scrollerRef: Ref<ScrollerInterface> // gets the body scroller, the only one that scrolls vertically
  rowHeightRefMap: RefMap<string, number>
}
