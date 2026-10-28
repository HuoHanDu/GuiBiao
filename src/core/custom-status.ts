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
export const CUSTOM_METRICS = ['cpu', 'mem', 'net-rx', 'net-tx'] as const
export type CustomMetric = (typeof CUSTOM_METRICS)[number]

export const CUSTOM_METRIC_LABELS: Record<CustomMetric, string> = {
  cpu: 'CPU 占用',
  mem: '内存占用',
  'net-rx': '下行速率',
  'net-tx': '上行速率',
}

export type CustomStatusItem = {
  id: string
  /** 状态条上显示的名字（用户自己填，比如「CPU」） */
  label: string
  metric: CustomMetric
}

/** 内核返回的指标快照。 */
export type SystemMetrics = {
  cpuPercent: number
  memPercent: number
  memUsedBytes: number
  memTotalBytes: number
  netRxPerSec: number
  netTxPerSec: number
  sampleMs: number
}

export const EMPTY_METRICS: SystemMetrics = {
  cpuPercent: 0,
  memPercent: 0,
  memUsedBytes: 0,
  memTotalBytes: 0,
  netRxPerSec: 0,
  netTxPerSec: 0,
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
    if (!isMetric(item.metric)) continue
    if (result.some((existing) => existing.id === id)) continue
    result.push({ id, label, metric: item.metric })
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
