import { ExprError } from './errors'
import { FUNCTIONS } from './functions'
import type { Ast } from './parser'
import { toText, truthy, typeName } from './values'
import type { EvalContext, ExprValue } from './values'

/**
 * 第三步：**求值**（evaluator）——在语法树上走一遍，算出值。
 *
 * 没有 `eval`、没有 `new Function`：这里只有三种值（数字/字符串/布尔）和四种节点
 * （字面量/调用/一元/二元）。也就是说，**一段字符串永远变不成一段程序**
 * ——这正是规格 §10 第 6 步要的东西。
 */
export function evaluateAst(ast: Ast, context: EvalContext): ExprValue {
  switch (ast.kind) {
    case 'literal':
      return ast.value

    case 'unary': {
      const value = evaluateAst(ast.operand, context)
      if (ast.operator === 'not') return !truthy(value)
      if (typeof value !== 'number') {
        throw new ExprError(`负号只能用在数字上，这里是${typeName(value)}`, ast.position)
      }
      return -value
    }

    case 'binary':
      return evaluateBinary(ast, context)

    case 'ternary':
      // 只算命中的分支（和 and/or 的短路同理：没走到的分支不该报错）
      return truthy(evaluateAst(ast.test, context))
        ? evaluateAst(ast.whenTrue, context)
        : evaluateAst(ast.whenFalse, context)

    case 'name': {
      const vars = context.vars
      if (vars !== undefined && Object.hasOwn(vars, ast.name)) {
        return vars[ast.name]
      }
      throw new ExprError(`这里没有叫「${ast.name}」的变量`, ast.position)
    }

    case 'call':
      return evaluateCall(ast, context)
  }
}

function evaluateBinary(
  ast: Extract<Ast, { kind: 'binary' }>,
  context: EvalContext,
): ExprValue {
  // and / or 短路：左边定了结果就不算右边（`false and 1/0` 不该出错）
  if (ast.operator === 'and') {
    return truthy(evaluateAst(ast.left, context)) ? truthy(evaluateAst(ast.right, context)) : false
  }
  if (ast.operator === 'or') {
    return truthy(evaluateAst(ast.left, context)) ? true : truthy(evaluateAst(ast.right, context))
  }

  const left = evaluateAst(ast.left, context)
  const right = evaluateAst(ast.right, context)
  const position = ast.position

  switch (ast.operator) {
    case '+':
      if (typeof left === 'number' && typeof right === 'number') return left + right
      // 有一边是字符串就拼起来（`'第' + 1 + '名'` → `第1名`）
      if (typeof left === 'string' || typeof right === 'string') {
        return toText(left) + toText(right)
      }
      throw new ExprError(`「+」不认识${typeName(left)}加${typeName(right)}`, position)

    case '-':
    case '*':
    case '/':
    case '%': {
      const a = requireNumbers(left, right, ast.operator, position)
      if ((ast.operator === '/' || ast.operator === '%') && right === 0) {
        throw new ExprError('除数不能是 0', position)
      }
      if (ast.operator === '-') return a[0] - a[1]
      if (ast.operator === '*') return a[0] * a[1]
      if (ast.operator === '/') return a[0] / a[1]
      return a[0] % a[1]
    }

    case '==':
      return left === right
    case '!=':
      return left !== right

    case '<':
    case '<=':
    case '>':
    case '>=': {
      const bothNumbers = typeof left === 'number' && typeof right === 'number'
      const bothStrings = typeof left === 'string' && typeof right === 'string'
      if (!bothNumbers && !bothStrings) {
        throw new ExprError(
          `「${ast.operator}」只能比两个数字或两个字符串（这里是${typeName(left)}和${typeName(right)}）`,
          position,
        )
      }
      if (ast.operator === '<') return left < right
      if (ast.operator === '<=') return left <= right
      if (ast.operator === '>') return left > right
      return left >= right
    }

    default:
      throw new ExprError(`不认识的运算符「${ast.operator}」`, position)
  }
}

function requireNumbers(
  left: ExprValue,
  right: ExprValue,
  operator: string,
  position: number,
): [number, number] {
  if (typeof left !== 'number' || typeof right !== 'number') {
    throw new ExprError(
      `「${operator}」只能算两个数字（这里是${typeName(left)}和${typeName(right)}）`,
      position,
    )
  }
  return [left, right]
}

function evaluateCall(ast: Extract<Ast, { kind: 'call' }>, context: EvalContext): ExprValue {
  if (!Object.hasOwn(FUNCTIONS, ast.name)) {
    throw new ExprError(`没有这个函数「${ast.name}」（能用的函数在白名单里）`, ast.position)
  }
  const spec = FUNCTIONS[ast.name]

  const [min, max] = Array.isArray(spec.arity) ? spec.arity : [spec.arity, spec.arity]
  if (ast.args.length < min || ast.args.length > max) {
    const wanted = min === max ? `${min}` : `${min}~${max}`
    throw new ExprError(
      `函数 ${ast.name} 要 ${wanted} 个参数，给了 ${ast.args.length} 个`,
      ast.position,
    )
  }

  if (spec.lazy === true) {
    return spec.callLazy(ast.args, context, ast.position, (node) => evaluateAst(node, context))
  }

  const args = ast.args.map((arg) => evaluateAst(arg, context))
  return spec.call(args, context, ast.position)
}
