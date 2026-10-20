/**
 * **模板 → 原子块**（M6′ P3，作者的设计意图 Q20）。
 *
 * 作者的原话："其他现有卡片（如指标卡）本质上就是这些文本框＋函数组成的复合卡片的模板"。
 * 这个文件就是把这句话变成代码：把一张**成品卡**（指标/进度/倒计时…）
 * 展开成一张 `stack` 卡，里面的每一块都是能用画布拖拽的原子件。
 *
 * 三条规矩：
 *  1. **纯函数**：给一份定义，还一份定义；不碰 React/Tauri，所以能单测。
 *  2. **不丢信息**：原来的 `data` 声明会被原样搬到对应的原子块上（取数结果不变）。
 *  3. **说清做不到的**：列表/表格/日历/沙箱/按钮不是"原子拼出来的"，展开它们没有意义，
 *     就明确回一句人话，而不是硬凑一堆块。
 */

import type { ComponentDefinition } from './component'
import { describeBinding } from './change'
import type { StackChild } from './stack'
import { STACK_MAX_CHILDREN } from './stack'

export type ExpandFailure =
  | 'not-expandable'
  | 'already-stack'
  | 'no-content'

export const EXPAND_FAILURE_TEXT: Record<ExpandFailure, string> = {
  'not-expandable': '这种卡片不是"原子拼出来的"，展开没有意义（列表/表格/日历/沙箱/按钮都是整块组件）',
  'already-stack': '它本来就是复合卡片了',
  'no-content': '这张卡里没有可展开的内容',
}

type ExpandResult =
  | { ok: true; definition: ComponentDefinition }
  | { ok: false; reason: ExpandFailure }

/** 展开后各块的默认位置（百分比）。上到下依次排开，用户随后随便拖。 */
const LAYOUT = {
  label: { x: 4, y: 4, w: 92, h: 20 },
  value: { x: 4, y: 26, w: 92, h: 34 },
  bar: { x: 4, y: 62, w: 92, h: 16 },
  source: { x: 4, y: 80, w: 92, h: 14 },
}

/** 来源行：把取数声明说成一句人话（例如"查 task · 还没完成的 · 最多 20 行"）。 */
function sourceText(definition: ComponentDefinition): string | null {
  const binding = definition.data[0]
  if (binding === undefined) return null
  return `来源：${describeBinding(binding)}`
}

function child(
  id: string,
  kind: StackChild['kind'],
  box: StackChild['box'],
  props: Record<string, unknown>,
  data: StackChild['data'] = [],
): StackChild {
  return { id, kind, box, props, data }
}

/**
 * 把成品卡展开成复合卡片。**id 与标题保持不变**（就地变身，格子不用重建）。
 */
export function expandToStack(definition: ComponentDefinition): ExpandResult {
  if (definition.type === 'stack') return { ok: false, reason: 'already-stack' }

  const props = definition.props as Record<string, unknown>
  const label = typeof props.label === 'string' ? props.label : ''
  const numberData = definition.data.slice(0, 1)
  const source = sourceText(definition)

  const children: StackChild[] = []

  switch (definition.type) {
    case 'metric': {
      if (label !== '') children.push(child('label', 'text', LAYOUT.label, { text: label }))
      children.push(
        child('value', 'value', LAYOUT.value, { size: 'lg', digits: 0, tone: 'ink' }, numberData),
      )
      if (source !== null) children.push(child('source', 'text', LAYOUT.source, { text: source }))
      break
    }

    case 'countdown': {
      if (label !== '') children.push(child('label', 'text', LAYOUT.label, { text: label }))
      children.push(
        child('value', 'value', LAYOUT.value, { size: 'lg', digits: 0, tone: 'accent' }, numberData),
      )
      if (source !== null) children.push(child('source', 'text', LAYOUT.source, { text: source }))
      break
    }

    case 'progress': {
      if (label !== '') children.push(child('label', 'text', LAYOUT.label, { text: label }))
      children.push(
        child('bar', 'bar', LAYOUT.bar, {
          max: typeof props.max === 'number' && props.max > 0 ? props.max : 100,
          thickness: 10,
          showValue: 'right',
          tone: 'accent',
        }, numberData),
      )
      if (source !== null) children.push(child('source', 'text', LAYOUT.source, { text: source }))
      break
    }

    case 'text': {
      const text = typeof props.text === 'string' ? props.text : ''
      if (text === '') return { ok: false, reason: 'no-content' }
      children.push(child('text', 'text', { x: 4, y: 4, w: 92, h: 92 }, { text, size: 'md' }))
      break
    }

    default:
      // 列表 / 表格 / 日历 / 沙箱 / 按钮 / value / bar：不是原子拼出来的
      return { ok: false, reason: 'not-expandable' }
  }

  if (children.length === 0) return { ok: false, reason: 'no-content' }
  if (children.length > STACK_MAX_CHILDREN) return { ok: false, reason: 'not-expandable' }

  return {
    ok: true,
    definition: {
      id: definition.id,
      type: 'stack',
      title: definition.title ?? '复合卡片',
      props: { children },
      // 复合卡片自己**不取数**：取数已经搬到每一块上了
      data: [],
      version: definition.version,
      // 原来的样式（整体大小/对齐/字体）继续生效
      ...(definition.style !== undefined ? { style: definition.style } : {}),
    },
  }
}

/** 这种卡能不能展开（界面上据此决定要不要显示这个菜单项）。 */
export function canExpandToStack(definition: ComponentDefinition): boolean {
  return expandToStack(definition).ok
}
