import { CssDimValue } from '../../scrollgrid/layout-options'
import { joinClassNames } from '../../util/html'
import { createViewComponent } from '../../views/view-config'
import { useViewContext } from '../../context/useViewContext'
import { useNow } from '../../now/useNow'
import { useInitialScroll } from '../../scrollgrid/useInitialScroll'
import { useMeasuredState } from '../../layout/useMeasuredState'
import { ViewProps } from '../../views/view-props'
import { ViewContainer } from '../../views/ViewContainer'
import { buildMonthDateProfiles } from '../../date-profile/month-profiles'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { PlainMs } from '../../datelib/marker'
import { DateEnv } from '../../datelib/env'
import { DateFormatter } from '../../datelib/formatting-interface'
import { createFormatter } from '../../datelib/formatting'
import { getIsHeightAuto } from '../../scrollgrid/layout-options'
import { Scroller } from '../../scrollgrid/Scroller'
import { fracToCssDim } from '../../util/html'
import classNames from '../../styles.module.css'
import { useMemo, useRef } from 'react'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { Ruler } from '../../scrollgrid/Ruler'
import { SingleMonth } from './SingleMonth'
import { settleClearTimeout, settleSetTimeout } from '../../util/settle'

// memoized on its props, and marked as a view (see createViewComponent)
export const MultiMonthView = createViewComponent(MultiMonthViewBody)

function MultiMonthViewBody(props: ViewProps) {
  const context = useViewContext()
  const { options } = context
  const verticalScrolling = !props.forPrint && !getIsHeightAuto(options)
  const { todayRange } = useNow('day')
  const [innerWidth, setInnerWidth] = useMeasuredState()

  const monthDateProfiles = useMemo(
    () => buildMonthDateProfiles(
      props.dateProfile,
      context.dateProfileGenerator.hiddenDays,
      context.dateEnv,
      options.fixedWeekCount,
      options.showNonCurrentDates,
    ),
    [context.dateProfileGenerator, props.dateProfile, context.dateEnv, options.fixedWeekCount, options.showNonCurrentDates],
  )

  const monthTitleFormat = useMemo(
    () => buildMonthFormat(options.singleMonthTitleFormat, monthDateProfiles, context.dateEnv),
    [options.singleMonthTitleFormat, monthDateProfiles, context.dateEnv],
  )

  // scrolls to the current date's month, or where the user scrolled to
  const scrollerRef = useRef<Scroller | null>(null)
  const tilesElRef = useRef<HTMLDivElement | null>(null)
  const scroll = useInitialScroll<PlainMs>({
    scrollerRef,
    resetXScrollerRef: scrollerRef,
    isEnabled: !props.forPrint,
    createInitial: () => props.dateProfile.currentDate,
    resetKey: props.dateProfile,
    isResetOnChange: options.scrollTimeReset,
    project(date) {
      const tilesEl = tilesElRef.current
      const monthEl = tilesEl?.querySelector<HTMLElement>(`[data-date="${buildMonthStr(date, context.dateEnv)}"]`)
      const monthWrapEl = monthEl?.parentElement as HTMLElement | null

      // not before the months are sized, which needs the inner width
      if (innerWidth != null && tilesEl && monthWrapEl) {
        // rounding required for proper alignment
        const monthTop = Math.round(monthWrapEl.getBoundingClientRect().top)
        const originTop = Math.round(tilesEl.getBoundingClientRect().top)
        return { y: monthTop - originTop }
      }
    },
    isUserScroll: (isDevice) => isDevice,
    readPosition: (scroller) => ({ y: scroller.y }),
  })

  // the months move when the inner width or the date range changes
  useIsomorphicLayoutEffect(() => {
    scroll.handleGeometry()
  }, [innerWidth, props.dateProfile])

  // workaround for off-by-a-few-pixels on first time when multiMonthMaxColumns=1, not sure why
  useIsomorphicLayoutEffect(() => {
    const timeoutId = settleSetTimeout(scroll.handleGeometry, 0)

    return () => {
      settleClearTimeout(timeoutId)
    }
  }, [])

  const { multiMonthMaxColumns, singleMonthMinWidth } = options

  let cols: number | undefined
  let cssMonthWidth: CssDimValue | undefined
  let hasLateralSiblings = false

  if (innerWidth != null) {
    cols = Math.max(
      1,
      Math.min(
        multiMonthMaxColumns,
        Math.floor(innerWidth / singleMonthMinWidth),
      ),
    )

    if (props.forPrint) {
      cols = Math.min(cols, 2)
    }

    cssMonthWidth = fracToCssDim(1 / cols)
    hasLateralSiblings = cols > 1
  }

  return (
    <ViewContainer
      className={joinClassNames(
        // HACK for Safari. Can't do break-inside:avoid with flexbox items, likely b/c it's not standard:
        // https://stackoverflow.com/a/60256345
        !props.forPrint && classNames.flexCol,
        props.className,
      )}
    >
      <Scroller
        vertical={verticalScrolling}
        className={verticalScrolling ? classNames.liquid : ''}
        ref={scrollerRef}
      >
        <div
          role="list"
          ref={tilesElRef}
          aria-labelledby={props.labelId}
          aria-label={props.labelStr}
          className={classNames.safeTiles}
        >
          {monthDateProfiles.map((monthDateProfile, i) => {
            const monthStr = buildMonthStr(monthDateProfile.currentRange.start, context.dateEnv)

            return (
              <SingleMonth
                {...props}
                key={monthStr}
                todayRange={todayRange}
                isoDateStr={monthStr}
                titleFormat={monthTitleFormat}
                dateProfile={monthDateProfile}
                width={cssMonthWidth}
                colCount={cols}
                isFirst={!i}
                isLast={i === monthDateProfiles.length - 1}
                hasLateralSiblings={hasLateralSiblings}
              />
            )
          })}
        </div>
      </Scroller>
      <Ruler widthRef={setInnerWidth} />
    </ViewContainer>
  )
}

// date formatting
// -------------------------------------------------------------------------------------------------

const YEAR_MONTH_FORMATTER = createFormatter({ year: 'numeric', month: 'long' })
const YEAR_FORMATTER = createFormatter({ month: 'long' })

function buildMonthFormat(
  formatOverride: DateFormatter | undefined,
  monthDateProfiles: DateProfile[],
  dateEnv: DateEnv,
): DateFormatter {
  return formatOverride ||
    ((monthDateProfiles.length > 1 &&
      dateEnv.getYear(monthDateProfiles[0].currentRange.start) !==
      dateEnv.getYear(monthDateProfiles[monthDateProfiles.length - 1].currentRange.start))
      ? YEAR_MONTH_FORMATTER
      : YEAR_FORMATTER)
}

/*
A month tile's key and data-date: its year and month in the calendar ('2024-03'). Not the ISO month,
which in a lunar calendar can start two months
*/
function buildMonthStr(date: PlainMs, dateEnv: DateEnv): string {
  return String(dateEnv.getYear(date)).padStart(4, '0') + '-' +
    String(dateEnv.getMonth(date) + 1).padStart(2, '0')
}
