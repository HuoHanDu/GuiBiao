import type { DataBinding } from '../core/component'
import { withQuerySort } from '../core/component'
import type { QuerySort } from '../core/component'
import { daysUntil, formatStamp } from '../core/dates'
import { evaluateExpression, typeName } from '../core/expr'
import { countRows, queryRows } from '../shell/tauri'
import type { Row } from '../shell/tauri'

/**
 * data 层（第 5 步起）：把组件的 `data` 声明变成**值**。
 *
 * 这一层是"组件不查库"这条纪律的落点（规格 §5.2）：
 * 只有这里碰 shell（进而碰 SQLite），组件拿到的只是 `ResolvedBinding`——
 * 它既不知道数据从哪来，也就没法偷偷绕过声明去查库。
 *
 * 从 M1′ 起取数结果有**两种形状**：一个数，或者若干行。
 * 用 `shape` 区分而不是塞进同一个字段——卡片就必须显式说清它要哪一种。
 */
export type ResolvedBinding =
  | {
      shape: 'number'
      value: number
      unit: string
      /** 给人看的来源说明（显示在卡片脚注上） */
      source: string
    }
  | {
      shape: 'rows'
      columns: string[]
      rows: Row[]
      source: string
    }

/** 把一行里的某个值变成人看的文字（时间列会格式化成日期）。 */
export function formatCell(value: Row[string], column: string): string {
  if (value === null || value === undefined) return '—'
  if (column.endsWith('_at_us') && typeof value === 'number') return formatStamp(value)
  if (typeof value === 'boolean') return value ? '是' : '否'
  return String(value)
}

/** 解析一条取数声明。 */
export async function resolveBinding(binding: DataBinding): Promise<ResolvedBinding> {
  switch (binding.kind) {
    case 'static':
      return { shape: 'number', value: binding.value, unit: binding.unit ?? '', source: '静态值' }

    case 'count': {
      const value = await countRows(binding.table)
      return { shape: 'number', value, unit: '条', source: `本地表 ${binding.table}` }
    }

    case 'days-until':
      return {
        shape: 'number',
        value: daysUntil(binding.date),
        unit: '天',
        source: `日期 ${binding.date}`,
      }

    case 'expr': {
      // 求值失败**不是异常**，是"一句人话"——直接抛给界面显示（卡片会说清第几个字符错在哪）
      const result = evaluateExpression(binding.source)
      if (!result.ok) {
        throw new Error(result.message)
      }
      if (typeof result.value !== 'number') {
        throw new Error(
          `表达式算出来的是${typeName(result.value)}，这个组件只显示数字：${binding.source}`,
        )
      }
      return {
        shape: 'number',
        value: result.value,
        unit: binding.unit ?? '',
        source: `表达式 ${binding.source}`,
      }
    }

    case 'query': {
      const result = await queryRows({
        table: binding.table,
        ...(binding.columns !== undefined ? { columns: binding.columns } : {}),
        ...(binding.filter !== undefined ? { filter: binding.filter } : {}),
        ...(binding.orderBy !== undefined ? { orderBy: binding.orderBy } : {}),
        ...(binding.descending !== undefined ? { descending: binding.descending } : {}),
        ...(binding.limit !== undefined ? { limit: binding.limit } : {}),
      })
      const filterText =
        binding.filter !== undefined && binding.filter !== 'all' ? ` · ${binding.filter}` : ''
      return {
        shape: 'rows',
        columns: result.columns,
        rows: result.rows,
        source: `本地表 ${binding.table}${filterText}`,
      }
    }
  }
}

/** 按顺序解析多声明（文本组件是空的，指标卡只用第一条）。 */
export async function resolveBindings(bindings: readonly DataBinding[]): Promise<ResolvedBinding[]> {
  return Promise.all(bindings.map(resolveBinding))
}

/**
 * 一份定义的取数：把 `definition.data` 里的声明**逐条**解析成值。
 *
 * 界面只调这一个函数，于是"组件不许自己查库"就成了结构上的事实——
 * 渲染器拿到的永远是已经算好的值（`CardRenderProps.values`）。
 *
 * `options.sort` 是**视图里的临时排序**（表格点表头）：只影响这一次取数，
 * 不会写回定义、也不会落库。
 */
export async function resolveDefinition(
  data: readonly DataBinding[],
  options?: { sort?: QuerySort | null },
): Promise<ResolvedBinding[]> {
  const prepared =
    options?.sort === undefined || options.sort === null
      ? data
      : data.map((binding) => withQuerySort(binding, options.sort))
  return resolveBindings(prepared)
}
