import { describe, expect, it } from 'vitest'
import { evaluateExpression, listFunctions, tokenize } from './index'

/** 把"现在"固定住，测试才可能稳定 */
const NOW = new Date(2026, 9, 16, 17, 30) // 2026-10-16 17:30 本地时间

function value(source: string): unknown {
  const result = evaluateExpression(source, { now: NOW })
  if (!result.ok) throw new Error(`本该成功，却报错：${result.message}`)
  return result.value
}

function failure(source: string): string {
  const result = evaluateExpression(source, { now: NOW })
  if (result.ok) throw new Error(`本该报错，却算出 ${String(result.value)}`)
  return result.message
}

describe('算数、比较、逻辑', () => {
  it('优先级与括号', () => {
    expect(value('1 + 2 * 3')).toBe(7)
    expect(value('(1 + 2) * 3')).toBe(9)
    expect(value('10 / 4')).toBe(2.5)
    expect(value('7 % 3')).toBe(1)
    expect(value('2 * -3')).toBe(-6)
    expect(value('-3 + 1')).toBe(-2)
  })

  it('比较', () => {
    expect(value('1 < 2')).toBe(true)
    expect(value('2 <= 2')).toBe(true)
    expect(value('3 > 4')).toBe(false)
    expect(value("'a' < 'b'")).toBe(true)
    expect(value('1 == 1')).toBe(true)
    expect(value("'1' == 1")).toBe(false)
  })

  it('逻辑与短路（右边不该被算到）', () => {
    expect(value('true and false')).toBe(false)
    expect(value('not false')).toBe(true)
    expect(value('false and 1 / 0 == 0')).toBe(false) // 短路：不会碰到除零
    expect(value('true or 1 / 0 == 0')).toBe(true)
  })

  it('字符串拼接（不加引号）', () => {
    expect(value("'第' + 1 + '名'")).toBe('第1名')
    expect(value("'a' + 'b'")).toBe('ab')
  })
})

describe('日期函数（路线第 6 步的那个例子）', () => {
  it("days_between(now(), date('2026-12-26')) = 71", () => {
    expect(value("days_between(now(), date('2026-12-26'))")).toBe(71)
  })

  it('today / format_date / add_days', () => {
    expect(value('format_date(today())')).toBe('2026-10-16')
    expect(value('days_between(today(), add_days(today(), 10))')).toBe(10)
    expect(value('format_date(add_days(date(\'2026-12-26\'), -1))')).toBe('2026-12-25')
  })

  it('year / month / day', () => {
    expect(value('year(now())')).toBe(2026)
    expect(value('month(now())')).toBe(10)
    expect(value('day(now())')).toBe(16)
  })

  it('if 只算被选中的那一支（惰性求值）', () => {
    expect(value('if(true, 42, 1 / 0)')).toBe(42)
    expect(value('if(false, 1 / 0, 7)')).toBe(7)
    expect(value("if(1 < 2, 'yes', 'no')")).toBe('yes')
  })

  it('数学函数', () => {
    expect(value('abs(-3)')).toBe(3)
    expect(value('round(2.5)')).toBe(3)
    expect(value('floor(2.9)')).toBe(2)
    expect(value('ceil(2.1)')).toBe(3)
    expect(value('min(3, 5)')).toBe(3)
    expect(value('max(3, 5)')).toBe(5)
  })

  it('类型转换', () => {
    expect(value("number('42')")).toBe(42)
    expect(value('text(42)')).toBe('42')
    expect(failure("number('x')")).toContain('转不动')
  })
})

describe('白名单只认自己人', () => {
  it('函数清单固定 20 个，且没有危险名字', () => {
    const names = listFunctions().map((spec) => spec.name)
    expect(names).toHaveLength(20)
    expect(names).toContain('days_between')
    expect(names).toContain('if')

    for (const dangerous of ['eval', 'Function', 'constructor', 'require', 'import', 'fetch', 'open', 'localStorage']) {
      expect(names).not.toContain(dangerous)
    }
  })

  it('month_start / days_in_month 让"本月已过百分之几"算得准', () => {
    // 2026-10-16：本月 1 号到 16 号之间过了 15 天，10 月有 31 天
    expect(value('days_between(month_start(now()), now())')).toBe(15)
    expect(value('days_in_month(now())')).toBe(31)
    expect(value('round(days_between(month_start(now()), now()) / days_in_month(now()) * 100)')).toBe(48)
  })

  it('白名单外的函数报"没有这个函数"', () => {
    expect(failure('pow(2, 3)')).toContain('没有这个函数「pow」')
  })

  it('Object.prototype 上的原型属性不能被当成函数调用', () => {
    for (const protoName of ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
      expect(failure(`${protoName}()`)).toContain(`没有这个函数「${protoName}」`)
    }
  })

  it('没有属性访问、赋值、分号这些"程序"的东西', () => {
    expect(failure('a.b')).toContain('不认识的字符「.」')
    expect(failure('x = 1')).toContain('不认识的字符「=」') // 单个 = 不是运算符：赋值不存在
    expect(failure('1; 2')).toContain('不认识的字符「;」')
  })
})

describe('写错了要给人话（带位置和箭头）', () => {
  it('空表达式', () => {
    expect(failure('   ')).toBe('表达式是空的')
  })

  it('没写完 / 少括号', () => {
    expect(failure('1 +')).toContain('表达式还没写完')
    expect(failure("days_between(now(), date('2026-12-26')")).toContain('少了右括号')
    expect(failure('(1 + 2')).toContain('少了右括号')
  })

  it('名字写错', () => {
    expect(failure('abc')).toContain('没有叫「abc」的变量')
    expect(failure('1 + foo(2)')).toContain('没有这个函数「foo」')
  })

  it('词法层面的错', () => {
    expect(failure('1.2.3')).toContain('数字里多了小数点')
    expect(failure("'没有收尾")).toContain('字符串没有收尾的引号')
    expect(failure('1 $ 2')).toContain('不认识的字符「$」')
  })

  it('类型不合适的运算', () => {
    expect(failure('1 / 0')).toContain('除数不能是 0')
    expect(failure("1 < 'a'")).toContain('只能比两个数字或两个字符串')
    expect(failure('1 + true')).toContain('「+」不认识')
    expect(failure("'a' - 'b'")).toContain('只能算两个数字')
  })

  it('参数个数与日期格式', () => {
    expect(failure('days_between(1)')).toContain('要 2 个参数，给了 1 个')
    expect(failure("date('2026-02-31')")).toContain('认不出')
    expect(failure("date('2026/12/26')")).toContain('认不出')
  })

  it('错误信息里有位置、原串和箭头', () => {
    const message = failure("days_between(now(), date('2026-12-26')")
    expect(message).toMatch(/第 \d+ 个字符处/)
    expect(message).toContain('↑')
    expect(message).toContain('days_between')
  })

  it('任何输入都不抛异常（对外只有 Result）', () => {
    const nasty = ['', '((((', '1/0', "'", '1e999', 'a'.repeat(2000), '日'.repeat(50)]
    for (const source of nasty) {
      expect(() => evaluateExpression(source, { now: NOW })).not.toThrow()
    }
  })
})

describe('分词器', () => {
  it('切出数字、符号与 eof', () => {
    const tokens = tokenize('1+2')
    expect(tokens.map((token) => [token.type, token.value])).toEqual([
      ['number', '1'],
      ['punct', '+'],
      ['number', '2'],
      ['eof', ''],
    ])
  })

  it('记住每个词的位置', () => {
    const tokens = tokenize('  12 + x')
    expect(tokens[0]).toMatchObject({ value: '12', position: 2 })
    expect(tokens[1]).toMatchObject({ value: '+', position: 5 })
    expect(tokens[2]).toMatchObject({ value: 'x', position: 7 })
  })

  it('多字符运算符优先（<= 不会切成 < 和 =）', () => {
    expect(tokenize('1 <= 2').map((token) => token.value)).toEqual(['1', '<=', '2', ''])
  })
})
