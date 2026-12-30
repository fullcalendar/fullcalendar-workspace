import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  useLatest, useDateEnv, useViewOptions,
  getEventRangeMeta, DateEnv, DateProfile, Dictionary, sortEventSegs,
  RefMap,
  EventRangeProps,
  setRef,
  SlicedEventInteraction,
  MeasuredHeightHarness,
  type GridRowLane,
  type Slice,
  getSliceKey,
  useAfterSize,
  DayRange,
  ZonedMs,
  useIsomorphicLayoutEffect,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, useMemo, useRef, useState, type Ref } from 'react'
import { TimelineDateProfile } from '../timeline-date-profile'
import { TimelineRange } from '../TimelineLaneSlicer'
import { TimelineEvent } from './TimelineEvent'
import { TimelineLaneMoreLink } from './TimelineLaneMoreLink'
import {
  buildTimelineSegPlacements,
  buildTimelineSegSources,
  buildTimelineSegStops,
  type TimelineSegMoreLink,
  type TimelineSegStop,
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
  reportItems?: GridRowLane<any>['reportItems'] // for arrow keys to go to the events outside the clip

  // ref
  heightRef?: Ref<number>
}

export const TimelineFg = memo(function TimelineFg(props: TimelineFgProps) {
  const dateEnv = useDateEnv()
  const options = useViewOptions()
  const { tDateProfile } = props

  // measurements. a new rev re-renders
  const [, setSegHeightRev] = useState<string | undefined>(undefined)
  const [, setMoreLinkHeightRev] = useState<string | undefined>(undefined)
  // one handler each, so it runs once however many heights changed
  const scheduleSliceHeights = useAfterSize(() => {
    setSegHeightRev(sliceHeightRefMap.rev)
  })
  const scheduleMoreLinkHeights = useAfterSize(() => {
    setMoreLinkHeightRev(moreLinkHeightRefMap.rev)
  })
  const [sliceHeightRefMap] = useState(() => new RefMap<string, number>(scheduleSliceHeights)) // keyed by slice part key
  const [moreLinkHeightRefMap] = useState(() => new RefMap<string, number>(scheduleMoreLinkHeights)) // keyed by stable more-link key

  let mirrorSegs =
    (props.eventDrag ? props.eventDrag.segs : null) ||
    (props.eventResize ? props.eventResize.segs : null) ||
    []

  let fgSegs = useMemo(
    () => sortEventSegs(props.fgEventSegs, options.eventOrder, dateEnv.zone),
    [props.fgEventSegs, options.eventOrder, dateEnv],
  )
  const projectionSizing = resolveTimelineEventProjectionSizing(
    props.slotWidth,
    options.eventMinWidth,
  )

  const { reportItems } = props
  const isVirtual = Boolean(reportItems)
  const [heldKey, setHeldKey] = useState<string | undefined>(undefined) // the event or more-link with the focus

  const stops = useMemo(
    () => isVirtual
      ? buildTimelineSegStops(
        buildTimelineSegSources(
          fgSegs,
          projectionSizing.eventMinWidth,
          dateEnv,
          tDateProfile,
          projectionSizing.slotWidth,
        ),
        options.eventOrderStrict,
        options.eventMaxStack,
      )
      : undefined,
    [
      isVirtual, fgSegs, projectionSizing.eventMinWidth, dateEnv, tDateProfile, projectionSizing.slotWidth,
      options.eventOrderStrict, options.eventMaxStack,
    ],
  )

  useIsomorphicLayoutEffect(() => {
    if (reportItems && stops) {
      reportItems(stops)
      return () => reportItems(null)
    }
  }, [reportItems, stops])

  let sourceSegs = useMemo(
    () => buildTimelineSegSources(
      fgSegs,
      projectionSizing.eventMinWidth,
      dateEnv,
      tDateProfile,
      projectionSizing.slotWidth,
      props.clipStart,
      props.clipEnd,
      heldKey,
    ),
    [
      fgSegs, projectionSizing.eventMinWidth, dateEnv, tDateProfile, projectionSizing.slotWidth,
      props.clipStart, props.clipEnd, heldKey,
    ],
  )
  let placementResult = buildTimelineSegPlacements(
    sourceSegs,
    options.eventOrderStrict,
    options.eventMaxStack,
    sliceHeightRefMap.current,
    moreLinkHeightRefMap.current,
  )

  const totalHeight = placementResult.contentHeight
  /*
  An assumed slot width may paint, but it may not report a height upward. It would be wrong
  until the width is measured. An empty lane waits for the width too, which stops it from
  latching 0 before its events arrive.

  With virtualization, sourceSegs are only those within the horizontal clip, and the height is
  reported from them. A resource row fits the events on screen, and shrinks after scrolling
  past a tall stack, unlike without virtualization.
  */
  const totalHeightSettled = props.slotWidth != null &&
    placementResult.isSettled

  // reports the height after each commit that settles a new one. could be ready to fire on mount, if
  // zero events and zero height
  const firedTotalHeightRef = useRef<number | undefined>(undefined)
  const heightRefRef = useLatest(props.heightRef)
  useIsomorphicLayoutEffect(() => {
    if (totalHeightSettled && totalHeight !== firedTotalHeightRef.current) {
      firedTotalHeightRef.current = totalHeight
      setRef(props.heightRef, totalHeight)
    }
  })
  useIsomorphicLayoutEffect(() => () => {
    firedTotalHeightRef.current = undefined
    setRef(heightRefRef.current, null)
  }, [])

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
      {...(isVirtual && {
        onFocusCapture: (ev: { target: EventTarget }) => setHeldKey(
          (ev.target as HTMLElement).closest<HTMLElement>('[data-fg-item]')?.dataset.fgItem,
        ),
        onBlurCapture: () => setHeldKey(undefined),
      })}
    >
      {renderEventSlices(
        props,
        placementResult.renderSlices,
        placementResult.sliceCoords,
        sliceHeightRefMap,
        dateEnv,
      )}
      {renderMirrorSegs(props, options.eventMinWidth, dateEnv, mirrorSegs, placementResult.sliceCoords)}
      {renderMoreLinks(props, placementResult.moreLinks, moreLinkHeightRefMap, stops)}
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
            attrs={{ role: 'listitem', 'data-fg-item': props.reportItems && seg.key }}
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
  stops: TimelineSegStop[] | undefined,
) {
  // the clip can leave out some of the events behind it, which changes its key
  const getStopKey = ({ segs }: TimelineSegMoreLink) => stops?.find(({ hiddenKeys }) => (
    hiddenKeys?.includes(segs[0].eventRange.instance.instanceId)
  ))?.key

  return (
    <>
      {moreLinks.map((moreLink) => (
        <MeasuredHeightHarness
          key={moreLink.key}
          attrs={{ role: 'listitem', 'data-fg-item': getStopKey(moreLink) }}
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
