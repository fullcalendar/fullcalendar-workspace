import { joinClassNames } from '../../util/html'
import { memo } from 'react'
import { useViewOptions } from '../../context/useGranularContexts'
import { RowConfig } from '../../day-table/header-tier'
import { DayGridHeaderCell } from './DayGridHeaderCell'
import classNames from '../../styles.module.css'

export interface DayGridHeaderRowProps<BaseRenderProps, RenderProps> extends RowConfig<BaseRenderProps, RenderProps> {
  cellIsNarrow: boolean
  cellIsMicro: boolean
}

/*
The header of a MultiMonth month, which isn't a FullGrid on screen. A cell for each day of the week
*/
function DayGridHeaderRowImpl<
  BaseRenderProps extends { isDisabled: boolean },
  RenderProps extends { text: string, isDisabled: boolean },
>(props: DayGridHeaderRowProps<BaseRenderProps, RenderProps>) {
  const options = useViewOptions()

  return (
    <div
      role='row'
      className={joinClassNames(
        options.dayHeaderRowClass,
        classNames.flexRow,
        classNames.contentBox,
        classNames.borderlessX,
        classNames.borderlessY,
      )}
    >
      {props.dataConfigs.map((dataConfig, cellI) => (
        <DayGridHeaderCell
          key={dataConfig.key}
          role='columnheader'
          renderConfig={props.renderConfig}
          dataConfig={dataConfig}
          borderStart={Boolean(cellI)}
          cellIsNarrow={props.cellIsNarrow}
          cellIsMicro={props.cellIsMicro}
          rowLevel={0}
        />
      ))}
    </div>
  )
}

export const DayGridHeaderRow = memo(DayGridHeaderRowImpl) as unknown as typeof DayGridHeaderRowImpl
