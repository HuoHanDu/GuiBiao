import { useEffect, useRef, useState } from 'react'
import { createAppSyncService } from '../../data/sync'
import type { SyncOutcome, SyncState } from '../../core/sync/sync-service'
import { useInstanceStore } from '../state'
import { knownComponentNames } from './registry'
import './ComponentEditor.css'

/**
 * 云端同步面板：基于整库快照与 ETag 条件写入（If-Match）管理多设备数据同步。
 */

function describeOutcome(outcome: SyncOutcome): { ok: boolean; text: string } {
  switch (outcome.kind) {
    case 'uploaded':
      return {
        ok: true,
        text: `上传成功，共 ${outcome.bytes} 字节（远端 ETag：${outcome.remoteEtag ?? '未知'}）。`,
      }
    case 'downloaded':
      return {
        ok: true,
        text: `已从远端恢复数据：${Object.entries(outcome.counts)
          .map(([table, count]) => `${table} ${count} 条`)
          .join('，')}。`,
      }
    case 'up-to-date':
      return { ok: true, text: '当前数据已是最新（远端 ETag 与本机记录一致）。' }
    case 'no-remote-object':
      return { ok: false, text: '远端存储中尚未存在快照，请先执行一次上传。' }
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
      if (outcome.kind === 'downloaded') {
        setRestored(true)
        setConfirmRestore(false)
        void useInstanceStore.getState().hydrate(knownComponentNames())
        useInstanceStore.getState().bumpRefresh()
        window.setTimeout(() => window.location.reload(), 1200)
      }
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(null)
    }
  }

  const body = (
    <div className="editor__grid">
      {!inline && <p className="editor__eyebrow">云端同步 · 整库快照与条件写入（If-Match）</p>}

      <p className="editor__label">本机同步状态</p>
      <p className="editor__value">
        {state === null
          ? '尚未读取到同步状态'
          : `设备标识 ${state.deviceId === '' ? '（首次同步时生成）' : `${state.deviceId.slice(0, 14)}…`}` +
            ` · 远端版本 ${state.remoteVersion}` +
            ` · ETag ${state.remoteEtag === null ? '（无）' : `${state.remoteEtag.slice(0, 8)}…`}` +
            ` · ${state.dirty ? '存在未上传变更' : '与上次同步一致'}`}
      </p>

      <div className="editor__readout">
        <span className="editor__hint">
          上传采用条件写入机制（If-Match），远端存在更新时将中止覆盖以保护其他设备的改动。「检查远端更新」仅在本地无待上传变更时自动拉取；「从远端恢复」将使用远端快照完整替换本地数据，需二次确认。
        </span>
      </div>

      {state !== null && state.dirty && state.remoteEtag === null && (
        <p className="editor__hint">
          当前设备尚未建立同步基线且存在本地初始化变更。如需同步已有云端数据，请点击「从远端恢复」拉取快照覆盖本地初始库。
        </p>
      )}

      {message !== null && (
        <p className={message.ok ? 'editor__ok' : 'editor__problem'}>{message.text}</p>
      )}

      {restored && (
        <p className="editor__hint">
          数据恢复已完成，界面将在稍后自动重载以应用工作区布局；也可点击下方「立即重载界面」。
        </p>
      )}

      <div className="editor__actions">
        <button
          className="editor__button editor__button--primary"
          type="button"
          disabled={busy !== null}
          onClick={() => void run('upload')}
        >
          {busy === 'upload' ? '上传中…' : '上传快照'}
        </button>
        <button
          className="editor__button"
          type="button"
          disabled={busy !== null}
          onClick={() => void run('pull')}
        >
          {busy === 'pull' ? '检查中…' : '检查远端更新'}
        </button>
        {confirmRestore ? (
          <>
            <button
              className="editor__button editor__button--danger"
              type="button"
              disabled={busy !== null}
              onClick={() => void run('download')}
            >
              {busy === 'download' ? '恢复中…' : '确认覆盖本地数据'}
            </button>
            <button
              className="editor__button"
              type="button"
              disabled={busy !== null}
              onClick={() => setConfirmRestore(false)}
            >
              取消恢复
            </button>
          </>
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
            立即重载界面
          </button>
        )}
        {!inline && (
          <button className="editor__button" type="button" onClick={onClose}>
            关闭
          </button>
        )}
      </div>
    </div>
  )

  if (inline) {
    return <div className="settings__pane">{body}</div>
  }

  return (
    <dialog
      className="editor"
      aria-label="云端同步"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      {body}
    </dialog>
  )
}
