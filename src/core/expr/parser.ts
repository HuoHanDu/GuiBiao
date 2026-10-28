import { ExprError } from './errors'
import type { Token } from './tokenizer'

/**
 * 第二步：**语法分析**（parser）——把词序列变成一棵语法树。
 *
 * 用的是"递归下降"：每种优先级写一个函数，从低到高一路调下去。
 * 这样 `1 + 2 * 3` 自然就变成 `1 + (2 * 3)`，不用手写优先级表。
 *
 * 这里**不允许**的东西（这正是它比 eval 安全的原因）：属性访问、赋值、分号、
 * 语句块、字符串中的转义……表达式只能长成一棵树，不能变成一段程序。
 */
export type Ast =
  | { kind: 'ternary'; test: Ast; whenTrue: Ast; whenFalse: Ast; position: number }
  | { kind: 'name'; name: string; position: number }
  | { kind: 'literal'; value: number | string | boolean; position: number }
  | { kind: 'call'; name: string; args: Ast[]; position: number }
  | { kind: 'unary'; operator: '-' | 'not'; operand: Ast; position: number }
  | { kind: 'binary'; operator: string; left: Ast; right: Ast; position: number }

/** 优先级从低到高：or < and < 比较 < 加减 < 乘除模 */
const PRECEDENCE: readonly (readonly string[])[] = [
  ['or'],
  ['and'],
  ['==', '!='],
  ['<', '<=', '>', '>='],
  ['+', '-'],
  ['*', '/', '%'],
]

class Parser {
  private readonly tokens: Token[]
  private cursor = 0

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  parse(): Ast {
    const expression = this.parseTernary()
    const token = this.peek()
    if (token.type !== 'eof') {
      throw new ExprError(`这里多出来一段「${token.value}」`, token.position)
    }
    return expression
  }

  private peek(): Token {
    const token = this.tokens[this.cursor]
    if (token === undefined) {
      // tokenizer 保证末尾有 eof，这里只是给类型系统一个交代
      return { type: 'eof', value: '', position: Number.MAX_SAFE_INTEGER }
    }
    return token
  }

  private next(): Token {
    const token = this.peek()
    this.cursor += 1
    return token
  }

  private eatPunct(value: string): boolean {
    const token = this.peek()
    if (token.type === 'punct' && token.value === value) {
      this.cursor += 1
      return true
    }
    return false
  }

  private expectPunct(value: string, hint: string): Token {
    const token = this.peek()
    if (token.type === 'punct' && token.value === value) {
      return this.next()
    }
    throw new ExprError(`${hint}「${value}」`, token.position)
  }

  /**
   * 三元：`条件 ? 真值 : 假值`（D-174）。
   *
   * 放在**最低优先级**、并允许右结合（`a ? b : c ? d : e` → `a ? b : (c ? d : e)`），
   * 这样 `cpu > 80 ? ... : ...` 里的比较会先算完 —— 和多数语言一致。
   */
  private parseTernary(): Ast {
    const test = this.parseBinaryLevel(0)
    if (!this.eatPunct('?')) return test
    const whenTrue = this.parseTernary()
    if (!this.eatPunct(':')) {
      throw new ExprError('三元的 ? 后面要跟 :（写法：条件 ? 真值 : 假值）', test.position)
    }
    const whenFalse = this.parseTernary()
    return { kind: 'ternary', test, whenTrue, whenFalse, position: test.position }
  }

  private parseBinaryLevel(level: number): Ast {
    if (level >= PRECEDENCE.length) return this.parseUnary()

    let left = this.parseBinaryLevel(level + 1)
    for (;;) {
      const token = this.peek()
      const isOperatorToken =
        (token.type === 'punct' || token.type === 'ident') &&
        PRECEDENCE[level].includes(token.value)
      if (!isOperatorToken) return left

      this.next()
      const right = this.parseBinaryLevel(level + 1)
      left = { kind: 'binary', operator: token.value, left, right, position: token.position }
    }
  }

  private parseUnary(): Ast {
    const token = this.peek()

    if (token.type === 'punct' && token.value === '-') {
      this.next()
      return { kind: 'unary', operator: '-', operand: this.parseUnary(), position: token.position }
    }
    if (token.type === 'ident' && token.value === 'not') {
      this.next()
      return { kind: 'unary', operator: 'not', operand: this.parseUnary(), position: token.position }
    }
    return this.parsePrimary()
  }

  private parsePrimary(): Ast {
    const token = this.next()

    if (token.type === 'number') {
      return { kind: 'literal', value: Number(token.value), position: token.position }
    }
    if (token.type === 'string') {
      return { kind: 'literal', value: token.value, position: token.position }
    }
    if (token.type === 'punct' && token.value === '(') {
      const inner = this.parseTernary()
      this.expectPunct(')', '少了右括号')
      return inner
    }
    if (token.type === 'ident') {
      if (token.value === 'true') return { kind: 'literal', value: true, position: token.position }
      if (token.value === 'false') return { kind: 'literal', value: false, position: token.position }

      // 名字后面没有 "(" → 当成**变量**（值由调用方通过 context.vars 提供）。
      // 变量是否真的存在，交给求值阶段判断（那里才知道上下文里有什么）。
      if (!this.eatPunct('(')) {
        return { kind: 'name', name: token.value, position: token.position }
      }

      const args: Ast[] = []
      if (!this.eatPunct(')')) {
        for (;;) {
          args.push(this.parseTernary())
          if (this.eatPunct(',')) continue
          this.expectPunct(')', '函数参数后面少了右括号')
          break
        }
      }
      return { kind: 'call', name: token.value, args, position: token.position }
    }

    if (token.type === 'eof') {
      throw new ExprError('表达式还没写完', token.position)
    }
    throw new ExprError(`这里应该是一个值或函数，看到的是「${token.value}」`, token.position)
  }
}

export function parse(tokens: Token[]): Ast {
  return new Parser(tokens).parse()
}
