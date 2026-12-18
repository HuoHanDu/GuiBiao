import { useEffect, useMemo, useRef, useState } from 'react'
import {
  deleteCollector,
  deleteCredential,
  listCollectors,
  listCredentialSites,
  notifyTest,
  recentCollectorRuns,
  runCollectorNow,
  saveCredential,
  saveCollector,
  collectorPreview,
} from '../../shell/tauri'
import type { CollectorPlan } from '../../shell/tauri'
import './ComponentEditor.css'
import './CollectorManager.css'

/**
 * 数据采集管理：配置由内核定时执行的外部接口采集任务、站点凭据及响应样本预览。
 */

function formatTime(us: number | null | undefined): string {
  if (us === null || us === undefined) return '—'
  const date = new Date(us / 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function formatPayload(raw: string): string {
  let text = raw
  try {
    text = JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    // 非 JSON 响应按纯文本展示
  }
  return text.length > 600 ? `${text.slice(0, 600)}\n…（内容已截断）` : text
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function CollectorManager({ onClose, inline = false }: { onClose: () => void; inline?: boolean }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [plans, setPlans] = useState<CollectorPlan[]>([])
  const [runs, setRuns] = useState<
    { collectorId: string; startedAtUs: number; ok: boolean; rowsWritten: number; message: string | null }[]
  >([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [draft, setDraft] = useState({ name: '', url: '', interval: '300', source: '' })
  const [sites, setSites] = useState<{ host: string; headerNames: string[] }[]>([])
  const [credDraft, setCredDraft] = useState({ host: '', header: 'authorization', value: '' })
  const [editing, setEditing] = useState<CollectorPlan | null>(null)
  const [preview, setPreview] = useState<
    { source: string; samples: { payloadJson: string; fetchedAtUs: number }[] } | null
  >(null)

  async function refresh(): Promise<void> {
    try {
      setPlans(await listCollectors())
      setRuns(await recentCollectorRuns(30))
      setSites(await listCredentialSites())
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  const runsByCollector = useMemo(() => {
    const map = new Map<string, typeof runs>()
    for (const run of runs) {
      const list = map.get(run.collectorId) ?? []
      list.push(run)
      map.set(run.collectorId, list)
    }
    return map
  }, [runs])

  async function submitPlan(): Promise<void> {
    setNotice(null)
    const host = hostOf(draft.url)
    if (draft.name.trim() === '') return setError('请填写任务名称。')
    if (host === null) return setError('请填写完整的接口地址（需包含 http:// 或 https://）。')
    const interval = Number(draft.interval)
    if (!Number.isFinite(interval) || interval < 10) return setError('采集间隔不能小于 10 秒。')
    const source = draft.source.trim() === '' ? host.replaceAll('.', '-') : draft.source.trim()

    setBusy('add')
    try {
      const isEdit = editing !== null
      await saveCollector({
        id: editing?.id ?? `collector-${Date.now().toString(36)}`,
        name: draft.name.trim(),
        url: draft.url.trim(),
        allowHost: host,
        source,
        intervalSeconds: Math.round(interval),
        enabled: editing?.enabled ?? true,
        nextRunAtUs: editing?.nextRunAtUs ?? 0,
      })
      setEditing(null)
      setDraft({ name: '', url: '', interval: '300', source: '' })
      setNotice(isEdit ? '采集任务已更新。' : '已新增采集任务。')
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  async function saveCred(): Promise<void> {
    setNotice(null)
    if (credDraft.host.trim() === '' || credDraft.value.trim() === '') {
      setError('请完整填写目标主机名与请求头内容。')
      return
    }
    setBusy('cred')
    try {
      await saveCredential(credDraft.host.trim().toLowerCase(), {
        [credDraft.header.trim().toLowerCase()]: credDraft.value.trim(),
      })
      setCredDraft({ host: '', header: 'authorization', value: '' })
      setNotice('站点凭据已保存至本机。')
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  async function removeCred(host: string): Promise<void> {
    setNotice(null)
    setBusy(`cred-${host}`)
    try {
      await deleteCredential(host)
      setNotice(`已删除 ${host} 的凭据配置。`)
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  async function sendTestNotification(): Promise<void> {
    setBusy('notify')
    setNotice(null)
    try {
      await notifyTest('圭表 · 通知通道测试', '系统通知通道正常，采集任务异常时将通过此通道提醒。')
      setError(null)
      setNotice('已发送测试通知。')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  function startEdit(plan: CollectorPlan): void {
    setEditing(plan)
    setDraft({
      name: plan.name,
      url: plan.url,
      interval: String(plan.intervalSeconds),
      source: plan.source,
    })
    setError(null)
    setNotice(null)
  }

  function cancelEdit(): void {
    setEditing(null)
    setDraft({ name: '', url: '', interval: '300', source: '' })
  }

  async function showPreview(plan: CollectorPlan): Promise<void> {
    setBusy(plan.id)
    try {
      const samples = await collectorPreview(plan.source)
      setPreview({ source: plan.source, samples })
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  async function act(id: string, action: 'run' | 'toggle' | 'delete'): Promise<void> {
    setBusy(id)
    setNotice(null)
    try {
      if (action === 'run') {
        const rows = await runCollectorNow(id)
        setNotice(`执行成功，已写入 ${rows} 条记录。`)
      } else if (action === 'delete') {
        await deleteCollector(id)
        setNotice('已删除采集任务。')
      } else {
        const plan = plans.find((item) => item.id === id)
        if (plan !== undefined) {
          await saveCollector({ ...plan, enabled: !plan.enabled, nextRunAtUs: 0 })
          setNotice(plan.enabled ? '已停用该采集任务。' : '已启用该采集任务。')
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
      await refresh()
    }
  }

  const failingCount = plans.filter((plan) => (plan.failCount ?? 0) > 0).length

  const body = (
    <>
      <div className="editor__grid">
        <div className="collector__head">
          {!inline ? (
            <p className="editor__eyebrow">数据采集 · 由内核按计划定时执行</p>
          ) : (
            <span className="editor__hint">内核按计划在后台独立执行，关闭主窗口不影响采集运行。</span>
          )}
          <div className="collector__actions">
            <button
              className="editor__button"
              type="button"
              disabled={busy === 'notify'}
              onClick={() => void sendTestNotification()}
            >
              {busy === 'notify' ? '发送中…' : '测试通知通道'}
            </button>
            <button className="editor__button" type="button" onClick={() => void refresh()}>
              刷新状态
            </button>
          </div>
        </div>

        {failingCount > 0 && (
          <p className="editor__problem">
            当前有 {failingCount} 项采集任务处于连续失败状态，系统已自动启用退避重试策略，详情见下方列表。
          </p>
        )}
        {error !== null && <p className="editor__problem">{error}</p>}
        {notice !== null && <p className="editor__ok">{notice}</p>}

        {preview !== null && (
          <section className="collector__preview">
            <div className="collector__previewHead">
              <p className="chooser__section">
                响应样本 · <code>{preview.source}</code>
              </p>
              <button className="editor__button" type="button" onClick={() => setPreview(null)}>
                收起样本
              </button>
            </div>
            {preview.samples.length === 0 ? (
              <p className="editor__hint">该数据源暂无历史样本，请先点击「立即执行」完成首次抓取。</p>
            ) : (
              preview.samples.map((sample, index) => (
                <pre className="collector__payload" key={`${sample.fetchedAtUs}-${index}`}>
                  {formatPayload(sample.payloadJson)}
                </pre>
              ))
            )}
          </section>
        )}

        <section className="collector__list">
          <p className="chooser__section">
            已配置任务（{plans.length} 项）{plans.length === 0 ? ' · 暂无任务' : ''}
          </p>
          {plans.map((plan) => {
            const history = runsByCollector.get(plan.id) ?? []
            const last = history[0]
            return (
              <div key={plan.id} className="collector__row" data-off={plan.enabled ? undefined : ''}>
                <div className="collector__main">
                  <span className="collector__name">{plan.name}</span>
                  <span className="editor__hint">
                    {plan.url} · 间隔 {plan.intervalSeconds} 秒 · 数据源 <code>{plan.source}</code>
                  </span>
                  <span className="editor__hint">
                    上次执行：{formatTime(plan.lastRunAtUs)}　下次计划：{formatTime(plan.nextRunAtUs)}
                    {plan.lastStatus === null || plan.lastStatus === undefined ? (
                      ''
                    ) : (
                      <>　状态：{plan.lastStatus}</>
                    )}
                  </span>
                  {(plan.failCount ?? 0) > 0 && (
                    <span className="collector__runBad">
                      连续失败 {plan.failCount} 次，内核将按退避策略重试
                    </span>
                  )}
                  {last !== undefined && (
                    <span className={last.ok ? 'collector__runOk' : 'collector__runBad'}>
                      {last.ok ? '✓' : '✗'} {formatTime(last.startedAtUs)} · 写入 {last.rowsWritten} 条
                      {last.message !== null ? ` · ${last.message}` : ''}
                    </span>
                  )}
                </div>
                <div className="collector__actions">
                  <button
                    className="editor__button"
                    type="button"
                    disabled={busy === plan.id}
                    onClick={() => void act(plan.id, 'run')}
                  >
                    立即执行
                  </button>
                  <button
                    className="editor__button"
                    type="button"
                    disabled={busy === plan.id}
                    onClick={() => void act(plan.id, 'toggle')}
                  >
                    {plan.enabled ? '停用' : '启用'}
                  </button>
                  <button
                    className="editor__button"
                    type="button"
                    onClick={() => startEdit(plan)}
                  >
                    编辑
                  </button>
                  <button
                    className="editor__button"
                    type="button"
                    disabled={busy === plan.id}
                    onClick={() => void showPreview(plan)}
                  >
                    {busy === plan.id ? '读取中…' : '查看响应'}
                  </button>
                  <button
                    className="editor__button"
                    type="button"
                    disabled={busy === plan.id}
                    onClick={() => void act(plan.id, 'delete')}
                  >
                    删除
                  </button>
                </div>
              </div>
            )
          })}
        </section>

        <section className="collector__add">
          <div className="collector__previewHead">
            <p className="chooser__section">
              {editing === null ? '新增采集任务' : `编辑任务：${editing.name}`}
            </p>
            {editing !== null && (
              <button className="editor__button" type="button" onClick={cancelEdit}>
                取消编辑
              </button>
            )}
          </div>
          <div className="collector__form">
            <label className="collector__field">
              <span className="editor__label">任务名称</span>
              <input
                className="editor__input"
                id="collector-name"
                value={draft.name}
                placeholder="例如：订阅额度监控"
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <label className="collector__field collector__field--wide">
              <span className="editor__label">接口地址（HTTP/HTTPS）</span>
              <input
                className="editor__input"
                id="collector-url"
                value={draft.url}
                placeholder="https://api.example.com/status"
                onChange={(event) => setDraft({ ...draft, url: event.target.value })}
              />
            </label>
            <label className="collector__field">
              <span className="editor__label">采集间隔（秒，≥10）</span>
              <input
                className="editor__input"
                id="collector-interval"
                value={draft.interval}
                onChange={(event) => setDraft({ ...draft, interval: event.target.value })}
              />
            </label>
            <label className="collector__field">
              <span className="editor__label">数据源标识（选填）</span>
              <input
                className="editor__input"
                id="collector-source"
                value={draft.source}
                placeholder="留空默认取主机名"
                onChange={(event) => setDraft({ ...draft, source: event.target.value })}
              />
            </label>
            <button
              className="editor__button editor__button--primary"
              type="button"
              disabled={busy === 'add'}
              onClick={() => void submitPlan()}
            >
              {busy === 'add'
                ? editing === null
                  ? '添加中…'
                  : '保存中…'
                : editing === null
                  ? '添加任务'
                  : '保存更改'}
            </button>
          </div>
        </section>

        <section className="collector__creds">
          <p className="chooser__section">站点凭据管理</p>
          <p className="editor__hint">
            凭据仅存储于本机应用目录，保存后不回传至前端界面；仅内核定时采集在发起请求时按主机名注入，且不会参与云端同步。
          </p>
          {sites.length === 0 && <p className="editor__hint">当前尚未配置任何站点凭据。</p>}
          {sites.map((site) => (
            <div key={site.host} className="collector__credRow">
              <span className="collector__name">{site.host}</span>
              <span className="editor__hint">{site.headerNames.join('、')}（已隐藏凭据值）</span>
              <button
                className="editor__button"
                type="button"
                disabled={busy === `cred-${site.host}`}
                onClick={() => void removeCred(site.host)}
              >
                删除
              </button>
            </div>
          ))}
          <div className="collector__form">
            <label className="collector__field">
              <span className="editor__label">目标主机名（不含协议）</span>
              <input
                className="editor__input"
                id="cred-host"
                value={credDraft.host}
                placeholder="api.example.com"
                onChange={(event) => setCredDraft({ ...credDraft, host: event.target.value })}
              />
            </label>
            <label className="collector__field">
              <span className="editor__label">请求头名称</span>
              <input
                className="editor__input"
                id="cred-header"
                value={credDraft.header}
                onChange={(event) => setCredDraft({ ...credDraft, header: event.target.value })}
              />
            </label>
            <label className="collector__field collector__field--wide">
              <span className="editor__label">请求头值（保存后将覆盖该主机现有凭据）</span>
              <input
                className="editor__input"
                id="cred-value"
                type="password"
                value={credDraft.value}
                placeholder="Bearer xxxxx"
                onChange={(event) => setCredDraft({ ...credDraft, value: event.target.value })}
              />
            </label>
            <button
              className="editor__button editor__button--primary"
              type="button"
              disabled={busy === 'cred'}
              onClick={() => void saveCred()}
            >
              保存凭据
            </button>
          </div>
        </section>

        <div className="editor__readout">
          <span className="editor__hint">
            采集结果落地于本机 <code>collector_row</code> 表，沙箱卡片可通过{' '}
            <code>gbQuery({"{ table: 'collector_row', where: { source: '标识' } }"})</code>{' '}
            只读访问；采集任务与快照表仅存本机，不参与云端同步。
          </span>
        </div>
      </div>

      {!inline && (
        <div className="editor__actions">
          <button className="editor__button editor__button--primary" type="button" onClick={onClose}>
            关闭
          </button>
        </div>
      )}
    </>
  )

  if (inline) {
    return <div className="settings__pane collector">{body}</div>
  }

  return (
    <dialog
      className="editor collector"
      aria-label="数据采集管理"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      {body}
    </dialog>
  )
}
