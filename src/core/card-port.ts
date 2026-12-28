/**
 * **卡片导入 / 导出**（扩展机制的第一块，见 ADR-0004）。
 *
 * 目标很小：让一张卡能变成一段 JSON 带走、在另一台机器（或另一个人的圭表）里变成一张新卡。
 * 不引入插件运行时、不动态加载代码——导出的是**数据**（定义），不是程序。
 *
 * 三条安全规则：
 *  1. **一律生成新 id**：导入不覆盖库里已有的卡（宁可多一张，也不静默改掉你的东西）；
 *  2. **只认已知类型**：`type` 必须在 `ALL_COMPONENT_TYPES` 里，未知类型直接拒绝；
 *  3. **限体积**：超过 `CARD_PORT_MAX_CHARS` 直接拒绝，避免一段 JSON 把同步撑爆。
 *
 * 本文件在 `core` 层：不碰 React / Tauri / 数据库，纯函数，方便单测。
 */

import {
  ALL_COMPONENT_TYPES,
  DEFINITION_FAILURE_TEXT,
  DEFINITION_VERSION,
  parseDefinition,
} from './component'
import type { ComponentDefinition, ComponentType } from './component'

/** 导出文件的格式标记（不是这个标记就当"裸定义"读，宽松一点）。 */
export const CARD_PORT_FORMAT = 'guibiao.card'

/** 格式版本：以后字段变了靠它分流。 */
export const CARD_PORT_VERSION = 1

/** 一段导入文本的上限（256 KiB，比沙箱卡上限宽松，但挡得住明显的巨物）。 */
export const CARD_PORT_MAX_CHARS = 256 * 1024

/** 标题最多这么长（导入的外来标题不该把标签条挤爆）。 */
const MAX_TITLE_CHARS = 80

export type CardPortFile = {
  format: typeof CARD_PORT_FORMAT
  version: number
  exportedAt: string
  definition: ComponentDefinition
}

/** 把一张卡序列化成可复制/可保存的 JSON 文本（人可读，带缩进）。 */
export function exportCard(definition: ComponentDefinition): string {
  const file: CardPortFile = {
    format: CARD_PORT_FORMAT,
    version: CARD_PORT_VERSION,
    exportedAt: new Date().toISOString(),
    definition,
  }
  return JSON.stringify(file, null, 2)
}

export type CardImportResult =
  | { ok: true; definition: ComponentDefinition; warnings: string[] }
  | { ok: false; error: string }

/** 生成新卡片 id：类型前缀 + 短随机串，和现有 `metric-b00711b5` 的风格一致。 */
export function newCardId(type: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : Math.random().toString(16).slice(2, 10)
  return `${type}-${random}`
}

/** 清理沙箱 props 里已废弃的联网/采集特权字段（沙箱彻底无网，导入时直接剥离并提示）。 */
function stripPrivilegedSandboxProps(
  props: Record<string, unknown>,
  warnings: string[],
): Record<string, unknown> {
  if (!('role' in props) && !('allowHosts' in props)) return props
  const cleaned: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(props)) {
    if (key === 'role' || key === 'allowHosts') continue
    cleaned[key] = value
  }
  warnings.push('已移除已废弃的联网/采集特权字段（role / allowHosts）：沙箱卡片现在彻底无网只读。')
  return cleaned
}

function sanitizeImportedProps(
  type: ComponentType,
  props: Record<string, unknown>,
  warnings: string[],
): Record<string, unknown> {
  if (type === 'sandbox') {
    return stripPrivilegedSandboxProps(props, warnings)
  }
  if (type === 'stack' && Array.isArray(props.children)) {
    let stripped = false
    const children = props.children.map((child) => {
      if (!isRecord(child) || child.kind !== 'sandbox' || !isRecord(child.props)) return child
      if (!('role' in child.props) && !('allowHosts' in child.props)) return child
      stripped = true
      const cleanedProps: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(child.props)) {
        if (key === 'role' || key === 'allowHosts') continue
        cleanedProps[key] = value
      }
      return { ...child, props: cleanedProps }
    })
    if (stripped) {
      warnings.push('已移除复合卡片子块中已废弃的联网/采集特权字段（role / allowHosts）。')
    }
    return { ...props, children }
  }
  return props
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 解析一段导入文本。
 *
 * 接受两种形状：
 *  · 带信封的 `{ format, version, definition }`（本文件导出的）；
 *  · 直接就是一份定义的裸对象（手写/从别处拷来的）。
 */
export function importCard(text: string): CardImportResult {
  if (typeof text !== 'string' || text.trim() === '') {
    return { ok: false, error: '里面是空的：先把导出的 JSON 粘进来。' }
  }
  if (text.length > CARD_PORT_MAX_CHARS) {
    return { ok: false, error: `内容太大（超过 ${Math.round(CARD_PORT_MAX_CHARS / 1024)} KiB），没有导入。` }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, error: '不是合法的 JSON：检查是不是漏了引号或大括号。' }
  }
  if (!isRecord(parsed)) return { ok: false, error: '顶层必须是一个对象。' }

  const warnings: string[] = []
  const envelope = parsed
  const raw = isRecord(envelope.definition) ? envelope.definition : envelope

  if (isRecord(envelope.definition)) {
    if (envelope.format !== CARD_PORT_FORMAT) warnings.push('格式标记不是 guibiao.card，按裸定义读取了。')
    if (typeof envelope.version === 'number' && envelope.version > CARD_PORT_VERSION) {
      warnings.push(`导出文件版本 ${envelope.version} 比本机新，可能有字段读不懂。`)
    }
  }

  const type = raw.type
  if (typeof type !== 'string' || !ALL_COMPONENT_TYPES.includes(type as ComponentType)) {
    return { ok: false, error: `不支持的卡片类型：${String(type)}。` }
  }
  if (!isRecord(raw.props)) return { ok: false, error: '缺少 props 对象。' }
  if (raw.data !== undefined && !Array.isArray(raw.data)) {
    return { ok: false, error: 'data 必须是数组。' }
  }

  const title =
    typeof raw.title === 'string' && raw.title.trim() !== ''
      ? raw.title.trim().slice(0, MAX_TITLE_CHARS)
      : undefined

  const sanitizedProps = sanitizeImportedProps(type as ComponentType, raw.props, warnings)
  const candidate: ComponentDefinition = {
    // **不沿用导入文件里的 id**：避免覆盖库里的同 id 卡片
    id: newCardId(type),
    type: type as ComponentType,
    ...(title === undefined ? {} : { title }),
    props: sanitizedProps,
    data: Array.isArray(raw.data) ? raw.data : [],
    ...(isRecord(raw.style) ? { style: raw.style as Record<string, string> } : {}),
    version: typeof raw.version === 'number' ? raw.version : DEFINITION_VERSION,
  }

  // 导入必须过同一套核心校验（parseDefinition）：挡住超 64 KiB HTML/CSS、非法 data、坏 stack、不认识的版本
  const validated = parseDefinition(JSON.stringify(candidate), ALL_COMPONENT_TYPES)
  if (!validated.ok) {
    return {
      ok: false,
      error: `卡片定义校验未通过：${DEFINITION_FAILURE_TEXT[validated.reason]}。`,
    }
  }

  warnings.push('已生成新的卡片 id —— 不会覆盖库里已有的卡片。')
  return { ok: true, definition: validated.definition, warnings }
}
