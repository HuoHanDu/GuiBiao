import type { StackChild } from '../../core/stack'

/**
 * **卡片内部的剪贴板**（M6′：复制 / 粘贴一块）。
 *
 * 为什么不用系统剪贴板：
 *  · 系统剪贴板是**文本**，要序列化/反序列化，还要处理"用户从别处粘了一段 JSON"的情况；
 *  · 这里是"复制一块自己的组件"——内存里留一份深拷贝最直接，也不涉及任何权限。
 *
 * 放在模块作用域（而不是组件 state）是**有意的**：关掉编辑器、换一张卡片，
 * 粘出来的那一块还在。代价是它不能被 React 订阅（按钮的可用状态得靠别的方式提示），
 * 所以界面上"粘贴"按钮始终可点，剪贴板空的时候给一句人话。
 */

let copied: StackChild | null = null

/** 复制一块（深拷贝：之后改原块不会影响剪贴板里的那份）。 */
export function copyChild(child: StackChild): void {
  copied = structuredClone(child)
}

/** 取出剪贴板里的那一块（返回副本，粘几次都不会共享引用）。 */
export function readClipboard(): StackChild | null {
  return copied === null ? null : structuredClone(copied)
}

export function hasClipboard(): boolean {
  return copied !== null
}
