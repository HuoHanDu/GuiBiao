/**
 * **自定义状态栏格子**（作者的 D-170 需求）。
 *
 * 作者的原话：状态栏自定义不只是"开关内建格子"，还要能**自己加格子**，
 * 比如 CPU、内存、网速这种"跑一个函数算出来的值"。
 *
 * 设计（安全优先）：
 * - 前端**不执行任意代码**，只从内核预置的指标里选一个（`CUSTOM_METRICS`）；
 * - 指标由 Rust 侧采样（`read_system_metrics`），前端只负责格式化与显示；
 * - 一个格子 = `{ id, label, metric }`，存进 `setting['statusbar.custom']`。
 *
 * 为什么不做"用户写 JS 表达式"：那等于把系统监控能力交给一段任意脚本，
 * 而这个应用的沙箱纪律是"卡片只能读白名单数据"。先用"选指标"覆盖真实需求，
 * 以后真需要表达式，也是在指标之上加一层受限求值器（复用 core/expression 的白名单思路）。
 */

/** 内核能提供的指标（与 Rust `SystemMetrics` 字段对应）。 */
export const CUSTOM_METRICS = ['cpu', 'mem', 'net-rx', 'net-tx', 'disk-free', 'uptime'] as const
export type CustomMetric = (typeof CUSTOM_METRICS)[number]

export const CUSTOM_METRIC_LABELS: Record<CustomMetric, string> = {
  cpu: 'CPU 占用',
  mem: '内存占用',
  'net-rx': '下行速率',
  'net-tx': '上行速率',
  'disk-free': '磁盘剩余',
  uptime: '开机时长',
}

export type CustomStatusItem = {
  id: string
  /** 状态条上显示的名字（用户自己填，比如「CPU」） */
  label: string
  /**
   * 数据来源：
   *  · `metric`    —— 内核探针（CPU/内存/网速/磁盘/开机时长）
   *  · `collector` —— 某个采集来源的最新结果（站点 status、API 计数……）
   */
  kind: 'metric' | 'collector'
  /** kind=metric 时用 */
  metric?: CustomMetric
  /** kind=collector 时用：采集计划里的 source 标识 */
  source?: string
  /**
   * kind=collector 时可选：**只取某个字段**（D-173）。
   *
   * 写法是最小的点路径，不带 `$.`：`status`、`data.count`、`metrics.load.1`。
   * 留空则显示"行数"（默认行为）。
   */
  field?: string
  /**
   * 显示在值后面的单位（D-179），例如 `%`、` 条`、` GB`。
   *
   * 为什么单独一个字段：取字段拿到的往往是裸数字（API 返回 1 就是 1），
   * 单位放在标签里会变成"5h% 1"这种读不通的样子。
   */
  suffix?: string
  /**
   * 可选：**受限表达式**（D-172）。写了它就忽略上面的默认格式，改用它算出来的文本。
   *
   * 可用变量见 `STATUS_EXPR_VARIABLES`；引擎是 core/expr（白名单函数 + AST，无可执行代码）。
   */
  expr?: string
}

/** 内核返回的指标快照。 */
export type SystemMetrics = {
  cpuPercent: number
  memPercent: number
  memUsedBytes: number
  memTotalBytes: number
  netRxPerSec: number
  netTxPerSec: number
  diskFreeBytes: number
  diskTotalBytes: number
  uptimeSeconds: number
  sampleMs: number
}

export const EMPTY_METRICS: SystemMetrics = {
  cpuPercent: 0,
  memPercent: 0,
  memUsedBytes: 0,
  memTotalBytes: 0,
  netRxPerSec: 0,
  netTxPerSec: 0,
  diskFreeBytes: 0,
  diskTotalBytes: 0,
  uptimeSeconds: 0,
  sampleMs: 0,
}

function isMetric(value: unknown): value is CustomMetric {
  return typeof value === 'string' && (CUSTOM_METRICS as readonly string[]).includes(value)
}

/** 解析库里的配置：结构不对的项直接丢掉（宁可少显示，不要显示错的）。 */
export function parseCustomItems(raw: string | null | undefined): CustomStatusItem[] {
  if (raw === null || raw === undefined || raw.trim() === '') return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const result: CustomStatusItem[] = []
  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null) continue
    const item = entry as Record<string, unknown>
    const id = typeof item.id === 'string' ? item.id : ''
    const label = typeof item.label === 'string' ? item.label : ''
    if (id === '' || label === '') continue
    const kind = item.kind === 'collector' ? 'collector' : 'metric'
    if (result.some((existing) => existing.id === id)) continue
    if (kind === 'collector') {
      const source = typeof item.source === 'string' ? item.source.trim() : ''
      if (source === '') continue
      const field = typeof item.field === 'string' ? item.field.trim().slice(0, 80) : ''
      const suffix = typeof item.suffix === 'string' ? item.suffix.slice(0, 12) : ''
      const expr = typeof item.expr === 'string' ? item.expr.trim().slice(0, 200) : ''
      result.push({
        id,
        label,
        kind,
        source,
        ...(field === '' ? {} : { field }),
        ...(suffix === '' ? {} : { suffix }),
        ...(expr === '' ? {} : { expr }),
      })
      continue
    }
    if (!isMetric(item.metric)) continue
    const expr = typeof item.expr === 'string' ? item.expr.trim().slice(0, 200) : ''
    result.push({ id, label, kind: "metric", metric: item.metric, ...(expr === "" ? {} : { expr }) })
  }
  return result
}

/** 字节数 → 人话（1024 进制，保留一位小数）。 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${unit === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`
}

/** 速率 → 人话（B/s、KB/s…）。 */
export function formatRate(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`
}

/** 秒 → "3 天 4 小时" 这种人话。 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—"
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days > 0) return `${days} 天 ${hours} 小时`
  if (hours > 0) return `${hours} 小时 ${minutes} 分`
  return `${minutes} 分`
}

/** 取某个指标在当前快照下的显示文本。 */
export function formatMetric(metric: CustomMetric, metrics: SystemMetrics): string {
  switch (metric) {
    case 'cpu':
      return `${metrics.cpuPercent.toFixed(0)}%`
    case 'mem': {
      const used = formatBytes(metrics.memUsedBytes)
      const total = formatBytes(metrics.memTotalBytes)
      return `${used} / ${total}`
    }
    case 'net-rx':
      return formatRate(metrics.netRxPerSec)
    case 'net-tx':
      return formatRate(metrics.netTxPerSec)
    case 'disk-free':
      return formatBytes(metrics.diskFreeBytes)
    case 'uptime':
      return formatDuration(metrics.uptimeSeconds)
    default:
      return '—'
  }
}

/** 指标的健康状态（给状态点的颜色用）：太满/太吵时标红。 */
export function metricTone(metric: CustomMetric, metrics: SystemMetrics): 'ok' | 'alarm' {
  if (metric === 'cpu') return metrics.cpuPercent >= 85 ? 'alarm' : 'ok'
  if (metric === 'mem') return metrics.memPercent >= 90 ? 'alarm' : 'ok'
  return 'ok'
}

/** 新建一个自定义格子的 id（时间戳 + 随机后缀，够用且不用引 uuid）。 */
export function newCustomItemId(): string {
  return `status-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

/** 采集来源的最新结果（来自 listCollectors）。 */
export type CollectorSnapshot = {
  source: string
  lastStatus: string | null
  lastRows: number
}

/**
 * 采集格子的显示文本与健康状态。
 *
 * 为什么用 listCollectors 而不是查 collector_row：
 * 计划的 lastStatus/lastRows 本身就是"最后一次采集的结论"，
 * 比去数行数更准（行数可能因为去重而恒等于快照大小）。
 */
export function formatCollectorCell(snapshot: CollectorSnapshot | undefined): {
  text: string
  alarm: boolean
} {
  if (snapshot === undefined) return { text: '未配置', alarm: true }
  const status = snapshot.lastStatus ?? ''
  if (status === '') return { text: '未跑过', alarm: false }
  const ok = status.startsWith('HTTP 2')
  return {
    text: ok ? `${snapshot.lastRows} 条` : status.slice(0, 18),
    alarm: !ok,
  }
}

/**
 * 状态条表达式**能用的变量**（也就这些，白名单）。
 *
 * 命名用下划线而不是点：表达式引擎的语法里没有"成员访问"，
 * 加成员访问等于多一层语法与歧义，不值当。
 */
export const STATUS_EXPR_VARIABLES: { name: string; hint: string }[] = [
  { name: 'cpu', hint: 'CPU 占用 %' },
  { name: 'mem_percent', hint: '内存占用 %' },
  { name: 'mem_used_gb', hint: '已用内存 GB' },
  { name: 'mem_total_gb', hint: '总内存 GB' },
  { name: 'net_rx_kb', hint: '下行 KB/s' },
  { name: 'net_tx_kb', hint: '上行 KB/s' },
  { name: 'disk_free_gb', hint: '磁盘剩余 GB' },
  { name: 'disk_total_gb', hint: '磁盘总量 GB' },
  { name: 'uptime_hours', hint: '开机小时数' },
  { name: 'collector_rows', hint: '该采集来源最近一次的行数' },
  { name: 'collector_ok', hint: '该采集来源是否成功（1/0）' },
  { name: 'label', hint: '这个格子自己的名字（字符串）' },
]

const GB = 1024 * 1024 * 1024

/** 把指标与采集结论摊平成表达式变量。 */
export function statusExprVars(
  metrics: SystemMetrics,
  collector: { rows: number; ok: boolean } | undefined,
  label: string,
): Record<string, number | string> {
  return {
    cpu: Math.round(metrics.cpuPercent * 10) / 10,
    mem_percent: Math.round(metrics.memPercent * 10) / 10,
    mem_used_gb: Math.round((metrics.memUsedBytes / GB) * 10) / 10,
    mem_total_gb: Math.round((metrics.memTotalBytes / GB) * 10) / 10,
    net_rx_kb: Math.round((metrics.netRxPerSec / 1024) * 10) / 10,
    net_tx_kb: Math.round((metrics.netTxPerSec / 1024) * 10) / 10,
    disk_free_gb: Math.round((metrics.diskFreeBytes / GB) * 10) / 10,
    disk_total_gb: Math.round((metrics.diskTotalBytes / GB) * 10) / 10,
    uptime_hours: Math.round((metrics.uptimeSeconds / 3600) * 10) / 10,
    collector_rows: collector?.rows ?? 0,
    collector_ok: collector?.ok === true ? 1 : 0,
    label,
  }
}

/**
 * 从一条采集 payload 里取字段（D-173）。
 *
 * 语法故意做得**极小**：点路径，不带 `$.`。例如：
 *   `status`         → payload.status
 *   `data.count`     → payload.data.count
 *   `items.0.name`   → 数组也能用数字下标
 *
 * 为什么不做完整 JSONPath：这里要的是"看某个字段的值"，
 * 越复杂越容易变成一门没人维护的小语言。取不到就明确返回 null，由调用方显示「—」。
 */
export function pickField(payloadJson: string, path: string): string | null {
  if (path.trim() === '') return null
  let value: unknown
  try {
    value = JSON.parse(payloadJson)
  } catch {
    return null
  }
  for (const segment of path.split('.').map((part) => part.trim()).filter((part) => part !== '')) {
    if (value === null || value === undefined) return null
    if (Array.isArray(value)) {
      const index = Number(segment)
      if (!Number.isInteger(index) || index < 0 || index >= value.length) return null
      value = value[index]
      continue
    }
    if (typeof value !== 'object') return null
    const record = value as Record<string, unknown>
    if (!Object.hasOwn(record, segment)) return null
    value = record[segment]
  }
  if (value === null || value === undefined) return null
  if (typeof value === 'object') {
    // 取到对象/数组：给个摘要，别把整段 JSON 塞进状态条
    return Array.isArray(value) ? `[${value.length} 项]` : '{…}'
  }
  return String(value)
}
