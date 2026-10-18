import type { CountdownProps } from '../../core/component'
import { numberAt } from './types'
import type { CardRenderProps } from './types'

/**
 * 倒计时（规格 §5.3）："距离考研还有 87 天"。
 * 天数来自 `data`（`days-until` 或表达式）；目标日期如果是 `days-until` 给的，就直接显示出来。
 */
export function CountdownCard({ definition, values }: CardRenderProps) {
  const props = definition.props as CountdownProps
  const first = numberAt(values)
  const binding = definition.data[0]
  const target = binding?.kind === 'days-until' ? binding.date : props.target
  const days = first?.value ?? Number.NaN

  return (
    <article className="card">
      <p className="card__label">{props.label || definition.title || '倒计时'}</p>
      <p className="card__value">
        <span className="card__number">{Number.isFinite(days) ? days : '—'}</span>
        {Number.isFinite(days) && <span className="card__unit">{days < 0 ? '天（已过）' : '天'}</span>}
      </p>
      {target !== undefined && <p className="card__note">目标：{target}</p>}
      {first !== null && <p className="card__source">来源：{first.source}</p>}
    </article>
  )
}
