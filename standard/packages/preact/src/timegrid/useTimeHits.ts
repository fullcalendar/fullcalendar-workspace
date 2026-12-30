import { useMemo, type RefObject } from 'react'
import { useDateEnv, useViewOptions } from '../context/useGranularContexts'
import { DateProfile } from '../date-profile/DateProfileGenerator'
import { Duration, addDurations, multiplyDuration, wholeDivideDurations } from '../datelib/duration'
import { DayTableCell } from '../day-table/day-grid-range'
import { computeColFromAxis, computeScale, getGridCellEl } from '../day-table/grid-positions'
import { type GridHandle } from '../fullgrid'
import { Hit } from '../interactions/hit'
import { useHitTarget } from '../interactions/useHitTarget'

/*
Hits for the times of the days, in the FullGrid section with a row for each slot
*/
export function useTimeHits(
  canvasRef: RefObject<HTMLElement | null>, // spans the days and the slots
  gridRef: RefObject<GridHandle | null>, // the days are the columns of its `days` pane
  dateProfile: DateProfile,
  cells: DayTableCell[],
): void {
  const dateEnv = useDateEnv()
  const options = useViewOptions()
  const { snapDuration, snapsPerSlot } = useMemo(
    () => processSlotOptions(options.slotDuration, options.snapDuration),
    [options.slotDuration, options.snapDuration],
  )

  useHitTarget(canvasRef, {
    queryHit(isRtl, positionLeft, positionTop, elWidth, elHeight): Hit | null {
      const slats = gridRef.current?.axis({ section: 'time' })
      const columns = gridRef.current?.axis({ pane: 'days' })

      if (!slats || !columns) {
        return null
      }

      const scale = computeScale(canvasRef.current, elWidth, elHeight)
      const offsetTop = positionTop / scale.y
      const slatIndex = slats.index(offsetTop)
      const { col, left, right } = computeColFromAxis(positionLeft / scale.x, elWidth / scale.x, columns, isRtl)
      const cell = cells[col]

      if (slatIndex === slats.count || !cell || cell.isInert) { // in the space below the slots, or beside the days
        return null
      }

      const slatHeight = slats.edge(1)
      const slatTop = slatIndex * slatHeight
      const partial = (offsetTop - slatTop) / slatHeight // floating point number between 0 and 1
      const localSnapIndex = Math.floor(partial * snapsPerSlot) // the snap # relative to start of slat
      const snapIndex = slatIndex * snapsPerSlot + localSnapIndex

      const snapHeight = slatHeight / snapsPerSlot
      const snapTop = slatTop + localSnapIndex * snapHeight

      const time = addDurations(
        dateProfile.slotMinTime,
        multiplyDuration(snapDuration, snapIndex),
      )
      const start = dateEnv.add(cell.date, time)
      const end = dateEnv.add(start, snapDuration)

      return {
        dateProfile,
        dateSpan: {
          kind: 'plain',
          range: { start, end },
          allDay: false,
          ...cell.dateSpanProps,
        },
        getDayEl: () => getGridCellEl(canvasRef.current, col),
        // the snap cell, not the whole slot, so a drag that starts from the event's center starts in
        // the snap cell under the pointer (see HitDragging's processFirstCoord)
        rect: {
          left: left * scale.x,
          right: right * scale.x,
          top: snapTop * scale.y,
          bottom: (snapTop + snapHeight) * scale.y,
        },
      }
    },
  })
}

function processSlotOptions(slotDuration: Duration, snapDurationOverride: Duration | null) {
  let snapDuration = snapDurationOverride || slotDuration
  let snapsPerSlot = wholeDivideDurations(slotDuration, snapDuration)

  if (snapsPerSlot === null) {
    snapDuration = slotDuration
    snapsPerSlot = 1
    // TODO: say warning?
  }

  return { snapDuration, snapsPerSlot }
}
