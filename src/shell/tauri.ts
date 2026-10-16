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
