import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  DateProfile,
  Dictionary,
  EventRangeProps,
  getEventRangeMeta,
  PrintEventBand,
  PrintMoreLinkBand,
  RefMap,
  MeasuredHeightHarness,
  DayRange,
  ZonedMs,
  useDateEnv,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { type TimelineDateProfile } from '../timeline-date-profile'
import { type TimelineRange } from '../TimelineLaneSlicer'
import { useTimelinePrintBands } from '../useTimelinePrintBands'
import { memo } from 'react'
import { type TimelineSourceSeg } from '../seg-placement-adapter'
import { TimelineEvent } from './TimelineEvent'
import { TimelineLaneMoreLink } from './TimelineLaneMoreLink'

interface TimelinePrintBandProps {
  tDateProfile: TimelineDateProfile
  nowMs: ZonedMs
  todayRange: DayRange
  eventSelection: string
  renderProps?: Dictionary
  timeCanvasClipStart?: number
}

export interface TimelinePrintFgProps extends TimelinePrintBandProps {
  dateProfile: DateProfile
  dateSpanProps?: Dictionary
  fgEventSegs: (TimelineRange & EventRangeProps)[]
  slotWidth: number | undefined
}

export const TimelinePrintFg = memo(function TimelinePrintFg(props: TimelinePrintFgProps) {
  const { fgEventSegs, slotWidth, dateProfile, dateSpanProps, ...bandProps } = props
  const { layout: { eventBands, moreLinkBand }, printHeights } = useTimelinePrintBands(
    fgEventSegs,
    bandProps.tDateProfile,
    slotWidth,
  )

  return (
    <div className={classNames.noShrink}>
      {eventBands.map((band) => (
        <TimelinePrintEventBand
          key={band.levelIndex}
          band={band}
          heightRefMap={printHeights.segHeightRefMap}
          {...bandProps}
        />
      ))}
      {moreLinkBand && (
        <TimelinePrintMoreLinkBand
          band={moreLinkBand}
          heightRefMap={printHeights.moreLinkHeightRefMap}
          {...bandProps}
          dateProfile={dateProfile}
          dateSpanProps={dateSpanProps}
        />
      )}
    </div>
  )
})

interface TimelinePrintEventBandProps extends TimelinePrintBandProps {
  band: PrintEventBand<TimelineSourceSeg>
  heightRefMap: RefMap<string, number>
}

/** Renders one independently page-breakable Timeline print event band. */
function TimelinePrintEventBand(props: TimelinePrintEventBandProps) {
  const dateEnv = useDateEnv()
  const { band } = props

  return (
    <div
      className={joinClassNames(classNames.rel, classNames.crop, classNames.breakInsideAvoid)}
      style={{ height: band.thickness }}
    >
      {band.slices.map((slice) => {
        const { sourceSeg } = slice
        const { eventRange } = sourceSeg
        const isSelected = eventRange.instance.instanceId === props.eventSelection

        return (
          <MeasuredHeightHarness
            key={sourceSeg.key}
            className={joinClassNames(
              classNames.abs,
              isSelected ? classNames.z1000 : classNames.z1,
            )}
            style={{
              top: 0,
              insetInlineStart: slice.start - (props.timeCanvasClipStart ?? 0),
              width: slice.end - slice.start,
            }}
            heightRef={props.heightRefMap.createRef(sourceSeg.key)}
          >
            <TimelineEvent
              isTimeScale={props.tDateProfile.isTimeScale}
              eventRange={eventRange}
              isStart={slice.isStart}
              isEnd={slice.isEnd}
              isDragging={false}
              isResizing={false}
              isMirror={false}
              isSelected={isSelected}
              renderProps={props.renderProps}
              {...getEventRangeMeta(eventRange, props.todayRange, dateEnv.zone, props.nowMs)}
            />
          </MeasuredHeightHarness>
        )
      })}
    </div>
  )
}

interface TimelinePrintMoreLinkBandProps extends TimelinePrintBandProps {
  dateProfile: DateProfile
  dateSpanProps?: Dictionary
  band: PrintMoreLinkBand<TimelineSourceSeg>
  heightRefMap: RefMap<string, number>
}

/** Renders Timeline's final independently page-breakable print more-link band. */
function TimelinePrintMoreLinkBand(props: TimelinePrintMoreLinkBandProps) {
  const { band } = props

  return (
    <div
      className={joinClassNames(classNames.rel, classNames.crop, classNames.breakInsideAvoid)}
      style={{ height: band.thickness }}
    >
      {band.moreLinkGroups.map((group) => (
        <MeasuredHeightHarness
          key={group.key}
          className={classNames.abs}
          style={{
            top: 0,
            insetInlineStart: group.start - (props.timeCanvasClipStart ?? 0),
            width: group.end - group.start,
          }}
          heightRef={props.heightRefMap.createRef(group.key)}
        >
          <TimelineLaneMoreLink
            hiddenSegs={group.hiddenSlices.map((slice) => slice.sourceSeg)}
            dateProfile={props.dateProfile}
            nowMs={props.nowMs}
            todayRange={props.todayRange}
            isTimeScale={props.tDateProfile.isTimeScale}
            eventDrag={null}
            eventResize={null}
            eventSelection={props.eventSelection}
            dateSpanProps={props.dateSpanProps}
            renderProps={props.renderProps}
          />
        </MeasuredHeightHarness>
      ))}
    </div>
  )
}
