import { useEffect, useState } from 'react'
import { listCollectors } from '../../shell/tauri'
import {
  CUSTOM_METRICS,
  STATUS_EXPR_VARIABLES,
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
  // 编辑器自己问一次"有哪些采集来源"，这样用户加了采集计划就能立刻绑上
  const [sources, setSources] = useState<string[]>([])
  useEffect(() => {
    void listCollectors()
      .then((plans) => setSources(plans.map((plan) => plan.source)))
      .catch(() => setSources([]))
  }, [])

  function addCollector(source: string): void {
    onChange([...items, { id: newCustomItemId(), label: source, kind: 'collector', source }])
  }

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
    onChange([...items, { id: newCustomItemId(), label, kind: 'metric', metric }])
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
              <input
                className="customStatus__exprInput"
                value={item.expr ?? ''}
                placeholder="可选表达式，如 round(cpu) + '%'"
                aria-label="表达式"
                onChange={(event) => {
                  const value = event.target.value
                  const next = [...items]
                  next[index] = { ...item, expr: value === '' ? undefined : value }
                  onChange(next)
                }}
              />
              <span className="customStatus__metric">
                {item.kind === 'collector'
                  ? `采集 · ${item.source ?? ''}`
                  : CUSTOM_METRIC_LABELS[item.metric ?? 'cpu']}
              </span>
              {item.kind === 'collector' && (
                <>
                <input
                  className="customStatus__unitInput"
                  value={item.suffix ?? ''}
                  placeholder="单位 %"
                  aria-label="单位"
                  onChange={(event) => {
                    const value = event.target.value
                    const next = [...items]
                    next[index] = { ...item, suffix: value === '' ? undefined : value }
                    onChange(next)
                  }}
                />
                <input
                  className="customStatus__exprInput"
                  value={item.field ?? ''}
                  placeholder="字段，如 status / data.count"
                  aria-label="字段路径"
                  onChange={(event) => {
                    const value = event.target.value
                    const next = [...items]
                    next[index] = { ...item, field: value === '' ? undefined : value }
                    onChange(next)
                  }}
                />
                </>
              )}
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

      <p className="customStatus__groupTitle">添加（系统指标）</p>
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

      <p className="customStatus__groupTitle">表达式可用变量</p>
      <p className="customStatus__hint">
        {STATUS_EXPR_VARIABLES.map((variable) => variable.name).join(' · ')}
      </p>
      <p className="customStatus__hint">
        例：cpu &gt; 80 会显示「是/否」；round(mem_used_gb) + ' / ' + round(mem_total_gb) + ' GB' 拼成人话。
        只支持白名单函数与上面这些变量，写错会在状态条上显示「表达式错误」。
      </p>

      <p className="customStatus__groupTitle">添加（采集结果）</p>
      <p className="customStatus__hint">
        绑一个采集来源：默认显示"最近一次采集的行数"；失败时变红并显示原因。
        想显示具体值就填「字段」：点路径写法，如 <code>status</code>、<code>data.count</code>、
<code>items.0.name</code>。取不到会显示「—」（不会假装是 0）。
        站点 status、RSS、API 计数这类都走这里（数据由内核定时抓，前端只读结论）。
      </p>
      <div className="customStatus__addRow">
        {sources.length === 0 && <span className="customStatus__hint">还没有采集计划（先去「采集器」建一条）</span>}
        {sources.map((source) => (
          <button
            key={source}
            type="button"
            className="customStatus__addButton"
            onClick={() => addCollector(source)}
          >
            ＋ {source}
          </button>
        ))}
      </div>
    </div>
  )
}
