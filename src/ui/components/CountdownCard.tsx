import type { CountdownProps } from '../../core/component'
import type { CardRenderProps } from './types'

/**
 * 倒计时（规格 §5.3）："距离考研还有 87 天"。
 * 天数来自 `data`（`days-until` 或表达式）；目标日期如果是 `days-until` 给的，就直接显示出来。
 */
export function CountdownCard({ definition, values }: CardRenderProps) {
  const props = definition.props as CountdownProps
  const first = values[0]
  const value = first?.value ?? Number.NaN
  const binding = definition.data[0]
  const target = binding?.kind === 'days-until' ? binding.date : props.target

  return (
    <article className="card">
      <p className="card__label">{props.label || definition.title || '倒计时'}</p>
      <p className="card__value">
        <span className="card__number">{Number.isFinite(value) ? value : '—'}</span>
        {value < 0 && <span className="card__unit">天（已过）</span>}
        {value >= 0 && <span className="card__unit">天</span>}
      </p>
      {target !== undefined && <p className="card__note">目标：{target}</p>}
      {first !== undefined && <p className="card__source">来源：{first.source}</p>}
    </article>
  )
}
