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

export type Proposal =
  /** 新建/修改一张卡片 */
  | { kind: 'definition'; definition: unknown }
  /** 改数据（一串写操作，按顺序执行） */
  | { kind: 'write'; operations: TaskWriteOp[] }

export type ProposalFailure =
  | 'not-json'
  | 'not-object'
  | 'unknown-kind'
  | 'no-operations'
  | 'too-many-operations'
  | 'bad-operation'
  | 'bad-date'
  | 'empty-title'
  | 'unknown-task'

export const PROPOSAL_FAILURE_TEXT: Record<ProposalFailure, string> = {
  'not-json': '这不是一段合法的 JSON',
  'not-object': '提案得是一个 JSON 对象',
  'unknown-kind': '看不懂这份提案的种类（只认识 definition / write）',
  'no-operations': '这份写入提案里没有任何操作',
  'too-many-operations': '一次提案最多 10 条操作（太多了就没法一条条确认）',
  'bad-operation': '有一条操作写得不对（op 只能是 create-task / set-task-done / update-task）',
  'bad-date': '日期得写成 YYYY-MM-DD',
  'empty-title': '待办标题不能是空的',
  'unknown-task': '提案引用了一条**不存在的待办**',
}

/** 一次提案最多几条写操作：多了人根本确认不过来。 */
export const MAX_WRITE_OPS = 10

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
 */
export function parseProposal(
  text: string,
  knownTaskIds?: ReadonlySet<string>,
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
