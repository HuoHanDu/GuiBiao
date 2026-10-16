import type { TextProps } from '../../core/component'
import type { CardRenderProps } from './types'

/**
 * 文本（规格 §5.3）：说明、链接、随手记。
 * 它**没有取数声明**（`data` 为空）——内容就是 props 里那段字符串。
 * 真正的 Markdown 渲染等有需要再上（现在先按纯文本 + 保留换行显示）。
 */
export function TextCard({ definition }: CardRenderProps) {
  const props = definition.props as TextProps
  return (
    <article className="card">
      <p className="card__text">{props.text || '（空文本组件）'}</p>
    </article>
  )
}
