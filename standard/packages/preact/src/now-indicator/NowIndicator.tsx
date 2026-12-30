import type { CSSProperties, ReactNode } from 'react'
import { PlainMs } from '../datelib/marker'
import { ViewApi } from '../api/ViewApi'
import { CustomContent } from '../render-hook/CustomContent'
import { useViewContext } from '../context/useViewContext'
import { usePartEl } from '../render-hook/useRenderHookEl'
import { joinClassNames } from '../util/html'
import classNames from '../styles.module.css'

export interface NowIndicatorLineInfo {
  date: Date
  view: ViewApi
}

export type NowIndicatorHeaderInfo = NowIndicatorLineInfo

interface NowIndicatorProps {
  date: PlainMs
  style: CSSProperties
  lineClassName?: string
  header?: boolean
  children?: ReactNode
}

// The header arrow and body line share a frame. Each axis supplies its own position and dot.
export function NowIndicator(props: NowIndicatorProps) {
  const { options, dateEnv, viewApi } = useViewContext()
  const renderProps = { date: dateEnv.toDate(props.date), view: viewApi }
  const part = props.header ? 'nowIndicatorHeader' : 'nowIndicatorLine'
  const { ref, className } = usePartEl(options, part, renderProps)
  const generatorName = `${part}Content` as const

  return (
    <div
      className={joinClassNames(
        classNames.fill,
        props.header && classNames.crop,
        classNames.pointerEventsNone,
        classNames.z2,
      )}
    >
      <CustomContent
        tag="div"
        className={joinClassNames(props.header ? classNames.abs : props.lineClassName, className)}
        style={props.style}
        elRef={ref}
        renderProps={renderProps}
        generatorName={generatorName}
        generator={options[generatorName]}
      />
      {props.children}
    </div>
  )
}
