import { memo, useMemo } from 'react'
import { ContentGenerator } from '../render-hook/render-hook-types'
import { CustomContent } from '../render-hook/CustomContent'
import { useViewOptions } from '../context/useGranularContexts'
import { mergeContentInjectors } from '../options/merge'
import { ToolbarElementInfo, ToolbarElementInput } from './toolbar-types'

export interface ToolbarElementProps {
  name: string
  content: ToolbarElementInput // the element's own, from toolbarElements
}

const ELEMENT_STYLE = { display: 'contents' }

/*
A custom toolbar element. Its own content wins over the top-level toolbarElementContent, and a
UI-framework slot/template for toolbarElementContent beats both (see CustomContent)
*/
export const ToolbarElement = memo(function ToolbarElement({ name, content }: ToolbarElementProps) {
  const topLevelContent = useViewOptions().toolbarElementContent
  const generator = useMemo(
    () => buildContentGenerator(topLevelContent, content),
    [topLevelContent, content],
  )
  const renderProps = useMemo(() => ({ name }), [name])

  return (
    <CustomContent<ToolbarElementInfo>
      tag="span"
      style={ELEMENT_STYLE}
      renderProps={renderProps}
      generatorName="toolbarElementContent"
      generator={generator}
    />
  )
})

function buildContentGenerator(
  topLevelContent: ContentGenerator<ToolbarElementInfo> | undefined,
  ownContent: ToolbarElementInput,
): ContentGenerator<ToolbarElementInfo> | undefined {
  // a static `true` only declares the element, so the top-level one draws it
  return ownContent === true
    ? topLevelContent
    : mergeContentInjectors(topLevelContent, ownContent)
}
