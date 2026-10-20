import type { CSSProperties } from 'react'
import type { CardRenderProps } from './types'
import { numberAt } from './types'
import './AtomicCards.css'

/**
 * **两个"原子"组件**（M6′ P2）：
 *
 * - `value`：**只显示一个数字**（带单位/小数位/字号/颜色/对齐）——没有标签、没有来源行；
 * - `bar`：**只画一条进度条**（带颜色/粗细/数值显示位置）。
 *
 * 为什么要把它们从 `metric` / `progress` 里拆出来：
 * 现有的 `progress` 把"标签 + 数字 + 进度条 + 来源"捆成一块，摆起来没法单独调。
 * 作者要的"本月已用 + 23% + 进度条"本质是**三块原子**，不是一块拼好的成品。
 * 拆开之后，复合卡片里才能真的"想放哪放哪"。
 */

export type Tone = 'ink' | 'soft' | 'accent' | 'ok' | 'alert'

export const TONE_VAR: Record<Tone, string> = {
  ink: 'var(--gb-ink)',
  soft: 'var(--gb-ink-soft)',
  accent: 'var(--gb-accent)',
  ok: 'var(--gb-ok)',
  alert: 'var(--gb-alert)',
}

// 只能用**确实存在**的令牌（tokens.css 里字号到 --gb-text-2xl 为止）。
// 更大的档用 calc 从 2xl 推——不能写 var(--gb-text-3xl) 这种不存在的名字：
// CSS 对未知变量是静默失效的，界面上只会"没生效"，查起来很费劲。
export const SIZE_VAR: Record<string, string> = {
  sm: 'var(--gb-text-lg)',
  md: 'var(--gb-text-xl)',
  lg: 'var(--gb-text-2xl)',
  xl: 'calc(var(--gb-text-2xl) * 1.35)',
}

export function toneColor(tone: unknown): string {
  return TONE_VAR[typeof tone === 'string' ? (tone as Tone) : 'ink'] ?? TONE_VAR.ink
}

/** 数字怎么显示：小数位 + 单位。 */
export function formatNumber(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '—'
  return value.toFixed(Math.max(0, Math.min(4, digits)))
}

export function ValueCard({ definition, values }: CardRenderProps) {
  const props = definition.props as {
    unit?: string
    digits?: number
    size?: string
    tone?: string
    align?: string
    weight?: 'normal' | '600' | '700'
  }
  const number = numberAt(values)
  const digits = typeof props.digits === 'number' ? props.digits : 0

  const style: CSSProperties = {
    justifyContent: props.align === 'center' ? 'center' : props.align === 'right' ? 'flex-end' : 'flex-start',
    alignItems: props.align === 'right' ? 'flex-end' : 'flex-start',
    fontSize: SIZE_VAR[props.size ?? 'md'] ?? SIZE_VAR.md,
    color: toneColor(props.tone),
    fontWeight: props.weight === '600' ? 600 : props.weight === '700' ? 700 : 400,
    textAlign: (props.align as CSSProperties['textAlign']) ?? 'left',
  }

  return (
    <div className="atomic atomic--value" style={style}>
      {number === null ? (
        <span className="atomic__hint">取数还没准备好</span>
      ) : (
        <span className="atomic__number">
          {formatNumber(number.value, digits)}
          {props.unit !== undefined && props.unit !== '' && (
            <span className="atomic__unit">{props.unit}</span>
          )}
        </span>
      )}
    </div>
  )
}

export function BarCard({ definition, values }: CardRenderProps) {
  const props = definition.props as {
    max?: number
    tone?: string
    thickness?: number
    showValue?: 'none' | 'right' | 'inside'
  }
  const number = numberAt(values)
  const max = typeof props.max === 'number' && props.max > 0 ? props.max : 100
  const ratio = number === null ? 0 : Math.max(0, Math.min(1, number.value / max))
  const tone = toneColor(props.tone ?? 'accent')
  const thickness = typeof props.thickness === 'number' ? Math.max(2, Math.min(24, props.thickness)) : 6
  const showValue = props.showValue ?? 'right'
  const percent = Math.round(ratio * 100)

  return (
    <div className="atomic atomic--bar">
      <div className="atomic__track" style={{ blockSize: thickness }}>
        <div
          className="atomic__fill"
          style={{ inlineSize: `${ratio * 100}%`, background: tone }}
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        />
        {showValue === 'inside' && thickness >= 14 && (
          <span className="atomic__inside">{percent}%</span>
        )}
      </div>
      {showValue === 'right' && <span className="atomic__right">{percent}%</span>}
    </div>
  )
}
