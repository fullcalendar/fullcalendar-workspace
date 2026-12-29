import { joinClassNames } from '../../util/html'
import { PlainMs } from '../../datelib/marker'
import { NowIndicatorDot } from '../../now-indicator/NowIndicatorDot'
import { NowIndicatorLineContainer } from '../../now-indicator/NowIndicatorLineContainer'
import classNames from '../../styles.module.css'
import { TimeSlatAxis, indicatorShare } from '../time-slat-meta'

export interface TimeGridNowIndicatorLineProps {
  nowDate: PlainMs
  dayDate: PlainMs
  axis: TimeSlatAxis
  totalHeight: number | undefined
  showDot?: boolean
}

/*
Renders both the line AND the dot
TODO: DRY with other NowIndicator components
*/
export function TimeGridNowIndicatorLine(props: TimeGridNowIndicatorLineProps) {
  const top = props.totalHeight != null
    ? props.totalHeight * indicatorShare(props.axis, props.nowDate - props.dayDate)
    : undefined

  return (
    <div
      className={joinClassNames(
        classNames.fill,
        classNames.pointerEventsNone,
        classNames.z2,
      )}
    >
      <NowIndicatorLineContainer
        className={joinClassNames(
          classNames.fillX,
          classNames.noMarginX,
          classNames.borderlessX,
        )}
        style={{ top }}
        date={props.nowDate}
      />
      {(props.showDot ?? true) && (
        <NowIndicatorDot
          className={joinClassNames(classNames.abs, classNames.start0)}
          style={{ top }}
        />
      )}
    </div>
  )
}
