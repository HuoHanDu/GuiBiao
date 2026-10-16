import type { ProgressProps } from '../../core/component'
import type { CardRenderProps } from './types'

/**
 * 进度（规格 §5.3）：目标进度、日期进度。
 * 值来自 `data`（表达式或静态值），`max` 是分母——百分比与进度条都由它们算出来。
 */
export function ProgressCard({ definition, values }: CardRenderProps) {
  const props = definition.props as ProgressProps
  const first = values[0]
  const value = first?.value ?? Number.NaN
  const max = props.max > 0 ? props.max : 100
  const ratio = Number.isFinite(value) ? Math.min(Math.max(value / max, 0), 1) : 0

  return (
    <article className="card">
      <p className="card__label">{props.label || definition.title || '进度'}</p>
      <p className="card__value">
        <span className="card__number">{Number.isFinite(value) ? Math.round(ratio * 100) : '—'}</span>
        <span className="card__unit">%</span>
      </p>
      <div
        className="card__track"
        role="progressbar"
        aria-valuenow={Number.isFinite(value) ? Math.round(ratio * 100) : 0}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={props.label || definition.title || '进度'}
      >
        <div className="card__fill" style={{ inlineSize: `${(ratio * 100).toFixed(1)}%` }} />
      </div>
      {first !== undefined && <p className="card__source">来源：{first.source}</p>}
    </article>
  )
}
