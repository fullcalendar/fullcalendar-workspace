import { GridCell } from '@fullcalendar/preact/fullgrid/two-axis'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import { CustomContent, generateClassName, getRevision, useReportedSize, useViewContext, DateProfile, SplittableProps, DayRange, ZonedMs, type ViewContext, memoize, isPropsEqualShallow } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, useMemo, useState, type ReactNode, type Ref } from 'react'
import { Resource } from '../../../resource/resource'
import { TimelineDateProfile } from '../../../timeline/timeline-date-profile'
import { TimelineFg, createTimelinePlacement, type TimelineLaneLayout } from '../../../timeline/components/TimelineFg'
import { TimelinePrintFg } from '../../../timeline/components/TimelinePrintFg'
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
  borderRef: Ref<number>
  borderBottom: boolean
  role?: string // aria
  className?: string

  // content
  computed: ReturnType<typeof computeResourceLane>['result']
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

}

export function createResourceLaneCache(invalidate: () => void) {
  return {
    slicer: new TimelineLaneSlicer(),
    foreground: createTimelinePlacement(invalidate),
    result: memoize((slicedProps: ResourceLaneParts['slicedProps'], layout: TimelineLaneLayout) => ({
      slicedProps, layout,
    }), (a, b) => a.layout === b.layout && isPropsEqualShallow(a.slicedProps, b.slicedProps)),
  }
}

export function computeResourceLane(
  cache: ReturnType<typeof createResourceLaneCache>,
  input: SplittableProps,
  context: ViewContext,
  dateProfile: DateProfile,
  profile: TimelineDateProfile,
  width: number | undefined,
  start?: number,
  end?: number,
) {
  const sliced = sliceLane(cache.slicer, input, context, dateProfile, profile)
  const layout = cache.foreground.place(sliced.fgEventSegs, context, profile, width, start, end)
  const extras = layout.samples.extras.current
  const top = extras.get('top')
  const bottom = extras.get('bottom')
  return {
    minHeight: (top ?? 0) + layout.placement.contentHeight + (bottom ?? 0),
    settled: (width != null || !profile.slots.length) && layout.placement.isSettled && top != null && bottom != null,
    result: cache.result(sliced, layout),
  }
}

export const ResourceLane = memo(function ResourceLane(props: ResourceLaneProps) {
  const { resource, computed: { slicedProps, layout } } = props
  const lane = useResourceLane(resource, slicedProps, false)
  const { options } = lane
  const handleTopEl = useReportedSize({ watchHeight: true, heightRef: layout.samples.extras.createRef('top') })
  const handleBottomEl = useReportedSize({ watchHeight: true, heightRef: layout.samples.extras.createRef('bottom') })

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

      layout={layout}
    />,
    handleTopEl,
    handleBottomEl,
  )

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
      <GridCell
        part="resourceLane"
        hooks={options}
        info={lane.renderProps}
        borderRef={props.borderRef}
        attrs={{
          ...buildAriaCellAttrs(props),
          role: getAriaCellRole(props),
          'data-resource-id': resource.id,
          style: { height: props.height },
        }}
        className={joinClassNames(
          classNames.liquid,
          classNames.flexCol,
          classNames.borderlessX,
          classNames.borderlessTop,
          !props.borderBottom && classNames.borderlessBottom,
          classNames.rel, // for fillTop
        )}
      >
        {inner}
      </GridCell>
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
  slicedProps: ReturnType<TimelineLaneSlicer['sliceProps']>,
  print: boolean,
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

  return { options, renderProps, eventRenderProps, dateSpanProps, slicedProps, print }
}

export function usePrintResourceLane(resource: Resource, props: SplittableProps, dateProfile: DateProfile, profile: TimelineDateProfile) {
  const [slicer] = useState(() => new TimelineLaneSlicer())
  const context = useViewContext()
  return useResourceLane(resource, sliceLane(slicer, props, context, dateProfile, profile), true)
}

function sliceLane(slicer: TimelineLaneSlicer, input: SplittableProps, context: ViewContext, dateProfile: DateProfile, profile: TimelineDateProfile) {
  return slicer.sliceProps(
    input, profile.isTimeScale ? null : context.options.nextDayThreshold, context,
    dateProfile, context.dateProfileGenerator, profile, context.dateEnv,
  )
}

export type ResourceLaneParts = ReturnType<typeof useResourceLane>

interface ResourceLaneAxisProps {
  dateProfile: DateProfile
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
  clipEnd?: number,
  events?: ReactNode,
  topElRef?: Ref<HTMLDivElement>,
  bottomElRef?: Ref<HTMLDivElement>,
): ReactNode {
  const { options, renderProps, eventRenderProps, slicedProps, print: forPrint } = lane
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
      <div ref={topElRef} className={joinClassNames(classNames.flexCol, classNames.noShrink)}>
        <CustomContent
          tag="div"
          className={joinClassNames(
            classNames.noShrink,
            generateClassName(options.resourceLaneTopClass, renderProps),
          )}
          renderProps={renderProps}
          revision={getRevision(renderProps)}
          generatorName="resourceLaneTopContent"
          generator={options.resourceLaneTopContent}
        />
      </div>
      {lane.print ? (
        <TimelinePrintFg
          dateProfile={axis.dateProfile}
          tDateProfile={axis.tDateProfile}
          nowMs={axis.nowMs}
          todayRange={axis.todayRange}
          fgEventSegs={slicedProps.fgEventSegs}
          eventSelection={slicedProps.eventSelection}
          dateSpanProps={lane.dateSpanProps}
          renderProps={eventRenderProps}
          slotWidth={axis.slotWidth}
          timeCanvasClipStart={clipStart}
        />
      ) : events}
      <div ref={bottomElRef} className={joinClassNames(classNames.flexCol, classNames.noShrink)}>
        <CustomContent
          tag="div"
          className={joinClassNames(
            classNames.noShrink,
            generateClassName(options.resourceLaneBottomClass, renderProps),
          )}
          renderProps={renderProps}
          revision={getRevision(renderProps)}
          generatorName="resourceLaneBottomContent"
          generator={options.resourceLaneBottomContent}
        />
      </div>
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
