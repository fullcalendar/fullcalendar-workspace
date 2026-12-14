import { joinClassNames } from '@fullcalendar/preact/public-api'
import { CustomContent, generateClassName, getRevision, useRenderHookEl, useReportedSize, useViewContext, setRef, DateProfile, EventStore, EventUiBases, DateSpan, EventInteractionState, SplittableProps, useAfterSize, DayRange, ZonedMs } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, useLayoutEffect, useMemo, useState, type ReactNode, type Ref } from 'react'
import { Resource } from '../../../resource/resource'
import { TimelineDateProfile } from '../../../timeline/timeline-date-profile'
import { TimelineFg } from '../../../timeline/components/TimelineFg'
import { TimelineBg } from '../../../timeline/components/TimelineBg'
import { TimelineLaneSlicer } from '../../../timeline/TimelineLaneSlicer'
import { ResourceLaneContentArgInput, ResourceLaneInfo } from '../../info-types'
import { ResourceApi, getResourceApi } from '../../../resource/api/ResourceApi'
import { type AriaCellInput, buildAriaCellAttrs, getAriaCellRole } from '../aria'

export interface ResourceLaneProps extends AriaCellInput {
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  nowMs: ZonedMs
  todayRange: DayRange
  borderBottom: boolean
  role?: string // aria
  className?: string

  // content
  eventStore: EventStore | null
  eventUiBases: EventUiBases
  businessHours: EventStore | null
  dateSelection: DateSpan | null
  eventDrag: EventInteractionState | null
  eventResize: EventInteractionState | null
  eventSelection: string
  resource: Resource

  // dimensions
  width?: number
  slotWidth: number | undefined

  // position
  top?: number
  height?: number
  insetInlineStart?: number

  // virtualization (optional)
  clipStart?: number
  clipEnd?: number

  // refs
  heightRef?: Ref<number>
}

export const ResourceLane = memo(function ResourceLane(props: ResourceLaneProps) {
  const { resource } = props
  const lane = useResourceLane(resource, props, props.dateProfile, props.tDateProfile)
  const { options, slicedProps } = lane

  /* height: the top and bottom content's, plus the events' */

  const scheduleHeight = useAfterSize(() => {
    if (heights.top != null && heights.bottom != null && heights.events != null) {
      setRef(props.heightRef, heights.top + heights.bottom + heights.events)
    }
  })
  const [heights] = useState(() => {
    const heights = {
      top: undefined as number | undefined,
      bottom: undefined as number | undefined,
      events: undefined as number | undefined,
      handleEventsHeight(eventsHeight: number) {
        heights.events = eventsHeight
        scheduleHeight()
      },
    }
    return heights
  })
  const handleTopEl = useReportedSize({
    watchHeight: true,
    onSize(_width, height) {
      heights.top = height
      scheduleHeight()
    },
  })
  const handleBottomEl = useReportedSize({
    watchHeight: true,
    onSize(_width, height) {
      heights.bottom = height
      scheduleHeight()
    },
  })

  // each mount: when shown again in <Activity>, the kept heights are reported again
  useLayoutEffect(() => {
    scheduleHeight()
  }, [])

  // before the cell's render hooks, so the top and bottom classes are generated first, as when the
  // cell was a child component
  const inner = renderResourceLaneInner(
      lane,
      props,
      props.clipStart,
      props.clipEnd,
      <TimelineFg
        dateProfile={props.dateProfile}
        tDateProfile={props.tDateProfile}
        nowMs={props.nowMs}
        todayRange={props.todayRange}

        // content
        fgEventSegs={slicedProps.fgEventSegs}
        eventDrag={slicedProps.eventDrag}
        eventResize={slicedProps.eventResize}
        eventSelection={slicedProps.eventSelection}
        dateSpanProps={lane.dateSpanProps}
        renderProps={lane.eventRenderProps}

        // dimensions
        slotWidth={props.slotWidth}

        // virtualization
        clipStart={props.clipStart}
        clipEnd={props.clipEnd}

        // ref
        heightRef={heights.handleEventsHeight}
      />,
      false,
      handleTopEl,
      handleBottomEl,
  )
  const renderHookEl = useRenderHookEl({
    classGenerator: options.resourceLaneClass,
    didMount: options.resourceLaneDidMount,
    willUnmount: options.resourceLaneWillUnmount,
    renderProps: lane.renderProps,
  })

  return (
    <div
      role={props.role as any} // !!!
      className={joinClassNames(
        props.className, // probably contains fillX
        classNames.flexRow,
      )}
      style={{
        top: props.top,
        width: props.width,
        insetInlineStart: props.insetInlineStart ?? props.clipStart,
      }}
    >
      <div
        {...buildAriaCellAttrs(props)}
        role={getAriaCellRole(props)}
        data-resource-id={resource.id}
        ref={renderHookEl.ref}
        className={joinClassNames(
          renderHookEl.className,
          classNames.liquid,
          classNames.noMargin,
          classNames.noPadding,
          classNames.flexCol,
          classNames.contentBox,
          classNames.borderlessX,
          classNames.borderlessTop,
          !props.borderBottom && classNames.borderlessBottom,
          classNames.rel, // for fillTop
        )}
        style={{
          height: props.height,
        }}
      >
        {inner}
      </div>
    </div>
  )
})

/*
What a lane's screen and print cells share: its render props and its sliced props. Not its render hooks:
each cell element runs those where it renders, so its lifecycle callbacks keep their order among the
row's other cells
*/
export function useResourceLane(
  resource: Resource,
  laneProps: SplittableProps,
  dateProfile: DateProfile,
  tDateProfile: TimelineDateProfile,
) {
  const context = useViewContext()
  const { options } = context
  const eventOverlap = Boolean(options.eventOverlap)
  const renderProps = useMemo(
    () => refineResourceLaneRenderProps({ resource, context, eventOverlap }),
    [resource, context, eventOverlap],
  )
  const eventRenderProps = useMemo(
    () => buildResourceEventRenderProps(renderProps.resource),
    [renderProps], // not its `resource`, which is the same object after a change
  )
  const dateSpanProps = useMemo(() => buildResourceDateSpanProps(resource.id), [resource.id])

  const [slicer] = useState(() => new TimelineLaneSlicer())
  const slicedProps = slicer.sliceProps(
    laneProps,
    tDateProfile.isTimeScale ? null : options.nextDayThreshold,
    context,
    dateProfile,
    context.dateProfileGenerator,
    tDateProfile,
    context.dateEnv,
  )

  return { options, renderProps, eventRenderProps, dateSpanProps, slicedProps }
}

export type ResourceLaneParts = ReturnType<typeof useResourceLane>

interface ResourceLaneAxisProps {
  tDateProfile: TimelineDateProfile
  nowMs: ZonedMs
  todayRange: DayRange
  slotWidth: number | undefined
}

/*
A lane cell's content: its background, its top content, the events (screen: measured and virtualized;
print: bands), its bottom content. A plain function, not a component, so a lane renders no extra
instance and its memo isn't defeated by the events element
*/
export function renderResourceLaneInner(
  lane: ResourceLaneParts,
  axis: ResourceLaneAxisProps,
  clipStart: number | undefined,
  clipEnd: number | undefined,
  events: ReactNode,
  forPrint: boolean,
  topElRef?: Ref<HTMLElement>,
  bottomElRef?: Ref<HTMLElement>,
): ReactNode {
  const { options, renderProps, eventRenderProps, slicedProps } = lane
  const bg = (
    <TimelineBg
      tDateProfile={axis.tDateProfile}
      nowMs={axis.nowMs}
      todayRange={axis.todayRange}

      // content
      bgEventSegs={slicedProps.bgEventSegs}
      businessHourSegs={slicedProps.businessHourSegs}
      dateSelectionSegs={forPrint ? null : slicedProps.dateSelectionSegs}
      eventResizeSegs={(!forPrint && slicedProps.eventResize) ? slicedProps.eventResize.segs : null}
      renderProps={eventRenderProps}

      // dimensions
      slotWidth={axis.slotWidth}

      // virtualization (screen), or the screen's horizontal scroll (print)
      clipStart={clipStart}
      clipEnd={clipEnd}
    />
  )
  const content = (
    <>
      {forPrint
        ? <div className={joinClassNames(classNames.fill, classNames.crop)}>{bg}</div>
        : bg}
      <CustomContent
        tag='div'
        elRef={topElRef}
        className={joinClassNames(
          classNames.noMargin,
          classNames.noShrink,
          generateClassName(options.resourceLaneTopClass, renderProps),
        )}
        renderProps={renderProps}
        revision={getRevision(renderProps)}
        generatorName='resourceLaneTopContent'
        generator={options.resourceLaneTopContent}
      />
      {events}
      <CustomContent
        tag='div'
        elRef={bottomElRef}
        className={joinClassNames(
          classNames.noMargin,
          classNames.noShrink,
          generateClassName(options.resourceLaneBottomClass, renderProps),
        )}
        renderProps={renderProps}
        revision={getRevision(renderProps)}
        generatorName='resourceLaneBottomContent'
        generator={options.resourceLaneBottomContent}
      />
    </>
  )

  return forPrint ? <div className={classNames.rel}>{content}</div> : content
}

/*
For the lane's events and more-links. Memoize these, for stable references
*/
export function buildResourceDateSpanProps(resourceId: string) {
  return { resourceId }
}
export function buildResourceEventRenderProps(resource: ResourceApi) {
  return { resource }
}

export function refineResourceLaneRenderProps(input: ResourceLaneContentArgInput): ResourceLaneInfo {
  return {
    resource: getResourceApi(input.context, input.resource),
    options: { eventOverlap: input.eventOverlap },
  }
}
