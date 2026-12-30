import { computeElIsRtl } from './dom-manip'

export function getNormalizedScrollX(el: HTMLElement): number {
  const { scrollLeft } = el
  const isRtl = computeElIsRtl(el)
  return isRtl ? convertRtlScrollX(scrollLeft, el) : scrollLeft
}

export function setNormalizedScrollX(el: HTMLElement, x: number): void {
  const isRtl = computeElIsRtl(el)
  el.scrollLeft = isRtl ? convertRtlScrollX(x, el) : x
}

// Converting between native offsets and distance from the right is its own inverse.
export function convertRtlScrollX(scrollLeft: number, el: HTMLElement): number {
  switch (getRtlScrollerSystem()) {
    case 'positive':
      return el.scrollWidth - el.clientWidth - scrollLeft
    case 'negative':
      return -scrollLeft
  }
  return scrollLeft
}

// Detection
// -------------------------------------------------------------------------------------------------

type RtlScrollerSystem = 'positive' | 'negative' | 'reverse'

let _rtlScrollerSystem: RtlScrollerSystem | undefined

function getRtlScrollerSystem(): RtlScrollerSystem {
  return _rtlScrollerSystem || (_rtlScrollerSystem = detectRtlScrollerSystem())
}

function detectRtlScrollerSystem(): RtlScrollerSystem {
  let el = document.createElement('div')
  el.style.position = 'absolute'
  el.style.top = '-1000px'
  el.style.width = '100px' // must be at least the side of scrollbars or you get inaccurate values (#7335)
  el.style.height = '100px' // "
  el.style.overflow = 'scroll'
  el.style.direction = 'rtl'

  let innerEl = document.createElement('div')
  innerEl.style.width = '200px'
  innerEl.style.height = '200px'

  el.appendChild(innerEl)
  document.body.appendChild(el)

  let system: RtlScrollerSystem
  if (el.scrollLeft > 0) {
    system = 'positive' // scroll is a positive number from the left edge
  } else {
    el.scrollLeft = 50
    if (el.scrollLeft > 0) {
      system = 'reverse' // scroll is a positive number from the right edge
    } else {
      system = 'negative' // scroll is a negative number from the right edge
    }
  }

  el.remove()

  return system
}
