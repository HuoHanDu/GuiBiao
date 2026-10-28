import { useEffect, useState } from 'react'
import { readSettings, setToggleShortcut } from '../../shell/tauri'
import './ShortcutSettings.css'

const SETTING_KEY = 'shortcut.toggle'
const DEFAULT_SPEC = 'Alt+Q'

/**
 * 设置里的「快捷键」（D-177）。
 *
 * 目前只有一项：**隐藏/显示窗口**。它必须由内核注册（窗口隐藏后前端收不到键盘事件），
 * 所以这里只做"采集用户输入 → 交给内核校验并注册 → 成功后落库"。
 *
 * 校验放在内核：能被 RegisterHotKey 接受的组合才是有效的，
 * 前端自己猜"这个组合行不行"一定会与系统行为不一致。
 */
export function ShortcutSettings() {
  const [spec, setSpec] = useState(DEFAULT_SPEC)
  const [draft, setDraft] = useState(DEFAULT_SPEC)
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
        // 读不到就用默认值（不该打扰用户）
      })
  }, [])

  async function save(): Promise<void> {
    setBusy(true)
    try {
      await setToggleShortcut(draft.trim())
      setSpec(draft.trim())
      setMessage({ ok: true, text: `已生效：${draft.trim()}` })
    } catch (reason) {
      setMessage({ ok: false, text: reason instanceof Error ? reason.message : String(reason) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="shortcut">
      <p className="shortcut__hint">
        按下它就把窗口收进托盘，再按一次叫回来。写法：修饰键 + 主键，
        例如 <code>Alt+Q</code>、<code>Ctrl+Shift+K</code>、<code>Alt+F5</code>。
      </p>

      <div className="shortcut__row">
        <label className="shortcut__label" htmlFor="shortcut-input">
          隐藏/显示窗口
        </label>
        <input
          id="shortcut-input"
          className="shortcut__input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={DEFAULT_SPEC}
          spellCheck={false}
        />
        <button
          className="editor__button editor__button--primary"
          type="button"
          disabled={busy || draft.trim() === '' || draft.trim() === spec}
          onClick={() => void save()}
        >
          {busy ? '应用中…' : '应用'}
        </button>
        <button
          className="editor__button"
          type="button"
          onClick={() => {
            setDraft(DEFAULT_SPEC)
            setMessage(null)
          }}
        >
          恢复默认
        </button>
      </div>

      {message !== null && (
        <p className="shortcut__message" data-ok={message.ok ? '' : undefined}>
          {message.ok ? '✓ ' : '✗ '}
          {message.text}
        </p>
      )}

      <p className="shortcut__hint">
        只有带修饰键（Alt / Ctrl / Shift / Win）的组合才允许 —— 单键会把正常打字吃掉。
        如果提示"注册失败"，说明该组合已被别的程序占用（常见于截图/输入法工具）。
      </p>
    </div>
  )
}
