import {
  createTask,
  deleteTask as deleteTaskRaw,
  setTaskDone as setTaskDoneRaw,
  updateTask as updateTaskRaw,
} from '../shell/tauri'

/**
 * 待办仓库（`src/data`，对应 `CONTEXT.md` 说的"SQLite 访问、仓储"）。
 *
 * **写入路径只经过这里**：界面（`src/ui`）不直接调 `set_task_done` 之类的命令，
 * 组件更不许——组件最多发一个"意图"（见 `ui/components/types.ts` 的 `CardIntent`），
 * 由外壳转成这里的调用。
 *
 * 为什么 id 在前端生成：这是**离线优先**的应用，新东西必须在没网、没服务器的时候也能拿到身份；
 * `crypto.randomUUID()` 在 WebView 里就有。Rust 侧只校验形状。
 */
export function newTaskId(): string {
  return `task-${crypto.randomUUID()}`
}

/** 加一条待办。失败会抛（Rust 的人话错误原样带回来）。 */
export async function addTask(title: string, dueAtUs: number | null = null): Promise<string> {
  const id = newTaskId()
  await createTask({ id, title, dueAtUs })
  return id
}

/** 勾选 / 取消勾选。 */
export async function setTaskDone(id: string, done: boolean): Promise<void> {
  await setTaskDoneRaw({ id, done })
}

/** 改标题 / 截止时间。 */
export async function editTask(id: string, title: string, dueAtUs: number | null): Promise<void> {
  await updateTaskRaw({ id, title, dueAtUs })
}

/** 删一条。软删除：库里的行还在，只是带上了删除时间。 */
export async function removeTask(id: string): Promise<void> {
  await deleteTaskRaw(id)
}
