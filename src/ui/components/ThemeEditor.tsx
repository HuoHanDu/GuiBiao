import { useEffect, useRef, useState } from 'react'
import { EMPTY_THEME, THEME_TOKENS, isThemeEmpty } from '../../core/theme'
import { applyAppearance, applyTheme, currentScheme, readTokenValue } from '../theme-dom'
import type { Appearance, Theme, ThemeValues } from '../../core/theme'
import { loadTheme, saveAppearance, saveTheme } from '../../data/settings'
import './ComponentEditor.css'
import './ThemeEditor.css'

/**
 * 主题编辑器：管理全局色彩模式与设计令牌覆盖（浅色与深色方案独立持久化）。
 */

const GROUPS = ['表面', '墨色', '语义', '字号'] as const
const GROUP_TITLES: Record<(typeof GROUPS)[number], string> = {
  表面: '界面表面与边框',
  墨色: '文本层级',
  语义: '语义色',
  字号: '字号阶梯',
}

export function ThemeEditor({
  onClose,
  onSaved,
  inline = false,
  appearance,
  onAppearanceChange,
}: {
  onClose: () => void
  onSaved?: (theme: Theme) => void
  inline?: boolean
  appearance: Appearance
  onAppearanceChange: (next: Appearance) => void
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const initialAppearance = useRef<Appearance>(appearance)
  const [preview, setPreview] = useState<Appearance>(appearance)
  const [saved, setSaved] = useState<Theme>(EMPTY_THEME)
  const [draft, setDraft] = useState<Theme>(EMPTY_THEME)
  const [scheme, setScheme] = useState<'light' | 'dark'>(currentScheme)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    void loadTheme()
      .then((theme) => {
        setSaved(theme)
        setDraft(theme)
        setLoaded(true)
      })
      .catch((error: unknown) => {
        setFeedback({
          ok: false,
          text: `无法读取已保存的主题配置：${error instanceof Error ? error.message : String(error)}`,
        })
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

  useEffect(() => {
    if (!loaded) return
    applyTheme(document.documentElement, draft, currentScheme())
  }, [draft, loaded, scheme])

  function valueOf(name: string): string {
    const overrides = scheme === 'light' ? draft.light : draft.dark
    if (overrides[name] !== undefined) return overrides[name]
    return readTokenValue(name)
  }

  function setValue(name: string, value: string): void {
    setFeedback(null)
    setDraft((previous) => {
      const next: Theme = { light: { ...previous.light }, dark: { ...previous.dark } }
      const target: ThemeValues = scheme === 'light' ? next.light : next.dark
      if (value.trim() === '') delete target[name]
      else target[name] = value
      return next
    })
  }

  function resetScheme(): void {
    setFeedback(null)
    setDraft((previous) => ({ ...previous, [scheme]: {} }) as Theme)
  }

  async function save(): Promise<void> {
    if (saving) return
    setSaving(true)
    setFeedback(null)
    try {
      await Promise.all([saveTheme(draft), saveAppearance(preview)])
      setSaved(draft)
      initialAppearance.current = preview
      onAppearanceChange(preview)
      onSaved?.(draft)
      const next = applyAppearance(document.documentElement, preview)
      applyTheme(document.documentElement, draft, next)
      if (inline) {
        setFeedback({ ok: true, text: '外观与主题配置已保存并生效。' })
      } else {
        onClose()
      }
    } catch (error) {
      setFeedback({
        ok: false,
        text: `保存失败：${error instanceof Error ? error.message : String(error)}`,
      })
    } finally {
      setSaving(false)
    }
  }

  function discard(): void {
    setDraft(saved)
    setPreview(initialAppearance.current)
    onAppearanceChange(initialAppearance.current)
    const next = applyAppearance(document.documentElement, initialAppearance.current)
    applyTheme(document.documentElement, saved, next)
    if (inline) {
      setFeedback({ ok: true, text: '已恢复至上次保存的配置。' })
    } else {
      onClose()
    }
  }

  function chooseAppearance(next: Appearance): void {
    setFeedback(null)
    setPreview(next)
    onAppearanceChange(next)
    const effective = applyAppearance(document.documentElement, next)
    applyTheme(document.documentElement, draft, effective)
    window.setTimeout(() => {
      applyTheme(document.documentElement, draft, applyAppearance(document.documentElement, next))
    }, 0)
  }

  const overrides = scheme === 'light' ? draft.light : draft.dark

  const body = (
    <>
      <div className="editor__grid">
        {!inline && (
          <p className="editor__eyebrow">
            外观与主题 · {isThemeEmpty(draft) ? '默认配置' : '已启用自定义令牌'}
          </p>
        )}

        <p className="editor__label">色彩模式</p>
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
            浅色
          </button>
          <button
            className="editor__button"
            type="button"
            data-active={preview === 'dark' ? '' : undefined}
            onClick={() => chooseAppearance('dark')}
          >
            深色
          </button>
          <span className="editor__hint">更改将实时预览，点击「保存配置」后持久化</span>
        </div>

        <p className="editor__label">编辑方案</p>
        <div className="theme__switch">
          <button
            className="editor__button"
            type="button"
            data-active={scheme === 'light' ? '' : undefined}
            onClick={() => setScheme('light')}
          >
            浅色方案
          </button>
          <button
            className="editor__button"
            type="button"
            data-active={scheme === 'dark' ? '' : undefined}
            onClick={() => setScheme('dark')}
          >
            深色方案
          </button>
          <span className="editor__hint">
            当前生效：{currentScheme() === 'light' ? '浅色方案' : '深色方案'}（
            {isThemeEmpty(draft) ? '默认令牌' : '含自定义覆盖'}）
          </span>
        </div>

        {GROUPS.map((group) => {
          const tokens = THEME_TOKENS.filter((token) => token.group === group)
          if (tokens.length === 0) return null
          return (
            <section key={group} className="theme__group">
              <p className="chooser__section">{GROUP_TITLES[group]}</p>
              {tokens.map((token) => (
                <div key={token.name} className="theme__row">
                  <label className="theme__label" htmlFor={`theme-${token.name}`}>
                    {token.label}
                    {overrides[token.name] !== undefined && (
                      <span className="theme__badge">已覆盖</span>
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

        {feedback !== null && (
          <p className={feedback.ok ? 'editor__ok' : 'editor__problem'}>{feedback.text}</p>
        )}

        <div className="editor__readout">
          <span className="editor__hint">
            自定义令牌将保存至本地设置并随快照同步；间距与圆角令牌受框架保护，以维持整体布局一致性。
          </span>
        </div>
      </div>

      <div className="editor__actions">
        <button className="editor__button" type="button" onClick={discard}>
          {inline ? '放弃更改' : '取消'}
        </button>
        <button className="editor__button" type="button" onClick={resetScheme}>
          重置当前方案
        </button>
        <button
          className="editor__button editor__button--primary"
          type="button"
          disabled={saving}
          onClick={() => void save()}
        >
          {saving ? '保存中…' : '保存配置'}
        </button>
      </div>
    </>
  )

  if (inline) {
    return <div className="settings__pane theme">{body}</div>
  }

  return (
    <dialog
      className="editor theme"
      aria-label="外观与主题"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      {body}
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
