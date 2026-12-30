import { EventDisplay, EventLayer, buildLayerClassName, useEventDisplay } from './useEventDisplay'
import { memo } from 'react'
import { DateFormatter } from '../../datelib/formatting-interface'
import { PlainMs } from '../../datelib/marker'
import { EventRenderRange } from '../../event-segs/event-ranges'
import { ElRef } from '../../render-hook/el-props'
import { useInKeyboardGrid } from '../../context/keyboard-grid'
import { useViewContext } from '../../context/useViewContext'
import { Dictionary } from '../../util/object'
import { ViewOptionsRefined } from '../../options/options'
import { EventDisplayInfo } from './event-display-info'
import { useEventElRef } from './useEventElRef'
import { getRevision } from '../../api/live-api'
import { CustomContent, hasCustomRenderingHandler } from '../../render-hook/CustomContent'
import { generateClassName } from '../../render-hook/render-hook-types'
import { joinClassNames } from '../../util/html'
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
  slicedStart?: PlainMs // view-sliced timed/whole-day span
  slicedEnd?: PlainMs // view-sliced timed/whole-day span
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
  edgeContentNames?: ['rowEventBeforeContent', 'rowEventAfterContent'] // the start and end edges' content options
}

export const ForegroundEvent = memo(function ForegroundEvent(props: ForegroundEventProps) {
  const context = useViewContext()
  const { options } = context
  const { variant, eventRange } = props
  // even without an action, so each can be read. mirrors are only for the eye
  const isUntabbable = useInKeyboardGrid() || props.isMirror
  const display = useEventDisplay(props, variant.layers, variant.getTitleClassName?.(options), context)
  const { renderProps, isDraggable } = display
  // its mount hooks run after <CustomContent>'s layout effects, so the content is inside the element
  const handleElRef = useEventElRef(
    eventRange, options.eventDidMount, options.eventWillUnmount, renderProps, props.elRef,
  )

  const Tag = display.tag as any

  return (
    <Tag
      {...props.attrs}
      {...display.attrs}
      {...(isUntabbable && UNTABBABLE_ATTRS)}
      // HACK because this event-element gets attached to root during some dragging
      dir={(props.isDragging && options.direction === 'rtl') ? 'rtl' : undefined}
      ref={handleElRef}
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
        revision={getRevision(renderProps)}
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
  const contentName = variant.edgeContentNames?.[isStart ? 0 : 1]
  const content = contentName ? options[contentName] : undefined
  // a UI-framework slot/template counts as content too
  const hasContent = Boolean(content) || hasCustomRenderingHandler(contentName, options)
  const isResizable = isStart ? renderProps.isStartResizable : renderProps.isEndResizable

  if (!className && !hasContent) {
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
      {hasContent && (
        <CustomContent<EventDisplayInfo>
          tag="div"
          style={DISPLAY_CONTENTS}
          attrs={ARIA_HIDDEN}
          renderProps={renderProps}
          revision={getRevision(renderProps)}
          generatorName={contentName}
          generator={content}
        />
      )}
      {Boolean(isResizable && renderProps.isSelected) && (
        <div className={classNames.hit} />
      )}
    </div>
  )
}

const UNTABBABLE_ATTRS = { tabIndex: -1 }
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
