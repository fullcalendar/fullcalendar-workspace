import { type GridGeometry, type GridVirtualizers, type RowAnchor, type WindowScrollTracker, useGridScroll } from '@fullcalendar/preact/fullgrid/two-axis'
import { resourceKey } from '../../resource/resource-hierarchy'
import { Duration } from '@fullcalendar/preact/public-api'
import {
  getIsHeightAuto,
  type ScrollerSyncerInterface,
  type DateProfile,
  type InitialScroll,
  type ViewContext,
  useIsomorphicLayoutEffect,
} from '@fullcalendar/preact/protected-api'
import { type RefObject } from 'react'
import { type RowModel } from '../rows'
import { type TimelineDateProfile } from '../../timeline/timeline-date-profile'
import { computeTimelineScrollX } from '../../timeline/timeline-positioning'
import { ESTIMATED_SLOT_WIDTH } from '../../timeline/slot-estimate'

export interface ResourceTimelineGeometry extends GridGeometry {
  props: TimeScrollGeometry
  rowModel: RowModel
  headerHeight: number | undefined
}

// what the time scroll's position depends on, from a render's props
export interface TimeScrollGeometry {
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  slotWidth: number | undefined
  maxHScroll: number | undefined
}

export interface ResourceTimelineSyncers {
  main: ScrollerSyncerInterface | null // horizontal: header, body, footer
  body: ScrollerSyncerInterface | null // vertical: spreadsheet body, time body
  spreadsheet: ScrollerSyncerInterface | null // horizontal: header, body, footer
}

export interface ResourceTimelineScrollInput {
  geometryRef: RefObject<ResourceTimelineGeometry> // written during render, read by the handlers
  syncers: ResourceTimelineSyncers // created by the layout's mount effect, which runs before this hook's
  virtualizers: GridVirtualizers
  windowTracker: WindowScrollTracker
  rerender: () => void // re-renders the layout now
  timeScroll: InitialScroll<Duration> // the view's. it applies the target; this records scrolls
  entityScroll: RowAnchor // the view's, which survives print. updated in place
  context: ViewContext
}

// The calendar keeps the requested time and translates resource requests into stable row keys.
export function useResourceTimelineScroll(input: ResourceTimelineScrollInput) {
  const { syncers, timeScroll, context, entityScroll, geometryRef, virtualizers, windowTracker, rerender } = input
  const { options, emitter } = context
  const scroll = useGridScroll({
    geometryRef,
    syncers,
    virtualizers,
    windowTracker,
    rerender,
    anchor: entityScroll,
    virtual: options.virtualization,
    bounded: !getIsHeightAuto(options),
    onHorizontalScroll(x) {
      const applied = timeScroll.getAppliedPosition()
      if (!applied || Math.abs(x - applied.x) >= 1) {
        timeScroll.setPosition({ x })
      }
    },
  })

  useIsomorphicLayoutEffect(() => {
    const scrollToResource = (id: string) => scroll.scrollToRow(resourceKey(id))
    emitter.on('_resourceScrollRequest', scrollToResource)
    return () => {
      emitter.off('_resourceScrollRequest', scrollToResource)
    }
  }, [emitter, scroll])

  const geometry = geometryRef.current.props
  const target = (options.scrollTimeReset && timeScroll.isResetPending(geometry.dateProfile))
    ? { logical: options.scrollTime }
    : timeScroll.getTarget()
  const forcedTimeScroll = computeTimelineScrollX(
    target,
    context.dateEnv,
    geometry.dateProfile,
    geometry.tDateProfile,
    geometry.slotWidth ?? ESTIMATED_SLOT_WIDTH,
    geometry.maxHScroll,
  )
  return { scroll, forcedTimeScroll }
}
