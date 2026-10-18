import type { ListProps } from '../../core/component'
import { formatCell } from '../../data/bindings'
import { rowsAt } from './types'
import type { CardRenderProps } from './types'

/**
 * 列表（规格 §5.3）：待办、收集箱、清单。
 *
 * 数据来自 `query` 声明（表 ＋ 命名过滤 ＋ 排序 ＋ 条数）——
 * **它不知道 SQL 长什么样**，只拿到若干行已经查好的数据。
 *
 * 「过滤、排序已经在数据库里做过」这件事很重要：列表不做客户端过滤，
 * 否则"最多 20 行"和"过滤之后再取 20 行"会给出完全不同的结果。
 */
export function ListCard({ definition, values }: CardRenderProps) {
  const props = definition.props as ListProps
  const data = rowsAt(values)
  const emptyText = props.emptyText ?? '没有数据。'

  if (data === null) {
    return (
      <article className="card">
        <p className="card__label">{props.label || definition.title || '列表'}</p>
        <p className="card__note">这个列表没有拿到数据行（取数方式应该选「一份查询」）。</p>
      </article>
    )
  }

  const titleColumn = props.titleColumn ?? data.columns[0] ?? 'id'
  const metaColumn = props.metaColumn

  return (
    <article className="card">
      <p className="card__label">{props.label || definition.title || '列表'}</p>

      {data.rows.length === 0 ? (
        <p className="card__note">{emptyText}</p>
      ) : (
        <ul className="list">
          {data.rows.map((row, index) => (
            <li className="list__row" key={String(row.id ?? index)}>
              <span className="list__title">{formatCell(row[titleColumn], titleColumn)}</span>
              {metaColumn !== undefined && metaColumn !== '' && (
                <span className="list__meta">{formatCell(row[metaColumn], metaColumn)}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="card__source">
        来源：{data.source}（{data.rows.length} 行）
      </p>
    </article>
  )
}
