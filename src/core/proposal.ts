/**
 * **提案**（M3′）：AI 可以提出的三种"改动"——目前支持前两种，布局提案在下一轮。
 *
 * 为什么要有这一层：规格 §6.2 的规矩是"**永远不静默改数据**"，而这条规矩不该只适用于
 * "组件定义"。AI 想勾掉一条待办、想改截止时间，同样得先给出一份**人能看懂、能确认**的改动。
 * 所以把"提案"抽成一个类型：
 *
 *   · `definition` —— 新建/修改一张卡片（走 `core/change.ts` 的 diff）
 *   · `write`      —— 改数据本身（勾完成 / 改标题 / 改截止 / 加一条）
 *   · `layout`     —— 调布局（下一轮）
 *
 * 这是纯 TS：解析 + 校验 + 生成"旧值 → 新值"的差异，不碰 React/Tauri/SQLite，所以能单测。
 */

import { parseLocalDate } from './dates'

/** 一条**写操作**。刻意做得很窄：能勾完成、能改、能加，**没有删除**。 */
export type TaskWriteOp =
  | { op: 'create-task'; title: string; due?: string | null }
  | { op: 'set-task-done'; taskId: string; done: boolean }
  | { op: 'update-task'; taskId: string; title?: string; due?: string | null }

/** 往哪个方向放（和 dockview 的 direction 同一个词汇，省得再翻译一次）。 */
export type LayoutDirection = 'left' | 'right' | 'above' | 'below' | 'within'

/**
 * 一条**布局操作**。
 *
 * 只给两个动词，理由和写操作一样——**动作要少到能一眼看出后果**：
 *   · `move-panel`：把一个格子挪到另一个格子的某一边（`within` = 叠进去）
 *   · `open-panel`：把一个关掉的格子重新打开
 * 没有"改大小"：那个精确到像素，说人话很难，而且拖动一次就够。
 */
export type LayoutOp =
  | { op: 'move-panel'; panelId: string; referencePanelId: string; direction: LayoutDirection }
  | { op: 'open-panel'; panelId: string }

export type Proposal =
  /** 新建/修改一张卡片 */
  | { kind: 'definition'; definition: unknown }
  /** 改数据（一串写操作，按顺序执行） */
  | { kind: 'write'; operations: TaskWriteOp[] }
  /** 调布局（一串布局操作，按顺序执行） */
  | { kind: 'layout'; operations: LayoutOp[] }
  /**
   * 新建一条**采集计划**（内核按间隔自动抓）。
   *
   * 为什么单列一种：它不产生卡片，而是产生一个"后台任务"，
   * 所以变更卡片要**单独把"会连哪个站、多久抓一次、存到哪"讲清楚**再让人确认。
   */
  | { kind: 'collector'; plan: CollectorPlanDraft }

export type CollectorPlanDraft = {
  name: string
  url: string
  allowHost: string
  source: string
  intervalSeconds: number
}

export type ProposalFailure =
  | 'not-json'
  | 'not-object'
  | 'unknown-kind'
  | 'no-operations'
  | 'too-many-operations'
  | 'bad-operation'
  /** 采集计划写得不对（URL/主机/间隔/来源标识） */
  | 'bad-collector'
  | 'bad-date'
  | 'empty-title'
  | 'unknown-task'
  | 'unknown-panel'
  | 'unknown-direction'

export const PROPOSAL_FAILURE_TEXT: Record<ProposalFailure, string> = {
  'not-json': '这不是一段合法的 JSON',
  'not-object': '提案得是一个 JSON 对象',
  'unknown-kind': '看不懂这份提案的种类（只认识 definition / write / layout）',
  'no-operations': '这份提案里没有任何操作',
  'too-many-operations': '一次提案最多 10 条操作（太多了就没法一条条确认）',
  'bad-operation': '有一条操作写得不对（op 只能是 create-task / set-task-done / update-task / move-panel / open-panel）',
  'bad-collector':
    '采集计划写得不对：要 http/https 地址、允许的主机名与 URL 一致、间隔 10–86400 秒、来源标识只能是字母/数字/-/_',
  'bad-date': '日期得写成 YYYY-MM-DD',
  'empty-title': '待办标题不能是空的',
  'unknown-task': '提案引用了一条**不存在的待办**',
  'unknown-panel': '提案引用了一个**不存在的格子**',
  'unknown-direction': '方向只能是 left / right / above / below / within',
}

/** 一次提案最多几条操作：多了人根本确认不过来。 */
export const MAX_WRITE_OPS = 10

export const LAYOUT_DIRECTIONS: readonly LayoutDirection[] = [
  'left',
  'right',
  'above',
  'below',
  'within',
]

/** 方向的中文说法（和 `core/layout.ts` 里那套一致：说"右边"不说"right"）。 */
export const LAYOUT_DIRECTION_TEXT: Record<LayoutDirection, string> = {
  left: '左边',
  right: '右边',
  above: '上面',
  below: '下面',
  within: '里面（叠成标签页）',
}

/** 工作台上的一格（做布局差异比对、给模型看真实 id 用）。 */
export type PanelSnapshot = {
  id: string
  title: string
}

/** 库里一条待办的最小信息（做差异比对用）。 */
export type TaskSnapshot = {
  id: string
  title: string
  done: boolean
  /** 截止日期 `YYYY-MM-DD`，没有就是 null */
  due: string | null
}

type Parsed<T> = { ok: true; value: T } | { ok: false; reason: ProposalFailure }

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** `YYYY-MM-DD` → 合法才认；也接受 null/缺省（表示"没有截止"）。 */
function readDue(value: unknown): Parsed<string | null> {
  if (value === null || value === undefined) return { ok: true, value: null }
  if (typeof value !== 'string') return { ok: false, reason: 'bad-date' }
  // 严格一点：只接受 YYYY-MM-DD，并且必须是真的日期（2 月 30 号不算）
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return { ok: false, reason: 'bad-date' }
  if (parseLocalDate(value) === null) return { ok: false, reason: 'bad-date' }
  return { ok: true, value }
}

function readTitle(value: unknown): Parsed<string> {
  if (typeof value !== 'string') return { ok: false, reason: 'empty-title' }
  const title = value.trim()
  if (title === '') return { ok: false, reason: 'empty-title' }
  return { ok: true, value: title }
}

/**
 * 把一段文本解析成提案。
 *
 * 宽容一点：如果直接给的是**一份组件定义**（有 `type`/`id` 但没有 `kind`），
 * 就当成 `definition` 提案——这样"粘贴一份定义"的老用法不会坏。
 *
 * `knownTaskIds` / `knownPanelIds` 是可选的"现实清单"：给了就校验引用是否存在
 * （AI 编 id 会被拒），不给就只校验形状（粘贴场景可能贴的是别处的东西）。
 */
/**
 * 校验一条采集计划草案（AI 写的，或人贴的）。
 *
 * 和 Rust 侧 `validate_collector` 是同一套规矩：**两边都要有**——
 * 这边负责"让人在卡片上看到清楚的话"，那边负责"真的拦住"。
 */
export function parseCollectorPlan(
  raw: unknown,
): { ok: true; value: CollectorPlanDraft } | { ok: false } {
  if (!isObject(raw)) return { ok: false }
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (name === '' || name.length > 80) return { ok: false }
  const url = typeof raw.url === 'string' ? raw.url.trim() : ''
  let host = ''
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { ok: false }
    host = parsed.hostname.toLowerCase()
  } catch {
    return { ok: false }
  }
  const allowHost = typeof raw.allowHost === 'string' ? raw.allowHost.trim().toLowerCase() : host
  // 允许的主机必须就是 URL 的主机：否则"声明"和"实际连接"会不一致
  if (allowHost !== host) return { ok: false }
  const interval = typeof raw.intervalSeconds === 'number' ? raw.intervalSeconds : Number.NaN
  if (!Number.isInteger(interval) || interval < 10 || interval > 86400) return { ok: false }
  const source = typeof raw.source === 'string' && raw.source.trim() !== '' ? raw.source.trim() : host.replaceAll('.', '-')
  if (source.length > 64 || !/^[A-Za-z0-9_-]+$/.test(source)) return { ok: false }
  return { ok: true, value: { name, url, allowHost, source, intervalSeconds: interval } }
}

/** 采集计划在变更卡片上的"人话"（一排排给你看清楚再确认）。 */
export function describeCollectorPlan(plan: CollectorPlanDraft): { label: string; value: string }[] {
  return [
    { label: '名称', value: plan.name },
    { label: '会连接这个站', value: plan.allowHost },
    { label: '地址', value: plan.url },
    { label: '多久抓一次', value: `每 ${plan.intervalSeconds} 秒` },
    { label: '存到哪', value: `collector_row · 来源 ${plan.source}` },
    { label: '谁来抓', value: '内核（关掉界面也会跑；只带白名单主机的凭据）' },
  ]
}

export function parseProposal(
  text: string,
  knownTaskIds?: ReadonlySet<string>,
  knownPanelIds?: ReadonlySet<string>,
): Parsed<Proposal> & { reason?: ProposalFailure } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, reason: 'not-json' }
  }
  if (!isObject(raw)) return { ok: false, reason: 'not-object' }

  // 老用法：直接贴一份定义
  if (raw.kind === undefined && (raw.type !== undefined || raw.id !== undefined)) {
    return { ok: true, value: { kind: 'definition', definition: raw } }
  }

  if (raw.kind === 'definition') {
    return { ok: true, value: { kind: 'definition', definition: raw.definition ?? raw } }
  }

  if (raw.kind === 'layout') {
    return parseLayoutProposal(raw, knownPanelIds)
  }

  if (raw.kind === 'collector') {
    const plan = parseCollectorPlan(raw.collector ?? raw.plan ?? raw)
    return plan.ok ? { ok: true, value: { kind: 'collector', plan: plan.value } } : { ok: false, reason: 'bad-collector' }
  }

  if (raw.kind !== 'write') return { ok: false, reason: 'unknown-kind' }

  const list = raw.operations
  if (!Array.isArray(list) || list.length === 0) return { ok: false, reason: 'no-operations' }
  if (list.length > MAX_WRITE_OPS) return { ok: false, reason: 'too-many-operations' }

  const operations: TaskWriteOp[] = []
  for (const item of list) {
    if (!isObject(item)) return { ok: false, reason: 'bad-operation' }
    const op = item.op

    if (op === 'create-task') {
      const title = readTitle(item.title)
      if (!title.ok) return { ok: false, reason: title.reason }
      const due = readDue(item.due)
      if (!due.ok) return { ok: false, reason: due.reason }
      operations.push({ op: 'create-task', title: title.value, due: due.value })
      continue
    }

    if (op === 'set-task-done') {
      if (typeof item.taskId !== 'string' || item.taskId === '') {
        return { ok: false, reason: 'bad-operation' }
      }
      // 引用必须存在：AI 编一个 id 出来，不能让它变成一条"什么都没改"的假操作
      if (knownTaskIds !== undefined && !knownTaskIds.has(item.taskId)) {
        return { ok: false, reason: 'unknown-task' }
      }
      if (typeof item.done !== 'boolean') return { ok: false, reason: 'bad-operation' }
      operations.push({ op: 'set-task-done', taskId: item.taskId, done: item.done })
      continue
    }

    if (op === 'update-task') {
      if (typeof item.taskId !== 'string' || item.taskId === '') {
        return { ok: false, reason: 'bad-operation' }
      }
      if (knownTaskIds !== undefined && !knownTaskIds.has(item.taskId)) {
        return { ok: false, reason: 'unknown-task' }
      }
      const next: TaskWriteOp = { op: 'update-task', taskId: item.taskId }
      if (item.title !== undefined) {
        const title = readTitle(item.title)
        if (!title.ok) return { ok: false, reason: title.reason }
        next.title = title.value
      }
      if (item.due !== undefined) {
        const due = readDue(item.due)
        if (!due.ok) return { ok: false, reason: due.reason }
        next.due = due.value
      }
      if (next.title === undefined && next.due === undefined) {
        return { ok: false, reason: 'bad-operation' }
      }
      operations.push(next)
      continue
    }

    return { ok: false, reason: 'bad-operation' }
  }

  return { ok: true, value: { kind: 'write', operations } }
}

/** 布局提案的解析（单独一段，因为拒绝理由和写提案不一样）。 */
function parseLayoutProposal(
  raw: Record<string, unknown>,
  knownPanelIds?: ReadonlySet<string>,
): Parsed<Proposal> {
  const list = raw.operations
  if (!Array.isArray(list) || list.length === 0) return { ok: false, reason: 'no-operations' }
  if (list.length > MAX_WRITE_OPS) return { ok: false, reason: 'too-many-operations' }

  const operations: LayoutOp[] = []
  for (const item of list) {
    if (!isObject(item)) return { ok: false, reason: 'bad-operation' }

    if (item.op === 'open-panel') {
      if (typeof item.panelId !== 'string' || item.panelId === '') {
        return { ok: false, reason: 'bad-operation' }
      }
      if (knownPanelIds !== undefined && !knownPanelIds.has(item.panelId)) {
        return { ok: false, reason: 'unknown-panel' }
      }
      operations.push({ op: 'open-panel', panelId: item.panelId })
      continue
    }

    if (item.op === 'move-panel') {
      const panelId = item.panelId
      const referencePanelId = item.referencePanelId
      if (typeof panelId !== 'string' || typeof referencePanelId !== 'string') {
        return { ok: false, reason: 'bad-operation' }
      }
      if (panelId === referencePanelId) {
        // "把它挪到自己旁边"是没意义的，直接拒
        return { ok: false, reason: 'bad-operation' }
      }
      const direction = item.direction
      if (
        typeof direction !== 'string' ||
        !LAYOUT_DIRECTIONS.includes(direction as LayoutDirection)
      ) {
        return { ok: false, reason: 'unknown-direction' }
      }
      if (
        knownPanelIds !== undefined &&
        (!knownPanelIds.has(panelId) || !knownPanelIds.has(referencePanelId))
      ) {
        return { ok: false, reason: 'unknown-panel' }
      }
      operations.push({
        op: 'move-panel',
        panelId,
        referencePanelId,
        direction: direction as LayoutDirection,
      })
      continue
    }

    return { ok: false, reason: 'bad-operation' }
  }

  return { ok: true, value: { kind: 'layout', operations } }
}

/** 差异里的一行：`before` 为 null 表示"本来没有"。 */
export type WriteDiffRow = {
  /** 这条操作在提案里的序号（从 1 开始） */
  index: number
  /** 操作对象的**名字**（新建时是新标题） */
  subject: string
  field: string
  before: string | null
  after: string
}

export type WriteDiff = {
  /** 会改成什么（能看懂的描述） */
  headline: string
  rows: WriteDiffRow[]
}

function describeDue(due: string | null): string {
  return due === null || due === undefined ? '没有截止' : due
}

/**
 * 把写操作翻成"旧值 → 新值"。
 *
 * `tasks` 是**当前库里的样子**（用 id 索引）。有了它，"勾完成"才说得清
 * "「写完这周的周报」：未完成 → 已完成"，而不是只写"把 task-u3 勾上"。
 */
export function describeWriteOps(
  operations: readonly TaskWriteOp[],
  tasks: ReadonlyMap<string, TaskSnapshot>,
): WriteDiff {
  const rows: WriteDiffRow[] = []

  operations.forEach((operation, position) => {
    const index = position + 1

    if (operation.op === 'create-task') {
      rows.push({
        index,
        subject: operation.title,
        field: '新增待办',
        before: null,
        after: `「${operation.title}」· ${describeDue(operation.due ?? null)}`,
      })
      return
    }

    const task = tasks.get(operation.taskId)
    const subject = task === undefined ? operation.taskId : task.title

    if (operation.op === 'set-task-done') {
      const before = task === undefined ? '（未知）' : task.done ? '已完成' : '未完成'
      rows.push({
        index,
        subject,
        field: '完成状态',
        before,
        after: operation.done ? '已完成' : '未完成',
      })
      return
    }

    if (operation.title !== undefined) {
      rows.push({
        index,
        subject,
        field: '标题',
        before: task?.title ?? '（未知）',
        after: operation.title,
      })
    }
    if (operation.due !== undefined) {
      rows.push({
        index,
        subject,
        field: '截止',
        before: describeDue(task?.due ?? null),
        after: describeDue(operation.due),
      })
    }
  })

  const creates = operations.filter((operation) => operation.op === 'create-task').length
  const others = operations.length - creates
  const parts: string[] = []
  if (creates > 0) parts.push(`新增 ${creates} 条待办`)
  if (others > 0) parts.push(`改动 ${others} 条待办`)
  const headline = parts.length === 0 ? '没有要改的' : `要${parts.join('、')}。`

  return { headline, rows }
}

/** 一句话：这份提案是干什么的（对话框顶部那行）。 */
export function summarizeWrite(operations: readonly TaskWriteOp[]): string {
  const creates = operations.filter((operation) => operation.op === 'create-task').length
  const done = operations.filter(
    (operation) => operation.op === 'set-task-done' && operation.done,
  ).length
  const undo = operations.filter(
    (operation) => operation.op === 'set-task-done' && !operation.done,
  ).length
  const updates = operations.filter((operation) => operation.op === 'update-task').length

  const parts: string[] = []
  if (creates > 0) parts.push(`新增 ${creates} 条`)
  if (done > 0) parts.push(`勾掉 ${done} 条`)
  if (undo > 0) parts.push(`取消勾选 ${undo} 条`)
  if (updates > 0) parts.push(`修改 ${updates} 条`)
  return parts.length === 0 ? '没有要改的' : `待办：${parts.join('、')}`
}
/** 布局差异的一行。 */
export type LayoutDiff = {
  headline: string
  rows: WriteDiffRow[]
}

/**
 * 把布局操作翻成"说人话的差异"。
 *
 * 为什么不显示坐标或布局树：**"把「清单」挪到「今天」右边"** 是人能判断的，
 * `{"type":"branch","data":[...]}` 不是。确认这道关必须让人能看懂，否则等于没确认。
 */
export function describeLayoutOps(
  operations: readonly LayoutOp[],
  panels: ReadonlyMap<string, PanelSnapshot>,
): LayoutDiff {
  const nameOf = (id: string): string => panels.get(id)?.title ?? id
  const rows: WriteDiffRow[] = []

  operations.forEach((operation, position) => {
    const index = position + 1

    if (operation.op === 'open-panel') {
      rows.push({
        index,
        subject: nameOf(operation.panelId),
        field: '格子',
        before: '（没有打开）',
        after: `打开到工作台上`,
      })
      return
    }

    rows.push({
      index,
      subject: nameOf(operation.panelId),
      field: '位置',
      before: null,
      after: `挪到「${nameOf(operation.referencePanelId)}」的${LAYOUT_DIRECTION_TEXT[operation.direction]}`,
    })
  })

  const moves = operations.filter((operation) => operation.op === 'move-panel').length
  const opens = operations.length - moves
  const parts: string[] = []
  if (moves > 0) parts.push(`挪动 ${moves} 个格子`)
  if (opens > 0) parts.push(`打开 ${opens} 个格子`)
  const headline = parts.length === 0 ? '没有要改的' : `要${parts.join('、')}。`

  return { headline, rows }
}

/** 一句话总结布局提案。 */
export function summarizeLayout(operations: readonly LayoutOp[]): string {
  const moves = operations.filter((operation) => operation.op === 'move-panel').length
  const opens = operations.filter((operation) => operation.op === 'open-panel').length
  const parts: string[] = []
  if (moves > 0) parts.push(`挪动 ${moves} 个`)
  if (opens > 0) parts.push(`打开 ${opens} 个`)
  return parts.length === 0 ? '没有要改的' : `布局：${parts.join('、')}格子`
}