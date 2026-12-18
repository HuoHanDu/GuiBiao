/**
 * **主题覆盖**（可调的设计令牌）。
 *
 * 背景与纪律：
 *  · 视觉值的唯一来源仍是 `src/styles/tokens.css`（规格 V-1）——它是**默认值**；
 *  · 这里提供的是一层**运行时覆盖**：把用户改过的少数几个令牌写成内联 CSS 变量，
 *    内联样式天然压过样式表，所以不用改文件；
 *  · 覆盖存进 `setting` 表（`setting` 是要同步的，见 D-110），所以换台机器主题也跟着回来。
 *
 * 为什么分 light / dark 两套：令牌本来就是明暗两套的（tokens.css 里两个块）。
 * 如果只存一份覆盖，切到暗色时就会拿着亮色的值去刷暗色界面，必然难看。
 */

/** 能在界面里调的一个令牌。 */
export type ThemeToken = {
  /** CSS 变量名，例如 `--gb-paper` */
  name: string
  /** 界面上显示的说明 */
  label: string
  /** 分组（对话框里分块显示） */
  group: '表面' | '墨色' | '语义' | '字号'
  /** 值的形态：颜色用取色器，尺寸用文本框 */
  kind: 'color' | 'size'
}

/**
 * 开放给大家调的令牌清单。
 *
 * 刻意**只开放一部分**：间距（`--gb-space-*`）和圆角牵动整个排版骨架，
 * 调坏了很难看回来；颜色与字号阶是"改了立刻有意义、也不容易毁掉布局"的那一批。
 */
export const THEME_TOKENS: readonly ThemeToken[] = [
  { name: '--gb-paper', label: '纸面（主背景）', group: '表面', kind: 'color' },
  { name: '--gb-paper-sunken', label: '凹面（次级面板）', group: '表面', kind: 'color' },
  { name: '--gb-hairline', label: '发丝线（分隔）', group: '表面', kind: 'color' },
  { name: '--gb-ink', label: '正文墨色', group: '墨色', kind: 'color' },
  { name: '--gb-ink-soft', label: '次要文字', group: '墨色', kind: 'color' },
  { name: '--gb-accent', label: '强调（冷静蓝）', group: '语义', kind: 'color' },
  { name: '--gb-accent-soft', label: '强调的淡底', group: '语义', kind: 'color' },
  { name: '--gb-ok', label: '成功（任务绿）', group: '语义', kind: 'color' },
  { name: '--gb-alert', label: '警示（暖红）', group: '语义', kind: 'color' },
  { name: '--gb-text-xs', label: '字号 · 极小', group: '字号', kind: 'size' },
  { name: '--gb-text-sm', label: '字号 · 小', group: '字号', kind: 'size' },
  { name: '--gb-text-md', label: '字号 · 中', group: '字号', kind: 'size' },
  { name: '--gb-text-lg', label: '字号 · 大', group: '字号', kind: 'size' },
  { name: '--gb-text-xl', label: '字号 · 特大', group: '字号', kind: 'size' },
]

/** 一套覆盖：令牌名 → 值。 */
export type ThemeValues = Record<string, string>

export type Theme = {
  light: ThemeValues
  dark: ThemeValues
}

export const EMPTY_THEME: Theme = { light: {}, dark: {} }

/** 主题在 `setting` 表里的键。 */
export const THEME_SETTING_KEY = 'theme.tokens'

const TOKEN_BY_NAME = new Map<string, ThemeToken>(THEME_TOKENS.map((token) => [token.name, token]))

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const FUNC_COLOR = /^(?:rgba?|hsla?|oklch|oklab)\([0-9a-z\s.,/%+-]{1,48}\)$/i
const KEYWORD_COLOR = /^[a-z]{3,20}$/i
const CSS_SIZE = /^\d+(?:\.\d+)?(?:px|rem|em|%)$/

/**
 * 校验主题令牌值（安全白名单）：
 * 拒绝 `;`、`}`、`{`、`</style`、`url(...)` 等可能向 CSS/沙箱 `<style>` 注入规则的字符。
 */
export function isValidTokenValue(kind: ThemeToken['kind'], raw: string): boolean {
  const value = raw.trim()
  if (value === '' || value.length > 64) return false
  if (kind === 'size') return CSS_SIZE.test(value)
  return HEX_COLOR.test(value) || FUNC_COLOR.test(value) || KEYWORD_COLOR.test(value)
}

/**
 * 从 `setting` 表里读到的字符串解析主题。
 *
 * 只收**清单里列过的令牌**且值必须符合安全白名单：手改库、同步异常值或注入串一律丢弃。
 */
export function parseTheme(raw: string | null | undefined): Theme {
  if (raw === null || raw === undefined || raw.trim() === '') return EMPTY_THEME
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return EMPTY_THEME
  }
  if (typeof value !== 'object' || value === null) return EMPTY_THEME

  const pick = (source: unknown): ThemeValues => {
    if (typeof source !== 'object' || source === null) return {}
    const out: ThemeValues = {}
    for (const [name, tokenValue] of Object.entries(source as Record<string, unknown>)) {
      const spec = TOKEN_BY_NAME.get(name)
      if (spec === undefined) continue
      if (typeof tokenValue !== 'string') continue
      const trimmed = tokenValue.trim()
      if (!isValidTokenValue(spec.kind, trimmed)) continue
      out[name] = trimmed
    }
    return out
  }

  const record = value as Record<string, unknown>
  return { light: pick(record.light), dark: pick(record.dark) }
}

export function serializeTheme(theme: Theme): string {
  return JSON.stringify({ light: theme.light, dark: theme.dark })
}

/** 这套覆盖是不是空的（空的话连 `setting` 都不用写）。 */
export function isThemeEmpty(theme: Theme): boolean {
  return Object.keys(theme.light).length === 0 && Object.keys(theme.dark).length === 0
}

/**
 * 把覆盖应用到某个元素上（通常是 `document.documentElement`）。
 *
 * 两件事要一起做：**设上新值**、**把清单里其它令牌的覆盖清掉**。
 * 只设不清的话，"恢复默认"就永远恢复不了——旧的内联变量还在。
 */
export function applyTheme(element: HTMLElement, theme: Theme, scheme: 'light' | 'dark'): void {
  const values = scheme === 'light' ? theme.light : theme.dark
  for (const token of THEME_TOKENS) {
    const value = values[token.name]
    if (value === undefined || !isValidTokenValue(token.kind, value)) {
      element.style.removeProperty(token.name)
    } else {
      element.style.setProperty(token.name, value.trim())
    }
  }
}

/** 外观：跟随系统，或强行亮/暗。 */
export type Appearance = 'system' | 'light' | 'dark'

/** 外观在 `setting` 表里的键。 */
export const APPEARANCE_SETTING_KEY = 'appearance'

/** 系统现在要的是哪一套（只看 `prefers-color-scheme`，不掺用户选择）。 */
export function systemScheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/**
 * **生效的那一套**：外观设成亮/暗就听它，设成跟随系统才问 `matchMedia`。
 *
 * 以 `<html data-appearance>` 为唯一事实来源（App 在挂载时写进去）——
 * 这样 React 组件、dockview、CSS 三边看到的是同一个值，不会各算各的。
 */
export function currentScheme(): 'light' | 'dark' {
  if (typeof document !== 'undefined') {
    const forced = document.documentElement.dataset.appearance
    if (forced === 'light' || forced === 'dark') return forced
  }
  return systemScheme()
}

/**
 * 把"外观"落到 DOM 上。
 *
 * 为什么要写 `<html data-appearance>` 而不是 `color-scheme`：
 * 令牌的深色档现在挂在属性选择器上（tokens.css），JS 才能覆盖系统偏好；
 * `color-scheme` 只影响原生控件（滚动条、取色器），顺手一起设。
 */
export function applyAppearance(element: HTMLElement, appearance: Appearance): 'light' | 'dark' {
  const scheme = appearance === 'system' ? systemScheme() : appearance
  element.dataset.appearance = scheme
  return scheme
}

/** 读某个令牌此刻的实际值（给编辑器做初始值用）。 */
export function readTokenValue(name: string): string {
  if (typeof window === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}
