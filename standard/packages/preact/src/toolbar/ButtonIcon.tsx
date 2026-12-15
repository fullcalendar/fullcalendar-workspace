import { memo, useMemo } from 'react'
import { ContentGenerator } from '../render-hook/render-hook-types'
import { CustomContent, hasCustomRenderingHandler } from '../render-hook/CustomContent'
import { useViewOptions } from '../context/useGranularContexts'
import { mergeContentInjectors } from '../options/merge'
import { ButtonInfo } from './toolbar-types'

interface IconProps {
  renderProps: ButtonInfo
  className?: string // the button's own iconClass
  contentGenerator?: ContentGenerator<ButtonInfo> // the button's own iconContent
  fallbackGenerator?: ContentGenerator<ButtonInfo> // the earlier layers' iconContent, a theme's say
}

const ICON_STYLE = { display: 'contents' }
const ICON_ATTRS = { 'aria-hidden': true }

export const ButtonIcon = memo(function ButtonIcon(
  { renderProps, contentGenerator, fallbackGenerator, className }: IconProps,
) {
  const options = useViewOptions()
  const generator = useMemo(
    () => mergeContentInjectors(
      mergeContentInjectors(fallbackGenerator, options.buttonIconContent),
      contentGenerator,
    ),
    [fallbackGenerator, options.buttonIconContent, contentGenerator],
  )

  /*
  The button's own iconContent, then its own iconClass, then the top-level buttonIconContent.
  When the button's iconContent returns `true`, the top-level buttonIconContent comes before the earlier
  layers' iconContent for the button (a theme's), which it falls back to in turn.
  A UI-framework slot/template for buttonIconContent beats all of them (see CustomContent)
  */
  if (
    contentGenerator ||
    hasCustomRenderingHandler('buttonIconContent', options) ||
    (!className && options.buttonIconContent != null)
  ) {
    // TODO: somehow give className to the svg?
    return (
      <CustomContent<ButtonInfo>
        tag="span"
        style={ICON_STYLE}
        attrs={ICON_ATTRS}
        renderProps={renderProps}
        generatorName="buttonIconContent"
        generator={generator}
      />
    )
  }

  if (className) {
    return (
      <span
        aria-hidden
        className={className}
      />
    )
  }

  return null
})
