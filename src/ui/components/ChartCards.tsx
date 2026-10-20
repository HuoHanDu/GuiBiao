import { groupForPie, sliceAngles, sliceRatios } from '../../core/chart'
import { toneColor } from './AtomicCards'
import { numberAt, rowsAt } from './types'
import type { CardRenderProps } from './types'
import './ChartCards.css'

/**
 * **两个图表件**（M6′ P3）：圆环进度 `ring`、饼图 `pie`。
 *
 * 为什么手写 SVG 而不是引图表库：
 *   · 我们只要两种很简单的图（一个环、一个饼），库的体积和它的主题系统都是负担；
 *   · 颜色必须走 design token（明暗两套自动跟随），库通常自带调色板，反而要覆盖一堆。
 * 算法在 `core/chart.ts`（可单测），这里只负责把角度画成路径。
 */

/** 扇形调色板：全部来自令牌，明暗主题自动跟随。 */
const SLICE_COLORS = [
  'var(--gb-accent)',
  'var(--gb-ok)',
  'var(--gb-alert)',
  'var(--gb-ink-soft)',
  'var(--gb-accent-soft)',
  'var(--gb-hairline)',
]

const RADIUS = 42
const CENTER = 50

function polar(angleDeg: number): { x: number; y: number } {
  // -90 是为了让 0° 从 12 点方向开始（和钟表习惯一致）
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: CENTER + RADIUS * Math.cos(rad), y: CENTER + RADIUS * Math.sin(rad) }
}

function arcPath(from: number, to: number): string {
  const start = polar(from)
  const end = polar(to)
  const largeArc = to - from > 180 ? 1 : 0
  return `M ${CENTER} ${CENTER} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${RADIUS} ${RADIUS} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`
}

export function RingCard({ definition, values }: CardRenderProps) {
  const props = definition.props as {
    max?: number
    thickness?: number
    tone?: string
    showValue?: 'none' | 'center'
    unit?: string
  }
  const number = numberAt(values)
  const max = typeof props.max === 'number' && props.max > 0 ? props.max : 100
  const ratio = number === null ? 0 : Math.max(0, Math.min(1, number.value / max))
  const thickness = typeof props.thickness === 'number' ? Math.max(2, Math.min(20, props.thickness)) : 10
  const stroke = toneColor(props.tone ?? 'accent')
  const circumference = 2 * Math.PI * RADIUS
  const showValue = props.showValue ?? 'center'
  const unit = typeof props.unit === 'string' ? props.unit : '%'

  return (
    <div className="chart chart--ring">
      <svg viewBox="0 0 100 100" role="img" aria-label={`进度 ${Math.round(ratio * 100)}%`}>
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="var(--gb-paper-sunken)"
          strokeWidth={thickness}
        />
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke={stroke}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={`${(circumference * ratio).toFixed(2)} ${circumference.toFixed(2)}`}
          transform={`rotate(-90 ${CENTER} ${CENTER})`}
        />
        {showValue === 'center' && number !== null && (
          <text
            x={CENTER}
            y={CENTER}
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--gb-ink)"
            fontSize="20"
            fontFamily="var(--gb-font-display)"
          >
            {Math.round(ratio * 100)}
            <tspan fontSize="10">{unit}</tspan>
          </text>
        )}
      </svg>
    </div>
  )
}

export function PieCard({ definition, values }: CardRenderProps) {
  const props = definition.props as { groupColumn?: string; showLegend?: boolean }
  const rows = rowsAt(values)
  const column = typeof props.groupColumn === 'string' && props.groupColumn !== '' ? props.groupColumn : 'priority'
  const slices = rows === null ? [] : groupForPie(rows.rows, column)
  const ratios = sliceRatios(slices)
  const angles = sliceAngles(ratios)
  const showLegend = props.showLegend !== false

  if (slices.length === 0) {
    return (
      <div className="chart chart--pie chart--empty">
        <p className="chart__hint">没有数据可画。</p>
      </div>
    )
  }

  // 只有一块（100%）时画整圆：扇形路径在 360° 会退化成一条线
  const single = slices.length === 1

  return (
    <div className="chart chart--pie">
      <svg viewBox="0 0 100 100" role="img" aria-label="分布占比">
        {single ? (
          <circle cx={CENTER} cy={CENTER} r={RADIUS} fill={SLICE_COLORS[0]} />
        ) : (
          angles.map((angle, index) => (
            <path
              key={slices[index].label}
              d={arcPath(angle.from, angle.to)}
              fill={SLICE_COLORS[index % SLICE_COLORS.length]}
            />
          ))
        )}
      </svg>
      {showLegend && (
        <ul className="chart__legend">
          {slices.map((slice, index) => (
            <li key={slice.label}>
              <span
                className="chart__swatch"
                style={{ background: SLICE_COLORS[index % SLICE_COLORS.length] }}
              />
              <span className="chart__legendLabel">{slice.label}</span>
              <span className="chart__legendValue">{slice.value}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
