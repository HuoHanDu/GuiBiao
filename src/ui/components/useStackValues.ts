import { useEffect, useMemo, useState } from 'react'
import { resolveDefinition } from '../../data/bindings'
import type { ResolvedBinding } from '../../data/bindings'
import type { StackChild } from '../../core/stack'
import { useInstanceStore } from '../state'

/**
 * **给复合卡片的每一块取数**（M6′ P2c）。
 *
 * 为什么抽成 hook：同一件事有两个使用方——
 *   · `StackCard`（显示在格子里，要真实数据）
 *   · `StackEditor`（编辑时也要看见真实数据，否则"排版好了但数字是空的"）
 * 两边各写一遍就会分叉（这个项目已经因为"同一件事写两处"漏过好几次）。
 *
 * 依赖只认 `id + data` 的内容化 key：`children` 每次渲染都是新数组，
 * 直接当依赖会无限重取（这点在 P1 的 StackCard 里踩过一次）。
 */
export function useStackValues(children: readonly StackChild[]): {
  values: Record<string, ResolvedBinding[]>
  error: string | null
} {
  const refreshTick = useInstanceStore((state) => state.refreshTick)
  const dataKey = useMemo(
    () => JSON.stringify(children.map((child) => [child.id, child.data])),
    [children],
  )

  const [values, setValues] = useState<Record<string, ResolvedBinding[]>>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setError(null)
    const tasks = children.map(async (child) => {
      try {
        const resolved = await resolveDefinition(child.data ?? [])
        return [child.id, resolved] as const
      } catch (reason) {
        // 一块出错不该让整张卡空掉：那一块给空数据，错误集中报一次
        if (alive) setError(reason instanceof Error ? reason.message : String(reason))
        return [child.id, []] as const
      }
    })

    void Promise.all(tasks).then((pairs) => {
      if (alive) setValues(Object.fromEntries(pairs))
    })

    return () => {
      alive = false
    }
    // dataKey 已经代表"每块的 id 与取数"；refreshTick 是「重读一次」
  }, [dataKey, refreshTick])

  return { values, error }
}
