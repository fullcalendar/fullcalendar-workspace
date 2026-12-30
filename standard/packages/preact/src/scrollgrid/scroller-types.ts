export interface ScrollCoords {
  x?: number
  y?: number
  // a FullGrid's row, and how far below the top of the viewport it starts
  row?: string
  offset?: number
}

// a scroll container's API
export interface ScrollerInterface {
  x: number
  y: number
  scrollTo(coords: ScrollCoords): void
  addScrollStartListener(handler: () => void): void
  removeScrollStartListener(handler: () => void): void
  addScrollEndListener(handler: (isDevice: boolean) => void): void
  removeScrollEndListener(handler: (isDevice: boolean) => void): void
}
