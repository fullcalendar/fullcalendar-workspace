import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  useDateEnv, useViewOptions, memoize, type ViewContext,
  getEventRangeMeta, DateEnv, DateProfile, Dictionary, sortEventSegs,
  RefMap,
  EventRangeProps,
  SlicedEventInteraction,
  MeasuredHeightHarness,
  type Slice,
  getSliceKey,
  DayRange,
  ZonedMs,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo } from 'react'
import { createLaneSamples } from '@fullcalendar/preact/fullgrid/two-axis'
import { TimelineDateProfile } from '../timeline-date-profile'
import { TimelineRange } from '../TimelineLaneSlicer'
import { TimelineEvent } from './TimelineEvent'
import { TimelineLaneMoreLink } from './TimelineLaneMoreLink'
import {
  buildTimelineSegPlacements,
  buildTimelineSegSources,
  type TimelineSegMoreLink,
  type TimelineSourceSeg,
} from '../seg-placement-adapter'
import { resolveTimelineEventProjectionSizing } from '../slot-estimate'
import { computeSegHorizontals } from '../timeline-positioning'

export interface TimelineFgProps {
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  nowMs: ZonedMs
  todayRange: DayRange

  // content
  fgEventSegs: (TimelineRange & EventRangeProps)[]
  eventDrag: SlicedEventInteraction<TimelineRange> | null
  eventResize: SlicedEventInteraction<TimelineRange> | null
  eventSelection: string
  dateSpanProps?: Dictionary // so can include a resource
  renderProps?: Dictionary // so can include a resource

  // a11y
  label?: string

  // dimensions
  slotWidth: number | undefined

  // virtualization (optional)
  clipStart?: number
  clipEnd?: number

  layout: TimelineLaneLayout
}

export type TimelineLaneLayout = ReturnType<ReturnType<typeof createTimelinePlacement>['place']>

// Each lane has its own cache. A new sample invalidates placement without
// rebuilding the sorted or clipped event list.
export function createTimelinePlacement(invalidate: () => void) {
  const samples = createLaneSamples(invalidate)
  const sort = memoize(sortEventSegs<TimelineRange & EventRangeProps>)
  const project = memoize(buildTimelineSegSources)
  const place = memoize((
    sources: TimelineSourceSeg[], strict: boolean, limit: number,
    _itemRevision: string, _controlRevision: string,
  ) => ({
    placement: buildTimelineSegPlacements(sources, strict, limit, samples.items.current, samples.controls.current),
    samples,
  }))

  return {
    samples,
    place(
      segs: TimelineFgProps['fgEventSegs'],
      context: ViewContext,
      profile: TimelineDateProfile,
      width: number | undefined,
      start?: number,
      end?: number,
    ) {
      const { options, dateEnv } = context
      const sizing = resolveTimelineEventProjectionSizing(width, options.eventMinWidth)
      const sorted = sort(segs, options.eventOrder, dateEnv.zone)
      const sources = project(sorted, sizing.eventMinWidth, dateEnv, profile, sizing.slotWidth, start, end)
      return place(sources, options.eventOrderStrict, options.eventMaxStack, samples.items.rev, samples.controls.rev)
    },
  }
}

export const TimelineFg = memo(function TimelineFg(props: TimelineFgProps) {
  const dateEnv = useDateEnv()
  const options = useViewOptions()
  const { placement: placementResult, samples } = props.layout
  const mirrorSegs = props.eventDrag?.segs || props.eventResize?.segs || []

  const hasListItems = Boolean(
    placementResult.renderSlices.length || placementResult.moreLinks.length,
  )

  return (
    <div
      // events and more-links are list items. mirrors are aria-hidden
      {...(hasListItems ? { role: 'list', 'aria-label': props.label } : {})}
      className={joinClassNames(
        classNames.rel,
        classNames.noShrink,
      )}
      style={{
        height: placementResult.contentHeight,
      }}
    >
      {renderEventSlices(
        props,
        placementResult.renderSlices,
        placementResult.sliceCoords,
        samples.items,
        dateEnv,
      )}
      {renderMirrorSegs(props, options.eventMinWidth, dateEnv, mirrorSegs, placementResult.sliceCoords)}
      {renderMoreLinks(props, placementResult.moreLinks, samples.controls)}
    </div>
  )
})

function renderEventSlices(
  props: TimelineFgProps,
  renderSlices: Slice<TimelineSourceSeg>[],
  sliceCoords: ReadonlyMap<string, number>,
  sliceHeightRefMap: RefMap<string, number>,
  dateEnv: DateEnv,
) {
  return (
    <>
      {renderSlices.map((slice) => {
        const key = getSliceKey(slice)
        const seg = slice.sourceSeg
        const top = sliceCoords.get(key)
        const { eventRange } = seg
        const { instanceId } = eventRange.instance

        const isDragging = Boolean(props.eventDrag && props.eventDrag.affectedInstances[instanceId])
        const isResizing = Boolean(props.eventResize && props.eventResize.affectedInstances[instanceId])
        const isInvisible = isDragging || isResizing || top == null
        const isSelected = instanceId === props.eventSelection

        return (
          <MeasuredHeightHarness
            key={key}
            attrs={{ role: 'listitem' }}
            className={joinClassNames(
              classNames.abs,
              isSelected ? classNames.z1000 : classNames.z1,
            )}
            style={{
              visibility: isInvisible ? 'hidden' : undefined,
              top,
              insetInlineStart: slice.start,
              width: slice.end - slice.start,
            }}
            heightRef={sliceHeightRefMap.createRef(key)}
          >
            <TimelineEvent
              isTimeScale={props.tDateProfile.isTimeScale}
              eventRange={eventRange}
              isStart={seg.isStart}
              isEnd={seg.isEnd}
              isDragging={isDragging}
              isResizing={isResizing}
              isMirror={false}
              isSelected={isSelected}
              renderProps={props.renderProps}
              {...getEventRangeMeta(eventRange, props.todayRange, dateEnv.zone, props.nowMs)}
            />
          </MeasuredHeightHarness>
        )
      })}
    </>
  )
}

// Mirrors bypass normal-event admission so limits cannot hide them or create more links.
function renderMirrorSegs(
  props: TimelineFgProps,
  eventMinWidth: number,
  dateEnv: DateEnv,
  segs: (TimelineRange & EventRangeProps)[],
  fgSegTops: ReadonlyMap<string, number>,
) {
  const projectionSizing = resolveTimelineEventProjectionSizing(
    props.slotWidth,
    eventMinWidth,
  )

  return segs.map((seg) => {
    const { eventRange } = seg
    const { instanceId } = eventRange.instance
    const horizontal = computeSegHorizontals(
      seg,
      projectionSizing.eventMinWidth,
      dateEnv,
      props.tDateProfile,
      projectionSizing.slotWidth,
      props.clipStart,
      props.clipEnd,
    )
    const isDragging = Boolean(props.eventDrag && props.eventDrag.affectedInstances[instanceId])
    const isResizing = Boolean(props.eventResize && props.eventResize.affectedInstances[instanceId])
    const isSelected = instanceId === props.eventSelection

    return (
      <MeasuredHeightHarness
        key={instanceId}
        attrs={{ 'aria-hidden': true }}
        className={joinClassNames(
          classNames.abs,
          isSelected ? classNames.z1000 : classNames.z1,
        )}
        style={{
          top: fgSegTops.get(instanceId) ?? 0,
          insetInlineStart: horizontal?.start,
          width: horizontal && horizontal.end - horizontal.start,
        }}
      >
        <TimelineEvent
          isTimeScale={props.tDateProfile.isTimeScale}
          eventRange={eventRange}
          isStart={seg.isStart}
          isEnd={seg.isEnd}
          isDragging={isDragging}
          isResizing={isResizing}
          isMirror
          isSelected={isSelected}
          renderProps={props.renderProps}
          {...getEventRangeMeta(eventRange, props.todayRange, dateEnv.zone, props.nowMs)}
        />
      </MeasuredHeightHarness>
    )
  })
}

function renderMoreLinks(
  props: TimelineFgProps,
  moreLinks: TimelineSegMoreLink[],
  moreLinkHeightRefMap: RefMap<string, number>,
) {
  return (
    <>
      {moreLinks.map((moreLink) => (
        <MeasuredHeightHarness
          key={moreLink.key}
          attrs={{ role: 'listitem' }}
          className={classNames.abs}
          style={{
            top: moreLink.top,
            insetInlineStart: moreLink.start,
            width: moreLink.end - moreLink.start,
          }}
          heightRef={moreLinkHeightRefMap.createRef(moreLink.key)}
        >
          <TimelineLaneMoreLink
            hiddenSegs={moreLink.segs}
            dateProfile={props.dateProfile}
            nowMs={props.nowMs}
            todayRange={props.todayRange}
            isTimeScale={props.tDateProfile.isTimeScale}
            eventDrag={props.eventDrag}
            eventResize={props.eventResize}
            eventSelection={props.eventSelection}
            dateSpanProps={props.dateSpanProps}
            renderProps={props.renderProps}
          />
        </MeasuredHeightHarness>
      ))}
    </>
  )
}
