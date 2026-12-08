import { EventDisplay, EventLayer, buildLayerClassName, useEventDisplay } from './useEventDisplay'
import { memo, useLayoutEffect, useRef } from 'react'
import { DateFormatter, DateMarker } from '@full-ui/headless-calendar'
import { EventRenderRange } from '../../event-segs/event-ranges'
import { ElRef } from '../../render-hook/el-props'
import { useViewContext } from '../../context/useViewContext'
import { Dictionary } from '../../util/object'
import { ViewOptionsRefined } from '../../options/options'
import { EventDisplayInfo } from './event-display-info'
import { setElEventRange } from './el-event-range'
import { CustomContent } from '../../render-hook/CustomContent'
import { useMountHooks } from '../../render-hook/useMountHooks'
import { ContentGenerator, generateClassName } from '../../render-hook/render-hook-types'
import { joinClassNames } from '../../util/html'
import { setRef } from '../../util/vdom'
import classNames from '../../styles.module.css'

/*
A foreground event: its element (eventClass and the mount hooks apply there), then four children in
fixed positions: the selection's hit area, the start edge, the eventContent slot and the end edge. The
variants (event-variants.ts) are data: how each one's classes, axis and edges differ. Things that differ
between callers of the same variant (dragging, resizing, z-indexes, liquid inner) stay props.
See planning/phase-4-event-pilot.md
*/

export interface EventProps {
  elRef?: ElRef
  attrs?: any
  className?: string
  eventRange: EventRenderRange // timed/whole-day span
  slicedStart?: DateMarker // view-sliced timed/whole-day span
  slicedEnd?: DateMarker // view-sliced timed/whole-day span
  isStart: boolean // seg could have been split into small pieces
  isEnd: boolean // "
  isFirst?: boolean
  isLast?: boolean
  isDragging: boolean // rename to isMirrorDragging? make optional?
  isResizing: boolean // rename to isMirrorResizing? make optional?
  isMirror: boolean
  isSelected: boolean
  isPast: boolean
  isFuture: boolean
  isToday: boolean
  disableDragging?: boolean // defaults false
  disableResizing?: boolean // defaults false
  defaultTimeFormat: DateFormatter
  defaultDisplayEventTime?: boolean // default true
  defaultDisplayEventEnd?: boolean // default true
  isNarrow?: boolean // default false
  isShort?: boolean // default false
  level?: number // default 0
  forcedTimeText?: string
  disableLiquid?: boolean // for inner-element
  disableZindexes?: boolean
  renderProps?: Dictionary // so can include a resource
}

export interface ForegroundEventProps extends EventProps {
  variant: EventVariant
}

/*
How a variant differs. The children keep their positions whatever the variant, so a caller switching
an event between variants (DayGrid, per event) remounts neither the element nor its eventContent
*/
export interface EventVariant {
  layers: EventLayer[] // class-option prefixes after `event`
  className: string
  axis: 'x' | 'y' // which way the event runs: picks the resize cursors
  hitClassName?: string // the selected event's enlarged hit area, if any
  getTitleClassName?: (options: ViewOptionsRefined) => string | undefined
  getEdgeContent?: (options: ViewOptionsRefined, edge: 'start' | 'end') => ContentGenerator<EventDisplayInfo> | undefined
}

export const ForegroundEvent = memo(function ForegroundEvent(props: ForegroundEventProps) {
  const context = useViewContext()
  const { options } = context
  const { variant, eventRange } = props
  const display = useEventDisplay(props, variant.layers, variant.getTitleClassName?.(options), context)
  const { renderProps, isDraggable } = display
  const elRef = useRef<HTMLElement | null>(null)

  // the ref callback must be stable, or React would detach and re-attach it on every commit.
  // assigned during render, because the ref callback runs during the commit
  const latestRef = useRef({ elRef: props.elRef, eventRange })
  latestRef.current = { elRef: props.elRef, eventRange }
  const handleElRef = useRef<(el: HTMLElement | null) => void>(null)
  handleElRef.current ??= (el: HTMLElement | null) => {
    elRef.current = el
    setRef(latestRef.current.elRef, el)

    if (el) {
      setElEventRange(el, latestRef.current.eventRange)
    }
  }

  useLayoutEffect(() => {
    if (elRef.current) {
      setElEventRange(elRef.current, eventRange)
    }
  }, [eventRange])

  // after <CustomContent>'s layout effects, so the content is inside the element
  useMountHooks(elRef, options.eventDidMount, options.eventWillUnmount, renderProps)

  const Tag = display.tag as any

  return (
    <Tag
      {...props.attrs}
      {...display.attrs}
      // HACK because this event-element gets attached to root during some dragging
      dir={(props.isDragging && options.direction === 'rtl') ? 'rtl' : undefined}
      ref={handleElRef.current}
      className={joinClassNames(
        generateClassName(options.eventClass, renderProps),
        buildLayerClassName(options, display.layers, '', renderProps),
        eventRange.ui.className,
        props.className,
        variant.className,
        (eventRange.def.url || isDraggable) && classNames.cursorPointer,
        classNames.internalEvent,
        props.isMirror && classNames.internalEventMirror,
        isDraggable && classNames.internalEventDraggable,
        renderProps.isSelected && classNames.internalEventSelected,
        (renderProps.isStartResizable || renderProps.isEndResizable) && classNames.internalEventResizable,
      )}
      style={{
        '--fc-event-color': renderProps.color,
        '--fc-event-contrast-color': renderProps.contrastColor,
      }}
    >
      {(variant.hitClassName && renderProps.isSelected) ? <div className={variant.hitClassName} /> : null}
      {renderEventEdge('start', props, display, options)}
      <CustomContent<EventDisplayInfo>
        tag="div"
        className={joinClassNames(
          buildLayerClassName(options, ['event', ...display.layers], 'Inner', renderProps),
          !props.disableLiquid && classNames.liquid, // timegrid hack
          !props.disableZindexes && classNames.z0,
        )}
        renderProps={renderProps}
        generatorName="eventContent"
        generator={options.eventContent}
        fallback={renderInnerContent}
      />
      {renderEventEdge('end', props, display, options)}
    </Tag>
  )
})

// The "before" or "after" element: a resizer, or a decoration like an arrow. Null if it has neither
function renderEventEdge(
  edge: 'start' | 'end',
  props: ForegroundEventProps,
  display: EventDisplay,
  options: ViewOptionsRefined,
) {
  const { variant } = props
  const { renderProps } = display
  const isStart = edge === 'start'
  const className = buildLayerClassName(
    options,
    ['event', ...display.layers],
    isStart ? 'Before' : 'After',
    renderProps,
  )
  const content = variant.getEdgeContent?.(options, edge)
  const isResizable = isStart ? renderProps.isStartResizable : renderProps.isEndResizable

  if (!className && !content) {
    return null
  }

  return (
    <div
      className={joinClassNames(
        className,
        !props.disableZindexes && classNames.z1,
        isResizable && joinClassNames(
          variant.axis === 'y'
            ? (isStart ? classNames.cursorResizeT : classNames.cursorResizeB)
            : (isStart ? classNames.cursorResizeS : classNames.cursorResizeE),
          // these classnames required for dnd
          classNames.internalEventResizer,
          isStart ? classNames.internalEventResizerStart : classNames.internalEventResizerEnd,
        ),
      )}
    >
      {content && (
        <CustomContent<EventDisplayInfo>
          tag="div"
          style={DISPLAY_CONTENTS}
          attrs={ARIA_HIDDEN}
          renderProps={renderProps}
          generatorName={undefined}
          generator={content}
        />
      )}
      {Boolean(isResizable && renderProps.isSelected) && (
        <div className={classNames.hit} />
      )}
    </div>
  )
}

const DISPLAY_CONTENTS = { display: 'contents' }
const ARIA_HIDDEN = { 'aria-hidden': true }

// eventContent's default: the time and title
function renderInnerContent(innerProps: EventDisplayInfo) {
  return (
    <>
      {innerProps.timeText && (
        <div className={innerProps.timeClass}>{innerProps.timeText}</div>
      )}
      <div className={innerProps.titleClass}>
        {innerProps.event.title || <>&nbsp;</>}
      </div>
    </>
  )
}
