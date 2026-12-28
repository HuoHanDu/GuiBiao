import { formatLocalDate, parseLocalDate } from '../core/dates'
import type { TaskSnapshot, TaskWriteOp } from '../core/proposal'
import * as shell from '../shell/tauri'
import { addTask, editTask, setTaskDone } from './tasks'

/**
 * **库的快照与"写操作"的执行**（M3′ 的写入提案要用）。
 *
 * 为什么单独一个模块：AI 出的提案要跟"库里现在的样子"比对，确认之后又要真的执行。
 * 这两件事都属于 `data`（碰 SQLite），不该散在界面里。
 */

/** 微秒 → `YYYY-MM-DD`（本地日）。库里全是整数微秒，界面说人话。 */
export function dueFromUs(value: unknown): string | null {
  if (typeof value !== 'number') return null
  return formatLocalDate(new Date(value / 1000))
}

/** `YYYY-MM-DD`（本地日）→ 当天零点的微秒。空值表示"没有截止"。 */
export function dueToUs(due: string | null | undefined): number | null {
  if (due === null || due === undefined || due === '') return null
  const date = parseLocalDate(due)
  if (date === null) return null
  return date.getTime() * 1000
}

/** 读当前所有待办（含已完成的——提案可能要把已完成的取消勾选）。 */
export async function loadTaskSnapshots(): Promise<TaskSnapshot[]> {
  const result = await shell.queryRows({
    table: 'task',
    columns: ['id', 'title', 'due_at_us', 'completed_at_us'],
    filter: 'all',
    orderBy: 'due_at_us',
    limit: 500,
  })

  return result.rows.map((row) => ({
    id: String(row.id),
    title: String(row.title ?? ''),
    done: typeof row.completed_at_us === 'number',
    due: dueFromUs(row.due_at_us),
  }))
}

/**
 * 执行一串写操作（**确认之后**才调这里）。
 *
 * 顺序执行：一条失败就抛出，前面已经生效的改动不会回滚——
 * 所以提案层把条数限死在 10 条以内，且这些都是"再看一眼就能改回来"的操作。
 */
export async function applyTaskWrites(
  operations: readonly TaskWriteOp[],
  tasks: ReadonlyMap<string, TaskSnapshot>,
): Promise<number> {
  let applied = 0

  for (const operation of operations) {
    if (operation.op === 'create-task') {
      await addTask(operation.title, dueToUs(operation.due ?? null))
      applied += 1
      continue
    }

    if (operation.op === 'set-task-done') {
      await setTaskDone(operation.taskId, operation.done)
      applied += 1
      continue
    }

    // update-task 只给了其中一项时，另一项沿用库里的现值
    const current = tasks.get(operation.taskId)
    if (current === undefined) {
      throw new Error(`未找到指定待办 ${operation.taskId}（可能已被删除）`)
    }
    const title = operation.title ?? current.title
    const due = operation.due === undefined ? current.due : operation.due
    await editTask(operation.taskId, title, dueToUs(due))
    applied += 1
  }

  return applied
}
