import type { MetricProps } from '../../core/component'
import { numberAt } from './types'
import type { CardRenderProps } from './types'

/**
 * 指标卡（规格 §5.3）：一个数字（+ 同环比 + 迷你趋势）。
 * 同环比与趋势要历史数据，等有数据了再往上加；现在先把"数字 + 出处"做扎实。
 */
export function MetricCard({ definition, values }: CardRenderProps) {
  const props = definition.props as MetricProps
  const first = numberAt(values)

  return (
    <article className="card">
      <p className="card__label">{props.label || definition.title || '指标'}</p>
      <p className="card__value">
        <span className="card__number">
          {first !== null && Number.isFinite(first.value) ? first.value : '—'}
        </span>
        {first !== null && first.unit !== '' && <span className="card__unit">{first.unit}</span>}
      </p>
      {first !== null && <p className="card__source">来源：{first.source}</p>}
    </article>
  )
}
