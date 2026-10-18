import type { ComponentDefinition } from '../../core/component'
import type { ResolvedBinding } from '../../data/bindings'
import type { Row } from '../../shell/tauri'

/**
 * 目录里每个渲染器收到的东西：**定义 ＋ 已经取到的值**。
 *
 * 注意这里没有 `invoke`、没有 SQL——取数发生在 `src/data`，渲染器只负责把值摆出来。
 * 这就是规格 §5.2"组件不查库"在代码里的边界。
 */
export type CardRenderProps = {
  definition: ComponentDefinition
  values: readonly ResolvedBinding[]
}

/** 取第 `index` 条声明算出来的**那个数**；形状不对就给 null（由调用方说人话）。 */
export function numberAt(
  values: readonly ResolvedBinding[],
  index = 0,
): { value: number; unit: string; source: string } | null {
  const binding = values[index]
  if (binding === undefined || binding.shape !== 'number') return null
  return { value: binding.value, unit: binding.unit, source: binding.source }
}

/** 取第 `index` 条声明查出来的**那些行**；形状不对就给 null。 */
export function rowsAt(
  values: readonly ResolvedBinding[],
  index = 0,
): { columns: string[]; rows: Row[]; source: string } | null {
  const binding = values[index]
  if (binding === undefined || binding.shape !== 'rows') return null
  return { columns: binding.columns, rows: binding.rows, source: binding.source }
}
