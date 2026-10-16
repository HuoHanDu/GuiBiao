import type { ComponentDefinition } from '../../core/component'
import type { ResolvedBinding } from '../../data/bindings'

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
