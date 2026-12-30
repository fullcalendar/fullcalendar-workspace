import { type CSSProperties, type ReactNode } from 'react'
import { joinClassNames } from '../util/html'
import classes from '../styles.module.css'

interface PrintGridProps {
  className?: string
  style?: CSSProperties
  role?: 'presentation'
  widths: (string | number | undefined)[]
  children: ReactNode
}

// All printed sections use the same native columns. Only sections supplied
// as a thead repeat on later pages.
export function PrintGrid({ widths, className, children, ...attrs }: PrintGridProps) {
  return (
    <table {...attrs} className={joinClassNames(classes.printTable, className)}>
      <colgroup>
        {widths.map((width, i) => <col key={i} style={{ width }} />)}
      </colgroup>
      {children}
    </table>
  )
}

interface PrintLanesProps {
  axisWidth: number
  axis: ReactNode
  dividerClass: string
  height?: number
  lanes: ReactNode[]
}

// A normal-flow axis establishes the page breaks. A positioned lane uses
// the same fixed canvas height, while stacked lanes supply their own native cells.
export function PrintLanes({ axisWidth, axis, dividerClass, height, lanes }: PrintLanesProps) {
  return (
    <PrintGrid widths={[axisWidth, 1, ...lanes.map(() => undefined)]}>
      <tbody>
        <tr>
          <th className={classes.noPadding}>
            <div className={classes.flexCol}>{axis}</div>
          </th>
          <td className={joinClassNames(classes.noPadding, dividerClass)} />
          {height == null ? lanes : lanes.map((lane, i) => (
            <td key={i} className={classes.noPadding}>
              <div className={joinClassNames(classes.rel, classes.flexCol)} style={{ height }}>
                {lane}
              </div>
            </td>
          ))}
        </tr>
      </tbody>
    </PrintGrid>
  )
}

export const printRenderer = { PrintGrid, PrintLanes }
