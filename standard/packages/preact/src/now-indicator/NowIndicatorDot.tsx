import { ViewOptionsContext } from '../context/granular-contexts'
import { joinClassNames } from '../util/html'

export interface NowIndicatorDotProps {
  className?: string
  style?: any
}

export const NowIndicatorDot = (props: NowIndicatorDotProps) => (
  <ViewOptionsContext.Consumer>
    {(options) => (
      <div
        className={joinClassNames(
          props.className,
          options.nowIndicatorDotClass,
        )}
        style={props.style}
      />
    )}
  </ViewOptionsContext.Consumer>
)
