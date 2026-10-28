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

/**
 * 把采集到的 payload 排成人能看的样子：
 *  · 能 parse 就缩进两格；
 *  · 太长就截断（只想知道"结构对不对"，不需要读全文）。
 */
function formatPayload(raw: string): string {
  let text = raw
  try {
    text = JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    // 不是 JSON（比如纯文本/HTML），原样显示
  }
  return text.length > 600 ? `${text.slice(0, 600)}\n…（已截断）` : text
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
  const [busy, setBusy] = useState<string | null>(null)
  const [draft, setDraft] = useState({ name: '', url: '', interval: '300', source: '' })
  /** 配了凭据的主机（只有主机名与头部名，值永远不回前端） */
  const [sites, setSites] = useState<{ host: string; headerNames: string[] }[]>([])
  const [credDraft, setCredDraft] = useState({ host: '', header: 'authorization', value: '' })
  /** 正在编辑哪条计划（null = 新增）；保存时用同一个 id 覆盖。 */
  const [editing, setEditing] = useState<CollectorPlan | null>(null)
  /** 「看返回」：某个来源最近写进库里的样本 */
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
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  async function saveCred(): Promise<void> {
    if (credDraft.host.trim() === "" || credDraft.value.trim() === "") {
      setError("凭据要填主机与值（值以 authorization: Bearer xxx 这类形式填写）")
      return
    }
    setBusy("cred")
    try {
      await saveCredential(credDraft.host.trim().toLowerCase(), {
        [credDraft.header.trim().toLowerCase()]: credDraft.value.trim(),
      })
      setCredDraft({ host: "", header: "authorization", value: "" })
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  async function removeCred(host: string): Promise<void> {
    setBusy(`cred-${host}`)
    try {
      await deleteCredential(host)
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  /** 发一条测试通知：让人自己确认"系统通知"到底能不能看到。 */
  async function sendTestNotification(): Promise<void> {
    setBusy("notify")
    try {
      await notifyTest(
        "圭表 · 通知测试",
        "如果你看到这条，说明采集失败时你也能收到通知。",
      )
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
    }
  }

  /** 进入编辑：把计划的值填进表单。 */
  function startEdit(plan: CollectorPlan): void {
    setEditing(plan)
    setDraft({
      name: plan.name,
      url: plan.url,
      interval: String(plan.intervalSeconds),
      source: plan.source,
    })
    setError(null)
  }

  /** 取消编辑，回到「新增」。 */
  function cancelEdit(): void {
    setEditing(null)
    setDraft({ name: "", url: "", interval: "300", source: "" })
  }

  /** 看这条计划最近抓到了什么（最近 3 条样本）。 */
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
    } catch (reason) {
      // 失败也要把错误显示出来（这是"告警"的一半：你得看得见）
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(null)
      // ⚠️ 刷新必须放在 finally：跑失败时也要更新"连续失败 N 次"和"下次重试时间"
      await refresh()
    }
  }

  return (
    <dialog
      className="editor collector"
      aria-label="采集器"
      ref={(node) => {
        dialogRef.current = node
        // inline 模式下由 React 的 open 属性渲染，不弹模态
        if (!inline && node !== null && !node.open) node.showModal()
      }}
    >
      <div className="editor__grid">
        <div className="collector__head">
          <p className="editor__eyebrow">采集器 · 内核按间隔自动抓取（关掉界面也会跑）</p>
          <button
            className="editor__button"
            type="button"
            disabled={busy === "notify"}
            onClick={() => void sendTestNotification()}
          >
            {busy === "notify" ? "发送中…" : "测试通知"}
          </button>
        </div>
        {plans.some((plan) => (plan.failCount ?? 0) > 0) && (
          <p className="editor__problem">
            有 {plans.filter((plan) => (plan.failCount ?? 0) > 0).length} 条计划在连续失败，见下方红色说明。
          </p>
        )}

        {preview !== null && (
          <section className="collector__preview">
            <div className="collector__previewHead">
              <p className="chooser__section">看返回 · <code>{preview.source}</code></p>
              <button className="editor__button" type="button" onClick={() => setPreview(null)}>
                收起
              </button>
            </div>
            {preview.samples.length === 0 ? (
              <p className="editor__hint">这个来源还没有数据（先点「立刻跑」抓一次）。</p>
            ) : (
              preview.samples.map((sample) => (
                <pre className="collector__payload" key={sample.fetchedAtUs}>
                  {formatPayload(sample.payloadJson)}
                </pre>
              ))
            )}
          </section>
        )}

        <section className="collector__add">
          <p className="chooser__section">{editing === null ? '新增一条' : `编辑「${editing.name}」`}</p>
          {editing !== null && (
            <button className="editor__button" type="button" onClick={cancelEdit}>
              取消编辑
            </button>
          )}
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

        <section className="collector__creds">
          <p className="chooser__section">凭据（抓需要登录的接口）</p>
          <p className="editor__hint">
            值只存在本机文件里，<strong>不会回显示</strong>；只有内核定时采集会用它，卡片发起的请求不带凭据。
          </p>
          {sites.length === 0 && <p className="editor__hint">还没有配置任何站点凭据。</p>}
          {sites.map((site) => (
            <div key={site.host} className="collector__credRow">
              <span className="collector__name">{site.host}</span>
              <span className="editor__hint">{site.headerNames.join("、")}（值已隐藏）</span>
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
              <span className="editor__label">主机（不含 http://）</span>
              <input
                className="editor__input"
                id="cred-host"
                value={credDraft.host}
                placeholder="api.example.com"
                onChange={(event) => setCredDraft({ ...credDraft, host: event.target.value })}
              />
            </label>
            <label className="collector__field">
              <span className="editor__label">头部名</span>
              <input
                className="editor__input"
                id="cred-header"
                value={credDraft.header}
                onChange={(event) => setCredDraft({ ...credDraft, header: event.target.value })}
              />
            </label>
            <label className="collector__field collector__field--wide">
              <span className="editor__label">值（保存后不再显示）</span>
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
              disabled={busy === "cred"}
              onClick={() => void saveCred()}
            >
              保存凭据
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
                  {(plan.failCount ?? 0) > 0 && (
                    <span className="collector__runBad">连续失败 {plan.failCount} 次，内核会退避重试</span>
                  )}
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
                    {busy === plan.id ? '读取中…' : '看返回'}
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
