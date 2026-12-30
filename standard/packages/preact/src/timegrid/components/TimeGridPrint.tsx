import { useViewContext } from '../../context/useViewContext'
import { generateClassName } from '../../render-hook/render-hook-types'
import classNames from '../../styles.module.css'
import { computeTimeGridPrintMode } from '../print-mode'
import { ESTIMATED_SLAT_HEIGHT } from '../slat-estimate'
import { TimeGridSlatHeader } from './TimeGridSlatHeader'
import { renderTimeGridCols, type TimeGridColsProps } from './TimeGridCols'

interface TimeGridPrintProps extends Omit<TimeGridColsProps, 'isStack'> {
  axisWidth: number | undefined
}

// Keep the all-day row and nonrepeating headers mounted. Only the timed
// body changes to native columns. Reuse the screen's measured slat scale.
export function TimeGridPrint(props: TimeGridPrintProps) {
  const { options, pluginHooks } = useViewContext()
  const { PrintLanes } = pluginHooks.printRenderer
  const isStack = computeTimeGridPrintMode(true, options.eventPrintLayout) === 'stack'
  const slatHeight = props.slatHeight ?? ESTIMATED_SLAT_HEIGHT

  return (
    <PrintLanes
      axisWidth={props.axisWidth ?? 0}
      dividerClass={generateClassName(options.slotHeaderDividerClass, {
        inTableHeader: false,
        options: { dayMinWidth: options.dayMinWidth },
      })}
      axis={isStack ? <div className={classNames.srOnly}>{options.timedText}</div> : props.axis.slats.map(({ key, ...slat }, index) => (
        <div key={key} className={classNames.noShrink} style={{ height: slatHeight }}>
          <TimeGridSlatHeader
            {...slat}
            borderTop={Boolean(index)}
            isNarrow={props.cellIsNarrow}
            height={slatHeight}
          />
        </div>
      ))}
      height={isStack ? undefined : props.axis.slats.length * slatHeight}
      lanes={renderTimeGridCols({ ...props, isStack, slatHeight, colWidth: undefined })}
    />
  )
}
