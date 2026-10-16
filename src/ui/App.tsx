import { useEffect, useRef, useState } from 'react'
import type { DockviewApi } from 'dockview-react'
import { createMetricDefinition } from '../core/component'
import type { ComponentDefinition, MetricPreset } from '../core/component'
import { FAILURE_TEXT } from '../core/workspace'
import { readAppVersion, readDatabase } from '../shell/tauri'
import type { DatabaseInfo } from '../shell/tauri'
import { CATALOG, editableTypes, knownComponentNames } from './components/registry'
import { ComponentEditor } from './components/ComponentEditor'
import { StatusBar } from './StatusBar'
import type { StatusRow } from './StatusBar'
import { useInstanceStore } from './state'
import { Workspace } from './Workspace'
import type { LayoutState } from './Workspace'
import './App.css'

/** 一个"可能还没到、可能出错"的值。 */
type Probe<T> =
  | { status: 'pending' }
  | { status: 'ok'; value: T }
  | { status: 'error'; message: string }

const HOURS = 24

/** 从路径里取文件名（状态条只放得下文件名，完整路径挂在 title 上）。 */
function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

export function App() {
  const [version, setVersion] = useState<Probe<string>>({ status: 'pending' })
  const [database, setDatabase] = useState<Probe<DatabaseInfo>>({ status: 'pending' })
  const [layout, setLayout] = useState<LayoutState>({ kind: 'pending' })
  const [attempt, setAttempt] = useState(0)

  // 组件实例状态（Zustand）与 dockview 的 api（工具栏要往里加卡片）
  const apiRef = useRef<DockviewApi | null>(null)
  const definitions = useInstanceStore((state) => state.definitions)
  const skipped = useInstanceStore((state) => state.skipped)
  const componentError = useInstanceStore((state) => state.saveError)
  const upsert = useInstanceStore((state) => state.upsert)
  const bumpRefresh = useInstanceStore((state) => state.bumpRefresh)

  // 当前是哪个格子（编辑入口要对准它）
  const [activePanelId, setActivePanelId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)

  // 启动时把库里存的组件定义读回来（只做一次）
  useEffect(() => {
    void useInstanceStore.getState().hydrate(knownComponentNames())
  }, [])

  useEffect(() => {
    let alive = true
    readAppVersion()
      .then((value) => {
        if (alive) setVersion({ status: 'ok', value })
      })
      .catch((error: unknown) => {
        if (alive) setVersion({ status: 'error', message: String(error) })
      })
    return () => {
      alive = false
    }
  }, [attempt])

  useEffect(() => {
    let alive = true
    readDatabase()
      .then((value) => {
        if (alive) setDatabase({ status: 'ok', value })
      })
      .catch((error: unknown) => {
        if (alive) setDatabase({ status: 'error', message: String(error) })
      })
    return () => {
      alive = false
    }
  }, [attempt])

  /**
   * 往工作区里加一张指标卡：**先有定义，再开格子**。
   * 反过来的话，格子会先渲染出"还没有定义"那一屏，闪一下。
   */
  function addMetric(preset: MetricPreset) {
    const id = `metric-${crypto.randomUUID().slice(0, 8)}`
    const definition = createMetricDefinition(preset, id)
    upsert(definition)

    const api = apiRef.current
    if (!api) return

    // 落在中间那格里（和「今天」叠成标签页）；那格不在了就先不指定位置
    const position = api.getPanel('today')
      ? { referencePanel: 'today', direction: 'within' as const }
      : undefined

    api.addPanel({
      id,
      title: definition.title ?? CATALOG.metric.title,
      component: definition.type,
      ...(position ? { position } : {}),
    })
  }

  const layoutRow: StatusRow =
    layout.kind === 'restored'
      ? { term: '布局', status: 'ok', text: '已恢复上次' }
      : layout.kind === 'default'
        ? { term: '布局', status: 'ok', text: '出厂默认' }
        : layout.kind === 'fallback'
          ? {
              term: '布局',
              status: 'error',
              text: '回退默认',
              hint: FAILURE_TEXT[layout.reason],
            }
          : layout.kind === 'unavailable'
            ? { term: '布局', status: 'error', text: '读不到', hint: layout.message }
            : layout.kind === 'save-failed'
              ? { term: '布局', status: 'error', text: '落库失败', hint: layout.message }
              : { term: '布局', status: 'pending', text: '读取中…' }

  const componentRow: StatusRow = {
    term: '组件',
    status: componentError !== null || skipped.length > 0 ? 'error' : 'ok',
    text: `${Object.keys(definitions).length} 个`,
    hint:
      componentError ??
      (skipped.length > 0 ? `有 ${skipped.length} 个定义读不懂：${skipped.join('、')}` : undefined),
  }

  const rows: StatusRow[] = [
    {
      term: '通道',
      status: version.status,
      text:
        version.status === 'ok'
          ? `app_version ${version.value}`
          : version.status === 'error'
            ? version.message
            : '读取中…',
    },
    {
      term: '库',
      status: database.status,
      text:
        database.status === 'ok'
          ? fileNameOf(database.value.path)
          : database.status === 'error'
            ? database.message
            : '读取中…',
      hint: database.status === 'ok' ? database.value.path : undefined,
    },
    {
      term: '表',
      status: database.status,
      text: database.status === 'ok' ? `${database.value.tables.length} 张` : '—',
      hint: database.status === 'ok' ? database.value.tables.join(' · ') : undefined,
    },
    layoutRow,
    componentRow,
  ]

  const now = new Date()
  const hour = now.getHours()
  const clock = `${String(hour).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  // 竖杆落在第 hour 个格子的正中间（24 格，每格占 1/24）
  const markAt = `${(((hour + 0.5) / HOURS) * 100).toFixed(3)}%`

  // 「编辑这张卡」只对真组件开放（占位面板没有可编辑的东西）
  const activeDefinition = activePanelId === null ? undefined : definitions[activePanelId]
  const canEdit = activeDefinition !== undefined && editableTypes().includes(activeDefinition.type)

  return (
    <div className="app">
      <header className="app__bar">
        <h1 className="app__wordmark">圭表</h1>
        <p className="app__tagline">以你的每一天为刻度</p>

        <div className="app__actions">
          <button className="app__action" type="button" onClick={() => addMetric('countdown')}>
            ＋ 倒计时
          </button>
          <button className="app__action" type="button" onClick={() => addMetric('task-count')}>
            ＋ 任务数
          </button>
          <button className="app__action" type="button" onClick={() => addMetric('expr-countdown')}>
            ＋ 表达式
          </button>
          <button
            className="app__action"
            type="button"
            disabled={!canEdit}
            onClick={() => {
              if (activePanelId !== null) setEditingId(activePanelId)
            }}
          >
            ✎ 编辑这张卡
          </button>
        </div>

        <span className="app__stage">组件编辑 · M1′</span>
      </header>

      <main className="app__workspace">
        <Workspace
          onLayoutState={setLayout}
          onApiReady={(api) => {
            apiRef.current = api
            setActivePanelId(api.activePanel?.id ?? null)
            // 换标签页时，工具栏要知道现在对准的是哪张卡
            api.onDidActivePanelChange((event) => setActivePanelId(event.panel?.id ?? null))

            // 开发期钩子：WebView2 的 DOM 不给 UI Automation，自动化只能靠 CDP，
            // 而 dockview 的标签激活不认合成的 click 事件——留一个真 api 的口子给 tools/cdp-eval.mjs。
            // 只在 dev 构建里存在，打包后没有这行。
            if (import.meta.env.DEV) {
              ;(window as unknown as { __gbApi?: DockviewApi }).__gbApi = api
            }
          }}
        />
      </main>

      <StatusBar
        rows={rows}
        clock={clock}
        markAt={markAt}
        onReload={() => {
          setAttempt((n) => n + 1)
          // 「重新读一次」就该真的重读一遍：组件定义也重新从库里去取，卡片再取一次数
          void useInstanceStore.getState().hydrate(knownComponentNames())
          bumpRefresh()
        }}
      />

      {editingId !== null && definitions[editingId] !== undefined && (
        <ComponentEditor
          key={editingId}
          definitionId={editingId}
          onClose={() => setEditingId(null)}
          onSaved={(saved: ComponentDefinition) => {
            // 格子的标签文字跟着定义走
            apiRef.current?.getPanel(saved.id)?.api.setTitle(saved.title ?? CATALOG[saved.type].title)
          }}
          onDeleted={(id) => {
            apiRef.current?.getPanel(id)?.api.close()
            setEditingId(null)
          }}
        />
      )}
    </div>
  )
}
