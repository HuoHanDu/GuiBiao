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
 *
 * 勾选框**不发命令**：它只发一个意图（`set-task-done`），由外壳执行并刷新。
 * 这就是"读走 data 声明、写走意图"的分工。
 */
export function ListCard({ definition, values, onIntent }: CardRenderProps) {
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

  // 只有"查的是 task"才给勾选框：task 有完成状态，别的表没有
  const binding = definition.data[0]
  const canToggle = binding?.kind === 'query' && binding.table === 'task' && onIntent !== undefined

  return (
    <article className="card">
      <p className="card__label">{props.label || definition.title || '列表'}</p>

      {data.rows.length === 0 ? (
        <p className="card__note">{emptyText}</p>
      ) : (
        <ul className="list">
          {data.rows.map((row, index) => {
            const id = typeof row.id === 'string' ? row.id : null
            const done = row.completed_at_us !== null && row.completed_at_us !== undefined
            const title = formatCell(row[titleColumn], titleColumn)
            const dueAtUs = typeof row.due_at_us === 'number' ? row.due_at_us : null
            return (
              <li className="list__row" key={id ?? String(index)}>
                {canToggle && id !== null ? (
                  <input
                    className="list__check"
                    type="checkbox"
                    checked={done}
                    aria-label={`把「${title}」标记为${done ? '未完成' : '已完成'}`}
                    onChange={() => onIntent({ kind: 'set-task-done', id, done: !done })}
                  />
                ) : null}
                <span className="list__title" data-done={done ? '' : undefined}>
                  {title}
                </span>
                {metaColumn !== undefined && metaColumn !== '' && (
                  <span className="list__meta">{formatCell(row[metaColumn], metaColumn)}</span>
                )}
                {/* 行操作：也**只发意图**（改要弹表单、删要确认，都不该由组件干） */}
                {canToggle && id !== null && (
                  <span className="list__actions">
                    <button
                      className="list__action"
                      type="button"
                      title="改这一条"
                      aria-label={`改「${title}」`}
                      onClick={() =>
                        onIntent({ kind: 'edit-task', id, title: String(row[titleColumn] ?? ''), dueAtUs })
                      }
                    >
                      ✎
                    </button>
                    <button
                      className="list__action list__action--danger"
                      type="button"
                      title="删这一条"
                      aria-label={`删「${title}」`}
                      onClick={() => onIntent({ kind: 'delete-task', id, title })}
                    >
                      ✕
                    </button>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <p className="card__source">
        来源：{data.source}（{data.rows.length} 行）
      </p>
    </article>
  )
}
