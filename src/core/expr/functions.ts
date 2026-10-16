import { daysInMonth, parseLocalDate, startOfLocalDay, startOfLocalMonth } from '../dates'
import { ExprError } from './errors'
import type { Ast } from './parser'
import { truthy, typeName } from './values'
import type { EvalContext, ExprValue } from './values'

/**
 * 第三步的"词典"：**函数白名单**（规格 §10 第 6 步）。
 *
 * 表达式里能用什么，就是这张表说了算。表外的名字一律报错——
 * 这就是"AI 生成的表达式"不会变成"AI 生成的代码"的地方。
 *
 * `if` 是唯一需要**惰性求值**的函数：只算被选中的那一支
 * （否则 `if(n > 0, n, 1 / 0)` 会在不该出错的时候出错）。
 */
const MS_PER_DAY = 86_400_000

type EagerCall = (args: ExprValue[], context: EvalContext, position: number) => ExprValue
type LazyCall = (
  args: Ast[],
  context: EvalContext,
  position: number,
  evaluate: (ast: Ast) => ExprValue,
) => ExprValue

export type FunctionSpec =
  | { describe: string; arity: number | [number, number]; lazy?: false; call: EagerCall }
  | { describe: string; arity: number; lazy: true; callLazy: LazyCall }

function asNumber(args: ExprValue[], index: number, name: string, position: number): number {
  const value = args[index]
  if (typeof value !== 'number') {
    throw new ExprError(
      `函数 ${name} 的第 ${index + 1} 个参数要数字，给的是${typeName(value as ExprValue)}`,
      position,
    )
  }
  return value
}

function formatDate(moment: Date): string {
  const year = moment.getFullYear()
  const month = String(moment.getMonth() + 1).padStart(2, '0')
  const day = String(moment.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const FUNCTIONS: Record<string, FunctionSpec> = {
  now: {
    arity: 0,
    describe: '现在的时刻（毫秒）',
    call: (_args, context) => context.now.getTime(),
  },
  today: {
    arity: 0,
    describe: '今天 0 点（毫秒）',
    call: (_args, context) => startOfLocalDay(context.now).getTime(),
  },
  date: {
    arity: 1,
    describe: "把 'YYYY-MM-DD' 变成日期（毫秒）",
    call: (args, _context, position) => {
      const text = String(args[0])
      const parsed = parseLocalDate(text)
      if (parsed === null) {
        throw new ExprError(`date() 认不出「${text}」，要写成 2026-12-26 这样`, position)
      }
      return parsed.getTime()
    },
  },
  add_days: {
    arity: 2,
    describe: '日期往后推 N 天',
    call: (args, _context, position) =>
      asNumber(args, 0, 'add_days', position) + asNumber(args, 1, 'add_days', position) * MS_PER_DAY,
  },
  days_between: {
    arity: 2,
    describe: '两个日期差几天（都归到当天 0 点再算）',
    call: (args, _context, position) => {
      const from = startOfLocalDay(new Date(asNumber(args, 0, 'days_between', position)))
      const to = startOfLocalDay(new Date(asNumber(args, 1, 'days_between', position)))
      return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY)
    },
  },
  year: {
    arity: 1,
    describe: '取年份',
    call: (args, _context, position) => new Date(asNumber(args, 0, 'year', position)).getFullYear(),
  },
  month: {
    arity: 1,
    describe: '取月份（1–12）',
    call: (args, _context, position) => new Date(asNumber(args, 0, 'month', position)).getMonth() + 1,
  },
  day: {
    arity: 1,
    describe: '取几号',
    call: (args, _context, position) => new Date(asNumber(args, 0, 'day', position)).getDate(),
  },
  format_date: {
    arity: 1,
    describe: "格式化成 'YYYY-MM-DD'",
    call: (args, _context, position) =>
      formatDate(new Date(asNumber(args, 0, 'format_date', position))),
  },
  month_start: {
    arity: 1,
    describe: '所在月的 1 号 0 点',
    call: (args, _context, position) =>
      startOfLocalMonth(new Date(asNumber(args, 0, 'month_start', position))).getTime(),
  },
  days_in_month: {
    arity: 1,
    describe: '所在月有多少天',
    call: (args, _context, position) =>
      daysInMonth(new Date(asNumber(args, 0, 'days_in_month', position))),
  },
  abs: { arity: 1, describe: '绝对值', call: (args, _c, p) => Math.abs(asNumber(args, 0, 'abs', p)) },
  round: { arity: 1, describe: '四舍五入', call: (args, _c, p) => Math.round(asNumber(args, 0, 'round', p)) },
  floor: { arity: 1, describe: '向下取整', call: (args, _c, p) => Math.floor(asNumber(args, 0, 'floor', p)) },
  ceil: { arity: 1, describe: '向上取整', call: (args, _c, p) => Math.ceil(asNumber(args, 0, 'ceil', p)) },
  min: { arity: 2, describe: '小的那个', call: (args, _c, p) => Math.min(asNumber(args, 0, 'min', p), asNumber(args, 1, 'min', p)) },
  max: { arity: 2, describe: '大的那个', call: (args, _c, p) => Math.max(asNumber(args, 0, 'max', p), asNumber(args, 1, 'max', p)) },
  number: {
    arity: 1,
    describe: '转成数字',
    call: (args, _context, position) => {
      const value = args[0]
      if (typeof value === 'number') return value
      if (typeof value === 'boolean') return value ? 1 : 0
      const parsed = Number(value.trim() === '' ? Number.NaN : value)
      if (Number.isNaN(parsed)) {
        throw new ExprError(`number() 转不动「${value}」`, position)
      }
      return parsed
    },
  },
  text: {
    arity: 1,
    describe: '转成字符串',
    call: (args) => (typeof args[0] === 'string' ? args[0] : String(args[0])),
  },
  if: {
    arity: 3,
    lazy: true,
    describe: '条件成立取第二个，否则取第三个（只算被选中的那个）',
    callLazy: (args, _context, _position, evaluate) =>
      truthy(evaluate(args[0])) ? evaluate(args[1]) : evaluate(args[2]),
  },
}

/** 白名单清单（将来的"函数面板"直接用它，测试也用它盯住条数与名字）。 */
export function listFunctions(): {
  name: string
  arity: number | [number, number]
  describe: string
  lazy: boolean
}[] {
  return Object.entries(FUNCTIONS).map(([name, spec]) => ({
    name,
    arity: spec.arity,
    describe: spec.describe,
    lazy: spec.lazy === true,
  }))
}
