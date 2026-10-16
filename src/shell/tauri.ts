import { invoke } from '@tauri-apps/api/core'

/**
 * shell 层：Tauri 命令的**唯一**调用点（`invoke` 只允许出现在这一层）。
 *
 * 为什么不干脆让 src/ui 自己 invoke：
 *   `invoke` 只认"命令名字符串"，Rust 侧改了命令名，TypeScript 编译器不会替你发现；
 *   把字符串关在这一个文件里，坏点就只剩一处。
 *
 * `invoke<string>` 里的 `<string>` 是**我们声明**的返回类型，不是 Rust 送过来的信息——
 * 类型对不上时不会报错，只会拿到意料之外的值（第 2 步做 SQLite 时会用 schema 收敛它）。
 */
export function readAppVersion(): Promise<string> {
  return invoke<string>('app_version')
}

/** 数据库文件路径 ＋ 库里有哪些表（Rust 侧 `db_path` / `list_tables` 两个命令）。 */
export type DatabaseInfo = {
  path: string
  tables: string[]
}

/**
 * 两个命令互不依赖，用 Promise.all 让它们**同时**发出去，谁也不用等谁。
 * 任何一个失败，整个 promise 就 reject——上面那两个 `.catch` 会接住。
 */
export async function readDatabase(): Promise<DatabaseInfo> {
  const [path, tables] = await Promise.all([
    invoke<string>('db_path'),
    invoke<string[]>('list_tables'),
  ])
  return { path, tables }
}

/**
 * 读回上一次存的布局（第 4 步）。
 * 返回 `null` = 从没存过（首次启动），**不是错误**；库读坏了才是 reject。
 */
export function readStoredLayout(): Promise<string | null> {
  return invoke<string | null>('load_layout')
}

/** 把布局写进库。Rust 侧参数叫 `layout_json` / `format_version`，这里必须用 camelCase。 */
export function writeStoredLayout(layoutJson: string, formatVersion: number): Promise<void> {
  return invoke<void>('save_layout', { layoutJson, formatVersion })
}

/** 数一数某张本地表里没被软删除的行（第 5 步：指标卡的数据来源之一）。 */
export function countRows(table: string): Promise<number> {
  return invoke<number>('count_rows', { table })
}

/** 存一份组件定义（第 5 步）。Rust 侧会把它拆进 component 表的各列。 */
export function writeStoredDefinition(definitionJson: string): Promise<void> {
  return invoke<void>('save_definition', { definitionJson })
}

/** 读回所有组件定义（每条都是一段 JSON 字符串，交给 core 层校验）。 */
export function loadDefinitions(): Promise<string[]> {
  return invoke<string[]>('load_definitions')
}

/** 删一份组件定义（Rust 侧做软删除：行还在，只是标了删除时间）。 */
export function deleteStoredDefinition(id: string): Promise<void> {
  return invoke<void>('delete_definition', { id })
}
