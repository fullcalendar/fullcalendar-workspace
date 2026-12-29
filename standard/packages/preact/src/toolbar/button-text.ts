import { CalendarOptionsRefined } from '../options/options'
import { formatWithOrdinals } from '../util/misc'
import { ViewSpec } from '../views/view-spec'

export function getButtonText(name: string, view: ViewSpec | undefined, options: CalendarOptionsRefined): string {
  const key = view?.optionDefaults.buttonTextKey
  const unit = view ? view.singleUnit : name

  return options.buttons?.[name]?.text ||
    (key && options[key]) ||
    (unit && (options[unit + 'TextLong'] || options[unit + 'Text'])) ||
    name
}

// View hints describe the target view. Navigation hints describe the unit the button moves by.
export function getButtonHint(
  name: string,
  text: string,
  view: ViewSpec | undefined,
  options: CalendarOptionsRefined,
  navUnit?: string,
): string {
  const hint = options.buttons?.[name]?.hint

  if (view) {
    return formatWithOrdinals(hint || options.viewHint, [text, name], text)
  }
  if (name === 'prevYear' || name === 'nextYear') {
    return formatWithOrdinals(hint || (name === 'prevYear' ? options.prevHint : options.nextHint), [options.yearText, 'year'], text)
  }

  return formatWithOrdinals(
    hint || options[name + 'Hint'],
    [options[navUnit + 'TextLong'] || options[navUnit + 'Text'], navUnit],
    text,
  )
}
