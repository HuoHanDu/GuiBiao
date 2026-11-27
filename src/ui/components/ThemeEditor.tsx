import { useEffect, useRef, useState } from 'react'
import {
  EMPTY_THEME,
  THEME_TOKENS,
  applyAppearance,
  applyTheme,
  currentScheme,
  isThemeEmpty,
  readTokenValue,
} from '../../core/theme'
import type { Appearance, Theme, ThemeValues } from '../../core/theme'
import { loadTheme, saveAppearance, saveTheme } from '../../data/settings'
import './ComponentEditor.css'
import './ThemeEditor.css'

/**
 * **主题编辑器**（全局样式的入口）。
 *
 * 它改的是**设计令牌**（`src/styles/tokens.css` 里那套），不是某个卡片：
 *   · 令牌是唯一来源，编辑器只在运行时**覆盖**几个值（内联 CSS 变量压过样式表）；
 *   · 明暗两套分开存——只存一份的话，切到暗色就会拿亮色的值去刷暗色界面；
 *   · 覆盖存进 `setting` 表（要同步），所以换机器主题也回来。
 *
 * 三个交互决定：
 *  1. **边改边生效**（不用先保存才看得到）；
 *  2. **取消**＝退回打开时的样子（不是"保持刚才改的"）；
 *  3. 只开放**颜色 + 字号阶**：间距和圆角牵动整个排版骨架，调坏了很难看回来。
 */

const GROUPS = ['表面', '墨色', '语义', '字号'] as const

export function ThemeEditor({
  onClose,
  inline = false,
  appearance,
  onAppearanceChange,
}: {
  onClose: () => void
  inline?: boolean
  appearance: Appearance
  onAppearanceChange: (next: Appearance) => void
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  /** 打开时的外观，取消要退回去 */
  const initialAppearance = useRef<Appearance>(appearance)
  const [preview, setPreview] = useState<Appearance>(appearance)
  const [saved, setSaved] = useState<Theme>(EMPTY_THEME)
  const [draft, setDraft] = useState<Theme>(EMPTY_THEME)
  /** 正在编辑哪一套（默认跟随当前系统那一套） */
  const [scheme, setScheme] = useState<'light' | 'dark'>(currentScheme)
  const [loaded, setLoaded] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  // 打开时读一次库里的主题
  useEffect(() => {
    void loadTheme()
      .then((theme) => {
        setSaved(theme)
        setDraft(theme)
        setLoaded(true)
      })
      .catch((error: unknown) => {
        setProblem(`读不到已保存的主题：${error instanceof Error ? error.message : String(error)}`)
        setLoaded(true)
      })
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  // 边改边生效（只在当前这套上；切换 scheme 时也重画一次）
  useEffect(() => {
    if (!loaded) return
    applyTheme(document.documentElement, draft, currentScheme())
  }, [draft, loaded, scheme])

  /** 某个令牌此刻该显示什么值：优先草稿里的覆盖，否则读样式表算出来的实际值。 */
  function valueOf(name: string): string {
    const overrides = scheme === 'light' ? draft.light : draft.dark
    if (overrides[name] !== undefined) return overrides[name]
    // 没有覆盖时读实际值（注意：读到的永远是**当前生效的那套**，
    // 所以切到"另一套"时它是近似值，够了——用户改哪个就存哪个）
    return readTokenValue(name)
  }

  function setValue(name: string, value: string): void {
    setDraft((previous) => {
      const next: Theme = { light: { ...previous.light }, dark: { ...previous.dark } }
      const target: ThemeValues = scheme === 'light' ? next.light : next.dark
      if (value.trim() === '') delete target[name]
      else target[name] = value
      return next
    })
  }

  function resetScheme(): void {
    setDraft((previous) => ({ ...previous, [scheme]: {} } as Theme))
  }

  async function save(): Promise<void> {
    setProblem(null)
    try {
      await Promise.all([saveTheme(draft), saveAppearance(preview)])
      setSaved(draft)
      onAppearanceChange(preview)
      const next = applyAppearance(document.documentElement, preview)
      applyTheme(document.documentElement, draft, next)
      onClose()
    } catch (error) {
      setProblem(`保存失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function cancel(): void {
    // 取消＝外观和主题都退回打开时的样子
    onAppearanceChange(initialAppearance.current)
    const next = applyAppearance(document.documentElement, initialAppearance.current)
    applyTheme(document.documentElement, saved, next)
    onClose()
  }

  /** 切外观：立刻生效（边看边调），保存时才落库。 */
  function chooseAppearance(next: Appearance): void {
    setPreview(next)
    onAppearanceChange(next)
    const effective = applyAppearance(document.documentElement, next)
    applyTheme(document.documentElement, draft, effective)
    // App 收到 appearance 变化后会用**库里的旧主题**再套一次（它的 effect 跑在我们的更新之后），
    // 所以等它跑完再把草稿盖回去——否则切外观会把"还没保存的改动"暂时抹掉。
    window.setTimeout(() => {
      applyTheme(document.documentElement, draft, applyAppearance(document.documentElement, next))
    }, 0)
  }

  const overrides = scheme === 'light' ? draft.light : draft.dark

  return (
    <dialog
      className="editor theme"
      aria-label="主题"
      ref={(node) => {
        dialogRef.current = node
        // inline 模式下由 React 的 open 属性渲染，不弹模态
        if (!inline && node !== null && !node.open) node.showModal()
      }}
    >
      <div className="editor__grid">
        <p className="editor__eyebrow">
          主题 · 改的是设计令牌（{isThemeEmpty(draft) ? '现在是出厂值' : '已有自定义'}）
        </p>

        <p className="editor__label">外观</p>
        <div className="theme__switch">
          <button
            className="editor__button"
            type="button"
            data-active={preview === 'system' ? '' : undefined}
            onClick={() => chooseAppearance('system')}
          >
            跟随系统
          </button>
          <button
            className="editor__button"
            type="button"
            data-active={preview === 'light' ? '' : undefined}
            onClick={() => chooseAppearance('light')}
          >
            亮色
          </button>
          <button
            className="editor__button"
            type="button"
            data-active={preview === 'dark' ? '' : undefined}
            onClick={() => chooseAppearance('dark')}
          >
            暗色
          </button>
          <span className="editor__hint">改了立刻生效；点"保存"才记住</span>
        </div>

        <p className="editor__label">编辑哪一套</p>
        <div className="theme__switch">
          <button
            className="editor__button"
            type="button"
            data-active={scheme === 'light' ? '' : undefined}
            onClick={() => setScheme('light')}
          >
            亮色
          </button>
          <button
            className="editor__button"
            type="button"
            data-active={scheme === 'dark' ? '' : undefined}
            onClick={() => setScheme('dark')}
          >
            暗色
          </button>
          <span className="editor__hint">
            现在生效：{currentScheme() === 'light' ? '亮色' : '暗色'}
          </span>
        </div>

        {GROUPS.map((group) => {
          const tokens = THEME_TOKENS.filter((token) => token.group === group)
          if (tokens.length === 0) return null
          return (
            <section key={group} className="theme__group">
              <p className="chooser__section">{group}</p>
              {tokens.map((token) => (
                <div key={token.name} className="theme__row">
                  <label className="theme__label" htmlFor={`theme-${token.name}`}>
                    {token.label}
                    {overrides[token.name] !== undefined && (
                      <span className="theme__badge">已改</span>
                    )}
                  </label>
                  <div className="theme__control">
                    {token.kind === 'color' ? (
                      <input
                        id={`theme-${token.name}`}
                        className="theme__color"
                        type="color"
                        value={toHex(valueOf(token.name))}
                        onChange={(event) => setValue(token.name, event.target.value)}
                      />
                    ) : null}
                    <input
                      id={`theme-${token.name}-value`}
                      className="editor__input theme__value"
                      value={valueOf(token.name)}
                      onChange={(event) => setValue(token.name, event.target.value)}
                    />
                  </div>
                </div>
              ))}
            </section>
          )
        })}

        {problem !== null && <p className="editor__problem">{problem}</p>}

        <div className="editor__readout">
          <span className="editor__hint">
            边改边生效。存进 `setting` 表，会跟着同步走（换机器也回来）。
            间距与圆角没开放：它们牵动整个排版骨架，调坏了很难调回来。
          </span>
        </div>
      </div>

      <div className="editor__actions">
        <button className="editor__button" type="button" onClick={cancel}>
          取消（退回打开时）
        </button>
        <button className="editor__button" type="button" onClick={resetScheme}>
          这套恢复默认
        </button>
        <button className="editor__button editor__button--primary" type="button" onClick={() => void save()}>
          保存
        </button>
      </div>
    </dialog>
  )
}

/** `<input type="color">` 只吃 `#rrggbb`：把 rgb()/变量算出来的值尽量转过去。 */
function toHex(value: string): string {
  const text = value.trim()
  if (/^#[0-9a-f]{6}$/i.test(text)) return text
  if (/^#[0-9a-f]{3}$/i.test(text)) {
    const [, r, g, b] = text
    return `#${r}${r}${g}${g}${b}${b}`
  }
  const match = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(text)
  if (match !== null) {
    const toPart = (part: string) => Number(part).toString(16).padStart(2, '0')
    return `#${toPart(match[1])}${toPart(match[2])}${toPart(match[3])}`
  }
  return '#000000'
}
