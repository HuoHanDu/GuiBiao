import { useEffect, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { readSettings, setToggleShortcut } from '../../shell/tauri'
import './ShortcutSettings.css'

const SETTING_KEY = 'shortcut.toggle'
const DEFAULT_SPEC = 'Alt+Q'

/** 把键盘事件转换为 Rust `parse_shortcut` 接受的标准组合键文本（如 `Alt+Q` / `Ctrl+Shift+F5`）。 */
function formatKeyEvent(event: ReactKeyboardEvent<HTMLElement>): string | null {
  const modifiers: string[] = []
  if (event.ctrlKey) modifiers.push('Ctrl')
  if (event.altKey) modifiers.push('Alt')
  if (event.shiftKey) modifiers.push('Shift')
  if (event.metaKey) modifiers.push('Win')

  const code = event.code
  let mainKey: string | null = null
  if (/^Key[A-Z]$/.test(code)) {
    mainKey = code.slice(3)
  } else if (/^Digit[0-9]$/.test(code)) {
    mainKey = code.slice(5)
  } else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) {
    mainKey = code
  }

  if (modifiers.length === 0 || mainKey === null) return null
  return [...modifiers, mainKey].join('+')
}

/**
 * 全局快捷键配置：支持按键直接录制与手动输入，提交后由 Rust 内核向系统注册并持久化。
 */
export function ShortcutSettings() {
  const [spec, setSpec] = useState(DEFAULT_SPEC)
  const [draft, setDraft] = useState(DEFAULT_SPEC)
  const [recording, setRecording] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void readSettings()
      .then((settings) => {
        const stored = settings[SETTING_KEY]
        if (stored !== undefined && stored.trim() !== '') {
          setSpec(stored)
          setDraft(stored)
        }
      })
      .catch(() => {
        // 读取失败保持默认显示
      })
  }, [])

  async function save(targetSpec: string = draft): Promise<void> {
    const normalized = targetSpec.trim()
    if (normalized === '') return
    setBusy(true)
    setRecording(false)
    try {
      await setToggleShortcut(normalized)
      setSpec(normalized)
      setDraft(normalized)
      setMessage({ ok: true, text: `已生效：${normalized}` })
    } catch (reason) {
      setMessage({ ok: false, text: reason instanceof Error ? reason.message : String(reason) })
    } finally {
      setBusy(false)
    }
  }

  function handleRecordKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    if (!recording) return
    event.preventDefault()
    event.stopPropagation()

    if (event.key === 'Escape') {
      setRecording(false)
      setMessage(null)
      return
    }

    const captured = formatKeyEvent(event)
    if (captured === null) {
      setMessage({
        ok: false,
        text: '请同时按下至少一个修饰键（Ctrl / Alt / Shift / Win）与主键（A–Z / 0–9 / F1–F24）。',
      })
      return
    }

    setDraft(captured)
    setRecording(false)
    setMessage({ ok: true, text: `已录入组合键：${captured}，点击「应用配置」使其生效。` })
  }

  const activeParts = spec
    .split('+')
    .map((part) => part.trim())
    .filter((part) => part !== '')

  return (
    <div className="shortcut">
      <section className="settings__card">
        <div className="shortcut__head">
          <div>
            <p className="settings__cardTitle">主窗口显示 / 隐藏</p>
            <p className="settings__cardDesc">
              触发后可将主窗口隐藏至系统托盘，再次按下即可恢复显示；当前台存在其他全屏应用时将自动忽略。
            </p>
          </div>
          <div className="shortcut__keycaps" aria-label={`当前生效快捷键 ${spec}`}>
            {activeParts.map((part, index) => (
              <span key={`${part}-${index}`} className="shortcut__keycapGroup">
                {index > 0 && <span className="shortcut__plus">+</span>}
                <kbd className="shortcut__keycap">{part}</kbd>
              </span>
            ))}
          </div>
        </div>

        <div
          className="shortcut__recorder"
          data-recording={recording ? '' : undefined}
          tabIndex={0}
          role="group"
          aria-label="快捷键录制区"
          onKeyDown={handleRecordKeyDown}
        >
          <input
            id="shortcut-input"
            className="editor__input shortcut__input"
            value={draft}
            aria-label="快捷键组合"
            onChange={(event) => {
              setDraft(event.target.value)
              setMessage(null)
            }}
            placeholder={DEFAULT_SPEC}
            spellCheck={false}
          />
          <button
            className="editor__button"
            type="button"
            disabled={busy}
            onClick={() => {
              setRecording((prev) => !prev)
              setMessage(
                !recording
                  ? { ok: true, text: '录制中：请直接按下目标组合键（按 Esc 取消）。' }
                  : null,
              )
            }}
          >
            {recording ? '取消录制' : '录制快捷键'}
          </button>
          <button
            className="editor__button editor__button--primary"
            type="button"
            disabled={busy || draft.trim() === '' || draft.trim() === spec}
            onClick={() => void save(draft)}
          >
            {busy ? '应用中…' : '应用配置'}
          </button>
          <button
            className="editor__button"
            type="button"
            disabled={busy || spec === DEFAULT_SPEC}
            onClick={() => void save(DEFAULT_SPEC)}
          >
            恢复默认（{DEFAULT_SPEC}）
          </button>
        </div>

        {message !== null && (
          <p className="shortcut__message" data-ok={message.ok ? '' : undefined}>
            {message.ok ? '✓ ' : '✗ '}
            {message.text}
          </p>
        )}

        <p className="settings__cardDesc">
          支持修饰键（Alt / Ctrl / Shift / Win）搭配主键（A–Z、0–9、F1–F24）。若提示注册失败，说明该组合键已被系统或其他应用占用，原快捷键将保持有效。
        </p>
      </section>
    </div>
  )
}
