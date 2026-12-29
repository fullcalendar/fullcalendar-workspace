import { TimeSlatAxis, timeToShare } from '../time-slat-meta'
import { DayLaneInfo } from '../info-types'
import { joinClassNames } from '../../util/html'
import { BgEvent, renderFill } from '../../events/components/BgEvent'
import { buildEventRangeKey, EventRangeProps, sortEventSegs } from '../../event-segs/event-ranges'
import { getEventRangeMeta } from '../../events/components/event-display-info'
import { useRenderHookEl } from '../../render-hook/useRenderHookEl'
import { useViewContext } from '../../context/useViewContext'
import { useViewOptions } from '../../context/useGranularContexts'
import { memo, useMemo, type ReactNode } from 'react'
import { generateClassName } from '../../render-hook/render-hook-types'
import { PlainMs } from '../../datelib/marker'
import { ZonedMs } from '../../datelib/time-zone'
import { ViewContext } from '../../context/ViewContext'
import { DayRange } from '../../datelib/date-range'
import { formatDayString } from '../../datelib/formatting-utils'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { Dictionary } from '../../util/object'
import { ViewOptionsRefined } from '../../options/options'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { fracToCssDim } from '../../util/html'
import { getDateMeta } from '../../date-profile/date-meta'
import classNames from '../../styles.module.css'
import { TimeGridRange } from '../../day-table/time-grid-range'
import {
  buildTimeGridSegPlacements,
  computeFgSegVerticals,
  type TimeGridSegHiddenGroup,
  type TimeGridSegPlacement,
  type TimeGridSegVertical,
} from '../seg-placement-adapter'
import { ESTIMATED_SLAT_HEIGHT } from '../slat-estimate'
import { TimeGridEvent } from './TimeGridEvent'
import { TimeGridMoreLink } from './TimeGridMoreLink'
import { TimeGridNowIndicatorLine } from './TimeGridNowIndicatorLine'

export interface TimeGridColProps {
  dateProfile: DateProfile
  nowMs: ZonedMs
  todayRange: DayRange
  date: PlainMs
  isMajor: boolean
  axis: TimeSlatAxis
  attrs?: any
  renderProps?: any
  dateSpanProps?: Dictionary
  isStack: boolean
  borderStart: boolean
  isNarrow: boolean
  isMicro: boolean

  // content
  fgEventSegs: (TimeGridRange & EventRangeProps)[]
  bgEventSegs: (TimeGridRange & EventRangeProps)[]
  businessHourSegs: (TimeGridRange & EventRangeProps)[]
  nowIndicatorSegs: TimeGridRange[]
  dateSelectionSegs: (TimeGridRange & EventRangeProps)[]
  eventDrag: SlicedEventInteraction<TimeGridRange> | null
  eventResize: SlicedEventInteraction<TimeGridRange> | null
  eventSelection: string

  // dimensions
  width: number | undefined
  slatHeight: number | undefined
}

export const TimeGridCol = memo(function TimeGridCol(props: TimeGridColProps) {
  const context = useViewContext()
  const { options, dateEnv } = context
  const isSelectMirror = options.selectMirror

  const mirrorSegs: (TimeGridRange & EventRangeProps)[] = // yuck
    (props.eventDrag && props.eventDrag.segs) ||
    (props.eventResize && props.eventResize.segs) ||
    (isSelectMirror && props.dateSelectionSegs) ||
    []

  const dateMeta = useMemo(
    () => getDateMeta(props.date, dateEnv, props.dateProfile, props.todayRange),
    [props.date, dateEnv, props.dateProfile, props.todayRange],
  )
  const sortedFgSegs = useMemo(
    () => sortEventSegs(props.fgEventSegs, options.eventOrder, dateEnv.zone),
    [props.fgEventSegs, options.eventOrder, dateEnv.zone],
  )

  const baseClassName = joinClassNames(
    classNames.borderlessY,
    classNames.borderlessEnd,
    !props.borderStart && classNames.borderlessStart,
    props.width == null && classNames.liquid,
    classNames.rel, // origin for abs-positioned children within
    classNames.z1, // get above slots
  )

  const baseStyle = {
    width: props.width,
  }

  const { isStack } = props
  const renderProps: DayLaneInfo = {
    ...dateMeta,
    ...props.renderProps,
    isStack,
    isNarrow: props.isNarrow,
    isMajor: props.isMajor,
    view: context.viewApi,
  }

  if (dateMeta.isDisabled) {
    return (
      <div
        role="cell"
        aria-disabled
        className={joinClassNames(
          generateClassName(options.dayLaneClass, renderProps),
          baseClassName,
        )}
        style={baseStyle}
      />
    )
  }

  const innerClassName = joinClassNames(
    generateClassName(options.dayLaneInnerClass, renderProps),
    !isStack && classNames.fill,
    classNames.z1, // scope event z-indexes
  )

  return (
    <TimeGridColLane
      attrs={{
        ...props.attrs,
        role: 'cell',
        ...(dateMeta.isToday ? { 'aria-current': 'date' } : {}),
        'data-date': formatDayString(props.date),
      }}
      className={baseClassName}
      style={baseStyle}
      renderProps={renderProps}
    >
      {renderFillSegs(props, context, props.businessHourSegs, 'non-business')}
      {renderFillSegs(props, context, props.bgEventSegs, 'bg-event')}
      {renderFillSegs(props, context, props.dateSelectionSegs, 'highlight')}
      <div
        // events and more-links are list items
        role={sortedFgSegs.length ? 'list' : undefined}
        className={innerClassName}
      >
        {renderFgSegs(
          props,
          context,
          isStack,
          sortedFgSegs,
          /* isMirror = */ false,
        )}
      </div>
      {Boolean(mirrorSegs.length) && (
        // but only show it when there are actual mirror events, to avoid blocking clicks
        <div
          className={innerClassName}
        >
          {renderFgSegs(
            props,
            context,
            isStack,
            mirrorSegs,
            /* isMirror = */ true,
          )}
        </div>
      )}
      {renderNowIndicator(props, isStack)}
    </TimeGridColLane>
  )
})

function renderFgSegs(
  props: TimeGridColProps,
  context: ViewContext,
  isStack: boolean,
  sortedFgSegs: (TimeGridRange & EventRangeProps)[],
  isMirror: boolean,
) {
  if (isStack) {
    return renderPlainFgSegs(sortedFgSegs, props, context, isMirror)
  }

  if (isMirror) {
    return renderPositionedMirrorSegs(props, context, sortedFgSegs)
  }

  return renderPositionedFgSegs(props, context, sortedFgSegs)
}

function renderPositionedFgSegs(
  props: TimeGridColProps,
  context: ViewContext,
  segs: (TimeGridRange & EventRangeProps)[], // needs to be sorted
) {
  let { options } = context
  let { eventMaxStack, eventOrderStrict } = options

  let segVerticals = computeSegVerticals(props, options, segs)
  let { placements, hiddenGroups } = buildTimeGridSegPlacements(
    segs,
    segVerticals,
    eventOrderStrict,
    eventMaxStack,
  )

  return (
    <>
      {placements.map((placement) => renderPositionedSeg(
        props,
        context,
        placement.seg,
        placement.segVertical,
        computeSegHStyle(options, placement),
        placement.stackDepth,
        /* isMirror = */ false,
      ))}
      {renderHiddenGroups(props, hiddenGroups)}
    </>
  )
}

// Mirrors bypass normal-event admission so limits cannot hide them or create more links.
function renderPositionedMirrorSegs(
  props: TimeGridColProps,
  context: ViewContext,
  segs: (TimeGridRange & EventRangeProps)[],
) {
  let segVerticals = computeSegVerticals(props, context.options, segs, segs !== props.dateSelectionSegs)

  return segs.map((seg, index) => renderPositionedSeg(
    props,
    context,
    seg,
    segVerticals[index] || {},
    { left: 0, right: 0, zIndex: 0 }, // full column width
    /* level = */ 0,
    /* isMirror = */ true,
  ))
}

function renderPositionedSeg(
  props: TimeGridColProps,
  { dateEnv }: ViewContext,
  seg: TimeGridRange & EventRangeProps,
  segVertical: Partial<TimeGridSegVertical>,
  hStyle: { zIndex: number, [prop: string]: any },
  level: number,
  isMirror: boolean,
) {
  let { eventRange } = seg
  let { instanceId } = eventRange.instance // guaranteed because it's an fg event

  let isSelected = instanceId === props.eventSelection
  if (isSelected) {
    hStyle.zIndex += 1000 // HACK: relies on hardcoded z-index offset; fragile if stacking context changes
  }

  let isDragging = Boolean(props.eventDrag && props.eventDrag.affectedInstances[instanceId])
  let isResizing = Boolean(props.eventResize && props.eventResize.affectedInstances[instanceId])
  let isInvisible = !isMirror && (isDragging || isResizing)

  return (
    <div
      role={isMirror ? undefined : 'listitem'}
      // we would have used classNames.fill, but multi-page spanning breaks in Firefox
      // we would have used height:100%, but multi-page spanning breaks in Safari
      className={joinClassNames(classNames.abs, classNames.flexCol)}
      key={instanceId}
      style={{
        visibility: isInvisible ? 'hidden' : undefined,
        top: segVertical.start,
        height: visibleHeight(props, segVertical.start, segVertical.size),
        ...hStyle,
      }}
    >
      <TimeGridEvent
        eventRange={eventRange}
        slicedStart={seg.startDate}
        slicedEnd={seg.endDate}
        isStart={seg.isStart}
        isEnd={seg.isEnd}
        isDragging={isDragging}
        isResizing={isResizing}
        isMirror={isMirror}
        isSelected={isSelected}
        level={level}
        isNarrow={props.isNarrow}
        isShort={segVertical.isShort || false}
        isLiquid
        renderProps={props.renderProps}
        {...getEventRangeMeta(eventRange, props.todayRange, dateEnv.zone, props.nowMs)}
      />
    </div>
  )
}

// Keep minimum heights for collision placement, but never paint in a partial row's unused space.
function visibleHeight(props: TimeGridColProps, top: number, height: number) {
  const { axis } = props
  const end = timeToShare(axis, axis.maxMs)
  return end < 1
    ? Math.max(0, Math.min(height, end * ((props.slatHeight ?? ESTIMATED_SLAT_HEIGHT) * axis.slats.length) - top))
    : height
}

/*
A pixel floor is only meaningful against a real slat height, so it stays off
while the height is assumed. See ESTIMATED_SLAT_HEIGHT for why, and for what
the assumed pass does and does not guarantee.
*/
// TODO: memoize this?
function computeSegVerticals(
  props: TimeGridColProps,
  options: ViewOptionsRefined,
  segs: (TimeGridRange & EventRangeProps)[],
  isEvent = true,
) {
  let isMeasured = props.slatHeight != null

  return computeFgSegVerticals(
    segs,
    props.date,
    props.axis,
    props.slatHeight ?? ESTIMATED_SLAT_HEIGHT,
    isMeasured ? options.eventMinHeight : undefined,
    options.eventShortHeight,
    isEvent && props.axis.roundEvents,
  )
}

/*
NOTE: a group's coordinates come from computeFgSegVerticals, so eventMinHeight
has already been applied to the segs it was formed from
*/
function renderHiddenGroups(props: TimeGridColProps, hiddenGroups: TimeGridSegHiddenGroup[]) {
  let { dateSpanProps, renderProps, dateProfile, todayRange, nowMs, eventSelection, eventDrag, eventResize, isNarrow, isMicro } = props

  return (
    <>
      {hiddenGroups.map((hiddenGroup) => {
        return (
          <TimeGridMoreLink
            key={hiddenGroup.key}
            hiddenSegs={hiddenGroup.segs}
            top={hiddenGroup.start}
            height={hiddenGroup.end - hiddenGroup.start}
            isNarrow={isNarrow}
            isMicro={isMicro}
            dateSpanProps={dateSpanProps}
            renderProps={renderProps}
            dateProfile={dateProfile}
            todayRange={todayRange}
            nowMs={nowMs}
            eventSelection={eventSelection}
            eventDrag={eventDrag}
            eventResize={eventResize}
          />
        )
      })}
    </>
  )
}

function renderFillSegs(
  props: TimeGridColProps,
  context: ViewContext,
  segs: (TimeGridRange & EventRangeProps)[],
  fillType: string,
) {
  let { options, dateEnv } = context
  let segVerticals = computeSegVerticals(props, options, segs, fillType === 'bg-event')

  return (
    <>
      {segs.map((seg, index) => {
        const { eventRange } = seg
        const segVertical: Partial<TimeGridSegVertical> = segVerticals[index] || {}
        if (props.axis.roundEvents && eventRange.ui.display === 'inverse-background' && segVertical.size <= 0) {
          return null
        }

        return (
          <div
            key={buildEventRangeKey(eventRange)}
            aria-hidden // fills, including bg events, are decorative. hidden from screen readers
            className={classNames.fillX}
            style={{
              top: segVertical.start,
              height: visibleHeight(props, segVertical.start, segVertical.size),

              // HACK to get bg fills to overlap cell-start border
              // which matches how dayGrid looks,
              // which is important because all-day background events, in TimeGrid,
              // will render on both at the same time
              marginInlineStart: -1,
            }}
          >
            {fillType === 'bg-event' ?
              <BgEvent
                eventRange={eventRange}
                isStart={seg.isStart}
                isEnd={seg.isEnd}
                isNarrow={props.isNarrow}
                isShort={segVertical.isShort || false}
                isVertical={true}
                renderProps={props.renderProps}
                {...getEventRangeMeta(eventRange, props.todayRange, dateEnv.zone, props.nowMs)}
              /> :
              renderFill(fillType, options)}
          </div>
        )
      })}
    </>
  )
}

// none while printing: the views give no now indicator segs then
function renderNowIndicator(props: TimeGridColProps, isStack: boolean) {
  if (isStack) {
    return
  }

  return props.nowIndicatorSegs.map((seg, i) => (
    <TimeGridNowIndicatorLine
      key={i}
      nowDate={seg.startDate}
      dayDate={props.date}
      axis={props.axis}
      totalHeight={props.slatHeight != null ? props.slatHeight * props.axis.slats.length : undefined}
      showDot={seg.showDot ?? true}
    />
  ))
}

/*
TODO: eventually move to width, not left+right
*/
function computeSegHStyle(options: ViewOptionsRefined, segRect: TimeGridSegPlacement) {
  let shouldOverlap = options.slotEventOverlap
  let nearCoord = segRect.levelCoord // the left side if LTR. the right side if RTL. floating-point
  let farCoord = segRect.levelCoord + segRect.thickness // the right side if LTR. the left side if RTL. floating-point

  if (shouldOverlap) {
    // double the width, but don't go beyond the maximum forward coordinate (1.0)
    farCoord = Math.min(1, nearCoord + (farCoord - nearCoord) * 2)
  }

  let props = {
    zIndex: segRect.stackDepth + 1, // convert from 0-base to 1-based
    insetInlineStart: fracToCssDim(nearCoord),
    insetInlineEnd: fracToCssDim(1 - farCoord),
    marginInlineEnd: undefined,
  }

  if (shouldOverlap && segRect.hasDeeperCollider) {
    // add padding to the edge so that forward stacked events don't cover the resizer's icon
    props.marginInlineEnd = 10 * 2 // 10 is a guesstimate of the icon's width
  }

  return props
}

interface TimeGridColLaneProps {
  attrs: Record<string, any>
  className: string
  style: { width: number | undefined }
  renderProps: DayLaneInfo
  children: ReactNode
}

// the day lane's element, with its dayLane* render hooks. only for enabled days
function TimeGridColLane({ attrs, className, style, renderProps, children }: TimeGridColLaneProps) {
  const options = useViewOptions()
  const renderHookEl = useRenderHookEl({
    classGenerator: options.dayLaneClass,
    didMount: options.dayLaneDidMount,
    willUnmount: options.dayLaneWillUnmount,
    renderProps,
  })

  return (
    <div
      {...attrs}
      ref={renderHookEl.ref}
      className={joinClassNames(renderHookEl.className, className, attrs.className)}
      style={style}
    >{children}</div>
  )
}

export function renderPlainFgSegs(
  sortedFgSegs: (TimeGridRange & EventRangeProps)[],
  { todayRange, nowMs, eventSelection, eventDrag, eventResize, renderProps }: {
    todayRange: DayRange
    nowMs: ZonedMs
    eventSelection: string
    eventDrag: SlicedEventInteraction<TimeGridRange> | null
    eventResize: SlicedEventInteraction<TimeGridRange> | null
    renderProps?: Dictionary
  },
  { dateEnv }: ViewContext,
  isMirror: boolean,
) {
  return (
    <>
      {sortedFgSegs.map((seg) => {
        let { eventRange } = seg
        let { instanceId } = eventRange.instance
        let isDragging = Boolean(eventDrag && eventDrag.affectedInstances[instanceId])
        let isResizing = Boolean(eventResize && eventResize.affectedInstances[instanceId])
        let isInvisible = isDragging || isResizing

        return (
          <div
            key={instanceId}
            role={isMirror ? undefined : 'listitem'}
            className={classNames.breakInsideAvoid}
            style={{ visibility: isInvisible ? 'hidden' : undefined }}
          >
            <TimeGridEvent
              eventRange={eventRange}
              slicedStart={seg.startDate}
              slicedEnd={seg.endDate}
              isStart={seg.isStart}
              isEnd={seg.isEnd}
              isDragging={isDragging}
              isResizing={isResizing}
              isMirror={isMirror}
              isSelected={instanceId === eventSelection}
              level={0}
              isShort={false}
              isNarrow={false}
              disableResizing
              renderProps={renderProps}
              {...getEventRangeMeta(eventRange, todayRange, dateEnv.zone, nowMs)}
            />
          </div>
        )
      })}
    </>
  )
}
