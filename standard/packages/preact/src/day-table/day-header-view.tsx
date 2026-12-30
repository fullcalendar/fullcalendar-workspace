import { joinClassNames } from '../util/html'
import { type ClassNameInput } from '../render-hook/render-hook-types'
import { DayGridHeaderCell } from '../daygrid/components/DayGridHeaderCell'
import { type HeadView, type Layout } from '../fullgrid'
import { type CellDensity } from './column-sizing'
import { type RowConfig } from './header-tier'
import classNames from '../styles.module.css'

export interface DayHeaderColumns extends CellDensity {
  colWidth?: number // when they're wider than their pane
  viewportWidth?: number
}

export function buildDayHeaderRowClass(rowClassName: ClassNameInput, rowLevel: number): string {
  return joinClassNames(
    rowClassName,
    classNames.contentBox,
    classNames.borderlessX,
    classNames.borderlessTop,
    !rowLevel && classNames.borderlessBottom,
  )
}

/*
A row of a day table's header, for the FullGrid pane whose columns are the days. Each of its cells spans
the days it's about
*/
export function buildDayHeaderView(
  { dataConfigs, renderConfig }: RowConfig<any, { text: string, isDisabled: boolean }>,
  rowClassName: ClassNameInput,
  rowLevel: number, // 0 is closest to body, higher-up is ++
  computeColumns: (area: { layout?: Layout }) => DayHeaderColumns,
): HeadView<any> {
  const cellIndexes = dataConfigs.flatMap(({ colSpan }, i) => Array.from({ length: colSpan || 1 }, () => i))
  const getConfig = (col: number) => dataConfigs[cellIndexes[col]]

  return {
    tiers: [{
      id: 'days',
      className: buildDayHeaderRowClass(rowClassName, rowLevel),
      mergeBy: ({ index }) => getConfig(index).key,
      plain: ({ index }) => Boolean(getConfig(index).blank), // is empty so can't be columnheader
      attrs: ({ index }) => ({ 'aria-current': getConfig(index).isCurrent ? 'date' : undefined }),
      cell: ({ index, span, layout }) => {
        const dataConfig = getConfig(index)
        const { colWidth, viewportWidth, cellIsNarrow, cellIsMicro } = computeColumns({ layout })

        return (
          <DayGridHeaderCell
            key={dataConfig.key}
            renderConfig={renderConfig}
            dataConfig={dataConfig}
            borderStart={Boolean(index)}
            width={colWidth && colWidth * span}
            viewportWidth={viewportWidth}
            cellIsNarrow={cellIsNarrow}
            cellIsMicro={cellIsMicro}
            rowLevel={rowLevel}
          />
        )
      },
    }],
  }
}
