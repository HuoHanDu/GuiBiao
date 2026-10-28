/** 表达式的值域：**只有三种**。没有对象、没有数组、没有函数——这是刻意的。 */
export type ExprValue = number | string | boolean

/** 求值时要知道的"环境"。把 `now` 传进来（而不是直接读时钟）是为了**可测**。 */
export type EvalContext = {
  now: Date
  /**
   * 可用的变量（可选）。没有它就等于"这个表达式里不能写变量"。
   *
   * 为什么做成可选：卡片绑定的老表达式只依赖函数（如 days_until()），
   * 不传 vars 时行为与之前完全一致 —— 不给老代码添麻烦。
   */
  vars?: Record<string, ExprValue>
}

export function typeName(value: ExprValue): string {
  if (typeof value === 'number') return '数字'
  if (typeof value === 'string') return '字符串'
  return '布尔值'
}

/** 真值判断：布尔直接看；数字 0 为假；空串为假。 */
export function truthy(value: ExprValue): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  return value !== ''
}

/** 给人看的值的写法（报错时用，字符串带引号）。 */
export function describeValue(value: ExprValue): string {
  if (typeof value === 'string') return `「${value}」`
  return String(value)
}

/** 转成文本（字符串拼接时用，**不加引号**）。 */
export function toText(value: ExprValue): string {
  return typeof value === 'string' ? value : String(value)
}
