import { type GridColumnGroup } from '@fullcalendar/preact/protected-api'
import { TimelineDateProfile } from './timeline-date-profile'

/*
A timeline's slots, as the columns of a FullGrid pane. All of them are equally wide, except for a last one
that the range ends within: 5 days in slots of 2 days are 2.5 slots
*/
export function buildSlotColumns(
  { slots, slotCnt }: Pick<TimelineDateProfile, 'slots' | 'slotCnt'>,
  slotMinWidth: number | undefined, // undefined until the labels are measured
  canvasWidth?: number, // assigns their width
): GridColumnGroup<any>['columns'] {
  if (!slots.length) { // each starts on a hidden day
    return [{ id: 'none', width: { min: 0, grow: 1 } }]
  }

  const buildWidth = (portion: number) => canvasWidth != null
    ? canvasWidth / slotCnt * portion
    : { min: slotMinWidth != null ? slotMinWidth * portion : undefined, grow: portion }

  const width = buildWidth(1)
  const lastPortion = slotCnt - (slots.length - 1)

  return slots.map(({ key }, i) => ({
    id: key,
    width: (i === slots.length - 1 && lastPortion > 0 && lastPortion < 1) ? buildWidth(lastPortion) : width,
  }))
}
