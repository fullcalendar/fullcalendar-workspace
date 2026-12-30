import { joinClassNames } from '../../util/html'
import { PlainMs } from '../../datelib/marker'
import { NowIndicatorDot } from '../../now-indicator/NowIndicatorDot'
import { NowIndicator } from '../../now-indicator/NowIndicator'
import classNames from '../../styles.module.css'
import { TimeSlatAxis, indicatorShare } from '../time-slat-meta'

interface TimeGridNowIndicatorProps {
  nowDate: PlainMs
  dayDate: PlainMs
  axis: TimeSlatAxis
  totalHeight: number | undefined
  header?: boolean
  showDot?: boolean
}

export function TimeGridNowIndicator(props: TimeGridNowIndicatorProps) {
  const top = props.totalHeight != null
    ? props.totalHeight * indicatorShare(props.axis, props.nowDate - props.dayDate)
    : undefined

  return (
    <NowIndicator
      header={props.header}
      date={props.nowDate}
      style={{ top }}
      lineClassName={joinClassNames(classNames.fillX, classNames.noMarginX, classNames.borderlessX)}
    >
      {!props.header && props.showDot && (
        <NowIndicatorDot
          className={joinClassNames(classNames.abs, classNames.start0)}
          style={{ top }}
        />
      )}
    </NowIndicator>
  )
}
