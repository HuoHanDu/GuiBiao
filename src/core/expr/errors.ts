/**
 * 表达式的错误：**位置 ＋ 人话**。
 *
 * 为什么错误信息值得单独一个文件：表达式将来是 AI 生成的（规格 §6.1），
 * 写错的一定很多；"第 12 个字符处：少了右括号" 比 "SyntaxError" 有用得多。
 */
export class ExprError extends Error {
  /** 出错在源串里的下标（0 起算） */
  readonly position: number

  constructor(message: string, position: number) {
    super(message)
    this.name = 'ExprError'
    this.position = position
  }
}

/**
 * 把错误渲染成给人看的样子：一句人话 ＋ 原串 ＋ 箭头。
 *
 * 注意：箭头按**字符个数**对齐，中文是双宽字符，含中文的串上箭头会偏一点——
 * 表达式里主要是函数名和数字（都是 ASCII），所以先这样。
 */
export function formatExprError(error: ExprError, source: string): string {
  const caret = `${' '.repeat(Math.max(0, error.position))}↑`
  return `第 ${error.position + 1} 个字符处：${error.message}\n${source}\n${caret}`
}
