import { useEffect, useState } from 'react'
import type { IDockviewPanelProps } from 'dockview-react'
import { resolveDefinition } from '../../data/bindings'
import type { ResolvedBinding } from '../../data/bindings'
import { useInstanceStore } from '../state'
import { CATALOG } from './registry'
import './Card.css'

/**
 * **所有卡片型组件的统一格子渲染器**。
 *
 * 它管三件事：从共享状态取自己的定义 → 让数据层去取数 → 交给目录里对应的渲染器。
 * 它自己既不认识 SQL，也不认识某个具体组件的长相——
 * 这就是"组件目录"的意义（规格 §5.3）：加一个类型＝往目录里加一行，不动这里。
 */
export function ComponentPane(props: IDockviewPanelProps) {
  const definition = useInstanceStore((state) => state.definitions[props.api.id])
  const refreshTick = useInstanceStore((state) => state.refreshTick)

  const [values, setValues] = useState<ResolvedBinding[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const data = definition?.data

  useEffect(() => {
    if (data === undefined) return
    let alive = true
    setError(null)

    resolveDefinition(data)
      .then((resolved) => {
        if (alive) setValues(resolved)
      })
      .catch((reason: unknown) => {
        // 只要 message，不要 "Error: " 那个前缀（表达式的人话错误是主角）
        if (alive) setError(reason instanceof Error ? reason.message : String(reason))
      })

    return () => {
      alive = false
    }
  }, [data, refreshTick])

  if (!definition) {
    return (
      <section className="card card--quiet">
        <p className="card__note">这个格子还没有组件定义（可能没存住，或被跳过了）</p>
        <p className="card__source">面板 id：{props.api.id}</p>
      </section>
    )
  }

  if (error !== null) {
    return (
      <section className="card card--quiet" data-state="error">
        <p className="card__note">取数失败：{error}</p>
        <p className="card__source">组件 id：{definition.id}</p>
      </section>
    )
  }

  if (values === null) {
    return (
      <section className="card card--quiet">
        <p className="card__note">取数中…</p>
      </section>
    )
  }

  const spec = CATALOG[definition.type as keyof typeof CATALOG]
  if (spec === undefined) {
    return (
      <section className="card card--quiet" data-state="error">
        <p className="card__note">目录里没有「{definition.type}」这种组件</p>
      </section>
    )
  }

  // 形状对不上时在这里拦一道，比让每个渲染器各写一遍更不容易漏
  const shape = values[0]?.shape
  if (spec.expects === 'number' && shape !== 'number') {
    const rows = values[0]?.shape === 'rows' ? `${values[0].rows.length} 行` : '不是数字'
    return (
      <section className="card card--quiet" data-state="error">
        <p className="card__note">
          这个组件要一个数字，但取数给的是{rows}。把取数方式换成「表达式」「静态值」「数行数」或「距离某个日期」。
        </p>
        <p className="card__source">组件 id：{definition.id}</p>
      </section>
    )
  }
  if (spec.expects === 'rows' && shape !== 'rows') {
    return (
      <section className="card card--quiet" data-state="error">
        <p className="card__note">
          这个组件要若干行，但取数给的是一张数字。把取数方式换成「一份查询」。
        </p>
        <p className="card__source">组件 id：{definition.id}</p>
      </section>
    )
  }

  return <spec.render definition={definition} values={values} />
}
