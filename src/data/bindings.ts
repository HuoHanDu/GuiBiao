import type { DataBinding } from '../core/component'
import { daysUntil } from '../core/dates'
import { countRows } from '../shell/tauri'

/**
 * data 层（第 5 步）：把组件的 `data` 声明变成**值**。
 *
 * 这一层是"组件不查库"这条纪律的落点（规格 §5.2）：
 * 只有这里碰 shell（进而碰 SQLite），组件拿到的只是 `ResolvedBinding`——
 * 它既不知道数据从哪来，也就没法偷偷绕过声明去查库。
 */
export type ResolvedBinding = {
  value: number
  unit: string
  /** 给人看的来源说明（显示在卡片脚注上） */
  source: string
}

/** 解析一条取数声明。 */
export async function resolveBinding(binding: DataBinding): Promise<ResolvedBinding> {
  switch (binding.kind) {
    case 'static':
      return { value: binding.value, unit: binding.unit ?? '', source: '静态值' }

    case 'count': {
      const value = await countRows(binding.table)
      return { value, unit: '条', source: `本地表 ${binding.table}` }
    }

    case 'days-until':
      return { value: daysUntil(binding.date), unit: '天', source: `日期 ${binding.date}` }
  }
}

/** 按顺序解析多声明（指标卡目前只用第一条，列表/表格将来会用多条）。 */
export async function resolveBindings(bindings: readonly DataBinding[]): Promise<ResolvedBinding[]> {
  return Promise.all(bindings.map(resolveBinding))
}
