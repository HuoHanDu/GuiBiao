import './MetricCard.css'

/**
 * 指标卡的**展示**部分：只吃已经算好的值，不认识数据库、不认识 Tauri。
 * 规格 §5.3：指标卡 = 一个数字（+ 同环比 + 迷你趋势）。
 * 同环比与趋势要历史数据，等有数据了再往上加；现在先把"数字 + 出处"做扎实。
 */
export function MetricCard({
  label,
  value,
  unit,
  source,
}: {
  label: string
  value: number
  unit: string
  source: string
}) {
  return (
    <article className="metric">
      <p className="metric__label">{label}</p>
      <p className="metric__value">
        <span className="metric__number">{Number.isFinite(value) ? value : '—'}</span>
        {unit !== '' && <span className="metric__unit">{unit}</span>}
      </p>
      <p className="metric__source">来源：{source}</p>
    </article>
  )
}
