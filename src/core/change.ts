/**
 * **变更卡片**的核心逻辑（规格 §6.2）：把"提案"和"现状"比成一份人看的 diff。
 *
 * 纯 TypeScript：不碰 React / Tauri / SQLite，所以能单测。
 *
 * 为什么这块值得单独一个模块：规格里写得很死——**永远不静默改数据**。
 * AI（或你自己粘贴）产出的组件定义必须先变成"你一眼能看懂要改什么"，
 * 你点了确认才落库。既然"看懂"是这个流程的支点，那它就不该藏在界面代码里。
 */

import type { ComponentDefinition, DataBinding } from './component'
import { BUTTON_ACTION_LABELS, FILTER_LABELS } from './component'

/** 这份提案是"新建一张卡"还是"改现有的那张"。 */
export type ChangeKind = 'create' | 'update' | 'noop'

/** diff 里的一行（`before === null` 表示"本来没有"）。 */
export type ChangeField = {
  /** 分组（界面上分块显示）：标题 / 取数 / 参数 / 样式 */
  group: string
  /** 这一行说的是什么 */
  label: string
  before: string | null
  after: string | null
}

export type DefinitionChange = {
  kind: ChangeKind
  id: string
  fields: ChangeField[]
}

/** 参数名 → 人话（没有的就显示原字段名，宁可朴素也不要瞎猜）。 */


/** 只给 diff 看的中文标题（UI 层有自己的目录，这里不引它，保持 core 纯） */
const KIND_TITLES: Record<string, string> = {
  value: '数字',
  bar: '进度条',
  ring: '圆环进度',
  pie: '饼图',
  text: '文本',
  metric: '指标卡',
  progress: '进度',
  countdown: '倒计时',
  list: '列表',
  table: '表格',
  calendar: '日历',
  button: '按钮',
  sandbox: '沙箱组件',
  stack: '复合卡片',
}

const PROP_LABELS: Record<string, string> = {
  label: '上面的标题',
  text: '内容',
  max: '分母（通常是 100）',
  maxPerDay: '每天最多显示几条',
  titleColumn: '主文字取哪列',
  metaColumn: '副信息取哪列',
  emptyText: '没有数据时说什么',
  action: '动作',
  target: '目标日期',
}

function show(value: unknown): string {
  if (value === undefined || value === null) return '—'
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

function propText(props: unknown, key: string): string | null {
  if (typeof props !== 'object' || props === null) return null
  const value = (props as Record<string, unknown>)[key]
  if (value === undefined) return null
  if (key === 'action' && typeof value === 'object' && value !== null && 'kind' in value) {
    const kind = String((value as { kind: unknown }).kind)
    return BUTTON_ACTION_LABELS[kind as keyof typeof BUTTON_ACTION_LABELS] ?? kind
  }
  return show(value)
}

/** 命名过滤的中文说法（只用于展示）。 */
const SCOPE_TEXT: Record<string, string> = {
  open: '（未完成）',
  done: '（已完成）',
  upcoming: '（未开始）',
  past: '（已结束）',
}

function scopeText(filter: string | undefined): string {
  if (filter === undefined || filter === 'all') return ''
  return SCOPE_TEXT[filter] ?? `（${filter}）`
}
/** 一条取数声明的**人话**（"哪张表、怎么筛、怎么排、取几行"）。 */
export function describeBinding(binding: DataBinding): string {
  switch (binding.kind) {
    case 'static':
      return `静态值 ${binding.value}${binding.unit === undefined ? '' : ` ${binding.unit}`}`
    case 'count':
      return `数一数 ${binding.table}${scopeText(binding.filter)} 表里有几行`
    case 'sum':
      return `把 ${binding.table}.${binding.column}${scopeText(binding.filter)} 加起来`
    case 'ratio': {
      const left = `数 ${binding.numerator.table}${scopeText(binding.numerator.filter)}`
      const right = `数 ${binding.denominator.table}${scopeText(binding.denominator.filter)}`
      return `${left} ÷ ${right}${binding.percent === false ? '' : '（百分比）'}`
    }
    case 'days-until':
      return `距离 ${binding.date} 还有几天`
    case 'expr':
      return `表达式 ${binding.source}${binding.unit === undefined ? '' : `（单位 ${binding.unit}）`}`
    case 'query': {
      const parts = [`查 ${binding.table}`]
      if (binding.columns !== undefined && binding.columns.length > 0) {
        parts.push(`只看这两列/这几列：${binding.columns.join('、')}`)
      }
      if (binding.filter !== undefined) parts.push(FILTER_LABELS[binding.filter] ?? binding.filter)
      parts.push(
        binding.orderBy === null || binding.orderBy === undefined
          ? '不排序'
          : `按 ${binding.orderBy} ${binding.descending === true ? '倒序' : '正序'}`,
      )
      if (binding.limit !== undefined) parts.push(`最多 ${binding.limit} 行`)
      if (binding.rangeColumn !== undefined) parts.push(`按 ${binding.rangeColumn} 开时间窗`)
      return parts.join(' · ')
    }
  }
}

function bindingText(bindings: readonly DataBinding[], index: number): string | null {
  const binding = bindings[index]
  return binding === undefined ? null : describeBinding(binding)
}

/**
 * 比出差异。`before === null` 表示"这张卡现在不存在"（新建）。
 *
 * 只列**真的变了**的东西：一份没改的定义比出来是空数组（`kind: 'noop'`），
 * 界面据此把"确认"按钮变成"没有变化"。
 */
export function describeDefinitionChange(
  before: ComponentDefinition | null,
  after: ComponentDefinition,
): DefinitionChange {
  const fields: ChangeField[] = []

  const push = (group: string, label: string, from: string | null, to: string | null): void => {
    if (from === to) return
    fields.push({ group, label, before: from, after: to })
  }

  // ── 卡片的身份 ──
  push('标题', '卡片名字', before?.title ?? null, after.title ?? null)
  push('标题', '类型', before?.type ?? null, after.type ?? null)

  // ── 参数（props）──
  const propKeys = new Set<string>([
    ...Object.keys((before?.props as Record<string, unknown>) ?? {}),
    ...Object.keys((after.props as Record<string, unknown>) ?? {}),
  ])
  for (const key of [...propKeys].sort()) {
    // 复合卡片的 children 已经在下面单独翻译成"几块、都是什么"了，
    // 这里跳过——否则 diff 里会甩出一大段没人看得懂的 JSON（AI 生成的卡尤其长）
    if (key === 'children' && (after.type === 'stack' || before?.type === 'stack')) continue
    push(
      '参数',
      PROP_LABELS[key] ?? key,
      before === null ? null : propText(before.props, key),
      propText(after.props, key),
    )
  }

  // ── 复合卡片的"内容块" ──
  // 为什么单独处理：stack 的 props.children 是一整个数组，直接 JSON.stringify 出来
  // 会是一坨没法读的长串（AI 生成的卡尤其长）。这里翻译成"几块、都是什么"。
  if (after.type === 'stack' || before?.type === 'stack') {
    const describeChildren = (definition: ComponentDefinition | null): string | null => {
      if (definition === null || definition.type !== 'stack') return null
      const children = (definition.props as { children?: unknown }).children
      if (!Array.isArray(children) || children.length === 0) return '（空）'
      const kinds = children.map((item) => {
        const kind = (item as { kind?: unknown }).kind
        return KIND_TITLES[String(kind)] ?? String(kind)
      })
      return `${children.length} 块：${kinds.join(' / ')}`
    }
    push('内容', '这张卡的块', describeChildren(before), describeChildren(after))
  }

  // ── 取数（data）──
  const dataCount = Math.max(before?.data.length ?? 0, after.data.length)
  for (let index = 0; index < dataCount; index += 1) {
    push(
      '取数',
      `第 ${index + 1} 条取数`,
      before === null ? null : bindingText(before.data, index),
      bindingText(after.data, index),
    )
  }

  // ── 样式 ──
  const styleText = (definition: ComponentDefinition | null): string | null => {
    if (definition?.style === undefined) return null
    return Object.keys(definition.style).length === 0 ? null : JSON.stringify(definition.style)
  }
  push('样式', '自定义样式', styleText(before), styleText(after))

  return {
    kind: fields.length === 0 ? 'noop' : before === null ? 'create' : 'update',
    id: after.id,
    fields,
  }
}

/** 按分组整理（界面上一块一块显示，比一长串列表好读）。 */
export function groupChanges(change: DefinitionChange): { group: string; fields: ChangeField[] }[] {
  const order = ['标题', '取数', '参数', '样式']
  const buckets = new Map<string, ChangeField[]>()
  for (const field of change.fields) {
    const bucket = buckets.get(field.group) ?? []
    bucket.push(field)
    buckets.set(field.group, bucket)
  }
  const known = order.filter((group) => buckets.has(group)).map((group) => ({
    group,
    fields: buckets.get(group) ?? [],
  }))
  const extra = [...buckets.keys()]
    .filter((group) => !order.includes(group))
    .map((group) => ({ group, fields: buckets.get(group) ?? [] }))
  return [...known, ...extra]
}

/** 一句话总结（对话框顶部那一行）。 */
export function summarizeChange(change: DefinitionChange, kindLabel: (kind: string) => string): string {
  if (change.kind === 'noop') return '这份提案和现在一模一样，不需要改动。'
  const verb = change.kind === 'create' ? '新建' : '修改'
  const cardKind = kindLabel(change.id.split('-')[0] ?? '')
  return `要${verb}${change.kind === 'create' ? '一张' : ''} ${cardKind}卡，共 ${change.fields.length} 处变化。`
}