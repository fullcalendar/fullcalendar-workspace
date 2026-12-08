import { EventVariant } from './ForegroundEvent'
import classNames from '../../styles.module.css'

// the foreground event variants: how each differs, as data

// DayGrid block events, the TimeGrid all-day row, Timeline
export const rowEventVariant: EventVariant = {
  layers: ['blockEvent', 'rowEvent'],
  className: classNames.flexRow,
  axis: 'x',
  hitClassName: classNames.hitY,
  getTitleClassName: (options) => options.rowEventTitleSticky ? classNames.stickyS : undefined,
  getEdgeContent: (options, edge) => edge === 'start' ? options.rowEventBeforeContent : options.rowEventAfterContent,
}

// TimeGrid timed events
export const columnEventVariant: EventVariant = {
  layers: ['blockEvent', 'columnEvent'],
  className: classNames.flexCol,
  axis: 'y',
  hitClassName: classNames.hitX,
  getTitleClassName: (options) => options.columnEventTitleSticky ? classNames.stickyT : undefined,
}

// List view, DayGrid dot events
export const listItemEventVariant: EventVariant = {
  layers: ['listItemEvent'],
  className: classNames.flexRow,
  axis: 'x',
}
