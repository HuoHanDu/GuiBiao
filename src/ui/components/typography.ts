/**
 * **文本排版的档位映射**（字号 / 颜色语义）。
 *
 * 为什么单独一个文件：复合卡片里的文本块与独立的文本卡用的是**同一套**档位，
 * 摆在同一张卡里时"大中小"必须是一个意思。这里只做"档位名 → 令牌变量"的映射，
 * 不 import React，也不画任何东西。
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
