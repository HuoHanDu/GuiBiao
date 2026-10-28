import {
  CUSTOM_METRICS,
  CUSTOM_METRIC_LABELS,
  newCustomItemId,
} from '../../core/custom-status'
import type { CustomMetric, CustomStatusItem } from '../../core/custom-status'
import './CustomStatusEditor.css'

/**
 * 设置窗口里的「自定义格子」编辑器：从内核预置指标里挑一个，起个名字，加进状态条。
 *
 * 为什么只让"选指标"而不是"写脚本"：见 `core/custom-status.ts` 的说明 ——
 * 卡片/前端的纪律是"不执行任意代码，只读白名单数据"。
 */
export function CustomStatusEditor({
  items,
  onChange,
}: {
  items: readonly CustomStatusItem[]
  onChange: (next: CustomStatusItem[]) => void
}) {
  function move(index: number, delta: number): void {
    const target = index + delta
    if (target < 0 || target >= items.length) return
    const next = [...items]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    onChange(next)
  }

  function add(metric: CustomMetric): void {
    const label = CUSTOM_METRIC_LABELS[metric].replace('占用', '').replace('速率', '')
    onChange([...items, { id: newCustomItemId(), label, metric }])
  }

  return (
    <div className="customStatus">
      <p className="customStatus__hint">
        自己加一个格子：可选内核已经提供的指标（每 2 秒采一次）。名称可以随便改。
      </p>

      {items.length > 0 && (
        <div className="customStatus__list">
          {items.map((item, index) => (
            <div className="customStatus__row" key={item.id}>
              <input
                className="customStatus__nameInput"
                value={item.label}
                aria-label="格子名称"
                onChange={(event) => {
                  const next = [...items]
                  next[index] = { ...item, label: event.target.value }
                  onChange(next)
                }}
              />
              <span className="customStatus__metric">{CUSTOM_METRIC_LABELS[item.metric]}</span>
              <span className="customStatus__actions">
                <button
                  type="button"
                  className="customStatus__button"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  title="上移"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="customStatus__button"
                  disabled={index === items.length - 1}
                  onClick={() => move(index, 1)}
                  title="下移"
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="customStatus__button customStatus__button--danger"
                  onClick={() => onChange(items.filter((existing) => existing.id !== item.id))}
                  title="删除"
                >
                  ×
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      <p className="customStatus__groupTitle">添加</p>
      <div className="customStatus__addRow">
        {CUSTOM_METRICS.map((metric) => (
          <button
            key={metric}
            type="button"
            className="customStatus__addButton"
            onClick={() => add(metric)}
          >
            ＋ {CUSTOM_METRIC_LABELS[metric]}
          </button>
        ))}
      </div>
    </div>
  )
}
