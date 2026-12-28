import { joinClassNames } from '../../util/html'
import { memo } from 'react'
import { RowConfig } from '../../day-table/header-tier'
import classNames from '../../styles.module.css'
import { DayGridHeaderRow } from './DayGridHeaderRow'

export interface DayGridHeaderProps {
  headerTiers: RowConfig<any, { text: string, isDisabled: boolean }>[]
  cellIsNarrow: boolean
  cellIsMicro: boolean
  colWidth?: number
  viewportWidth?: number
}

export const DayGridHeader = memo(function DayGridHeader(props: DayGridHeaderProps) {
  const { headerTiers } = props

  return (
    <div
      role='rowgroup'
      className={joinClassNames(classNames.flexCol, classNames.liquid)}
    >
      {headerTiers.map((rowConfig, i) => (
        <DayGridHeaderRow
          {...rowConfig}
          key={i}
          role='row'
          borderBottom={i < headerTiers.length - 1}
          colWidth={props.colWidth}
          viewportWidth={props.viewportWidth}
          cellIsNarrow={props.cellIsNarrow}
          cellIsMicro={props.cellIsMicro}
          rowLevel={headerTiers.length - i - 1}
        />
      ))}
    </div>
  )
})
