import { joinClassNames } from '../../util/html'
import { PlainMs } from '../../datelib/marker'
import { NowIndicatorHeaderContainer } from '../../now-indicator/NowIndicatorHeaderContainer'
import { TimeSlatAxis, indicatorShare } from '../time-slat-meta'
import classNames from '../../styles.module.css'

export interface TimeGridNowIndicatorArrowProps {
  nowDate: PlainMs
  dayDate: PlainMs // the column day that nowDate is drawn within
  axis: TimeSlatAxis
  totalHeight: number | undefined
}

/*
TODO: DRY with other NowIndicator components
*/
export function TimeGridNowIndicatorArrow(props: TimeGridNowIndicatorArrowProps) {
  return (
    <div
      // crop any overflow that the arrow/line might cause
      // TODO: just do this on the entire canvas within the scroller
      className={joinClassNames(
        classNames.fill,
        classNames.crop,
        classNames.pointerEventsNone,
        classNames.z2,
      )}
    >
      <NowIndicatorHeaderContainer
        className={classNames.abs}
        style={{
          top: props.totalHeight != null
            ? props.totalHeight * indicatorShare(props.axis, props.nowDate - props.dayDate)
            : undefined,
        }}
        date={props.nowDate}
      />
    </div>
  )
}
