import { memo } from 'react'
import { ToolbarModel, ToolbarWidget } from './toolbar-types'
import { ToolbarSection, ToolbarContent } from './ToolbarSection'
import { joinClassNames } from '../util/html'
import { generateClassName } from '../render-hook/render-hook-types'
import { computeViewBorderless } from '../views/view-borderless'
import { useViewOptions } from '../context/useGranularContexts'
import classNames from '../styles.module.css'

export interface ToolbarProps extends ToolbarContent {
  model: ToolbarModel
  isHeader: boolean
  titleId?: string
}

export const Toolbar = memo(function Toolbar(props: ToolbarProps) {
  let options = useViewOptions()
  let { sectionWidgets } = props.model

  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const layout = options.toolbarLayout
  const toolbarInfo = { borderlessX, borderlessTop, borderlessBottom, layout }
  const toolbarClassOption = props.isHeader ? options.headerToolbarClass : options.footerToolbarClass

  return (
    <div
      className={joinClassNames(
        generateClassName(toolbarClassOption, toolbarInfo),
        generateClassName(options.toolbarClass, toolbarInfo),
        // arrangement only: the gap and padding are the theme's
        layout === 'wrap' && joinClassNames(
          classNames.flexRow,
          classNames.flexWrap,
          classNames.alignCenter,
          classNames.justifyBetween,
        ),
      )}
    >
      {renderSection('start', sectionWidgets.start, props)}
      {renderSection('center', sectionWidgets.center, props)}
      {renderSection('end', sectionWidgets.end, props)}
    </div>
  )
})

function renderSection(name: string, widgetGroups: ToolbarWidget[][], props: ToolbarProps) {
  return (
    <ToolbarSection
      key={name}
      name={name}
      widgetGroups={widgetGroups}
      title={props.title}
      titleId={props.titleId}
      navUnit={props.navUnit}
      selectedButton={props.selectedButton}
      isTodayEnabled={props.isTodayEnabled}
      isPrevEnabled={props.isPrevEnabled}
      isNextEnabled={props.isNextEnabled}
    />
  )
}
