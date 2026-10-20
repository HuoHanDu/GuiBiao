import { useEffect, useMemo, useState } from 'react'
import { resolveDefinition } from '../../data/bindings'
import type { ResolvedBinding } from '../../data/bindings'
import { useInstanceStore } from '../state'
import { childAsDefinition } from '../../core/stack'
import type { StackProps } from '../../core/stack'
import { CATALOG } from './registry'
import type { CardRenderProps } from './types'
import './StackCard.css'

/**
 * **复合卡片**的渲染（M6′ P1）。
 *
 * 核心思路：**每块子组件都用现有的卡片渲染器**。
 * 它们本来就是纯函数（`({definition, values}) => JSX`），
 * 所以这一层只做三件事：算位置、给每块取数、把结果交给对应的渲染器。
 *
 * 取数是**每块各自一条**（规格里的"组件不查库"，这里也一样：
 * 数据由外壳取好、渲染器只负责摆）。所以"多平台用量"＝多块各自一条表达式。
 */
export function StackCard({ definition }: CardRenderProps) {
  const props = definition.props as StackProps
  const children = Array.isArray(props.children) ? props.children : []
  const refreshTick = useInstanceStore((state) => state.refreshTick)

  // 子块列表会在每次渲染时是新数组，直接当依赖会无限重取；用内容化的 key
  const childrenKey = useMemo(() => JSON.stringify(children.map((child) => [child.id, child.data])), [children])

  const [values, setValues] = useState<Record<string, ResolvedBinding[]>>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setError(null)
    const entries = children.map(async (child) => {
      try {
        const resolved = await resolveDefinition(child.data ?? [])
        return [child.id, resolved] as const
      } catch (reason) {
        // 一块取数失败不该让整张卡空掉：那一块给空数据，错误集中报到卡片底部
        if (alive) setError(reason instanceof Error ? reason.message : String(reason))
        return [child.id, []] as const
      }
    })
    void Promise.all(entries).then((pairs) => {
      if (alive) setValues(Object.fromEntries(pairs))
    })
    return () => {
      alive = false
    }
    // childrenKey 已经代表"子块的 id 与取数"；refreshTick 是"重读一次"
  }, [childrenKey, refreshTick])

  if (children.length === 0) {
    return (
      <section className="card card--quiet">
        <p className="card__note">这张复合卡片里还没有内容。</p>
        <p className="card__source">用「✦ 提案」给它加几块，或者用编辑器摆一摆。</p>
      </section>
    )
  }

  return (
    <div className="stack">
      {children.map((child) => {
        const spec = CATALOG[child.kind]
        if (spec === undefined) return null
        const Renderer = spec.render
        const box = child.box
        return (
          <div
            key={child.id}
            className="stack__cell"
            data-child={child.id}
            style={{
              left: `${box.x}%`,
              top: `${box.y}%`,
              width: `${box.w}%`,
              height: `${box.h}%`,
              // 子块大小差异很大：小格子里的卡片用紧凑内边距（见 StackCard.css）
              ["--stack-cell-h" as string]: String(box.h),
            }}
          >
            <Renderer
              definition={childAsDefinition(definition.id, child)}
              values={values[child.id] ?? []}
            />
          </div>
        )
      })}

      {error !== null && <p className="stack__error">有一块取数出错：{error}</p>}
    </div>
  )
}
