import { memo, useMemo } from 'react'
import { EventDisplayInfo, EventTextInfo } from './event-display-info'
import { EventRenderRange } from '../../event-segs/event-ranges'
import { useEventElRef } from './useEventElRef'
import { getEventApi } from '../../api/EventImpl'
import { joinClassNames } from '../../util/html'
import { getRevision } from '../../api/live-api'
import { CustomContent } from '../../render-hook/CustomContent'
import { useViewContext } from '../../context/useViewContext'
import { generateClassName } from '../../render-hook/render-hook-types'
import { Dictionary } from '../../util/object'
import { ViewOptionsRefined } from '../../options/options'
import classNames from '../../styles.module.css'

export interface BgEventProps {
  eventRange: EventRenderRange
  isStart: boolean
  isEnd: boolean
  isPast: boolean
  isFuture: boolean
  isToday: boolean
  isNarrow?: boolean
  isShort?: boolean
  isVertical: boolean
  renderProps?: Dictionary // so can include a resource
}

export const BgEvent = memo(function BgEvent(props: BgEventProps) {
  const context = useViewContext()
  const { eventRange } = props
  const { options } = context
  const eventUi = eventRange.ui

  const eventApi = getEventApi(context, eventRange.def, eventRange.instance)
  const eventOverlap = Boolean(options.eventOverlap)
  const renderPropsOptions = useMemo(() => ({ eventOverlap }), [eventOverlap])
  const subcontentRenderProps: EventTextInfo = {
    ...props.renderProps, // first, so built-in props take precedence
    event: eventApi,
    timeText: '', // never display time
    isNarrow: props.isNarrow || false,
    isShort: props.isShort || false,
  }
  const renderProps: EventDisplayInfo = {
    ...props.renderProps, // first, so built-in props take precedence
    event: eventApi,
    view: context.viewApi,
    timeText: '', // never display time
    color: eventUi.color || options.backgroundEventColor,
    contrastColor: eventUi.contrastColor,
    isDraggable: false,
    isStartResizable: false,
    isEndResizable: false,
    isMirror: false,
    isStart: props.isStart,
    isEnd: props.isEnd,
    isFirst: false,
    isLast: false,
    isPast: props.isPast,
    isFuture: props.isFuture,
    isToday: props.isToday,
    isSelected: false,
    isDragging: false,
    isResizing: false,
    isInteractive: false,
    level: 0,
    isNarrow: props.isNarrow || false,
    isShort: props.isShort || false,
    timeClass: '', // never display time
    titleClass: generateClassName(options.backgroundEventTitleClass, subcontentRenderProps),
    options: renderPropsOptions,
  }
  const handleElRef = useEventElRef(
    eventRange, options.backgroundEventDidMount, options.backgroundEventWillUnmount, renderProps,
  )

  const outerClassName = joinClassNames(
    generateClassName(options.backgroundEventClass, renderProps),
    eventUi.className,
    classNames.fill,
    classNames.internalEvent,
    classNames.internalBgEvent,
    props.isVertical ? classNames.flexCol : classNames.flexRow,
  )
  const innerClassName = joinClassNames(
    generateClassName(options.backgroundEventInnerClass, renderProps),
    classNames.liquid,
  )

  return (
    <div
      ref={handleElRef}
      className={outerClassName}
      style={{
        '--fc-event-color': renderProps.color,
        '--fc-event-contrast-color': renderProps.contrastColor,
      } as any}
    >
      <CustomContent
        tag='div'
        className={innerClassName}
        renderProps={renderProps}
        revision={getRevision(renderProps)}
        generatorName="backgroundEventContent"
        generator={options.backgroundEventContent}
        fallback={renderInnerContent}
      />
    </div>
  )
})

function renderInnerContent(props: EventDisplayInfo) {
  let { title } = props.event

  return title && (
    <div className={props.titleClass}>{props.event.title}</div>
  )
}

// Other types of fills
// -------------------------------------------------------------------------------------------------

export function renderFill(fillType: string, options: ViewOptionsRefined) {
  return (
    <div className={joinClassNames(
      fillType === 'non-business' ? options.nonBusinessHoursClass :
        fillType === 'highlight' ? options.highlightClass : undefined,
      classNames.fill,
    )} />
  )
}
