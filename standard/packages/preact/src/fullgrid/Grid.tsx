import { type RefObject, type Ref, useRef, useState } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { useForwardedElRef } from '../hooks/useForwardedElRef'
import { setRef } from '../util/vdom'
import type { Scroller } from './Scroller'
import { ScrollerSyncer } from './ScrollerSyncer'
import { FooterScrollbar } from './FooterScrollbar'
import type { ScrollerInterface } from './scroller-types'
import { VerticalGrid, type VerticalGridProps } from './VerticalGrid'

export interface GridProps extends VerticalGridProps {
  canvasWidth: number | undefined
  stickyFooter?: boolean
  horizontalRef?: Ref<ScrollerInterface>
  horizontalPeers?: RefObject<Scroller>[]
  railHeightRef?: Ref<number>
  hideScrollbars?: boolean
}

// Two-axis sections share one horizontal position, including the optional sticky rail.
export function Grid({ canvasWidth, stickyFooter, horizontalRef, horizontalPeers, railHeightRef, hideScrollbars, ...sections }: GridProps) {
  const showRail = stickyFooter && !sections.bounded
  const header = useRef<Scroller>(null)
  const [body, setBody] = useForwardedElRef(sections.bodyRef)
  const footer = useRef<Scroller>(null)
  const [syncer] = useState(() => new ScrollerSyncer(true))

  useIsomorphicLayoutEffect(() => {
    syncer.handleChildren([body.current, header.current, ...(horizontalPeers || []).map(ref => ref.current), footer.current])
  })
  useIsomorphicLayoutEffect(() => {
    setRef(horizontalRef, syncer)
    return () => {
      setRef(horizontalRef, null)
    }
  }, [horizontalRef])
  useIsomorphicLayoutEffect(() => () => syncer.destroy(), [])

  return (
    <>
      <VerticalGrid {...sections} horizontal headerRef={header} bodyRef={setBody} hideScrollbars={showRail || hideScrollbars} />
      {showRail && <FooterScrollbar isSticky canvasWidth={canvasWidth} scrollerRef={footer} scrollbarWidthRef={railHeightRef} />}
    </>
  )
}
