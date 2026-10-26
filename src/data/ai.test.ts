import { describe, expect, it } from 'vitest'
import { ALL_COMPONENT_TYPES } from '../core/component'
import { DEFINITION_SPEC, describeLibraryContext, extractJson } from './ai'

/**
 * AI 这一层的单测：**不联网**。
 * 只测两件最容易悄悄坏掉的事：抠 JSON 的那段正则，以及"说明书"与类型清单是否同步。
 */

describe('extractJson —— 模型总会给点花样', () => {
  it('纯 JSON 直接过', () => {
    expect(extractJson('{"id":"metric-1"}')).toBe('{"id":"metric-1"}')
  })

  it('包在 ```json 代码块里', () => {
    const text = '这是你要的：\n```json\n{"id":"list-1","type":"list"}\n```\n还需要什么吗？'
    expect(extractJson(text)).toBe('{"id":"list-1","type":"list"}')
  })

  it('包在 ``` 代码块里（没写语言）', () => {
    expect(extractJson('```\n{"a":1}\n```')).toBe('{"a":1}')
  })

  it('前后带解释文字 + 嵌套对象（要取到最后一个 }）', () => {
    const text = '好的，定义如下：{"id":"x","props":{"label":"y"}} 希望有帮助'
    expect(extractJson(text)).toBe('{"id":"x","props":{"label":"y"}}')
  })

  it('没给 JSON → null（上层会报"模型没有给出 JSON"）', () => {
    expect(extractJson('我不能帮你做这个。')).toBeNull()
  })

  it('只有半个花括号 → null', () => {
    expect(extractJson('{"id": ')).toBeNull()
  })
})

describe('DEFINITION_SPEC —— 说明书不能落后于代码', () => {
  it('每个组件类型都必须写进说明书（否则模型永远产不出那种卡）', () => {
    for (const type of ALL_COMPONENT_TYPES) {
      // pane 是占位面板，不让 AI 生成；其余 8 个都该在说明书里
      if (type === 'pane') continue
      expect(DEFINITION_SPEC, `说明书里少了类型 ${type}`).toContain(type)
    }
  })

  it('五种取数声明都要写明（否则模型只会用其中一两种）', () => {
    for (const kind of ['static', 'count', 'days-until', 'expr', 'query']) {
      expect(DEFINITION_SPEC).toContain(kind)
    }
  })

  it('只允许 JSON 输出（否则我们会拿到一堆解释文字）', () => {
    expect(DEFINITION_SPEC).toContain('只输出 JSON')
  })
})
describe('沙箱卡片的说明书：颜色要用令牌', () => {
  it('说明书里必须出现"用令牌变量、别写死颜色"的指引', () => {
    // 为什么专门测这条：上一轮 AI 生成沙箱卡片时把颜色写成了 #fdfbf5 / #e0533d，
    // 暗色主题下会变成一块刺眼的白板。说明书不写清楚，它每次都会这么干。
    expect(DEFINITION_SPEC).toContain('var(--gb-ink)')
    expect(DEFINITION_SPEC).toContain('不要写死')
  })
})
describe('取数优先：卡片要"活"起来（P3）', () => {
  it('说明书里明确禁止把能算出来的数字写死', () => {
    expect(DEFINITION_SPEC).toContain('不要把数字写死成 static')
    expect(DEFINITION_SPEC).toContain('"kind": "count", "table": "task", "filter": "open"')
  })

  it('count 支持命名过滤（否则"未完成待办数"根本写不出来）', () => {
    expect(DEFINITION_SPEC).toContain('"filter": "all|open|done|upcoming|past(可省)"')
  })

  it('数据现状会告诉模型库里有几行', () => {
    const text = describeLibraryContext(
      [
        { table: 'task', count: 7 },
        { table: 'event', count: 0 },
      ],
      5,
    )
    expect(text).toContain('task 7 行')
    expect(text).toContain('未完成待办 5 条')
  })

  it('读不到行数时也不瞎说', () => {
    expect(describeLibraryContext([], null)).toContain('暂无')
  })
})

describe('占比取数写进了说明书', () => {
  it('模型知道"占多少比例"该用 ratio', () => {
    expect(DEFINITION_SPEC).toContain('"kind": "ratio"')
    expect(DEFINITION_SPEC).toContain('占比/百分比')
  })
})


describe('复杂聚合走沙箱（D-147）', () => {
  it('说明书里明确要求复杂聚合交给沙箱自己算', () => {
    expect(DEFINITION_SPEC).toContain('更复杂的聚合')
    expect(DEFINITION_SPEC).toContain('window.gbRender(values)')
  })
})
