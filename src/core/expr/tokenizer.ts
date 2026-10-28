import { ExprError } from './errors'

/**
 * 第一步：**分词**（tokenizer）——把一串字符切成有意义的词。
 *
 * 词法一共就这几类：数字、字符串、名字、符号。切不动的地方立刻报错并给出位置。
 */
export type TokenType = 'number' | 'string' | 'ident' | 'punct' | 'eof'

export type Token = {
  type: TokenType
  /** 原样保留：数字在求值阶段才转成 number，这样报错时能显示用户写的原型 */
  value: string
  position: number
}

/** 按长度从长到短匹配，否则 `<=` 会被切成 `<` 和 `=` */
const PUNCTUATION = ['==', '!=', '<=', '>=', '+', '-', '*', '/', '%', '<', '>', '(', ')', ',', '?', ':'] as const

function isDigit(char: string): boolean {
  return char >= '0' && char <= '9'
}

function isIdentStart(char: string): boolean {
  return (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') || char === '_'
}

function isIdentPart(char: string): boolean {
  return isIdentStart(char) || isDigit(char)
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let index = 0

  while (index < source.length) {
    const char = source[index]

    if (char === ' ' || char === '\t' || char === '\n' || char === '\r') {
      index += 1
      continue
    }

    // ── 数字：123 / 1.5 / .5 ──────────────────────────────
    if (isDigit(char) || (char === '.' && isDigit(source[index + 1] ?? ''))) {
      const start = index
      while (isDigit(source[index] ?? '')) index += 1
      if (source[index] === '.') {
        index += 1
        while (isDigit(source[index] ?? '')) index += 1
      }
      if (source[index] === '.') {
        throw new ExprError('数字里多了小数点', index)
      }
      tokens.push({ type: 'number', value: source.slice(start, index), position: start })
      continue
    }

    // ── 字符串：'...' 或 "..."（不做转义，反斜杠就是普通字符）──
    if (char === "'" || char === '"') {
      const start = index
      index += 1
      while (index < source.length && source[index] !== char) index += 1
      if (index >= source.length) {
        throw new ExprError('字符串没有收尾的引号', start)
      }
      tokens.push({ type: 'string', value: source.slice(start + 1, index), position: start })
      index += 1
      continue
    }

    // ── 名字：函数名、and / or / not / true / false ─────────
    if (isIdentStart(char)) {
      const start = index
      while (index < source.length && isIdentPart(source[index])) index += 1
      tokens.push({ type: 'ident', value: source.slice(start, index), position: start })
      continue
    }

    // ── 符号 ─────────────────────────────────────────────
    const punct = PUNCTUATION.find((candidate) => source.startsWith(candidate, index))
    if (punct !== undefined) {
      tokens.push({ type: 'punct', value: punct, position: index })
      index += punct.length
      continue
    }

    throw new ExprError(`不认识的字符「${char}」`, index)
  }

  tokens.push({ type: 'eof', value: '', position: source.length })
  return tokens
}
