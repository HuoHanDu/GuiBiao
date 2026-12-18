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
 * 自定义状态项配置：支持系统指标与采集数据源，每项以双行结构化卡片展示。
 */
export function CustomStatusEditor({
  items,
  onChange,
}: {
  items: readonly CustomStatusItem[]
  onChange: (next: CustomStatusItem[]) => void
}) {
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
    <section className="settings__card customStatus">
      <div>
        <p className="settings__cardTitle">自定义状态项</p>
        <p className="settings__cardDesc">
          添加来自内核采样的系统指标（每 2 秒更新）或已配置的采集数据源；支持通过白名单表达式自定义显示格式。
        </p>
      </div>

      {items.length > 0 ? (
        <div className="customStatus__list">
          {items.map((item, index) => (
            <div className="customStatus__card" key={item.id}>
              <div className="customStatus__primaryRow">
                <input
                  className="customStatus__nameInput"
                  value={item.label}
                  aria-label="显示名称"
                  placeholder="显示名称"
                  onChange={(event) => {
                    const next = [...items]
                    next[index] = { ...item, label: event.target.value }
                    onChange(next)
                  }}
                />
                <span className="customStatus__badge">
                  {item.kind === 'collector'
                    ? `采集源 · ${item.source ?? ''}`
                    : `系统指标 · ${CUSTOM_METRIC_LABELS[item.metric ?? 'cpu']}`}
                </span>
                <span className="customStatus__actions">
                  <button
                    type="button"
                    className="customStatus__button"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    title="上移"
                    aria-label="上移状态项"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="customStatus__button"
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                    title="下移"
                    aria-label="下移状态项"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="customStatus__button customStatus__button--danger"
                    onClick={() => onChange(items.filter((existing) => existing.id !== item.id))}
                    title="移除"
                    aria-label="移除状态项"
                  >
                    ×
                  </button>
                </span>
              </div>

              <div className="customStatus__detailRow">
                {item.kind === 'collector' && (
                  <>
                    <label className="customStatus__field">
                      <span className="customStatus__fieldLabel">字段路径（选填）</span>
                      <input
                        className="customStatus__input"
                        value={item.field ?? ''}
                        placeholder="如 status 或 data.count"
                        onChange={(event) => {
                          const value = event.target.value
                          const next = [...items]
                          next[index] = { ...item, field: value === '' ? undefined : value }
                          onChange(next)
                        }}
                      />
                    </label>
                    <label className="customStatus__field customStatus__field--short">
                      <span className="customStatus__fieldLabel">后缀单位</span>
                      <input
                        className="customStatus__input"
                        value={item.suffix ?? ''}
                        placeholder="如 %"
                        onChange={(event) => {
                          const value = event.target.value
                          const next = [...items]
                          next[index] = { ...item, suffix: value === '' ? undefined : value }
                          onChange(next)
                        }}
                      />
                    </label>
                  </>
                )}
                <label className="customStatus__field customStatus__field--wide">
                  <span className="customStatus__fieldLabel">格式化表达式（选填）</span>
                  <input
                    className="customStatus__input"
                    value={item.expr ?? ''}
                    placeholder="如 round(cpu) + '%'"
                    onChange={(event) => {
                      const value = event.target.value
                      const next = [...items]
                      next[index] = { ...item, expr: value === '' ? undefined : value }
                      onChange(next)
                    }}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="settings__cardDesc">当前尚未添加自定义状态项，可从下方选择指标或采集源加入。</p>
      )}

      <div className="customStatus__section">
        <p className="customStatus__groupTitle">添加系统指标</p>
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

      <div className="customStatus__section">
        <p className="customStatus__groupTitle">添加采集数据源</p>
        <p className="settings__cardDesc">
          默认显示最近一次采集的记录数；填写字段路径（点分隔，如 <code>data.count</code>、
          <code>items.0.name</code>）后可提取特定字段值，未命中时显示「—」。
        </p>
        <div className="customStatus__addRow">
          {sources.length === 0 ? (
            <span className="settings__cardDesc">暂无可用采集任务，请先在「数据采集」中创建。</span>
          ) : (
            sources.map((source) => (
              <button
                key={source}
                type="button"
                className="customStatus__addButton"
                onClick={() => addCollector(source)}
              >
                ＋ {source}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="customStatus__vars">
        <p className="customStatus__groupTitle">表达式可用变量（受限求值引擎）</p>
        <p className="customStatus__varList">
          {STATUS_EXPR_VARIABLES.map((variable) => variable.name).join(' · ')}
        </p>
      </div>
    </section>
  )
}
