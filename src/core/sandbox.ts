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
import type { RowQuery, Row } from '../shell/tauri'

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

const TABLES = new Set(['area', 'task', 'event', 'component', 'collector_row'])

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
  'not-object': '请求的形状不对：应该是 { table, columns?, filter?, orderBy?, descending?, limit? }',
  'bad-table': '不能查这张表（只有 area / task / event / component）',
  'out-of-scope': '这张卡片没有声明读取这张表的权限',
  'bad-column': '列的写法不对（只能用字母、数字、下划线）',
  'bad-filter': '过滤名不认识（all / open / done / upcoming / past）',
  'bad-limit': `条数要么不写，要么写 1–${SANDBOX_QUERY_MAX_ROWS}`,
  'bad-order': '排序方向只能是 true / false',
  'bad-where': `等值过滤只接受最多 4 组「列名: 字符串值」（值 1–200 字）`,
}

const COLUMN_PATTERN = /^[a-z_][a-z0-9_]{0,63}$/

/**
 * 把外部来的请求校验成一份**可以交给 Rust 执行**的查询。
 *
 * `scopes` 为空表示"没声明作用域"——这时按"四张只读表都允许"处理（本机单用户，
 * 真正的越权风险是**把数据传出去**，而沙箱没有网络）。声明了作用域就按声明收窄。
 */
export function parseSandboxQuery(
  raw: unknown,
  scopes: readonly SandboxScope[] = [],
): { ok: true; query: RowQuery } | { ok: false; reason: SandboxQueryFailure } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: 'not-object' }
  }
  const request = raw as Record<string, unknown>

  const table = request.table
  if (typeof table !== 'string' || !TABLES.has(table)) return { ok: false, reason: 'bad-table' }

  // 作用域：声明了就必须在里面
  const scope = scopes.find((item) => item.table === table)
  if (scopes.length > 0 && scope === undefined) return { ok: false, reason: 'out-of-scope' }

  let columns: string[] | undefined
  if (request.columns !== undefined) {
    if (!Array.isArray(request.columns)) return { ok: false, reason: 'bad-column' }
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
  }

  let filter: string | undefined
  if (request.filter !== undefined) {
    if (typeof request.filter !== 'string' || !FILTERS.has(request.filter)) {
      return { ok: false, reason: 'bad-filter' }
    }
    // 表与过滤的**组合**也要合法：task 有 open/done，event 有 upcoming/past，别的表只有 all
    const allowed = TABLE_FILTERS[table as keyof typeof TABLE_FILTERS]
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
 * 写歪了就当没写（不让脏值影响权限判断）——但**写歪了就意味着"不限制"**，
 * 所以这里宁可保守：只要有一项不合法，整份作废并返回空数组（= 未声明作用域）。
 */
export function parseSandboxScopes(raw: unknown): SandboxScope[] {
  if (!Array.isArray(raw)) return []
  const scopes: SandboxScope[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return []
    const record = item as Record<string, unknown>
    if (typeof record.table !== 'string' || !TABLES.has(record.table)) return []
    const scope: SandboxScope = { table: record.table }
    if (record.columns !== undefined) {
      if (!Array.isArray(record.columns)) return []
      const columns: string[] = []
      for (const column of record.columns) {
        if (typeof column !== 'string' || !COLUMN_PATTERN.test(column)) return []
        columns.push(column)
      }
      scope.columns = columns
    }
    scopes.push(scope)
  }
  return scopes
}

/** 采集器一次最多声明多少个可联网主机（多了就不像"精挑细选"了）。 */
export const SANDBOX_MAX_HOSTS = 8

/** 主机名：小写字母/数字/点/连字符，必须带点（挡掉 localhost 与裸 IP）。 */
const HOST_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/
/** 纯 IPv4 也长得像域名（127.0.0.1），单独挡掉：采集白名单只接受域名。 */
const IPV4_PATTERN = /^\d{1,3}(\.\d{1,3}){3}$/

/**
 * 允许的**回环**主机（本地调试用）。
 *
 * ⚠️ 代价要说清：一旦允许，卡片就能访问你本机上跑的任何 HTTP 服务
 * （比如别的本地工具、开发服务器），这是典型的 SSRF 面。
 * 之所以还是放开，是因为"采集本地数据"是这台机器的真实需求，
 * 而本应用是单用户本地程序——风险可接受，但**必须写在代码里让人看见**。
 */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1'])

/**
 * 解析卡片声明的**联网白名单**（`props.allowHosts`）。
 *
 * 写歪了就当没写（返回空数组）——安全上这是**收紧**：没声明就等于不许联网。
 */
export function parseSandboxHosts(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const hosts: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') return []
    const host = item.trim().toLowerCase()
    // 回环主机单独放行（见 LOOPBACK_HOSTS 上面的说明）；其它裸 IP / 裸主机名一律拒
    const loopback = LOOPBACK_HOSTS.has(host)
    if (!loopback && (!HOST_PATTERN.test(host) || IPV4_PATTERN.test(host))) return []
    hosts.push(host)
    if (hosts.length > SANDBOX_MAX_HOSTS) return []
  }
  return hosts
}
