import { Duration } from '@fullcalendar/preact/public-api'
import {
  afterSize,
  debounce,
  getIsHeightAuto,
  RefMap,
  ScrollerSyncerInterface,
  type DateProfile,
  type InitialScroll,
  type ViewContext,
  useIsomorphicLayoutEffect,
} from '@fullcalendar/preact/protected-api'
import { type RefObject, useRef, useState } from 'react'
import { findEntityByCoord } from '../row-positioning'
import { createEntityId, type Group } from '../../resource/resource-hierarchy'
import { type Resource } from '../../resource/resource'
import { type TimelineDateProfile } from '../../timeline/timeline-date-profile'
import { type GenericLayout } from '../row-layout'
import { computeTimelineScrollX } from '../../timeline/timeline-positioning'
import { ESTIMATED_SLOT_WIDTH } from '../../timeline/slot-estimate'
import { Virtualizer } from '../virtual/virtualizer'
import { type WindowScrollTracker } from './useWindowScrollTracking'

// the resource the body is scrolled to, and where its row's bottom is above the viewport's top
export interface EntityScroll {
  entityId?: string
  fromBottom?: number
}

/*
What the layout computed in its latest render, for the handlers. Written during render, as the class
kept it on the instance, because the virtualizers (render-time caches) read it while rendering too
*/
export interface ResourceTimelineGeometry {
  props: TimeScrollGeometry
  bodyLayouts: GenericLayout<Resource | Group>[]
  bodyTops: Map<string, number> // keyed by createEntityId
  bodyHeights: Map<string, number> // keyed by createEntityId
  maxVScroll: number | undefined
  headerHeight: number | undefined // the layout's, for skipping re-renders that wouldn't change it
}

// what the time scroll's position depends on, from a render's props
export interface TimeScrollGeometry {
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  slotWidth: number | undefined
  maxHScroll: number | undefined
}

export interface ResourceTimelineSyncers {
  time: ScrollerSyncerInterface | null // horizontal: header, body, footer
  body: ScrollerSyncerInterface | null // vertical: spreadsheet body, time body
  spreadsheet: ScrollerSyncerInterface | null // horizontal: header, body, footer
}

export interface ResourceTimelineVirtualizers {
  row: Virtualizer<any>
  slot: Virtualizer<any>
  groupCols: Virtualizer<any>[]
  timeHeaders: Virtualizer<any>[]
}

export interface ResourceTimelineScrollInput {
  geometryRef: RefObject<ResourceTimelineGeometry> // written during render, read by the handlers
  syncers: ResourceTimelineSyncers // created by the layout's mount effect, which runs before this hook's
  virtualizers: ResourceTimelineVirtualizers
  windowTracker: WindowScrollTracker
  rerender: () => void // re-renders the layout now
  timeScroll: InitialScroll<Duration> // the view's. it applies the target; this records scrolls
  entityScroll: EntityScroll // the view's, which survives print. updated in place
  context: ViewContext
}

const DEFAULT_OWN_CELL_HEIGHT = 40
const ROW_HEIGHT_SAMPLE_SIZE = 30

/*
ResourceTimeline's scroll. Its targets are the view's, which survive print, where this layout
unmounts: the time target (timeScroll, a useInitialScroll, which applies it) and the entity target
(entityScroll, which this applies).

Time: every scroll but timeScroll's own (programmatic too, a scrollLeft assignment) records its
position right away, because the virtualizers read the target while rendering, and moves the slot and
time-header virtualizers, debounced. Entity: the resource at the scroll position, recorded when a body
scroll ends. While scrolling, row height changes above the viewport become "slack", so the content doesn't
jump, consumed when scrolling ends or reaches it. Owns the row height maps, which drive the slack, and
the height assumed for rows not measured yet.
See planning/phase-7-resource-timeline-plan.md
*/
export function useResourceTimelineScroll(input: ResourceTimelineScrollInput) {
  const inputRef = useRef(input) // assigned during render: the handlers also run from children's commits
  inputRef.current = input
  const isActiveRef = useRef(true) // until unmount. children report row heights from their layout effects

  const [ctrl] = useState(() => {
    const getIsVerticalScrolling = () => !getIsHeightAuto(inputRef.current.context.options)

    const ctrl = {
      currentTimeScroll: 0, // pixels
      scrollSlack: 0, // extra space added to rows above the viewport while scrolling. body scroller only
      queuedEntityScroll: false,
      isScrolling: false,
      currentEntityScroll: 0, // pixels
      afterRender: null as (() => void) | null, // a scroll waiting for the re-render the slack needs
      cutShortEntityScrollY: undefined as number | undefined, // see applyEntityScroll

      // Row heights
      // ---------------------------------------------------------------------------------------------

      // keyed by createEntityId
      // NOTE: ignoring deletes can cause memory issues if resources constantly change and have new keys
      // refactor in future. FWIW, TanStack Virtual doesn't garbage collect unnused dimensions either
      dataGridEntityInnerHeightMap: new RefMap<string, number>(
        (val, key, oldVal) => ctrl.handleSpreadsheetCellHeightChange(val, key, oldVal),
        /* ignoreDeletes = */ true,
      ),
      timeEntityInnerHeightMap: new RefMap<string, number>(
        (val, key, oldVal) => ctrl.handleTimeCellHeightChange(val, key, oldVal),
        /* ignoreDeletes = */ true,
      ),

      estimatedRowHeight: DEFAULT_OWN_CELL_HEIGHT, // the assumed height of rows not measured yet
      recentlyMeasuredRowKeys: [] as string[], // the last ROW_HEIGHT_SAMPLE_SIZE, oldest first

      // a row's height for layout: its taller cell, or the estimate for an unmeasured spreadsheet cell
      getRowHeight(entityKey: string): number {
        const entitySpreadsheetHeight = ctrl.dataGridEntityInnerHeightMap.current.get(entityKey) ?? ctrl.estimatedRowHeight

        // map doesn't contain group-column-cell heights, thus ||0
        // TODO: better use estimatedRowHeight
        const entityTimeHeight = ctrl.timeEntityInnerHeightMap.current.get(entityKey) || 0

        return Math.max(entitySpreadsheetHeight, entityTimeHeight)
      },

      /*
      Assumes unmeasured rows are as tall as the median of the rows measured most recently, so that the
      scroll height stays stable when rows are alike, and a scrollbar drag can track the pointer.
      Doesn't change during a scroll, when it would move rows that scrollSlack doesn't account for,
      except at the top, with no rows above to move. The layout's own first scroll, horizontally to
      scrollTime, counts as a scroll of the body too, and the rows can be measured during it, as in React.
      Doesn't change when the window scrolls, because the anchoring below only works on the body scroller.
      Called by render, before computing row heights
      */
      updateEstimatedRowHeight() {
        const { recentlyMeasuredRowKeys } = ctrl
        const { context, syncers } = inputRef.current
        const { options } = context

        if (
          options.virtualization &&
          getIsVerticalScrolling() &&
          (!ctrl.isScrolling || !syncers.body?.y) &&
          recentlyMeasuredRowKeys.length
        ) {
          const sortedHeights = recentlyMeasuredRowKeys.map((key) => Math.max(
            ctrl.dataGridEntityInnerHeightMap.current.get(key),
            ctrl.timeEntityInnerHeightMap.current.get(key) || 0,
          )).sort((a, b) => a - b)
          const estimatedRowHeight = sortedHeights[sortedHeights.length >> 1]

          if (estimatedRowHeight !== ctrl.estimatedRowHeight) {
            ctrl.estimatedRowHeight = estimatedRowHeight
            ctrl.queuedEntityScroll = true // keep the current row in place
          }
        }
      },

      // A row is as tall as its taller cell, so a cell's change in height is not the row's. An empty
      // lane, for example, is much shorter than its row, and has no effect on the row's height
      handleSpreadsheetCellHeightChange(val: number, key: string, oldVal: number | null) {
        const timeHeight = ctrl.timeEntityInnerHeightMap.current.get(key) || 0

        if (oldVal == null) {
          ctrl.recentlyMeasuredRowKeys.push(key)
          if (ctrl.recentlyMeasuredRowKeys.length > ROW_HEIGHT_SAMPLE_SIZE) {
            ctrl.recentlyMeasuredRowKeys.shift()
          }
        }

        ctrl.handleBodyRowHeightChange(
          key,
          Math.max(oldVal ?? ctrl.estimatedRowHeight, timeHeight),
          Math.max(val, timeHeight),
        )
      },

      handleTimeCellHeightChange(val: number, key: string, oldVal: number | null) {
        const spreadsheetHeight = ctrl.dataGridEntityInnerHeightMap.current.get(key) ?? ctrl.estimatedRowHeight

        ctrl.handleBodyRowHeightChange(
          key,
          Math.max(spreadsheetHeight, oldVal || 0),
          Math.max(spreadsheetHeight, val),
        )
      },

      // recomputes row positioning when a row's height changes
      handleBodyRowHeightChange(key: string, oldHeight: number, newHeight: number) {
        if (!isActiveRef.current) {
          return
        }

        const { geometryRef, syncers, rerender } = inputRef.current

        if (ctrl.isScrolling) {
          const scrollSlackDelta = oldHeight - newHeight
          if (scrollSlackDelta) {
            const topCoord = geometryRef.current.bodyTops.get(key)
            // Live scroll position, because currentEntityScroll lags when the browser clamps the
            // scroll after content shrinks, and its scroll event hasn't fired yet
            if (topCoord != null && topCoord < syncers.body.y) {
              if (getIsVerticalScrolling()) {
                ctrl.scrollSlack += scrollSlackDelta
              }
            }
          }
        } else {
          ctrl.queuedEntityScroll = true
        }

        afterSize(rerender)
      },

      // Entity scrolling
      // ---------------------------------------------------------------------------------------------

      handleAnyEntityScroll(scroll: number) {
        ctrl.currentEntityScroll = scroll
        updateVirtualizerScroll[0]()
      },

      // REQUESTED scroll by external systems (for the body scroller only, NOT window)
      handleResourceScrollRequest(resourceId: string) {
        const { entityScroll } = inputRef.current
        entityScroll.entityId = resourceId
        entityScroll.fromBottom = undefined

        // The resource might not be rendered yet, such as when added within batchRendering. Otherwise
        // render would virtualize rows around the requested scroll without ever applying it
        if (!ctrl.applyEntityScroll()) {
          ctrl.queuedEntityScroll = true
        }
      },

      // START vertical scroll (for the body scroller only, NOT window)
      handleEntityScrollStart() {
        ctrl.isScrolling = true
      },

      isCutShortEntityScroll(y: number): boolean {
        return ctrl.cutShortEntityScrollY !== undefined &&
          Math.abs(y - ctrl.cutShortEntityScrollY) < 1
      },

      // DURING vertical scroll (for the body scroller only, NOT window)
      handleEntityScroll(isDevice: boolean, scroll: number) {
        // The layout's own scroll to a cut-short position keeps its anchor (see applyEntityScroll). Any
        // other scroll drops it. Decided here, with the moving scroller's position: at scroll start, the
        // syncer hasn't picked that scroller yet
        if (isDevice || !ctrl.isCutShortEntityScroll(scroll)) {
          const { entityScroll } = inputRef.current
          ctrl.cutShortEntityScrollY = undefined
          entityScroll.entityId = undefined
          entityScroll.fromBottom = undefined
        }

        if (getIsVerticalScrolling()) {
          ctrl.handleAnyEntityScroll(scroll)

          // natural handler for vertical scroll, for either div or window scroll
          // if scrolls into slack area, move scroll to zero ASAP
          if (scroll < ctrl.scrollSlack) {
            ctrl.scrollSlack = 0
            ctrl.afterRender = () => {
              inputRef.current.syncers.body.scrollTo({ y: 0 })
            }
            inputRef.current.rerender()
          }
        }
      },

      // END vertical scroll (for the body scroller only, NOT window)
      handleEntityScrollEnd() {
        const { geometryRef, syncers, windowTracker, rerender } = inputRef.current
        ctrl.isScrolling = false

        if (!windowTracker.isTracking) {
          const { bodyLayouts, bodyTops, bodyHeights } = geometryRef.current
          const scroll = inputRef.current.entityScroll
          const y = syncers.body.y

          if (ctrl.isCutShortEntityScroll(y)) {
            // keep the anchor, and apply it again now that rows measured during the scroll have heights
            ctrl.queuedEntityScroll = true
          } else if (!y) {
            // If already at top, keep at top. Anchoring to the first row would hide any rows that are
            // later inserted above it
            scroll.entityId = undefined
            scroll.fromBottom = undefined
          } else {
            const coordRes = findEntityByCoord(
              bodyLayouts,
              bodyTops,
              bodyHeights,
              y,
              createEntityId,
            )

            if (coordRes) {
              const [entity, elTop, elHeight] = coordRes

              scroll.entityId = createEntityId(entity)
              scroll.fromBottom = elTop + elHeight - y
            }
          }

          // At scrolling end, convert scrollSlack into real scroll and zero out. The anchor above is
          // relative to the row, so it also holds if this rerender changes estimatedRowHeight
          if (ctrl.scrollSlack) {
            ctrl.scrollSlack = 0
            ctrl.queuedEntityScroll = true
          }

          // Virtualization always rerenders, because rows measured during the scroll can change
          // estimatedRowHeight. Otherwise, all rows are measured from the start
          if (ctrl.queuedEntityScroll || inputRef.current.context.options.virtualization) {
            rerender()
          }
        }
      },

      // returns whether applied
      applyEntityScroll(): boolean {
        const { geometryRef, syncers } = inputRef.current
        const requestedScrollTop = ctrl.computeRequestedEntityScroll(geometryRef.current)

        if (requestedScrollTop !== undefined) {
          const scrollTop = Math.min(geometryRef.current.maxVScroll, requestedScrollTop)

          // maxVScroll comes from the row heights known at render, which estimate rows not measured yet,
          // such as rows just added. If it cuts the scroll short, the scroll events this causes are the
          // layout's own: keep the anchor through them, and apply it again once more rows are measured.
          // See handleEntityScroll and handleEntityScrollEnd
          ctrl.cutShortEntityScrollY = scrollTop < requestedScrollTop ? scrollTop : undefined
          syncers.body.scrollTo({ y: scrollTop })
          return true
        }
        ctrl.cutShortEntityScrollY = undefined
        return false
      },

      // also used by render, for virtualization, with that render's geometry
      computeEntityScroll(
        geometry: Pick<ResourceTimelineGeometry, 'bodyTops' | 'bodyHeights' | 'maxVScroll'>,
      ): number | undefined {
        const requestedScrollTop = ctrl.computeRequestedEntityScroll(geometry)

        if (requestedScrollTop !== undefined) {
          return Math.min(geometry.maxVScroll, requestedScrollTop)
        }
      },

      // where the anchor wants the scroll, before clamping to maxVScroll
      computeRequestedEntityScroll(
        geometry: Pick<ResourceTimelineGeometry, 'bodyTops' | 'bodyHeights'>,
      ): number | undefined {
        const { bodyTops, bodyHeights } = geometry
        const { entityId, fromBottom } = inputRef.current.entityScroll

        if (entityId) {
          const top = bodyTops.get(entityId)
          const height = bodyHeights.get(entityId)

          if (top != null) {
            const bottom = top + height
            return fromBottom != null ?
              bottom - fromBottom : // pixels from bottom edge
              top + // just use top edge
                (top ? 1 : 0) // overcome top border
          }
        }
      },

      /*
      HACK for the queued entity scroll after a commit.
      Runs when a drag/resize starts, and clears the last recorded entity scroll
      */
      prepareHits() {
        const { entityScroll } = inputRef.current
        entityScroll.entityId = undefined
        entityScroll.fromBottom = undefined
        ctrl.cutShortEntityScrollY = undefined
      },

      // Time scrolling
      // ---------------------------------------------------------------------------------------------

      // any scroll, the user's or programmatic. timeScroll records a user's at its end too
      handleTimeScroll(_isDevice: boolean, x: number) {
        ctrl.currentTimeScroll = x

        // not timeScroll's own scroll to its target, which stays a time while the slot width is
        // estimated, to be projected again once it's measured. judged by where that scroll actually
        // left the scroller, which the browser may have clamped
        const { timeScroll } = inputRef.current
        const appliedPosition = timeScroll.getAppliedPosition()
        if (!appliedPosition || Math.abs(x - appliedPosition.x) >= 1) {
          timeScroll.setPosition({ x })
        }

        updateTimeVirtualizerScroll[0]()
      },

      /*
      Where the time target puts the time scroller, with a render's measurements. Also used by render,
      for the virtualizers. A reset that the render's date profile causes is applied in the view's
      effects, after this, so it's anticipated here
      */
      computeTimeScroll(geometry: TimeScrollGeometry): number | undefined {
        const { timeScroll, context } = inputRef.current
        const { options } = context
        const target = (options.scrollTimeReset && timeScroll.isResetPending(geometry.dateProfile))
          ? { logical: options.scrollTime }
          : timeScroll.getTarget()

        return computeTimelineScrollX(
          target,
          context.dateEnv,
          geometry.dateProfile,
          geometry.tDateProfile,
          geometry.slotWidth ?? ESTIMATED_SLOT_WIDTH,
          geometry.maxHScroll,
        )
      },
    }

    const updateVirtualizerScroll = debounce(() => {
      const scroll = ctrl.currentEntityScroll
      const { virtualizers } = inputRef.current

      virtualizers.row.handleScroll(scroll)

      for (const groupColVirtualizer of virtualizers.groupCols) {
        groupColVirtualizer.handleScroll(scroll)
      }
    }, 10)

    const updateTimeVirtualizerScroll = debounce(() => {
      const scrollX = ctrl.currentTimeScroll
      const { virtualizers } = inputRef.current

      virtualizers.slot.handleScroll(scrollX)
      for (const timeHeaderVirtualizer of virtualizers.timeHeaders) {
        timeHeaderVirtualizer.handleScroll(scrollX)
      }
    }, 10)

    return Object.assign(ctrl, {
      cancelDebounces() {
        updateVirtualizerScroll[1]()
        updateTimeVirtualizerScroll[1]()
      },
    })
  })

  // each mount, including a shown <Activity> and a Strict Mode replay. after the syncers are created
  useIsomorphicLayoutEffect(() => {
    const { syncers, context } = inputRef.current
    isActiveRef.current = true

    // the view's anchor: from before print, or a remount (<Activity>, a Strict Mode replay)
    ctrl.applyEntityScroll()

    const timeSyncer = syncers.time
    const bodySyncer = syncers.body
    timeSyncer.addScrollListener(ctrl.handleTimeScroll)
    bodySyncer.addScrollStartListener(ctrl.handleEntityScrollStart)
    bodySyncer.addScrollListener(ctrl.handleEntityScroll)
    bodySyncer.addScrollEndListener(ctrl.handleEntityScrollEnd)

    const { emitter } = context
    emitter.on('_resourceScrollRequest', ctrl.handleResourceScrollRequest)

    return () => {
      isActiveRef.current = false
      ctrl.cancelDebounces()

      // a scroll in progress won't get its end once the listeners are removed. when shown again
      // (<Activity>), rows are laid out from the scroll that's applied then, without slack
      ctrl.isScrolling = false
      ctrl.scrollSlack = 0

      timeSyncer.removeScrollListener(ctrl.handleTimeScroll)
      bodySyncer.removeScrollStartListener(ctrl.handleEntityScrollStart)
      bodySyncer.removeScrollListener(ctrl.handleEntityScroll)
      bodySyncer.removeScrollEndListener(ctrl.handleEntityScrollEnd)
      emitter.off('_resourceScrollRequest', ctrl.handleResourceScrollRequest)
    }
  }, [])

  // every commit after the first, like componentDidUpdate
  const hasCommittedRef = useRef(false)
  useIsomorphicLayoutEffect(() => {
    if (hasCommittedRef.current) {
      /*
      Unfortunately this will execute after auto-scroll finished but before scrollEnd can record
      the updated scroll positioning, causing a scroll-jump to the last recorded entityScroll.
      */
      if (ctrl.queuedEntityScroll) {
        ctrl.queuedEntityScroll = false
        ctrl.applyEntityScroll()
      }
    }
    hasCommittedRef.current = true

    // a scroll that waited for this render (the class's forceUpdate callback)
    const { afterRender } = ctrl
    if (afterRender) {
      ctrl.afterRender = null
      afterRender()
    }
  })

  return ctrl
}

export type ResourceTimelineScroll = ReturnType<typeof useResourceTimelineScroll>
