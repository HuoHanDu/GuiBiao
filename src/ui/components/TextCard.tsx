import type { CSSProperties } from 'react'
import type { TextProps } from '../../core/component'
import { SIZE_VAR, toneColor } from './typography'
import type { CardRenderProps } from './types'

/**
 * 文本（规格 §5.3）：说明、链接、随手记。
 * 它**没有取数声明**（`data` 为空）——内容就是 props 里那段字符串。
 *
 * M6′ P2 起支持排版：字号档（sm/md/lg/xl）、颜色语义、粗体/斜体、对齐、字体族。
 * 这些和复合卡片里的文本块用的是**同一套映射**（`typography.ts` 的 SIZE_VAR / TONE_VAR），
 * 所以同一张复合卡片里，各块文本的"大中小"是同一个意思。
 */
export function TextCard({ definition }: CardRenderProps) {
  const props = definition.props as TextProps & {
    size?: string
    tone?: string
    weight?: 'normal' | '600' | '700'
    italic?: boolean
    align?: string
    font?: 'body' | 'display' | 'data'
  }

  const style: CSSProperties = {
    fontSize: SIZE_VAR[props.size ?? 'sm'] ?? SIZE_VAR.sm,
    color: toneColor(props.tone),
    fontWeight: props.weight === '600' ? 600 : props.weight === '700' ? 700 : 400,
    fontStyle: props.italic === true ? 'italic' : 'normal',
    textAlign: (props.align as CSSProperties['textAlign']) ?? 'left',
    ...(props.font !== undefined ? { fontFamily: `var(--gb-font-${props.font})` } : {}),
  }

  return (
    <article className="card">
      <p className="card__text" style={style}>
        {props.text || '（空文本组件）'}
      </p>
    </article>
  )
}
