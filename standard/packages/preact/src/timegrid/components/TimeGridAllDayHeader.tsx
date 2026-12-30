import { AllDayHeaderInfo } from '../info-types'
import { joinClassNames } from '../../util/html'
import { memo, type Ref } from 'react'
import { CustomContent } from '../../render-hook/CustomContent'
import { generateClassName, renderText } from '../../render-hook/render-hook-types'
import { useViewContext } from '../../context/useViewContext'
import { usePartEl } from '../../render-hook/useRenderHookEl'
import { useReportedSize } from '../../layout/useReportedSize'
import classNames from '../../styles.module.css'

export interface TimeGridAllDayHeaderProps {
  // dimension
  width: number | undefined
  isNarrow: boolean

  // refs
  innerWidthRef?: Ref<number>
}

export const TimeGridAllDayHeader = memo(function TimeGridAllDayHeader(props: TimeGridAllDayHeaderProps) {
  let { options, viewApi } = useViewContext()
  let renderProps: AllDayHeaderInfo = {
    text: options.allDayText,
    view: viewApi,
    isNarrow: props.isNarrow,
  }
  let renderHookEl = usePartEl(options, 'allDayHeader', renderProps)
  // TODO: only attach this if refs props present
  let innerElRef = useReportedSize({ watchWidth: true, widthRef: props.innerWidthRef })

  return (
    <div
      ref={renderHookEl.ref}
      role='rowheader'
      className={joinClassNames(
        renderHookEl.className,
        classNames.flexRow,
        classNames.noMargin,
        classNames.noPadding,
        classNames.contentBox,
      )}
      style={{
        width: props.width,
      }}
    >
      <div
        className={joinClassNames(
          classNames.flexRow,
          classNames.noShrink,
          classNames.whiteSpacePre, // respects line-breaks for localized text
        )}
        ref={innerElRef}
      >
        <CustomContent
          tag='div'
          className={generateClassName(options.allDayHeaderInnerClass, renderProps)}
          renderProps={renderProps}
          generatorName="allDayHeaderContent"
          generator={options.allDayHeaderContent}
          fallback={renderText}
        />
      </div>
    </div>
  )
})
