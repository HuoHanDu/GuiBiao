import { useEffect, useRef, useState } from 'react'
import { createAppSyncService } from '../../data/sync'
import type { SyncOutcome, SyncState } from '../../core/sync/sync-service'
import { useInstanceStore } from '../state'
import { knownComponentNames } from './registry'
import './ComponentEditor.css'

/**
 * 「☁ 同步」面板（M2′）。
 *
 * 三个动作，规矩不同：
 *   · **上传** —— 有条件写（If-Match），远端变了就不传（不会盖掉别的设备）；
 *   · **检查远端** —— 只在"远端变了、本地也没脏"时才下载；
 *   · **从远端恢复** —— 会用远端的包**替换**本地内容，所以**必须二次确认**。
 *
 * 这里不碰数据库也不碰网络：全部经 `data/sync.ts` → `core/sync/*` → `shell`。
 */

function describeOutcome(outcome: SyncOutcome): { ok: boolean; text: string } {
  switch (outcome.kind) {
    case 'uploaded':
      return { ok: true, text: `已上传 ${outcome.bytes} 字节（远端版本 ${outcome.remoteEtag ?? '未知'}）` }
    case 'downloaded':
      return {
        ok: true,
        text: `已从远端恢复：${Object.entries(outcome.counts)
          .map(([table, count]) => `${table}=${count}`)
          .join('，')}`,
      }
    case 'up-to-date':
      return { ok: true, text: '已是最新（远端 ETag 与本机记录一致）' }
    case 'no-remote-object':
      return { ok: false, text: '远端还没有数据包（先上传一次）' }
    case 'diverged':
      return { ok: false, text: outcome.message }
    case 'failed':
      return { ok: false, text: outcome.message }
  }
}

export function SyncPanel({ onClose, inline = false }: { onClose: () => void; inline?: boolean }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [state, setState] = useState<SyncState | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [confirmRestore, setConfirmRestore] = useState(false)
  const [restored, setRestored] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  // 打开时读一次进度（读不到多半是"还没有凭据文件"，把原因显示出来）
  useEffect(() => {
    let alive = true
    createAppSyncService()
      .then((service) => service.describeState())
      .then((value) => {
        if (alive) setState(value)
      })
      .catch((error: unknown) => {
        if (alive) {
          setMessage({
            ok: false,
            text: error instanceof Error ? error.message : String(error),
          })
        }
      })
    return () => {
      alive = false
    }
  }, [])

  async function run(kind: 'upload' | 'pull' | 'download') {
    if (busy !== null) return
    setBusy(kind)
    setMessage(null)
    try {
      const service = await createAppSyncService()
      const outcome =
        kind === 'upload'
          ? await service.upload()
          : kind === 'pull'
            ? await service.pullIfRemoteChanged()
            : await service.download()
      setMessage(describeOutcome(outcome))
      setState(await service.describeState())
      if (kind === 'download' && outcome.kind === 'downloaded') {
        setRestored(true)
        // 本地内容被整体替换了：组件定义要重读，卡片要重取数
        void useInstanceStore.getState().hydrate(knownComponentNames())
        useInstanceStore.getState().bumpRefresh()
        // 停靠布局由 dockview 在挂载时读库，替换数据库不会自己重来 —— 所以**自动重载一次**
        // （留 1.2 秒让人看清"恢复了多少行"，再刷；按钮还在，手点也行）
        window.setTimeout(() => window.location.reload(), 1200)
      }
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <dialog
      className="editor"
      aria-label="同步"
      ref={(node) => {
        dialogRef.current = node
        // inline 模式下由 React 的 open 属性渲染，不弹模态
        if (!inline && node !== null && !node.open) node.showModal()
      }}
    >
      <div className="editor__grid">
        <p className="editor__eyebrow">同步 · 整库快照 ＋ ETag 条件写</p>

        <p className="editor__label">本机进度</p>
        <p className="editor__value">
          {state === null
            ? '（还没读到）'
            : `设备 ${state.deviceId === '' ? '（首次同步时生成）' : state.deviceId.slice(0, 14) + '…'}` +
              ` · 远端版本 ${state.remoteVersion}` +
              ` · 远端 ETag ${state.remoteEtag === null ? '（无）' : state.remoteEtag.slice(0, 8) + '…'}` +
              ` · ${state.dirty ? '有未上传的改动' : '没有未上传的改动'}`}
        </p>

        <div className="editor__readout">
          <span className="editor__hint">
            上传带条件写（远端变了就不传，**绝不覆盖别人的改动**）；「检查远端」只在"远端变了、本地也干净"时才下载。
            「从远端恢复」会用远端内容**替换**本地库，所以要再点一次确认。
          </span>
        </div>

        {/* 实测发现的真实情况：全新安装第一次启动就会自动存一次出厂布局 → 本地"脏"，
            于是「检查远端」按协议拒绝下载。这不是 bug，但新机器上必须有人告诉走哪条路。 */}
        {state !== null && state.dirty && state.remoteEtag === null && (
          <p className="editor__hint">
            看起来这是**新机器**（本机从没同步过、又有本地改动）。这种情况下「检查远端」会拒绝下载——
            请点「从远端恢复…」把远端内容拉过来（会替换本地这份空库）。
          </p>
        )}

        {message !== null && (
          <p className={message.ok ? 'editor__ok' : 'editor__problem'}>{message.text}</p>
        )}

        {restored && (
          <p className="editor__hint">
            恢复完成，界面会自动重载（停靠布局要在挂载时读库才生效）。没动静就点「重载界面」。
          </p>
        )}

        <div className="editor__actions">
          <button
            className="editor__button editor__button--primary"
            type="button"
            disabled={busy !== null}
            onClick={() => void run('upload')}
          >
            {busy === 'upload' ? '上传中…' : '上传'}
          </button>
          <button
            className="editor__button"
            type="button"
            disabled={busy !== null}
            onClick={() => void run('pull')}
          >
            {busy === 'pull' ? '检查中…' : '检查远端'}
          </button>
          {confirmRestore ? (
            <button
              className="editor__button editor__button--danger"
              type="button"
              disabled={busy !== null}
              onClick={() => void run('download')}
            >
              {busy === 'download' ? '恢复中…' : '确认：用远端替换本地'}
            </button>
          ) : (
            <button
              className="editor__button"
              type="button"
              disabled={busy !== null}
              onClick={() => setConfirmRestore(true)}
            >
              从远端恢复…
            </button>
          )}
          {restored && (
            <button
              className="editor__button"
              type="button"
              onClick={() => window.location.reload()}
            >
              重载界面
            </button>
          )}
          <button className="editor__button" type="button" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </dialog>
  )
}
