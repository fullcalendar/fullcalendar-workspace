import { type RefObject, useRef, useState } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { RefMap } from '../util/RefMap'
import { debounce } from '../util/debounce'
import { afterSize } from '../layout/resize-observer'
import { findRowAt } from './findRowAt'
import type { ScrollerSyncerInterface } from './scroller-types'
import type { Virtualizer } from './virtualizer'
import type { WindowScrollTracker } from './useWindowScrollTracking'

export interface RowAnchor {
  key?: string
  fromBottom?: number
}

export interface GridGeometry {
  rowModel: { rows: { key: string }[], indexByKey: Map<string, number> }
  heights: number[]
  tops: number[]
  maxVScroll: number | undefined
}

export interface GridVirtualizers {
  row: Virtualizer<any>
  slot: Virtualizer<any>
  groupCols: Virtualizer<any>[]
  headers: Virtualizer<any>[]
}

interface GridScrollInput {
  geometryRef: RefObject<GridGeometry>
  syncers: { body: ScrollerSyncerInterface | null, main: ScrollerSyncerInterface | null }
  virtualizers: GridVirtualizers
  windowTracker: WindowScrollTracker
  rerender: () => void
  anchor: RowAnchor
  virtual: boolean
  bounded: boolean
  onHorizontalScroll: (x: number) => void
}

const DEFAULT_OWN_CELL_HEIGHT = 40
const ROW_HEIGHT_SAMPLE_SIZE = 30

/*
A scroll in flight absorbs changes above the viewport as slack. At its end we save the
visible row and offset, clear slack and project that anchor through the next layout.
The host keeps the anchor across remounts and translates horizontal positions.
*/
export function useGridScroll(input: GridScrollInput) {
  const inputRef = useRef(input) // assigned during render: the handlers also run from children's commits
  inputRef.current = input
  const isActiveRef = useRef(true) // until unmount. children report row heights from their layout effects

  const [ctrl] = useState(() => {
    let tentative = new Map<string, number>()
    const getIsVerticalScrolling = () => inputRef.current.bounded

    const ctrl = {
      currentHorizontalScroll: 0, // pixels
      scrollSlack: 0, // extra space added to rows above the viewport while scrolling. body scroller only
      queuedRowScroll: false,
      isScrolling: false,
      currentRowScroll: 0, // pixels
      afterRender: null as (() => void) | null, // a scroll waiting for the re-render the slack needs
      cutShortRowScrollY: undefined as number | undefined, // see applyRowScroll

      // Row heights
      // ---------------------------------------------------------------------------------------------

      // keyed by stable row identity
      // NOTE: ignoring deletes can cause memory issues if rows constantly change and have new keys
      // refactor in future. FWIW, TanStack Virtual doesn't garbage collect unnused dimensions either
      labelHeights: new RefMap<string, number>(
        (val, key, oldVal) => ctrl.handleLabelHeightChange(val, key, oldVal),
        /* ignoreDeletes = */ true,
      ),
      laneBorders: new RefMap<string, number>(() => afterSize(inputRef.current.rerender), true),
      laneHeights: new RefMap<string, number>(
        (val, key, oldVal) => ctrl.handleLaneHeightChange(val, key, oldVal),
        /* ignoreDeletes = */ true,
      ),

      estimatedRowHeight: DEFAULT_OWN_CELL_HEIGHT, // the assumed height of rows not measured yet
      recentlyMeasuredRowKeys: [] as string[], // the last ROW_HEIGHT_SAMPLE_SIZE, oldest first

      // Natural lanes report through laneHeights. Computed lanes supply their
      // minimum here, before the row solver runs, without a second commit.
      sizeLanes<Row extends { key: string }>(
        rows: Row[],
        measure: (row: Row) => { minHeight: number, settled: boolean } | undefined | false,
      ) {
        const next = new Map<string, number>()
        for (const row of rows) {
          const { key } = row
          const lane = measure(row)
          if (!lane && !tentative.has(key)) {
            continue
          }

          const oldHeight = ctrl.getRowHeight(key)
          const retained = ctrl.laneHeights.current.get(key)
          let height = retained ?? 0
          if (lane) {
            const border = ctrl.laneBorders.current.get(key)
            const required = lane.minHeight + (border ?? 0)
            if (lane.settled && border != null) {
              height = required
              ctrl.laneHeights.current.set(key, height)
            } else {
              height = Math.max(retained ?? ctrl.estimatedRowHeight, required)
              next.set(key, height)
            }
          }
          const newHeight = Math.max(height, ctrl.labelHeights.current.get(key) ?? ctrl.estimatedRowHeight)
          if (newHeight !== oldHeight) {
            ctrl.adjustAnchor(key, oldHeight - newHeight)
          }
        }
        tentative = next
      },

      getRowHeight(key: string): number {
        return Math.max(
          ctrl.labelHeights.current.get(key) ?? ctrl.estimatedRowHeight,
          tentative.get(key) ?? ctrl.laneHeights.current.get(key) ?? 0,
        )
      },

      /*
      Assumes unmeasured rows are as tall as the median of the rows measured most recently, so that the
      scroll height stays stable when rows are alike, and a scrollbar drag can track the pointer.
      Doesn't change during a scroll, when it would move rows that scrollSlack doesn't account for,
      except at the pinned top where no row can move above it. The initial horizontal
      scroll can overlap the first measurements there.
      Doesn't change when the window scrolls, because the anchoring below only works on the body scroller.
      Called by render, before computing row heights
      */
      updateEstimatedRowHeight() {
        const { recentlyMeasuredRowKeys } = ctrl
        const { virtual, syncers } = inputRef.current

        if (
          virtual &&
          getIsVerticalScrolling() &&
          (!ctrl.isScrolling || !syncers.body?.y) &&
          recentlyMeasuredRowKeys.length
        ) {
          const sortedHeights = recentlyMeasuredRowKeys
            .filter(key => !tentative.has(key) && ctrl.laneHeights.current.has(key))
            .map(ctrl.getRowHeight)
            .sort((a, b) => a - b)
          if (!sortedHeights.length) {
            return
          }
          const estimatedRowHeight = sortedHeights[sortedHeights.length >> 1]

          if (estimatedRowHeight !== ctrl.estimatedRowHeight) {
            ctrl.estimatedRowHeight = estimatedRowHeight
            ctrl.queuedRowScroll = true // keep the current row in place
          }
        }
      },

      // A row is as tall as its taller cell, so a cell's change in height is not the row's. An empty
      // lane, for example, is much shorter than its row, and has no effect on the row's height
      handleLabelHeightChange(val: number, key: string, oldVal: number | null) {
        const laneHeight = tentative.get(key) ?? ctrl.laneHeights.current.get(key) ?? 0

        if (oldVal == null) {
          ctrl.recentlyMeasuredRowKeys.push(key)
          if (ctrl.recentlyMeasuredRowKeys.length > ROW_HEIGHT_SAMPLE_SIZE) {
            ctrl.recentlyMeasuredRowKeys.shift()
          }
        }

        ctrl.handleBodyRowHeightChange(
          key,
          Math.max(oldVal ?? ctrl.estimatedRowHeight, laneHeight),
          Math.max(val, laneHeight),
        )
      },

      handleLaneHeightChange(val: number, key: string, oldVal: number | null) {
        const labelHeight = ctrl.labelHeights.current.get(key) ?? ctrl.estimatedRowHeight

        ctrl.handleBodyRowHeightChange(
          key,
          Math.max(labelHeight, oldVal || 0),
          Math.max(labelHeight, val),
        )
      },

      // recomputes row positioning when a row's height changes
      handleBodyRowHeightChange(key: string, oldHeight: number, newHeight: number) {
        if (!isActiveRef.current) {
          return
        }

        ctrl.adjustAnchor(key, oldHeight - newHeight)
        afterSize(inputRef.current.rerender)
      },

      adjustAnchor(key: string, delta: number) {
        const { geometryRef, syncers } = inputRef.current
        if (!ctrl.isScrolling) {
          ctrl.queuedRowScroll = true
        } else if (delta && getIsVerticalScrolling()) {
          const { rowModel, tops } = geometryRef.current
          const index = rowModel.indexByKey.get(key)
          // Use the live position. A browser clamp can precede the scroll event.
          if (index != null && tops[index] < syncers.body.y) {
            ctrl.scrollSlack += delta
          }
        }
      },

      // Row scrolling
      // ---------------------------------------------------------------------------------------------

      handleAnyRowScroll(scroll: number) {
        ctrl.currentRowScroll = scroll
        updateVirtualizerScroll[0]()
      },

      // REQUESTED scroll by external systems (for the body scroller only, NOT window)
      scrollToRow(key: string) {
        const { anchor } = inputRef.current
        anchor.key = key
        anchor.fromBottom = undefined

        // The row might not be rendered yet, such as when added within batchRendering. Otherwise
        // render would virtualize rows around the requested scroll without ever applying it
        if (!ctrl.applyRowScroll()) {
          ctrl.queuedRowScroll = true
        }
      },

      // START vertical scroll (for the body scroller only, NOT window)
      handleRowScrollStart() {
        ctrl.isScrolling = true
      },

      isCutShortRowScroll(y: number): boolean {
        return ctrl.cutShortRowScrollY !== undefined &&
          Math.abs(y - ctrl.cutShortRowScrollY) < 1
      },

      // DURING vertical scroll (for the body scroller only, NOT window)
      handleRowScroll(isDevice: boolean, scroll: number) {
        // The layout's own scroll to a cut-short position keeps its anchor (see applyRowScroll). Any
        // other scroll drops it. Decided here, with the moving scroller's position: at scroll start, the
        // syncer hasn't picked that scroller yet
        if (isDevice || !ctrl.isCutShortRowScroll(scroll)) {
          const { anchor } = inputRef.current
          ctrl.cutShortRowScrollY = undefined
          anchor.key = undefined
          anchor.fromBottom = undefined
        }

        if (getIsVerticalScrolling()) {
          ctrl.handleAnyRowScroll(scroll)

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
      handleRowScrollEnd() {
        const { geometryRef, syncers, windowTracker, rerender } = inputRef.current
        ctrl.isScrolling = false

        if (!windowTracker.isTracking) {
          const { rowModel, heights, tops } = geometryRef.current
          const scroll = inputRef.current.anchor
          const y = syncers.body.y

          if (ctrl.isCutShortRowScroll(y)) {
            // keep the anchor, and apply it again now that rows measured during the scroll have heights
            ctrl.queuedRowScroll = true
          } else if (!y) {
            // If already at top, keep at top. Anchoring to the first row would hide any rows that are
            // later inserted above it
            scroll.key = undefined
            scroll.fromBottom = undefined
          } else {
            const rowIndex = findRowAt(heights, tops, y, rowModel.rows, ctrl.laneBorders.current)

            if (rowIndex >= 0) {
              scroll.key = rowModel.rows[rowIndex].key
              scroll.fromBottom = tops[rowIndex] + heights[rowIndex] - y
            }
          }

          // At scrolling end, convert scrollSlack into real scroll and zero out. The anchor above is
          // relative to the row, so it also holds if this rerender changes estimatedRowHeight
          if (ctrl.scrollSlack) {
            ctrl.scrollSlack = 0
            ctrl.queuedRowScroll = true
          }

          // Virtualization always rerenders, because rows measured during the scroll can change
          // estimatedRowHeight. Otherwise, all rows are measured from the start
          if (ctrl.queuedRowScroll || inputRef.current.virtual) {
            rerender()
          }
        }
      },

      // returns whether applied
      applyRowScroll(): boolean {
        const { geometryRef, syncers } = inputRef.current
        const requestedScrollTop = ctrl.computeRequestedRowScroll(geometryRef.current)

        if (requestedScrollTop !== undefined) {
          const scrollTop = Math.min(geometryRef.current.maxVScroll, requestedScrollTop)

          // maxVScroll comes from the row heights known at render, which estimate rows not measured yet,
          // such as rows just added. If it cuts the scroll short, the scroll events this causes are the
          // layout's own: keep the anchor through them, and apply it again once more rows are measured.
          // See handleRowScroll and handleRowScrollEnd
          ctrl.cutShortRowScrollY = scrollTop < requestedScrollTop ? scrollTop : undefined
          syncers.body.scrollTo({ y: scrollTop })
          return true
        }
        ctrl.cutShortRowScrollY = undefined
        return false
      },

      // also used by render, for virtualization, with that render's geometry
      computeRowScroll(
        geometry: Pick<GridGeometry, 'rowModel' | 'heights' | 'tops' | 'maxVScroll'>,
      ): number | undefined {
        const requestedScrollTop = ctrl.computeRequestedRowScroll(geometry)

        if (requestedScrollTop !== undefined) {
          return Math.min(geometry.maxVScroll, requestedScrollTop)
        }
      },

      // where the anchor wants the scroll, before clamping to maxVScroll
      computeRequestedRowScroll(
        geometry: Pick<GridGeometry, 'rowModel' | 'heights' | 'tops'>,
      ): number | undefined {
        const { rowModel, heights, tops } = geometry
        const { key, fromBottom } = inputRef.current.anchor
        const rowIndex = key != null ? rowModel.indexByKey.get(key) : undefined

        if (rowIndex != null) { // shown
          const top = tops[rowIndex]

          // A group's key leads to its first row once the group is a column. An anchor recorded on the
          // group's own header row then has a distance from that row's bottom, which means nothing here
          return fromBottom != null && rowModel.rows[rowIndex].key === key ?
            top + heights[rowIndex] - fromBottom : // pixels from bottom edge
            top + // just use top edge
              (top ? 1 : 0) // overcome top border
        }
      },

      /*
      HACK for the queued entity scroll after a commit.
      Runs when a drag/resize starts, and clears the last recorded entity scroll
      */
      prepareHits() {
        const { anchor } = inputRef.current
        anchor.key = undefined
        anchor.fromBottom = undefined
        ctrl.cutShortRowScrollY = undefined
      },

      // Horizontal scrolling
      // ---------------------------------------------------------------------------------------------

      // any scroll, the user's or programmatic. the host records logical requests
      handleHorizontalScroll(_isDevice: boolean, x: number) {
        ctrl.currentHorizontalScroll = x

        inputRef.current.onHorizontalScroll(x)
        updateHorizontalVirtualizerScroll[0]()
      },

    }

    const updateVirtualizerScroll = debounce(() => {
      const scroll = ctrl.currentRowScroll
      const { virtualizers } = inputRef.current

      virtualizers.row.handleScroll(scroll)

      for (const groupColVirtualizer of virtualizers.groupCols) {
        groupColVirtualizer.handleScroll(scroll)
      }
    }, 10)

    const updateHorizontalVirtualizerScroll = debounce(() => {
      const scrollX = ctrl.currentHorizontalScroll
      const { virtualizers } = inputRef.current

      virtualizers.slot.handleScroll(scrollX)
      for (const headerVirtualizer of virtualizers.headers) {
        headerVirtualizer.handleScroll(scrollX)
      }
    }, 10)

    return Object.assign(ctrl, {
      cancelDebounces() {
        updateVirtualizerScroll[1]()
        updateHorizontalVirtualizerScroll[1]()
      },
    })
  })

  // each mount, including a shown <Activity> and a Strict Mode replay. after the syncers are created
  useIsomorphicLayoutEffect(() => {
    const { syncers } = inputRef.current
    isActiveRef.current = true

    // the view's anchor: from before print, or a remount (<Activity>, a Strict Mode replay)
    ctrl.applyRowScroll()

    const mainSyncer = syncers.main
    const bodySyncer = syncers.body
    mainSyncer.addScrollListener(ctrl.handleHorizontalScroll)
    bodySyncer.addScrollStartListener(ctrl.handleRowScrollStart)
    bodySyncer.addScrollListener(ctrl.handleRowScroll)
    bodySyncer.addScrollEndListener(ctrl.handleRowScrollEnd)

    return () => {
      isActiveRef.current = false
      ctrl.cancelDebounces()

      // a scroll in progress won't get its end once the listeners are removed. when shown again
      // (<Activity>), rows are laid out from the scroll that's applied then, without slack
      ctrl.isScrolling = false
      ctrl.scrollSlack = 0

      mainSyncer.removeScrollListener(ctrl.handleHorizontalScroll)
      bodySyncer.removeScrollStartListener(ctrl.handleRowScrollStart)
      bodySyncer.removeScrollListener(ctrl.handleRowScroll)
      bodySyncer.removeScrollEndListener(ctrl.handleRowScrollEnd)
    }
  }, [])

  // every commit after the first, like componentDidUpdate
  const hasCommittedRef = useRef(false)
  useIsomorphicLayoutEffect(() => {
    if (hasCommittedRef.current) {
      /*
      Unfortunately this will execute after auto-scroll finished but before scrollEnd can record
      the updated scroll positioning, causing a scroll-jump to the last recorded anchor.
      */
      if (ctrl.queuedRowScroll) {
        ctrl.queuedRowScroll = false
        ctrl.applyRowScroll()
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
