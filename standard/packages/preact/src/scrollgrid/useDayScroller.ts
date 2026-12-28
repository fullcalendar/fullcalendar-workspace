import { useRef, useState, type RefObject } from 'react'
import { useLatest } from '../hooks/useLatest'
import { type DateProfile } from '../date-profile/DateProfileGenerator'
import { type ScrollerInterface } from './scroller-types'

/*
The scroller of a grid's days, and the callback that gets it. Print replaces the grid. The next one
continues at the same day, unless its dates changed and that resets the scroll
*/
export function useDayScroller(dateProfile: DateProfile, scrollTimeReset: boolean): [
  dayScrollerRef: RefObject<ScrollerInterface | null>,
  handleDayScroller: (scroller: ScrollerInterface | null) => void,
] {
  const dayScrollerRef = useRef<ScrollerInterface | null>(null)
  const latestRef = useLatest({ dateProfile, scrollTimeReset })
  const [handleDayScroller] = useState(() => {
    let saved: { x: number, dateProfile: DateProfile } | undefined

    return (scroller: ScrollerInterface | null) => {
      const { dateProfile, scrollTimeReset } = latestRef.current

      if (!scroller) {
        saved = dayScrollerRef.current && { x: dayScrollerRef.current.x, dateProfile }
      } else if (saved && (saved.dateProfile === dateProfile || !scrollTimeReset)) {
        scroller.scrollTo({ x: saved.x })
      }
      dayScrollerRef.current = scroller
    }
  })

  return [dayScrollerRef, handleDayScroller]
}
