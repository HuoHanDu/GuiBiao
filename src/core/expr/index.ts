import { ExprError, formatExprError } from './errors'
import { evaluateAst } from './evaluator'
import { parse } from './parser'
import { tokenize } from './tokenizer'
import type { ExprValue } from './values'

export { formatExprError, ExprError } from './errors'
export { listFunctions, FUNCTIONS } from './functions'
export { tokenize } from './tokenizer'
export { parse } from './parser'
export { typeName } from './values'
export type { Ast } from './parser'
export type { EvalContext, ExprValue } from './values'

export type ExprResult = { ok: true; value: ExprValue } | { ok: false; message: string }

/**
 * 对外只有一个函数：**字符串进去，值或人话错误出来**。
 *
 * 三层各自报错并带上位置：分词（tokenize）→ 语法（parse）→ 求值（evaluateAst）。
 * 任何一层失败都变成 `{ ok: false, message }`，**不抛异常**——
 * 调用方（比如卡片编辑器）只需要把 message 显示出来。
 */
export function evaluateExpression(
  source: string,
  options?: { now?: Date; vars?: Record<string, ExprValue> },
): ExprResult {
  if (source.trim() === '') {
    return { ok: false, message: '表达式是空的' }
  }

  try {
    const tokens = tokenize(source)
    const ast = parse(tokens)
    const value = evaluateAst(ast, { now: options?.now ?? new Date(), vars: options?.vars })
    return { ok: true, value }
  } catch (error) {
    if (error instanceof ExprError) {
      return { ok: false, message: formatExprError(error, source) }
    }
    return { ok: false, message: `求值失败：${String(error)}` }
  }
}
