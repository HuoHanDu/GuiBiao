/**
 * **沙箱卡片的只读查询**（P0：RPC 通道）。
 *
 * 背景：沙箱卡片以前只能"等外壳推数据"——它的取数种类是写死的（count/sum/ratio/query…）。
 * 想让它自己问"我要 task 的 title 和前 20 条"，就必须有一条**请求—响应**通道。
 * 这一层负责**校验每一个请求**：能查哪张表、哪些列、怎么过滤、最多几行、多久之内能问几次。
 *
 * 三道防线（缺一不可）：
 *  1. **来源**：只认这张卡片自己的 iframe（`event.source`），不认别的窗口；
 *  2. **形状**：表/列/过滤/条数全部走白名单，拼 SQL 的活仍然由 Rust 干；
 *  3. **配额**：单次条数上限、滑动窗口内的请求次数上限、结果体积上限——防止一张坏卡把界面拖垮。
 *
 * 还有一条**不是**靠这里保证的：沙箱没有网络（CSP `default-src 'none'`），
 * 所以"读到数据也传不出去"。单用户本机应用里，"能读自己的库"本身不是越权。
 */

import { TABLE_FILTERS } from './component'
import type { RowQuery, Row } from './query'

/** 单次查询最多返回多少行（再多也没人看，还会卡住渲染）。 */
export const SANDBOX_QUERY_MAX_ROWS = 200

/** 5 秒滑动窗口内，一张卡片最多能问几次。 */
export const SANDBOX_QUERY_WINDOW_MS = 5000
export const SANDBOX_QUERY_MAX_PER_WINDOW = 20

/** 一次查询结果最多多少字节（序列化后），防止一张卡把界面撑爆。 */
export const SANDBOX_RESULT_MAX_CHARS = 256 * 1024

/** 卡片的"作用域"：它允许读哪张表的哪些列（`props.scopes`，可选）。 */
export type SandboxScope = {
  table: string
  /** 不写＝这张表的所有白名单列 */
  columns?: string[]
}

/**
 * 作用域解析策略（安全原则：**fail-closed / 失败默认拒绝**）：
 *  · `unrestricted` — 卡片没写 `scopes`（本地断网沙箱允许读五张白名单表）
 *  · `restricted`   — 卡片合法声明了 `scopes`，只能读名单里的表和列
 *  · `invalid`      — 卡片写了 `scopes` 但格式写坏了 → **拒绝全部查询**（绝不降级成不限制）
 */
export type SandboxScopePolicy =
  | { mode: 'unrestricted' }
  | { mode: 'restricted'; scopes: SandboxScope[] }
  | { mode: 'invalid' }

const TABLES = new Set(['area', 'task', 'event', 'component', 'collector_row'])

/** 沙箱可查五张表各自允许的命名过滤（补齐 `collector_row: ['all']`）。 */
const SANDBOX_TABLE_FILTERS: Record<string, readonly string[]> = {
  ...TABLE_FILTERS,
  collector_row: ['all'],
}

/** 命名过滤（与 Rust `RowFilter::parse` 一一对应）。 */
const FILTERS = new Set(['all', 'open', 'done', 'upcoming', 'past'])

export type SandboxQueryFailure =
  | 'not-object'
  | 'bad-table'
  | 'out-of-scope'
  | 'bad-column'
  | 'bad-filter'
  | 'bad-limit'
  | 'bad-order'
  | 'bad-where'

export const SANDBOX_QUERY_FAILURE_TEXT: Record<SandboxQueryFailure, string> = {
  'not-object': '查询参数格式无效，须为 { table, columns?, filter?, orderBy?, descending?, limit? } 对象',
  'bad-table': '目标表不在白名单中（仅允许 area / task / event / component / collector_row）',
  'out-of-scope': '当前卡片未声明访问目标表或字段的权限',
  'bad-column': '列名格式无效（仅允许小写字母、数字与下划线）',
  'bad-filter': '不支持的命名过滤条件（仅允许 all / open / done / upcoming / past）',
  'bad-limit': `返回条数上限须省略或为 1–${SANDBOX_QUERY_MAX_ROWS} 之间的整数`,
  'bad-order': '排序方向参数须为布尔值（true / false）',
  'bad-where': `等值过滤条件最多支持 4 组「列名: 字符串值」（值长度 1–200 字符）`,
}

const COLUMN_PATTERN = /^[a-z_][a-z0-9_]{0,63}$/

function normalizeScopePolicy(
  scopesOrPolicy: SandboxScopePolicy | readonly SandboxScope[],
): SandboxScopePolicy {
  if (Array.isArray(scopesOrPolicy)) {
    return scopesOrPolicy.length === 0
      ? { mode: 'unrestricted' }
      : { mode: 'restricted', scopes: [...scopesOrPolicy] }
  }
  return scopesOrPolicy as SandboxScopePolicy
}

/**
 * 把外部来的请求校验成一份**可以交给 Rust 执行**的查询。
 *
 * - `mode: 'unrestricted'`：没声明作用域，按五张只读白名单表放行（沙箱彻底无网，数据传不出去）；
 * - `mode: 'restricted'`：按声明收窄表与列；若声明了列白名单而请求省略 `columns`，自动收窄到白名单列；
 * - `mode: 'invalid'`：声明写坏了，一律拒绝（fail-closed）。
 */
export function parseSandboxQuery(
  raw: unknown,
  scopesOrPolicy: SandboxScopePolicy | readonly SandboxScope[] = { mode: 'unrestricted' },
): { ok: true; query: RowQuery } | { ok: false; reason: SandboxQueryFailure } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: 'not-object' }
  }
  const request = raw as Record<string, unknown>

  const table = request.table
  if (typeof table !== 'string' || !TABLES.has(table)) return { ok: false, reason: 'bad-table' }

  const policy = normalizeScopePolicy(scopesOrPolicy)
  if (policy.mode === 'invalid') return { ok: false, reason: 'out-of-scope' }

  // 作用域：声明了就必须在里面
  const scope = policy.mode === 'restricted'
    ? policy.scopes.find((item) => item.table === table)
    : undefined
  if (policy.mode === 'restricted' && scope === undefined) {
    return { ok: false, reason: 'out-of-scope' }
  }

  let columns: string[] | undefined
  if (request.columns !== undefined) {
    if (!Array.isArray(request.columns)) return { ok: false, reason: 'bad-column' }
    if (request.columns.length === 0 && scope?.columns !== undefined) {
      return { ok: false, reason: 'out-of-scope' }
    }
    const list: string[] = []
    for (const item of request.columns) {
      if (typeof item !== 'string' || !COLUMN_PATTERN.test(item)) {
        return { ok: false, reason: 'bad-column' }
      }
      // 声明了列白名单，就一个字都不许多读
      if (scope?.columns !== undefined && !scope.columns.includes(item)) {
        return { ok: false, reason: 'out-of-scope' }
      }
      list.push(item)
    }
    columns = list
  } else if (scope?.columns !== undefined) {
    // 防绕过：声明了列白名单但请求省略 columns 时，不能让 Rust 回退成 default_columns（那可能含白名单外的列）
    if (scope.columns.length === 0) return { ok: false, reason: 'out-of-scope' }
    columns = [...scope.columns]
  }

  let filter: string | undefined
  if (request.filter !== undefined) {
    if (typeof request.filter !== 'string' || !FILTERS.has(request.filter)) {
      return { ok: false, reason: 'bad-filter' }
    }
    // 表与过滤的**组合**也要合法：task 有 open/done，event 有 upcoming/past，别的表只有 all
    const allowed = SANDBOX_TABLE_FILTERS[table]
    if (allowed === undefined || !allowed.includes(request.filter)) {
      return { ok: false, reason: 'bad-filter' }
    }
    filter = request.filter
  }

  // 等值过滤（Q27）：只允许"列 = 字符串值"，列名过标识符规则与作用域，值走 SQL 参数。
  // 典型用法：`{ table: "collector_row", where: { source: "oc-usage" } }`。
  let where: Record<string, string> | undefined
  if (request.where !== undefined) {
    const raw = request.where
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return { ok: false, reason: 'bad-where' }
    }
    const entries = Object.entries(raw as Record<string, unknown>)
    if (entries.length === 0 || entries.length > 4) return { ok: false, reason: 'bad-where' }
    const pairs: Record<string, string> = {}
    for (const [column, value] of entries) {
      if (!COLUMN_PATTERN.test(column)) return { ok: false, reason: 'bad-where' }
      if (typeof value !== 'string') return { ok: false, reason: 'bad-where' }
      if (value.length === 0 || value.length > 200) return { ok: false, reason: 'bad-where' }
      // 声明了作用域列白名单，就不许按白名单外的列过滤
      if (scope?.columns !== undefined && !scope.columns.includes(column)) {
        return { ok: false, reason: 'out-of-scope' }
      }
      pairs[column] = value
    }
    where = pairs
  }

  let limit: number | undefined
  if (request.limit !== undefined) {
    if (
      typeof request.limit !== 'number' ||
      !Number.isInteger(request.limit) ||
      request.limit < 1 ||
      request.limit > SANDBOX_QUERY_MAX_ROWS
    ) {
      return { ok: false, reason: 'bad-limit' }
    }
    limit = request.limit
  }

  let orderBy: string | undefined
  if (request.orderBy !== undefined) {
    if (typeof request.orderBy !== 'string' || !COLUMN_PATTERN.test(request.orderBy)) {
      return { ok: false, reason: 'bad-column' }
    }
    if (scope?.columns !== undefined && !scope.columns.includes(request.orderBy)) {
      return { ok: false, reason: 'out-of-scope' }
    }
    orderBy = request.orderBy
  }

  let descending: boolean | undefined
  if (request.descending !== undefined) {
    if (typeof request.descending !== 'boolean') return { ok: false, reason: 'bad-order' }
    descending = request.descending
  }

  return {
    ok: true,
    query: {
      table,
      ...(columns === undefined ? {} : { columns }),
      ...(filter === undefined ? {} : { filter }),
      ...(orderBy === undefined ? {} : { orderBy }),
      ...(descending === undefined ? {} : { descending }),
      limit: limit ?? 50,
      ...(where === undefined ? {} : { where }),
    },
  }
}

/** 一条滑动窗口限流器：沙箱连问 20 次以上就停一会。 */
export class QueryRateLimiter {
  private hits: number[] = []
  private readonly windowMs: number
  private readonly max: number

  constructor(
    windowMs: number = SANDBOX_QUERY_WINDOW_MS,
    max: number = SANDBOX_QUERY_MAX_PER_WINDOW,
  ) {
    this.windowMs = windowMs
    this.max = max
  }

  /** 记一次；超限返回 false。 */
  take(now: number = Date.now()): boolean {
    this.hits = this.hits.filter((time) => now - time < this.windowMs)
    if (this.hits.length >= this.max) return false
    this.hits.push(now)
    return true
  }
}

/** 结果太大就别往回送（送过去也只会把界面卡住）。 */
export function tooBigResult(rows: readonly Row[]): boolean {
  return JSON.stringify(rows).length > SANDBOX_RESULT_MAX_CHARS
}

/**
 * 解析卡片声明的**作用域**（`props.scopes`）。
 *
 * 形状：`[{ "table": "task", "columns": ["title", "due_at_us"] }]`
 *
 * 安全纪律（fail-closed）：
 *  · 未传 `scopes`（`undefined`）→ `{ mode: 'unrestricted' }`；
 *  · 传了 `scopes` 但任何一项不合法 → `{ mode: 'invalid' }`（**拒绝全部查询**，绝不静默降级为不限制）。
 */
export function parseSandboxScopes(raw: unknown): SandboxScopePolicy {
  if (raw === undefined) return { mode: 'unrestricted' }
  if (!Array.isArray(raw)) return { mode: 'invalid' }
  const scopes: SandboxScope[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return { mode: 'invalid' }
    }
    const record = item as Record<string, unknown>
    if (typeof record.table !== 'string' || !TABLES.has(record.table)) {
      return { mode: 'invalid' }
    }
    const scope: SandboxScope = { table: record.table }
    if (record.columns !== undefined) {
      if (!Array.isArray(record.columns)) return { mode: 'invalid' }
      const columns: string[] = []
      for (const column of record.columns) {
        if (typeof column !== 'string' || !COLUMN_PATTERN.test(column)) {
          return { mode: 'invalid' }
        }
        columns.push(column)
      }
      scope.columns = columns
    }
    scopes.push(scope)
  }
  return { mode: 'restricted', scopes }
}
