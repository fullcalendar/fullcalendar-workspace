import { CalendarApiImpl } from '../api/CalendarApiImpl'
import { CalendarOptionsRefined } from '../options/options'
import { ViewSpecHash } from '../views/view-spec'
import { MergedButtonInput, ToolbarInput, ToolbarModel, ToolbarWidget } from './toolbar-types'
import { getButtonHint, getButtonText } from './button-text'

export function parseToolbars(
  calendarOptions: CalendarOptionsRefined,
  viewSpecs: ViewSpecHash,
  calendarApi: CalendarApiImpl,
) {
  let header = calendarOptions.headerToolbar ? parseToolbar(
    calendarOptions.headerToolbar,
    calendarOptions,
    viewSpecs,
    calendarApi,
  ) : null

  let footer = calendarOptions.footerToolbar ? parseToolbar(
    calendarOptions.footerToolbar,
    calendarOptions,
    viewSpecs,
    calendarApi,
  ) : null

  return { header, footer }
}

function parseToolbar(
  sectionStrHash: ToolbarInput,
  calendarOptions: CalendarOptionsRefined,
  viewSpecs: ViewSpecHash,
  calendarApi: CalendarApiImpl,
) : ToolbarModel {
  let isRtl = calendarOptions.direction === 'rtl'
  let viewsWithButtons: string[] = []
  let hasTitle = false

  function processSectionStr(sectionStr: string): ToolbarWidget[][] {
    let sectionRes = parseSection(sectionStr, calendarOptions, viewSpecs, calendarApi)
    viewsWithButtons.push(...sectionRes.viewsWithButtons)
    hasTitle = hasTitle || sectionRes.hasTitle
    return sectionRes.widgets
  }

  const sectionWidgets = {
    start: processSectionStr(sectionStrHash[isRtl ? 'right' : 'left'] || sectionStrHash.start || ''),
    center: processSectionStr(sectionStrHash.center || ''),
    end: processSectionStr(sectionStrHash[isRtl ? 'left' : 'right'] || sectionStrHash.end || ''),
  }

  return {
    sectionWidgets,
    viewsWithButtons,
    hasTitle,
  }
}

/*
BAD: querying icons and text here. should be done at render time
*/
function parseSection(
  sectionStr: string,
  calendarOptions: CalendarOptionsRefined,
  viewSpecs: ViewSpecHash,
  calendarApi: CalendarApiImpl,
): { widgets: ToolbarWidget[][], viewsWithButtons: string[], hasTitle: boolean } {
  let calendarButtons = calendarOptions.buttons || {}
  let customElements = calendarOptions.toolbarElements || {}
  let sectionSubstrs = sectionStr ? sectionStr.split(' ') : []
  let viewsWithButtons: string[] = []
  let hasTitle = false

  let widgets = sectionSubstrs.map(
    (buttonGroupStr): ToolbarWidget[] => (
      buttonGroupStr.split(',').map((name): ToolbarWidget => {
        if (name === 'title') {
          hasTitle = true
          return { name }
        }
        if (customElements[name]) {
          return { name, customElement: customElements[name] }
        }

        const viewSpec = viewSpecs[name]
        const buttonInput: MergedButtonInput = calendarButtons[name] || {}
        const buttonText = getButtonText(name, viewSpec, calendarOptions)
        const buttonHint = viewSpec || name === 'prevYear' || name === 'nextYear'
          ? getButtonHint(name, buttonText, viewSpec, calendarOptions)
          : (unit: string) => getButtonHint(name, buttonText, undefined, calendarOptions, unit)

        if (viewSpec) {
          viewsWithButtons.push(name)
        }

        function buttonClick(ev: MouseEvent) {
          buttonInput.click?.(ev)
          if (!ev.defaultPrevented) {
            if (viewSpec) {
              calendarApi.changeView(name)
            } else {
              calendarApi[name]?.()
            }
          }
        }

        return {
          name,
          isView: Boolean(viewSpec),
          buttonText,
          buttonHint,
          buttonDisplay: buttonInput.display,
          buttonIconClass: buttonInput.iconClass,
          buttonIconContent: buttonInput.iconContent,
          buttonIconFallback: buttonInput.fallbackIconContent,
          buttonClick,
          buttonIsPrimary: buttonInput.isPrimary || false,
          buttonClass: buttonInput.class ?? buttonInput.className,
          buttonDidMount: buttonInput.didMount,
          buttonWillUnmount: buttonInput.willUnmount,
        }
      })
    ),
  )

  return { widgets, viewsWithButtons, hasTitle }
}
