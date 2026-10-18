import type { TableProps } from '../../core/component'
import { formatCell } from '../../data/bindings'
import { rowsAt } from './types'
import type { CardRenderProps } from './types'

/**
 * 表格（规格 §5.3）：明细、可排序。
 *
 * "可排序"分两层（这是这轮引入的**视图状态 vs 定义**）：
 *   - **默认排序**写在定义里（编辑器里改，落库）；
 *   - **点表头**换的是**临时的**排法：只让这个格子重新查一次，不写库、不影响别人。
 * 所以点表头调的是 `onSort`，而不是"改定义"。
 *
 * 「可编辑单元格」还没做——那是**写数据**，要走 §6.2 的确认流程（和按钮组件同一套）。
 */
export function TableCard({ definition, values, sort, onSort }: CardRenderProps) {
  const props = definition.props as TableProps
  const data = rowsAt(values)
  const emptyText = props.emptyText ?? '没有数据。'

  if (data === null) {
    return (
      <article className="card">
        <p className="card__label">{props.label || definition.title || '表格'}</p>
        <p className="card__note">这个表格没有拿到数据行（取数方式应该选「一份查询」）。</p>
      </article>
    )
  }

  return (
    <article className="card">
      <p className="card__label">{props.label || definition.title || '表格'}</p>

      {data.rows.length === 0 ? (
        <p className="card__note">{emptyText}</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {data.columns.map((column) => {
                  const sorting = sort?.column === column
                  return (
                    <th key={column} scope="col" data-sorting={sorting ? '' : undefined}>
                      {onSort === undefined ? (
                        <span className="table__head">{column}</span>
                      ) : (
                        <button
                          className="table__head"
                          type="button"
                          onClick={() => onSort(column)}
                          title={`按 ${column} 排`}
                        >
                          {column}
                          <span className="table__arrow" aria-hidden="true">
                            {sorting ? (sort?.descending ? '▼' : '▲') : '·'}
                          </span>
                        </button>
                      )}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, index) => (
                <tr key={String(row.id ?? index)}>
                  {data.columns.map((column) => (
                    <td
                      key={column}
                      className="table__cell"
                      data-kind={typeof row[column] === 'number' ? 'number' : undefined}
                    >
                      {formatCell(row[column], column)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="card__source">
        来源：{data.source}（{data.rows.length} 行）
        {sort !== null && sort !== undefined
          ? ` · 视图里按 ${sort.column} ${sort.descending ? '倒序' : '正序'}`
          : ''}
      </p>
    </article>
  )
}
