import classNames from '../styles.module.css'
import { type GridHandle, type Place } from '../fullgrid'
import { Emitter } from '../util/Emitter'
import { createScrollListener, type ScrollListener } from './ScrollListener'
import { ScrollerInterface, type ScrollCoords } from './scroller-types'

const attachedGrids = new Set<GridHandle>()

// the elements that scroll within grids on the page, wherever they are
export function getGridScrollports(): HTMLElement[] {
  return Array.from(attachedGrids).flatMap((grid) => grid.scrollports())
}

export interface GridScroller extends ScrollerInterface {
  attach(grid: GridHandle | null): void // null when the grid goes away
  getRow(): ScrollCoords // the one at the top
  addScrollStartListener(handler: (isDevice: boolean) => void): void
  removeScrollStartListener(handler: (isDevice: boolean) => void): void
  // isResize: the grid moved because of a new size, like a browser clamps a scroll position
  addScrollListener(handler: (isDevice: boolean, scroll: number, isResize: boolean) => void): void
  removeScrollListener(handler: (isDevice: boolean, scroll: number, isResize: boolean) => void): void
}

/*
A FullGrid's scroll position, in the form the rest of the calendar uses. `x` is a pane's position and
`y` a section's, each shared by every element that shows it. Listeners can be added before the grid is
ready. Without a grid it stays where it last was, at first the start
*/
export function createGridScroller(place: { pane?: string, section?: string }): GridScroller {
  const emitter: Emitter<{
    scrollStart: (isDevice: boolean) => void
    scroll: (isDevice: boolean, scroll: number, isResize: boolean) => void
    scrollEnd: (isDevice: boolean) => void
  }> = new Emitter()
  let grid: GridHandle | null = null
  let listener: ScrollListener | null = null

  const isOurs = (event: Place) => (
    (event.pane !== undefined && event.pane === place.pane) ||
    (event.section !== undefined && event.section === place.section)
  )
  let lastPosition = 0
  let scrolledPosition = 0 // without the moves that a new size caused since
  let isResize = true // whether every move not reported yet was one
  let isEnding = false // while telling where a user's scroll ended
  const getPosition = () => isEnding ? scrolledPosition : grid ? grid.position(place) : lastPosition

  return {
    attach(newGrid) {
      listener?.emitter.off('scrollEnd') // its timers can outlive it
      listener?.destroy()
      lastPosition = getPosition()
      attachedGrids.delete(grid)
      grid = newGrid

      if (grid) {
        attachedGrids.add(grid)
      }
      listener = newGrid && createScrollListener(newGrid.root, {
        // resizing a pane isn't scrolling
        isScrollTarget: (el) => !el.closest(`.${classNames.internalPaneResizer}`),
        watch(handler) {
          let isQueued = false

          // The grid reports a move while making it, maybe within a commit. Like a native scroll event,
          // tell others once they've finished their own part of it
          return newGrid.onScroll((event) => {
            if (isOurs(event)) {
              isResize &&= event.resized

              if (!event.resized) {
                scrolledPosition = event.position
              } else if (place.pane !== undefined) {
                listener?.endScroll() // where the user left it
              }

              if (!isQueued) {
                isQueued = true
                queueMicrotask(() => {
                  isQueued = false
                  if (grid === newGrid) {
                    handler(isResize)
                  }
                  isResize = true
                })
              }
            }
          })
        },
      })
      if (listener) {
        listener.emitter.on('scrollStart', (isDevice) => emitter.trigger('scrollStart', isDevice))
        listener.emitter.on('scroll', (isDevice) => emitter.trigger('scroll', isDevice, getPosition(), isResize))
        listener.emitter.on('scrollEnd', (isDevice) => {
          // A new size can stop it from scrolling that far, for a while. The user still left it there
          isEnding = isDevice && place.pane !== undefined
          emitter.trigger('scrollEnd', isDevice)
          isEnding = false
        })
      }
    },
    get x() {
      return place.pane === undefined ? 0 : getPosition()
    },
    get y() {
      return place.section === undefined ? 0 : getPosition()
    },
    getRow() {
      return grid?.firstRow(place) || {}
    },
    scrollTo(coords) {
      grid?.scrollTo({ ...place, ...coords })
    },
    addScrollStartListener(handler) {
      emitter.on('scrollStart', handler)
    },
    removeScrollStartListener(handler) {
      emitter.off('scrollStart', handler)
    },
    addScrollListener(handler) {
      emitter.on('scroll', handler)
    },
    removeScrollListener(handler) {
      emitter.off('scroll', handler)
    },
    addScrollEndListener(handler) {
      emitter.on('scrollEnd', handler)
    },
    removeScrollEndListener(handler) {
      emitter.off('scrollEnd', handler)
    },
  }
}
