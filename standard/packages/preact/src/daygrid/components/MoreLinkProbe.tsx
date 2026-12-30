import { memo } from 'react'
import { useReportedSize } from '../../layout/useReportedSize'
import { MoreLinkTrigger } from '../../more-link/MoreLinkContainer'
import classNames from '../../styles.module.css'

export interface MoreLinkProbeProps {
  isNarrow: boolean
  isMicro: boolean
  onHeight: (height: number) => void // stable
}

/*
A hidden more-link, for the height that a day has to keep free for one.
Its width is intrinsic: the height must not depend on text wrapping
*/
export const MoreLinkProbe = memo(function MoreLinkProbe({ isNarrow, isMicro, onHeight }: MoreLinkProbeProps) {
  const elRef = useReportedSize({
    watchHeight: true,
    onSize(_width, height) {
      onHeight(height)
    },
  })

  return (
    <MoreLinkTrigger
      num={1}
      display='row'
      isNarrow={isNarrow}
      isMicro={isMicro}
      elRef={elRef}
      className={classNames.offscreen}
      attrs={PROBE_ATTRS}
    />
  )
})

const PROBE_ATTRS = {
  'aria-hidden': true, // redundant with .offscreen's visibility, but marks it as a probe
}
