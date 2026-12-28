import { backgroundVar } from '../../core/component'
import { childAsDefinition } from '../../core/stack'
import type { StackProps } from '../../core/stack'
import { CATALOG } from './registry'
import type { CardRenderProps } from './types'
import { useStackValues } from './useStackValues'
import './StackCard.css'

/**
 * **复合卡片**的渲染（M6′ P1，P2c 起用共享的取数 hook）。
 *
 * 核心思路：**每块子组件都用现有的卡片渲染器**。
 * 它们本来就是纯函数（`({definition, values}) => JSX`），
 * 所以这一层只做三件事：算位置、给每块取数、把结果交给对应的渲染器。
 *
 * 取数在 `useStackValues` 里——编辑器的画布用的是同一个 hook，
 * 所以「编辑时看到的」和「格子里看到的」是同一份数据（不会再出现"编辑时数字是空的"）。
 */
export function StackCard({
  definition,
  refreshToken,
  sort,
  onSort,
  onIntent,
  onWindow,
}: CardRenderProps) {
  const props = definition.props as StackProps
  const children = Array.isArray(props.children) ? props.children : []
  const { values, error } = useStackValues(children)

  if (children.length === 0) {
    return (
      <section className="card card--quiet">
        <p className="card__note">当前复合卡片尚未添加子组件。</p>
        <p className="card__source">可通过「编辑卡片」添加子组件，或通过「变更提案」由 AI 辅助生成。</p>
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
              // 块级外观：这一块**所占区域**的背景与透明度（作者要的第二级）
              ...(backgroundVar(child.style?.background) === null
                ? {}
                : { background: backgroundVar(child.style?.background) as string }),
              ...(child.style?.opacity === undefined ? {} : { opacity: Number(child.style.opacity) }),
            }}
          >
            <Renderer
              definition={childAsDefinition(definition.id, child)}
              values={values[child.id] ?? []}
              refreshToken={refreshToken}
              sort={sort}
              onSort={onSort}
              onIntent={onIntent}
              onWindow={onWindow}
            />
          </div>
        )
      })}

      {error !== null && <p className="stack__error">子组件数据加载异常：{error}</p>}
    </div>
  )
}
