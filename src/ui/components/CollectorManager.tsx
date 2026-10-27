import { useEffect, useMemo, useRef, useState } from 'react'
import {
  deleteCollector,
  listCollectors,
  recentCollectorRuns,
  runCollectorNow,
  saveCollector,
} from '../../shell/tauri'
import type { CollectorPlan } from '../../shell/tauri'
import './ComponentEditor.css'
import './CollectorManager.css'

/**
 * **采集器管理**（P2 第四步：可见性）。
 *
 * 为什么需要这个界面：内核能定时抓、数据能落库，但"它到底跑没跑成"用户看不到，
 * 等于把一台机器放在黑箱里。这里把三件事露出来：
 *   1. 计划本身（抓哪、多久一次、是否启用）；
 *   2. **上次结果**（成功/失败 + 消息 + 写了几行）；
 *   3. **运行历史**（最近若干次），失败能立刻看见。
 *
 * 交互上只做最小闭环：新增 / 立刻跑一次 / 启停 / 删除。定时是内核的事，这里不参与。
 */

function formatTime(us: number | null | undefined): string {
  if (us === null || us === undefined) return '—'
  const date = new Date(us / 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function CollectorManager({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [plans, setPlans] = useState<CollectorPlan[]>([])
  const [runs, setRuns] = useState<
    { collectorId: string; startedAtUs: number; ok: boolean; rowsWritten: number; message: string | null }[]
  >([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [draft, setDraft] = useState({ name: '', url: '', interval: '300', source: '' })

  async function refresh(): Promise<void> {
    try {
      setPlans(await listCollectors())
      setRuns(await recentCollectorRuns(30))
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

  async function add(): Promise<void> {
    const host = hostOf(draft.url)
    if (draft.name.trim() === '') return setError('名字要填')
    if (host === null) return setError('URL 要填完整（含 http:// 或 https://）')
    const interval = Number(draft.interval)
    if (!Number.isFinite(interval) || interval < 10) return setError('间隔至少 10 秒')
    const source = draft.source.trim() === '' ? host.replaceAll('.', '-') : draft.source.trim()

    setBusy('add')
    try {
      await saveCollector({
        id: `collector-${Date.now().toString(36)}`,
        name: draft.name.trim(),
        url: draft.url.trim(),
        allowHost: host,
        source,
        intervalSeconds: Math.round(interval),
        enabled: true,
        nextRunAtUs: 0,
      })
      setDraft({ name: '', url: '', interval: '300', source: '' })
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  async function act(id: string, action: 'run' | 'toggle' | 'delete'): Promise<void> {
    setBusy(id)
    try {
      if (action === 'run') {
        await runCollectorNow(id)
      } else if (action === 'delete') {
        await deleteCollector(id)
      } else {
        const plan = plans.find((item) => item.id === id)
        if (plan !== undefined) {
          await saveCollector({ ...plan, enabled: !plan.enabled, nextRunAtUs: 0 })
        }
      }
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  return (
    <dialog
      className="editor collector"
      aria-label="采集器"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      <div className="editor__grid">
        <p className="editor__eyebrow">采集器 · 内核按间隔自动抓取（关掉界面也会跑）</p>

        <section className="collector__add">
          <p className="chooser__section">新增一条</p>
          <div className="collector__form">
            <label className="collector__field">
              <span className="editor__label">名字</span>
              <input
                className="editor__input"
                id="collector-name"
                value={draft.name}
                placeholder="订阅用量"
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <label className="collector__field collector__field--wide">
              <span className="editor__label">地址（http/https）</span>
              <input
                className="editor__input"
                id="collector-url"
                value={draft.url}
                placeholder="http://127.0.0.1:8123/feed"
                onChange={(event) => setDraft({ ...draft, url: event.target.value })}
              />
            </label>
            <label className="collector__field">
              <span className="editor__label">间隔（秒，≥10）</span>
              <input
                className="editor__input"
                id="collector-interval"
                value={draft.interval}
                onChange={(event) => setDraft({ ...draft, interval: event.target.value })}
              />
            </label>
            <label className="collector__field">
              <span className="editor__label">来源标识（可空）</span>
              <input
                className="editor__input"
                id="collector-source"
                value={draft.source}
                placeholder="留空＝用域名"
                onChange={(event) => setDraft({ ...draft, source: event.target.value })}
              />
            </label>
            <button
              className="editor__button editor__button--primary"
              type="button"
              disabled={busy === 'add'}
              onClick={() => void add()}
            >
              {busy === 'add' ? '添加中…' : '添加'}
            </button>
          </div>
        </section>

        <section className="collector__list">
          <p className="chooser__section">
            已有 {plans.length} 条{plans.length === 0 ? '（还没有采集计划）' : ''}
          </p>
          {plans.map((plan) => {
            const history = runsByCollector.get(plan.id) ?? []
            const last = history[0]
            return (
              <div key={plan.id} className="collector__row" data-off={plan.enabled ? undefined : ''}>
                <div className="collector__main">
                  <span className="collector__name">{plan.name}</span>
                  <span className="editor__hint">
                    {plan.url} · 每 {plan.intervalSeconds} 秒 · 来源 <code>{plan.source}</code>
                  </span>
                  <span className="editor__hint">
                    上次：{formatTime(plan.lastRunAtUs)}　下次：{formatTime(plan.nextRunAtUs)}
                    {plan.lastStatus === null || plan.lastStatus === undefined ? (
                      ''
                    ) : (
                      <>　状态：{plan.lastStatus}</>
                    )}
                  </span>
                  {last !== undefined && (
                    <span className={last.ok ? 'collector__runOk' : 'collector__runBad'}>
                      {last.ok ? '✓' : '✗'} {formatTime(last.startedAtUs)} · {last.rowsWritten} 行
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
                    立刻跑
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

        {error !== null && <p className="editor__problem">{error}</p>}

        <div className="editor__readout">
          <span className="editor__hint">
            抓回来的数据在 <code>collector_row</code> 表；卡片用{' '}
            <code>gbQuery({'{'}table:'collector_row'{'}'})</code> 读。同步不包含这两张表（本机快照）。
          </span>
        </div>
      </div>

      <div className="editor__actions">
        <button className="editor__button" type="button" onClick={() => void refresh()}>
          刷新
        </button>
        <button className="editor__button editor__button--primary" type="button" onClick={onClose}>
          关闭
        </button>
      </div>
    </dialog>
  )
}
