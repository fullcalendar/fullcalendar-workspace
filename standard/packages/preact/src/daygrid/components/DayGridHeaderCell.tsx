import { joinClassNames } from '../../util/html'
import { getRevision } from '../../api/live-api'
import { CustomContent } from '../../render-hook/CustomContent'
import { renderText, generateClassName } from '../../render-hook/render-hook-types'
import { useDateEnv } from '../../context/useGranularContexts'
import { useRenderHookEl } from '../../render-hook/useRenderHookEl'
import { useReportedSize } from '../../layout/useReportedSize'
import { memoize } from '../../util/memoize'
import { COL_BORDER_WIDTH } from '../../layout/border-widths'
import { memo, useState, type CSSProperties } from 'react'
import { BaseDayHeaderData, CellDataConfig, CellRenderConfig } from '../../day-table/header-tier'
import { dayHeaderMicroFormat } from '../../day-table/day-header-format'
import classNames from '../../styles.module.css'
import { DateFormatter, DateTimeFormatPartWithWeek } from '../../datelib/formatting-interface'
import { PlainMs } from '../../datelib/marker'
import { joinDateTimeFormatParts } from '../../datelib/formatting-utils'
import { findDayNumberText, findMonthText, findWeekdayText } from '../../util/date-format'

export interface DayGridHeaderCellProps<BaseRenderProps, RenderProps> {
  renderConfig: CellRenderConfig<BaseRenderProps, RenderProps>
  dataConfig: CellDataConfig<BaseRenderProps>
  borderStart: boolean
  colWidth?: number
  viewportWidth?: number
  cellIsNarrow: boolean
  cellIsMicro: boolean
  rowLevel: number
}

function DayGridHeaderCellImpl<
  BaseRenderProps extends { isDisabled: boolean },
  RenderProps extends { text: string, isDisabled: boolean },
>(props: DayGridHeaderCellProps<BaseRenderProps, RenderProps>) {
  const { dataConfig } = props
  const colSpan = dataConfig.colSpan || 1
  const totalColWidth = props.colWidth != null
    ? props.colWidth * colSpan
    : undefined
  const isLiquid = totalColWidth == null

  /*
  A liquid cell that spans multiple columns can't use the .liquid class, which gives every
  cell an equal share regardless of colSpan. Instead, grow proportionally to the columns
  covered, reserving space for the internal column borders swallowed by the span.
  Include this cell's own start border because flex-basis uses border-box sizing.
  */
  const isSpanning = isLiquid && colSpan > 1
  const style = isSpanning ? {
    flexGrow: colSpan,
    flexBasis: (colSpan - 1) * COL_BORDER_WIDTH + (props.borderStart ? COL_BORDER_WIDTH : 0),
    minWidth: 0,
  } : {
    width: totalColWidth,
  }

  const baseClassName = joinClassNames(
    classNames.noMargin,
    classNames.noPadding,
    classNames.flexCol,
    classNames.borderlessTop,
    classNames.borderlessEnd,
    !props.borderStart && classNames.borderlessStart,
    classNames.borderlessBottom,
    isLiquid && !isSpanning && classNames.liquid,
  )

  // Structural gaps share cell geometry but never invoke the row's render hooks.
  if (dataConfig.blank) {
    return (
      <div
        role='cell' // is empty so can't be columnheader
        aria-colspan={dataConfig.colSpan}
        {...dataConfig.attrs}
        className={joinClassNames(
          baseClassName,
          generateClassName(dataConfig.blank.classNameGenerator, {
            ...dataConfig.renderProps,
            isNarrow: props.cellIsNarrow,
          }),
        )}
        style={style}
      />
    )
  }

  return (
    <DayGridHeaderCellLabel
      {...props}
      totalColWidth={totalColWidth}
      baseClassName={baseClassName}
      style={style}
    />
  )
}

interface DayGridHeaderCellLabelProps<BaseRenderProps, RenderProps>
  extends DayGridHeaderCellProps<BaseRenderProps, RenderProps> {
  totalColWidth: number | undefined
  baseClassName: string
  style: CSSProperties | undefined
}

// a cell that isn't a structural gap. only these have the row's render hooks
function DayGridHeaderCellLabel<
  BaseRenderProps extends { isDisabled: boolean },
  RenderProps extends { text: string, isDisabled: boolean },
>(props: DayGridHeaderCellLabelProps<BaseRenderProps, RenderProps>) {
  const dateEnv = useDateEnv()
  const { renderConfig, dataConfig, totalColWidth } = props
  const [innerWidth, setInnerWidth] = useState<number | undefined>(undefined)
  // called twice per render when micro, so a memoize instance rather than useMemo
  const [buildText] = useState(() => memoize(buildDayHeaderText))

  // HACK
  const isDisabled = dataConfig.renderProps.isDisabled
  const finalRenderProps = renderConfig.dayHeaderFormat
    ? buildDayHeaderRenderProps(
      buildText,
        dataConfig.renderProps as unknown as BaseDayHeaderData,
        props.cellIsNarrow,
        props.rowLevel,
        props.cellIsMicro,
        dataConfig.dateMarker,
        renderConfig.dayHeaderFormat,
        Boolean(renderConfig.datesRepDistinctDays),
        dateEnv,
      ) as unknown as RenderProps
    : {
        ...(dataConfig.renderProps as any),
        isNarrow: props.cellIsNarrow,
        level: props.rowLevel,
      }

  /*
  TODO: DRY with TimelineHeaderCell
  */
  const alignInput = renderConfig.align
  const align = // normalized string-enum value
    typeof alignInput === 'function'
      ? alignInput({ level: props.rowLevel, inPopover: (dataConfig.renderProps as any).inPopover, isNarrow: props.cellIsNarrow })
      : alignInput
  const stickyInput = renderConfig.sticky
  const isSticky = props.rowLevel > 0 &&
    stickyInput !== false && (
      // if center-aligned, and wants to be sticky, must be >75% viewport width,
      // to avoid looking awkwardly aligned
      align !== 'center' || (
        totalColWidth != null &&
        props.viewportWidth != null &&
        totalColWidth > props.viewportWidth * 0.75
      )
    )

  let edgeCoord: number | string | undefined
  if (isSticky) {
    if (align === 'center') {
      if (innerWidth != null) {
        edgeCoord = `calc(50% - ${innerWidth / 2}px)`
      }
    } else {
      edgeCoord = (
        typeof stickyInput === 'number' ||
        typeof stickyInput === 'string'
      ) ? stickyInput: 0
    }
  }

  /*
  Alignment belongs on the outer flex cell so the inner element remains shrink-wrapped for
  sticky positioning measurements
  */
  const alignClassName = align === 'center' ? classNames.alignCenter :
    align === 'end' ? classNames.alignEnd :
      classNames.alignStart

  const renderHookEl = useRenderHookEl({
    // don't use custom classNames if disabled
    // TODO: make DRY with DayCellContainer
    classGenerator: isDisabled ? undefined : renderConfig.classNameGenerator,
    didMount: renderConfig.didMount,
    willUnmount: renderConfig.willUnmount,
    renderProps: finalRenderProps,
  })
  const innerElRef = useReportedSize({
    watchWidth: true,
    onSize(width) {
      setInnerWidth(width)
    },
  })

  return (
    <div
      role='columnheader'
      aria-colspan={dataConfig.colSpan}
      {...dataConfig.attrs}
      ref={renderHookEl.ref}
      className={joinClassNames(
        renderHookEl.className,
        props.baseClassName,
        alignClassName,
        !isSticky && classNames.crop,
        dataConfig.attrs?.className,
      )}
      style={props.style}
    >
      {dataConfig.a11yText && (
        <div className={classNames.srOnly}>{dataConfig.a11yText}</div>
      )}
      <div
        // hide the whole wrapper, otherwise screen readers find an empty group
        aria-hidden={dataConfig.a11yText ? true : undefined}
        ref={innerElRef}
        className={joinClassNames(
          classNames.flexCol,
          classNames.noShrink,
          classNames.whiteSpaceNoWrap,
          isSticky && classNames.sticky,
        )}
        style={{
          left: edgeCoord,
          right: edgeCoord,
        }}
      >
        <CustomContent
          tag='div'
          attrs={dataConfig.innerAttrs}
          className={generateClassName(renderConfig.innerClassNameGenerator, finalRenderProps)}
          renderProps={finalRenderProps}
          revision={getRevision(finalRenderProps)}
          generatorName={renderConfig.generatorName}
          generator={renderConfig.customGenerator}
          fallback={renderText}
        />
      </div>
    </div>
  )
}

export const DayGridHeaderCell = memo(DayGridHeaderCellImpl) as unknown as typeof DayGridHeaderCellImpl

function buildDayHeaderRenderProps(
  buildText: typeof buildDayHeaderText,
  renderProps: BaseDayHeaderData,
  cellIsNarrow: boolean,
  rowLevel: number,
  cellIsMicro: boolean,
  dateMarker: PlainMs,
  dayHeaderFormat: DateFormatter,
  datesRepDistinctDays: boolean,
  dateEnv,
): DayHeaderRenderProps {
  const baseText = buildText(
    dateMarker,
    dayHeaderFormat,
    datesRepDistinctDays,
    dateEnv,
  )

  const textData = cellIsMicro
    ? buildText(dateMarker, dayHeaderMicroFormat, false, dateEnv)
    : baseText

  return {
    ...renderProps,
    isNarrow: cellIsNarrow,
    level: rowLevel,
    text: textData.text,
    textParts: textData.textParts,
    weekdayText: cellIsMicro ? textData.text : baseText.weekdayText,
    dayNumberText: baseText.dayNumberText,
    monthText: baseText.monthText,
  }
}

interface DayHeaderRenderProps extends BaseDayHeaderData {
  text: string
  textParts: DateTimeFormatPartWithWeek[]
  weekdayText: string
  dayNumberText: string
  monthText: string
  isNarrow: boolean
  level: number
}

/*
`isDated` is false for headers that name only a weekday, whose date is just the first row's day of that
weekday, so its day number and month don't describe the column.
*/
function buildDayHeaderText(
  date: PlainMs,
  formatter: DateFormatter,
  isDated: boolean,
  dateEnv,
) {
  const textParts = dateEnv.formatToParts(date, formatter)

  return {
    text: joinDateTimeFormatParts(textParts),
    textParts,
    weekdayText: findWeekdayText(textParts),
    dayNumberText: isDated ? findDayNumberText(textParts) : '',
    monthText: isDated ? findMonthText(textParts) : '',
  }
}
