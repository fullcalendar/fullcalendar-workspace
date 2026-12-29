// Keep the Preact exports used by FullCalendar and its vanilla and Scheduler builds.
export * from 'preact'
// by name: Rollup can't tell which of two external modules a name comes from through two `export *`s
export {
  useState, useReducer, useEffect, useLayoutEffect, useRef, useImperativeHandle, useMemo, useCallback,
  useContext, useDebugValue, useErrorBoundary, useId,
} from 'preact/hooks'

export { createPortal, flushSync, forwardRef, memo } from 'preact/compat'
export { createRoot } from 'preact/compat/client'
