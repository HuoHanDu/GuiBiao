import { describe, expect, it } from 'vitest'
import { EMPTY_THEME, THEME_SETTING_KEY, isThemeEmpty, parseTheme, serializeTheme } from './theme'
import { applyTheme } from '../ui/theme-dom'

describe('parseTheme —— 只收清单里的令牌', () => {
  it('空/坏 JSON → 空主题（不让界面炸）', () => {
    expect(parseTheme(null)).toEqual(EMPTY_THEME)
    expect(parseTheme('')).toEqual(EMPTY_THEME)
    expect(parseTheme('{不是 JSON')).toEqual(EMPTY_THEME)
    expect(parseTheme('[1,2]')).toEqual({ light: {}, dark: {} })
  })

  it('正常的一对 light/dark 会被读出来', () => {
    const theme = parseTheme(
      JSON.stringify({ light: { '--gb-paper': '#ffffff' }, dark: { '--gb-paper': '#111111' } }),
    )
    expect(theme.light['--gb-paper']).toBe('#ffffff')
    expect(theme.dark['--gb-paper']).toBe('#111111')
  })

  it('清单外的令牌、空值、非字符串及 CSS 注入值一律丢掉', () => {
    const theme = parseTheme(
      JSON.stringify({
        light: {
          '--gb-paper': '#ffffff',
          '--gb-accent-soft': 'rgb(0 117 222 / 0.14)',
          '--gb-text-sm': '0.875rem',
          '--gb-not-a-token': '#000000',
          '--gb-ink': '',
          '--gb-accent': 42,
          '--gb-alert': '#fff; } </style><script>alert(1)</script>',
          '--gb-ok': 'url(https://evil.example.com/x)',
          '--gb-text-md': '14px; color: red',
        },
      }),
    )
    expect(theme.light).toEqual({
      '--gb-paper': '#ffffff',
      '--gb-accent-soft': 'rgb(0 117 222 / 0.14)',
      '--gb-text-sm': '0.875rem',
    })
  })

  it('序列化再解析回来不变（存库用）', () => {
    const theme = { light: { '--gb-ink': '#000' }, dark: { '--gb-ink': '#fff' } }
    expect(parseTheme(serializeTheme(theme))).toEqual(theme)
  })

  it('isThemeEmpty 判断"要不要写库"', () => {
    expect(isThemeEmpty(EMPTY_THEME)).toBe(true)
    expect(isThemeEmpty({ light: { '--gb-ink': '#000' }, dark: {} })).toBe(false)
  })

  it('setting 表里的键是个常量（别把字符串写散在各处）', () => {
    expect(THEME_SETTING_KEY).toBe('theme.tokens')
  })
})

describe('applyTheme —— 设上新值、同时清掉旧的', () => {
  /** 造一个假的元素，记录 setProperty/removeProperty 调用。 */
  const fakeElement = () => {
    const set = new Map<string, string>()
    return {
      style: {
        setProperty: (name: string, value: string) => set.set(name, value),
        removeProperty: (name: string) => set.delete(name),
      } as unknown as CSSStyleDeclaration,
      map: set,
    }
  }

  it('按下标应用对应那套值', () => {
    const element = fakeElement()
    applyTheme(element as unknown as HTMLElement, { light: { '--gb-ink': '#000' }, dark: { '--gb-ink': '#fff' } }, 'dark')
    expect(element.map.get('--gb-ink')).toBe('#fff')
  })

  it('**恢复默认时旧的内联变量必须被清掉**（只设不清就永远回不去）', () => {
    const element = fakeElement()
    applyTheme(element as unknown as HTMLElement, { light: { '--gb-ink': '#000' }, dark: {} }, 'light')
    expect(element.map.get('--gb-ink')).toBe('#000')
    applyTheme(element as unknown as HTMLElement, EMPTY_THEME, 'light')
    expect(element.map.has('--gb-ink')).toBe(false)
  })
})
