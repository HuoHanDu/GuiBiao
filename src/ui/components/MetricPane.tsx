import { useEffect, useState } from 'react'
import type { IDockviewPanelProps } from 'dockview-react'
import type { MetricProps } from '../../core/component'
import { resolveBinding } from '../../data/bindings'
import type { ResolvedBinding } from '../../data/bindings'
import { useInstanceStore } from '../state'
import { MetricCard } from './MetricCard'

/**
 * 指标卡的**格子渲染器**：从共享状态里取自己的定义 → 解析 `data` 声明 → 把值交给展示组件。
 *
 * 注意它自己没有 `invoke`：取数走 `src/data`，展示走 `MetricCard`。
 * 这就是"组件不查库"在代码里的样子（规格 §5.2）。
 */
export function MetricPane(props: IDockviewPanelProps) {
  const definition = useInstanceStore((state) => state.definitions[props.api.id])
  const refreshTick = useInstanceStore((state) => state.refreshTick)

  const [resolved, setResolved] = useState<ResolvedBinding | null>(null)
  const [error, setError] = useState<string | null>(null)

  const binding = definition?.data[0]

  useEffect(() => {
    if (!binding) return
    let alive = true
    setError(null)

    resolveBinding(binding)
      .then((value) => {
        if (alive) setResolved(value)
      })
      .catch((reason: unknown) => {
        // 只要 message，不要 "Error: " 那个前缀（表达式的人话错误是主角）
        if (alive) setError(reason instanceof Error ? reason.message : String(reason))
      })

    return () => {
      alive = false
    }
  }, [binding, refreshTick])

  if (!definition) {
    return (
      <section className="metric metric--quiet">
        <p className="metric__note">这个格子还没有组件定义（可能没存住，或被跳过了）</p>
        <p className="metric__source">面板 id：{props.api.id}</p>
      </section>
    )
  }

  if (!binding) {
    return (
      <section className="metric metric--quiet">
        <p className="metric__note">这张卡片没有取数声明</p>
        <p className="metric__source">组件 id：{definition.id}</p>
      </section>
    )
  }

  if (error !== null) {
    return (
      <section className="metric metric--quiet" data-state="error">
        <p className="metric__note">取数失败：{error}</p>
        <p className="metric__source">组件 id：{definition.id}</p>
      </section>
    )
  }

  if (resolved === null) {
    return (
      <section className="metric metric--quiet">
        <p className="metric__note">取数中…</p>
      </section>
    )
  }

  const metricProps = definition.props as MetricProps
  return (
    <MetricCard
      label={metricProps.label ?? definition.title ?? '指标'}
      value={resolved.value}
      unit={resolved.unit}
      source={resolved.source}
    />
  )
}
