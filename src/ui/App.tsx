import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { DockviewApi } from 'dockview-react'
import { createDefaultDefinition } from '../core/component'
import type { ComponentDefinition } from '../core/component'
import { DEFAULT_PANES, toDockPosition } from '../core/layout'
import type { NewPanelPlacement } from '../core/layout'
import { FAILURE_TEXT } from '../core/workspace'
import { describeAutoSync } from '../data/auto-sync'
import type { AutoSyncStatus } from '../data/auto-sync'
import type { LayoutOp } from '../core/proposal'
import { applyAppearance, applyTheme, currentScheme, systemScheme } from '../core/theme'
import type { Appearance, Theme } from '../core/theme'
import { loadAppearance, loadTheme } from '../data/settings'
import {
  collectorPreview,
  listCollectors,
  readPowerStatus,
  readSettings,
  readSystemMetrics,
  saveCollector,
  writeSetting,
  windowReady,
} from '../shell/tauri'
import { applyTaskWrites } from '../data/library'
import {
  deleteStoredDefinition,
  readAppVersion,
  readDatabase,
  readSyncState,
} from '../shell/tauri'
import type { DatabaseInfo, PowerStatus, SyncStateJson } from '../shell/tauri'
import { CATALOG, editableTypes, knownComponentNames } from './components/registry'
import type { CardType } from './components/registry'
import { ComponentEditor } from './components/ComponentEditor'
import { CardLibrary } from './components/CardLibrary'
import { StackEditor } from './components/StackEditor'
import { ThemeEditor } from './components/ThemeEditor'
import { CollectorManager } from './components/CollectorManager'
import { SettingsPanel } from './components/SettingsPanel'
import { CardShelf } from './components/CardShelf'
import { StatusBarSettings } from './components/StatusBarSettings'
import { CustomStatusEditor } from './components/CustomStatusEditor'
import { ShortcutSettings } from './components/ShortcutSettings'
import type { CollectorSnapshot, CustomStatusItem, SystemMetrics } from '../core/custom-status'
import { evaluateExpression } from '../core/expr'
import { newPanelId, definitionIdOfPanel, panelBelongsTo } from '../core/panel-instance'
import {
  EMPTY_METRICS,
  formatCollectorCell,
  formatMetric,
  metricTone,
  parseCustomItems,
  pickField,
  statusExprVars,
} from '../core/custom-status'
import {
  DEFAULT_STATUS_TERMS,
  STATUS_TERM_DEV_ONLY,
  orderByStatusTerms,
  parseStatusTerms,
} from '../core/status-terms'
import { ContextMenu } from './ContextMenu'
import { ChangeProposal } from './components/ChangeProposal'
import { DeleteTaskConfirm } from './components/DeleteTaskConfirm'
import { NewCardChooser } from './components/NewCardChooser'
import { SyncPanel } from './components/SyncPanel'
import { TaskComposer } from './components/TaskComposer'
import { TitleBar } from './TitleBar'
import { WindowFrame } from './WindowFrame'
import { requestAutoSync, runStartupSyncCheck, subscribeAutoSync } from './sync-bridge'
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


/**
 * 左栏的四项导航。
 *
 * 每个字就是收起时的图标：今 / 板 / 单 / AI —— 这个应用的名字就是汉字，
 * 字形本身就是它的气质，没必要再引一套图标。
 * 点一下 = 把对应格子切到前台（**不新建**）；对应的格子不在时点了没反应。
 */

/**
 * 这张定义能不能编辑？
 *
 * 两类：走通用表单的（`editableTypes()`），以及**复合卡片**——它有自己的三栏编辑器
 * （`StackEditor`），所以不在通用表单的可编辑清单里，但同样算"可编辑"。
 * 左栏「✎」和右键菜单都用这一个判断，免得两边各写一套（已经漏过一次）。
 */
function canEditDefinition(definition: ComponentDefinition): boolean {
  return editableTypes().includes(definition.type) || definition.type === 'stack'
}

/** 左栏展开状态存在本机（布局之外的界面偏好，跟 workspace 表无关）。 */


/** 面板 id → 出厂规格（左栏要"关掉了就重建"时需要标题与类型）。 */
const PANE_SPEC_BY_ID = new Map(DEFAULT_PANES.map((pane) => [pane.id, pane]))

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
  // 「重新读一次」/ 恢复之后它会 +1：状态条上的同步结论也跟着重读
  const refreshTick = useInstanceStore((state) => state.refreshTick)
  // 待办对话框（新建 / 修改 / 删除）由共享状态驱动：卡片里的行操作也能唤起它
  const taskDialog = useInstanceStore((state) => state.taskDialog)
  const closeTaskDialog = useInstanceStore((state) => state.closeTaskDialog)

  /**
   * **点遮罩关对话框**（所有 `<dialog>` 一次搞定）。
   *
   * 原理：点遮罩时事件目标是 `<dialog>` 自己（内容都在子元素里），
   * 于是"目标就是 dialog"＝"点了外面"。统一在这里处理，
   * 就不用给每个对话框各写一遍（那样迟早会漏一个）。
   */
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      // 仅对模态对话框（:modal）启用点击遮罩关闭，避免误关非模态或内嵌面板
      if (event.target instanceof HTMLDialogElement && event.target.matches(':modal')) {
        event.target.close()
      }
    }
    document.addEventListener('click', handleClick, true)
    return () => document.removeEventListener('click', handleClick, true)
  }, [])

  /**
   * 主题与外观：
   *  · **外观**（跟随系统 / 亮 / 暗）存在 `setting` 里，决定**生效的是哪一套**；
   *  · **主题覆盖**（`theme.tokens`）按 light/dark 分开存，只套生效的那一套。
   *
   * 落点是 `<html data-appearance="light|dark">`：tokens.css 的深色档挂在属性上，
   * 这样 JS 才能覆盖系统偏好。**不再**直接用 `prefers-color-scheme` 决定配色。
   */
  const [appearance, setAppearance] = useState<Appearance>('system')
  const [systemDark, setSystemDark] = useState(() => systemScheme() === 'dark')
  const scheme: 'light' | 'dark' =
    appearance === 'system' ? (systemDark ? 'dark' : 'light') : appearance

  useEffect(() => {
    let alive = true
    void Promise.all([loadTheme(), loadAppearance()])
      .then(([theme, stored]) => {
        if (!alive) return
        themeRef.current = theme
        setAppearance(stored)
        // 先把外观落到 DOM，再套覆盖——顺序反了会拿另一套的值刷当前界面
        const next = applyAppearance(document.documentElement, stored)
        applyTheme(document.documentElement, theme, next)
      })
      .catch(() => {
        // 读不到就用出厂值 + 跟随系统，不影响使用
      })
    return () => {
      alive = false
    }
  }, [])

  // 生效的明暗一变（点外观、或系统切换）就重写属性 + 重套覆盖
  useEffect(() => {
    document.documentElement.dataset.appearance = scheme
    if (themeRef.current !== null) {
      applyTheme(document.documentElement, themeRef.current, scheme)
    }
  }, [scheme])

  // 只有"跟随系统"时才听系统；延迟 250ms 避开 WebView2 启动瞬间的误报
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    let timer: number | null = null
    const onChange = () => {
      if (appearance !== 'system') return
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => setSystemDark(query.matches), 250)
    }
    query.addEventListener('change', onChange)
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      query.removeEventListener('change', onChange)
    }
  }, [appearance])

  /**
   * 窗口在 `tauri.conf.json` 里是 `visible: false`：等第一帧画出来再显示。
   *
   * 为什么：窗口一创建就以"系统底色 / 透明背板"出现，实机上是一圈芥末黄，
   * 过一会内容画好才"踩实"成暗色。先藏后显，用户看不到那一帧。
   * Rust 侧还有 4 秒兜底（读不到主题、JS 出错也不会永远不显示）。
   */
  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled) return
      void windowReady().catch(() => {
        // 显示失败不阻断使用；Rust 的 4 秒兜底会接手
      })
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  // 采集器概况：每 30 秒看一次（失败要能自己冒出来，不用打开对话框）
  useEffect(() => {
    let alive = true
    const load = () => {
      void listCollectors()
        .then((plans) => {
          if (!alive) return
          const failing = plans.filter((plan) => (plan.failCount ?? 0) > 0)
          setCollectorStatus({
            total: plans.length,
            failing: failing.length,
            hint:
              failing.length === 0
                ? undefined
                : failing
                    .map((plan) => `${plan.name}：${plan.lastStatus ?? "失败"}`)
                    .join("；"),
          } as { total: number; failing: number; hint: string | null })
        })
        .catch(() => {
          // 读不到就不显示这一格（不打扰）
        })
    }
    load()
    const timer = window.setInterval(load, 30000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [attempt])

  // M2′：同步状态（状态条用）。autoStatus 是自动同步的实时状态，syncState 是库里记的进度。
  const [syncState, setSyncState] = useState<SyncStateJson | null>(null)
  const [autoStatus, setAutoStatus] = useState<AutoSyncStatus>({ kind: 'idle' })
  const [syncing, setSyncing] = useState(false)

  /** 读一次同步进度（读不到不弹错，只是状态条显示"读取中…"）。 */
  const refreshSyncState = useCallback(() => {
    readSyncState()
      .then((value) => setSyncState(value))
      .catch(() => setSyncState(null))
  }, [])

  useEffect(() => {
    refreshSyncState()
  }, [refreshSyncState, refreshTick])

  // 自动同步：订阅状态；启动时做一次**只读**检查（远端的版本与本机比一比，不下载）
  useEffect(() => {
    const unsubscribe = subscribeAutoSync((status) => {
      setAutoStatus(status)
      // 上传成功/失败都意味着库里的进度变了：顺手刷新状态条上的那格
      refreshSyncState()
    })
    void runStartupSyncCheck().then(async () => {
      // 上一次没关窗口就走了 / 上传失败过：启动时本地可能还留着"未上传的改动"，
      // 这时安排一次上传（仍然走条件写，被拒就不动远端）
      try {
        const state = await readSyncState()
        if (state.dirty) requestAutoSync()
      } catch {
        // 读不到就是读不到，状态条会显示"读取中…"，不额外打扰
      }
    })
    return unsubscribe
  }, [refreshSyncState])

  // 当前是哪个格子（编辑入口要对准它）
  const [activePanelId, setActivePanelId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [proposing, setProposing] = useState(false)
  // 卡片库：把"关掉的卡片"找回来的唯一入口
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  /** 设置窗口：原来左栏的功能全收在这里（D-163） */
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** 底部卡片库（popover） */
  const [shelfOpen, setShelfOpen] = useState(false)
  /** 状态条要显示哪些格子、什么顺序（Q28 状态栏自定义） */
  const [statusTerms, setStatusTerms] = useState<string[]>([...DEFAULT_STATUS_TERMS])
  /** 开发者模式：状态条上的通道／库／表／布局／组件／采集 只有它开着才出现 */
  const [devMode, setDevMode] = useState(false)
  /** 用户自定义的格子（CPU/内存/网速…） */
  const [customItems, setCustomItems] = useState<CustomStatusItem[]>([])
  /** 内核采回来的系统指标快照 */
  const [metrics, setMetrics] = useState<SystemMetrics>(EMPTY_METRICS)
  /** 电源 / 电池 / 网络（状态栏三格） */
  const [power, setPower] = useState<PowerStatus | null>(null)
  /** 采集计划的最近一次结果（给"采集格子"用） */
  const [collectorSnapshots, setCollectorSnapshots] = useState<CollectorSnapshot[]>([])
  /** 需要"取字段"的采集格子：source → 最近一条 payload 里取到的值（取不到是 null） */
  const [collectorFields, setCollectorFields] = useState<Record<string, string | null>>({})
  /**
   * 采集器概况（状态条上一格）。
   *
   * 为什么放在状态条而不是只放对话框里：采集是**后台**行为，出问题时人根本不在那个对话框里，
   * 那就等于没有告警。状态条是唯一"永远在视野里"的位置。
   */
  const [collectorStatus, setCollectorStatus] = useState<{
    total: number
    failing: number
    hint: string | null
  } | null>(null)
  const [collectorOpen, setCollectorOpen] = useState(false)
  /** 从库（`setting` 表）读到的主题覆盖；启动时应用一次，系统明暗切换时再应用 */
  const themeRef = useRef<Theme | null>(null)
  /**
   * 「新建卡片」刚建出来、还没保存的那张卡。
   *
   * 为什么要记它：新建的流程是"选类型 → 建好 → 直接打开编辑器"。
   * 如果用户在编辑器里点**取消**，正确行为是**回到上一步**（回到类型选择），
   * 而不是留下一张空卡、人却回到了主界面（作者的原话："取消会直接回到主页 main"）。
   */
  const draftCardId = useRef<string | null>(null)
  // 自己的右键菜单（替掉 WebView 自带的那套）
  const [menu, setMenu] = useState<{
    x: number
    y: number
    panelId: string
    title: string
  } | null>(null)

  // 读状态条配置（只读一次；改的时候由设置页写回）
  useEffect(() => {
    void readSettings()
      .then((settings) => {
        const raw = settings['statusbar.terms']
        if (settings['dev.mode'] === '1') setDevMode(true)
        const custom = settings['statusbar.custom']
        if (custom !== undefined) setCustomItems(parseCustomItems(custom))
        if (raw !== undefined) setStatusTerms(parseStatusTerms(raw))
      })
      .catch(() => {
        // 读不到就用默认（这是界面偏好，不该打扰用户）
      })
  }, [])

  // 自定义格子存在时才轮询系统指标（没有就不打扰内核）
  useEffect(() => {
    if (customItems.length === 0) return
    let alive = true
    const tick = () => {
      void readSystemMetrics()
        .then((next) => {
          if (alive) setMetrics(next)
        })
        .catch(() => {
          // 读不到就保持上次的值：状态条不该因为一次采样失败而闪
        })
    }
    tick()
    const timer = window.setInterval(tick, 2000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [customItems.length])

  /**
   * 电源 / 电池 / 网络：30 秒读一次就够（变化慢）。
   * 读不到就保持上次的值——状态条不该因为一次采样失败而闪。
   */
  useEffect(() => {
    let alive = true
    const tick = () => {
      void readPowerStatus()
        .then((next) => {
          if (alive) setPower(next)
        })
        .catch(() => {
          // 保持上次的值
        })
    }
    tick()
    const timer = window.setInterval(tick, 30000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [])

  // 有"采集格子"时轮询采集计划状态（10 秒一次：采集本身是分钟级，不用更勤）
  useEffect(() => {
    if (!customItems.some((item) => item.kind === 'collector')) return
    let alive = true
    const tick = () => {
      void listCollectors()
        .then(async (plans) => {
          if (!alive) return
          setCollectorSnapshots(
            plans.map((plan) => ({
              source: plan.source,
              lastStatus: plan.lastStatus ?? null,
              lastRows: plan.lastRows ?? 0,
            })),
          )

          // 只有配置了"取字段"的格子才额外去拉样本（多数用户不会用，别白花请求）
          const wanted = customItems.filter((item) => item.kind === 'collector' && item.field !== undefined)
          const next: Record<string, string | null> = {}
          for (const item of wanted) {
            const source = item.source ?? ""
            const field = item.field ?? ""
            if (source === "" || field === "") continue
            try {
              const samples = await collectorPreview(source)
              const latest = samples[0]
              next[`${source}\u0000${field}`] = latest === undefined ? null : pickField(latest.payloadJson, field)
            } catch {
              next[`${source}\u0000${field}`] = null
            }
          }
          if (alive) setCollectorFields(next)
        })
        .catch(() => {
          // 读不到就保持上次的值
        })
    }
    tick()
    const timer = window.setInterval(tick, 10_000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [customItems])

  // 启动时把库里存的组件定义读回来，并把表结构问过来（各一次）
  useEffect(() => {
    void useInstanceStore.getState().hydrate(knownComponentNames())
    void useInstanceStore.getState().hydrateSchema()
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
   * 新建一个组件：**先有定义，再开格子，然后直接打开编辑器**。
   *
   * 定义必须先落进状态：格子渲染器是拿面板 id 去状态里找自己的定义的，
   * 反过来的话格子会先渲染出"还没有定义"那一屏，闪一下。
   *
   * 落点由调用方给（§17 D-108：以前一律堆进中间那格，想摆开只能手动拖）。
   */
  function addCard(type: CardType, placement: NewPanelPlacement) {
    const id = `${type}-${crypto.randomUUID().slice(0, 8)}`
    const definition = createDefaultDefinition(type, id)
    upsert(definition)

    const api = apiRef.current
    if (api) {
      // 目标格子可能已经不在了（面板是打开选择器时抓的名单）——那就不指定位置
      const position = api.getPanel(placement.reference)
        ? toDockPosition(placement)
        : undefined
      api.addPanel({
        id,
        title: definition.title ?? CATALOG[type].title,
        component: definition.type,
        ...(position ? { position } : {}),
      })
    }

    setChoosing(false)
    draftCardId.current = id
    setEditingId(id) // 建好直接改，省一步
  }

  /**
   * 从卡片库打开一张卡：格子还在就切过去，被关掉了就按定义**重建**。
   *
   * 注意这里用的是**定义里的 type**，不是"占位面板"——
   * 所以重建出来的是原来那种卡片（沙箱 / 复合 / 文本），不是空壳。
   */
  /**
   * 从卡片库/底部卡片库**放一份**到工作台（D-175）。
   *
   * 每次调用都新建一个**面板实例**（id 是 `定义id~随机`），所以同一张卡可以放很多份。
   * 已存在的那份不会被顶掉，也不会抢焦点——用户的意图就是"再来一份"。
   */
  function openCard(id: string) {
    const api = apiRef.current
    if (api === null) return
    const definition = useInstanceStore.getState().definitions[id]
    if (definition === undefined) return
    api.addPanel({
      id: newPanelId(id),
      component: definition.type,
      title: definition.title ?? definition.type,
      params: { definitionId: id },
    })
  }

  /**
   * **右键菜单**：在工作区上拦 `contextmenu`，算出"右键点到了哪一格"。
   *
   * 输入框里放过系统菜单（复制粘贴还得用它）；其余一律用我们自己的菜单，
   * 免得桌面工作台里冒出"打印页面/重新加载"这种浏览器动作。
   */
  function handleWorkspaceContextMenu(event: ReactMouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement
    if (target.closest('input, textarea, [contenteditable="true"]') !== null) return

    const api = apiRef.current
    if (api === null) return

    const group = target.closest('.dv-groupview')
    // 右键盘在标签上：dockview 把面板 id 放在 data-testid 上
    const tabId = target.closest('.dv-tab')?.getAttribute('data-testid') ?? null
    const fromTab = tabId === null ? null : api.getPanel(tabId)

    let panel = fromTab
    if (panel === null || panel === undefined) {
      if (group === null) return
      const inGroup = api.panels.filter((candidate) => candidate.group.element === group)
      panel = inGroup.find((candidate) => candidate.id === activePanelId) ?? inGroup[0]
    }
    if (panel === undefined) return

    event.preventDefault()
    setMenu({
      x: event.clientX,
      y: event.clientY,
      panelId: panel.id,
      title: panel.title ?? panel.id,
    })
  }

  /**
   * 从卡片库删掉一张卡：**软删除定义**（库里那一行还在，带删除时间）＋ 关掉它的格子。
   *
   * 为什么不是硬删：同步是按整行同步的，硬删在别的设备上会"复活"或者打架；
   * 软删除是这套同步协议能正确处理的方式（规格 §7）。
   */
  /**
   * 关掉编辑器。
   *
   * 如果这张卡是"刚建出来还没保存"的草稿，关掉＝**取消新建**：
   * 删掉那张空卡、回到"新建卡片"那一步（返回上一级）。
   * 否则只是关掉编辑器，卡片留着。
   */
  function closeEditor() {
    const draft = draftCardId.current
    draftCardId.current = null
    const current = editingId
    setEditingId(null)
    if (draft !== null && draft === current) {
      apiRef.current?.getPanel(draft)?.api.close()
      void deleteStoredDefinition(draft).then(() => {
        useInstanceStore.getState().remove(draft)
      })
      setChoosing(true)
    }
  }

  /** 同步更新同一份定义对应的全部面板实例标题（支持 D-175 多实例 `id~xxxx`）。 */
  function syncPanelTitles(definitionId: string, title: string) {
    const api = apiRef.current
    if (api === null) return
    for (const panel of api.panels) {
      if (panelBelongsTo(panel.id, definitionId)) {
        panel.api.setTitle(title)
      }
    }
  }

  /** 关闭同一份定义对应的全部面板实例（删卡时避免留下空格子）。 */
  function closePanelsOfDefinition(definitionId: string) {
    const api = apiRef.current
    if (api === null) return
    for (const panel of [...api.panels]) {
      if (panelBelongsTo(panel.id, definitionId)) {
        panel.api.close()
      }
    }
  }

  function deleteCard(id: string) {
    // 删定义 = 把所有实例一起关掉（否则会留下一堆"找不到定义"的空格子）
    closePanelsOfDefinition(id)
    void deleteStoredDefinition(id).then(() => {
      useInstanceStore.getState().remove(id)
    })
  }

  /**
   * 左栏导航：格子还在就切过去；**被关掉了就重新建出来**。
   *
   * 为什么要有这个：dockview 允许把标签全关掉（关到一个不剩也行），
   * 那时工作区就是一片空白——若导航只会 `setActive`，用户就再也回不来了（作者撞到过）。
   * 建的时候用出厂布局里那份 `PaneSpec`，所以标题/说明与首次启动一致。
   */
  function activateOrCreate(id: string) {
    const api = apiRef.current
    if (api === null) return

    const existing = api.getPanel(id)
    if (existing) {
      existing.api.setActive()
      return
    }

    const spec = PANE_SPEC_BY_ID.get(id)
    if (spec === undefined) return
    api.addPanel({
      id: spec.id,
      title: spec.title,
      component: spec.component,
      params: { title: spec.title, note: spec.note },
    })
  }

  /**
   * 变更卡片点了"确认"之后：落库（＋新卡要开格子）。
   *
   * 注意这里**已经是"用户确认之后"**了——提案本身在对话框里只看不写（规格 §6.2）。
   */
  function applyProposal(definition: ComponentDefinition, isNew: boolean) {
    upsert(definition)

    const api = apiRef.current
    if (api) {
      const hasInstance = api.panels.some((panel) => panelBelongsTo(panel.id, definition.id))
      if (hasInstance) {
        // 改现有的卡：格子不动，同步更新该定义的全部实例标签
        syncPanelTitles(definition.id, definition.title ?? '组件')
      } else if (isNew) {
        // 新卡：叠进当前格子（和「＋ 新建」同一套落点规则）
        const reference =
          activePanelId !== null && api.getPanel(activePanelId) ? activePanelId : 'today'
        api.addPanel({
          id: definition.id,
          title: definition.title ?? CATALOG[definition.type as CardType]?.title ?? '组件',
          component: definition.type,
          position: api.getPanel(reference)
            ? { referencePanel: reference, direction: 'within' }
            : undefined,
        })
      }
    }

    setProposing(false)
    bumpRefresh()
  }

  /**
   * 确认之后执行布局操作。
   *
   * 两个动词各一行代码：`open-panel` 复用 `activateOrCreate`（关掉了就建回来），
   * `move-panel` 交给 dockview 的 `panel.api.moveTo`——**不自己改布局树**，
   * 让停靠库去重排，我们只描述"挪到谁的哪边"。
   */
  async function applyLayoutOps(operations: readonly LayoutOp[]) {
    const api = apiRef.current
    if (api === null) return

    for (const operation of operations) {
      if (operation.op === 'open-panel') {
        activateOrCreate(operation.panelId)
        continue
      }
      const panel = api.getPanel(operation.panelId)
      const reference = api.getPanel(operation.referencePanelId)
      if (!panel || !reference) continue

      // 为什么"先关掉再加回来"，而不是 `panel.api.moveTo`：
      // · `moveTo({ group, position })` 的 position 是 dockview 的投放区
      //   （`left|right|top|bottom|center`），实测它只在部分布局形状下符合直觉，
      //   而且语义依赖当时的树形——不可靠。
      // · `addPanel` + `position.referenceGroup` + `direction` 的五个方向
      //   （left/right/above/below/within）已用**真实几何**逐个验证正确
      //   （tools/probes/layout-directions.js 可以复跑）。
      // 代价：格子会被关掉再加回来（卡片定义在库里，所以内容不丢；滚动位置会重置）。
      const definitionId = definitionIdOfPanel(operation.panelId, panel.params)
      const kind =
        definitions[definitionId]?.type ??
        PANE_SPEC_BY_ID.get(operation.panelId)?.component ??
        'pane'
      const title = panel.title ?? operation.panelId
      const note = PANE_SPEC_BY_ID.get(operation.panelId)?.note ?? ''
      const nextParams =
        definitionId !== operation.panelId
          ? { ...(panel.params ?? {}), definitionId }
          : { title, note }

      panel.api.close()
      api.addPanel({
        id: operation.panelId,
        component: kind,
        title,
        params: nextParams,
        // 用 **referenceGroup**（按格子定位）：实测五个方向全部正确，
        // 而按 referencePanel 定位时上下两个方向会落到父分支上（左右是碰巧对）。
        position: { referenceGroup: reference.group, direction: operation.direction },
      })
    }

    // 布局变化会触发 onDidLayoutChange → 存库 + 自动同步；这里只确保有一次刷新
    bumpRefresh()
  }

  /** 新卡会落到哪一格（说人话，变更卡片里要写清"哪个格子"）。 */
  const proposalPlacement =
    activePanelId !== null && apiRef.current?.getPanel(activePanelId)
      ? `「${apiRef.current.getPanel(activePanelId)?.title ?? activePanelId}」那一格（叠成标签页）`
      : '中间那一格'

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

  // P2：采集器一格里只放"有几条、几条在失败"，详情点左栏「采集器」看
  const collectorRow: StatusRow | null =
    collectorStatus === null
      ? null
      : {
          term: "采集",
          status: collectorStatus.failing > 0 ? 'error' : 'ok',
          text:
            collectorStatus.total === 0
              ? "未配置"
              : collectorStatus.failing > 0
                ? `${collectorStatus.total} 条 · ${collectorStatus.failing} 条失败`
                : `${collectorStatus.total} 条`,
          hint: collectorStatus.hint ?? undefined,
          ...(collectorStatus.failing > 0 ? { tone: 'alert' as const } : {}),
        }

  // M2′：同步状态（状态条上只看结论，详情在「☁ 同步」面板里）。
  // 优先显示自动同步的实时状态；它闲着的时候才显示"库里记的进度"。
  const syncRow: StatusRow =
    autoStatus.kind !== 'idle'
      ? {
          term: '同步',
          status:
            autoStatus.kind === 'diverged' ||
            autoStatus.kind === 'failed' ||
            autoStatus.kind === 'disabled'
              ? 'error'
              : 'ok',
          text: describeAutoSync(autoStatus),
          hint: 'message' in autoStatus ? autoStatus.message : undefined,
        }
      : syncState === null
        ? { term: '同步', status: 'pending', text: '读取中…' }
        : {
            term: '同步',
            status: 'ok',
            text: syncState.dirty
              ? '有未上传的改动'
              : syncState.remoteEtag === null
                ? '还没同步过'
                : '已同步',
            hint:
              `设备 ${syncState.deviceId === '' ? '（未生成）' : syncState.deviceId}` +
              ` · 远端版本 ${syncState.remoteVersion}` +
              ` · ETag ${syncState.remoteEtag ?? '（无）'}`,
          }

  /** 电源 / 电池 / 网络三格（电池没有就不出现；低电量与离线用警示色）。 */
  const powerRows: StatusRow[] = []
  if (power !== null) {
    const lowBattery =
      power.batteryPercent !== null && power.batteryPercent <= 20 && !power.charging
    powerRows.push({
      term: '电源',
      status: 'ok',
      text: power.acOnline ? '接电' : '电池',
      tone: lowBattery ? 'alert' : undefined,
      hint: power.acOnline ? '已接通交流电' : '正在用电池供电',
    })
    if (power.batteryPercent !== null) {
      const remaining =
        power.batteryMinutes === null
          ? '剩余时间未知'
          : `约 ${Math.floor(power.batteryMinutes / 60)} 小时 ${power.batteryMinutes % 60} 分`
      powerRows.push({
        term: '电池',
        status: 'ok',
        text: `${power.batteryPercent}%${power.charging ? ' 充电中' : ''}`,
        tone: lowBattery ? 'alert' : undefined,
        hint: remaining,
      })
    }
    powerRows.push({
      term: '网络',
      status: power.networkOnline ? 'ok' : 'error',
      text: power.networkOnline ? '在线' : '离线',
      tone: power.networkOnline ? undefined : 'alert',
      hint: power.networkOnline ? '有默认路由' : '没有可用的默认路由',
    })
  }

  const allRows: StatusRow[] = [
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
    syncRow,
    ...powerRows,
    // 采集器：有配置才显示这一格
    ...(collectorRow === null ? [] : [collectorRow]),
  ]

  // 开发者模式关着时，开发者信息一律不显示（配置本身保留，开了就回来）
  const visibleTerms = statusTerms.filter((term) => devMode || !STATUS_TERM_DEV_ONLY.has(term))
  const builtinRows = orderByStatusTerms(allRows, visibleTerms)
  // 自定义格子：用户自己加的，直接追加在内建行后面
  const customRows: StatusRow[] = customItems.map((item) => {
    // ① 先把这一类格子的"事实"算出来（默认格式 + 健康状态 + 采集快照）
    const snapshot = item.kind === 'collector'
      ? collectorSnapshots.find((entry) => entry.source === item.source)
      : undefined
    const collectorInfo = snapshot === undefined
      ? undefined
      : { rows: snapshot.lastRows, ok: (snapshot.lastStatus ?? "").startsWith("HTTP 2") }
    let baseText =
      item.kind === 'collector'
        ? formatCollectorCell(snapshot).text
        : formatMetric(item.metric!, metrics)

    // 采集格子配了 field：显示那个字段的值（取不到显示「—」）
    if (item.kind === 'collector' && item.field !== undefined && item.field !== '') {
      const picked = collectorFields[`${item.source ?? ""}\u0000${item.field}`]
      const unit = item.suffix ?? ''
      baseText = picked === null || picked === undefined ? '—' : `${picked}${unit}`
    }
    const alarm =
      item.kind === 'collector'
        ? formatCollectorCell(snapshot).alarm
        : metricTone(item.metric!, metrics) === "alarm"

    // ② 写了表达式就以表达式为准（受限引擎：白名单函数 + 变量，没有可执行代码）
    if (item.expr !== undefined && item.expr !== "") {
      const vars = statusExprVars(metrics, collectorInfo, item.label)
      const result = evaluateExpression(item.expr, { vars })
      if (result.ok) {
        // 布尔当成"是/否"，数字保留两位小数，字符串原样
        const text =
          typeof result.value === "boolean"
            ? result.value ? "是" : "否"
            : typeof result.value === "number"
              ? String(Math.round(result.value * 100) / 100)
              : result.value
        return {
          term: item.label,
          status: alarm ? "error" : "ok",
          text,
          tone: alarm ? "alert" : undefined,
          hint: `表达式 · ${item.expr}`
        }
      }
      // 表达式写错了要看得见：显示错误而不是假装正常
      return {
        term: item.label,
        status: "error",
        text: "表达式错误",
        tone: "alert",
        hint: result.message
      }
    }

    return {
      term: item.label,
      status: alarm ? "error" : "ok",
      text: baseText,
      tone: alarm ? "alert" : undefined,
      hint:
        item.kind === 'collector'
          ? `采集来源 · ${item.source ?? "(未设置)"}${item.field === undefined ? "" : ` · 字段 ${item.field}`}`
          : `系统指标 · ${item.metric}`
    }
  })
  const rows = [...builtinRows, ...customRows]


  // 「编辑这张卡」只对真组件开放（占位面板没有可编辑的东西）
  const activeDefinition =
    activePanelId === null
      ? undefined
      : definitions[
          definitionIdOfPanel(activePanelId, apiRef.current?.getPanel(activePanelId)?.params)
        ]
  const canEdit = activeDefinition !== undefined && canEditDefinition(activeDefinition)

  return (
    <div className="app">
      {/* 无边框窗口的缩放热区（8 条不可见的边，按住交给系统处理） */}
      <WindowFrame />

      {/* 标题条只剩"窗口级"的东西：一枚「圭」印 ＋ 拖动区 ＋ 窗口三键。
          对着工作台做事的按钮全在左栏（作者要求）。 */}
      <TitleBar onOpenSettings={() => setSettingsOpen(true)} />

      <div className="app__body">

        <main className="app__workspace" onContextMenu={handleWorkspaceContextMenu}>
          <Workspace
            scheme={scheme}
            onLayoutState={setLayout}
            onApiReady={(api) => {
              apiRef.current = api
              setActivePanelId(api.activePanel?.id ?? null)
              // 换标签页时，标题条要知道现在对准的是哪张卡
              api.onDidActivePanelChange((event) => setActivePanelId(event.panel?.id ?? null))

              // 开发期钩子：WebView2 的 DOM 不给 UI Automation，自动化只能靠 CDP，
              // 而 dockview 的标签激活不认合成的 click 事件——留一个真 api 的口子给 tools/cdp-eval.mjs。
              // 只在 dev 构建里存在，打包后没有这行。
              if (import.meta.env.DEV) {
                ;(window as unknown as { __gbApi?: DockviewApi }).__gbApi = api

                // 拖放诊断（只在 dev）：真鼠标拖不动的时候，先看页面到底收到了哪些事件。
                // `dragstart` 一次都没有 = 浏览器/外壳没让拖开始（比如 HTML5 DnD 被拦截）；
                // 有 dragstart 没有 drop = 开始拖了，但落点没被认。
                const log = {
                  dragstart: 0,
                  dragend: 0,
                  dragover: 0,
                  drop: 0,
                  pointerdown: 0,
                  pointermove: 0,
                  last: '',
                }
                for (const name of Object.keys(log) as (keyof typeof log)[]) {
                  if (name === 'last') continue
                  document.addEventListener(
                    name,
                    () => {
                      ;(log[name] as number) += 1
                      log.last = name
                    },
                    true,
                  )
                }
                ;(window as unknown as { __gbDnd?: typeof log }).__gbDnd = log
              }
            }}
        onEditPanel={(panelId, definitionId) => {
          // 双击格子：把这一格切到前台，再打开它那份定义的编辑器
          apiRef.current?.getPanel(panelId)?.api.setActive()
          setActivePanelId(panelId)
          const definition = useInstanceStore.getState().definitions[definitionId]
          if (definition !== undefined && canEditDefinition(definition)) {
            setEditingId(definitionId)
          }
        }}
          />
        </main>
      </div>

      <StatusBar
        rows={rows}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenShelf={() => setShelfOpen((value) => !value)}
        onReload={() => {
          setAttempt((n) => n + 1)
          // 「重新读一次」就该真的重读一遍：组件定义也重新从库里去取，卡片再取一次数
          void useInstanceStore.getState().hydrate(knownComponentNames())
          bumpRefresh()
        }}
      />

      {/* 底部卡片库：从状态条上弹，可点可拖 */}
      {shelfOpen && (
        <CardShelf
          definitions={definitions}
          openIds={(apiRef.current?.panels ?? []).map((panel) =>
            definitionIdOfPanel(panel.id, panel.params),
          )}
          onPlace={openCard}
          onImport={(definition) => {
            // 导入就是"新增一张卡"：upsert 会写内存 + 落库 + 触发同步
            upsert(definition)
            bumpRefresh()
          }}
          onClose={() => setShelfOpen(false)}
        />
      )}

      {/* 待办对话框由 store 驱动：发起方可以是工具栏，也可以是列表里某行的 ✎ / ✕ */}
      {taskDialog?.kind === 'new' && (
        <TaskComposer task={{ kind: 'new' }} onClose={closeTaskDialog} />
      )}
      {taskDialog?.kind === 'edit' && (
        <TaskComposer key={taskDialog.id} task={taskDialog} onClose={closeTaskDialog} />
      )}
      {taskDialog?.kind === 'delete' && (
        <DeleteTaskConfirm key={taskDialog.id} task={taskDialog} onClose={closeTaskDialog} />
      )}

      {menu !== null && (() => {
        const menuPanel = apiRef.current?.getPanel(menu.panelId)
        const menuDefId = definitionIdOfPanel(menu.panelId, menuPanel?.params)
        const menuDef = definitions[menuDefId]
        return (
          <ContextMenu
            x={menu.x}
            y={menu.y}
            title={menu.title}
            onClose={() => setMenu(null)}
            items={[
              // 卡片才可编辑（占位面板没有可编的东西）；支持多实例面板 id~xxxx
              ...(menuDef !== undefined && canEditDefinition(menuDef)
                ? [
                    {
                      label: '编辑这张卡',
                      onSelect: () => setEditingId(menuDefId),
                    },
                  ]
                : []),
              { label: '刷新数据', onSelect: () => bumpRefresh() },
              {
                label: '收进卡片库（只是关掉格子）',
                onSelect: () => {
                  apiRef.current?.getPanel(menu.panelId)?.api.close()
                },
              },
            ]}
          />
        )
      })()}

      {collectorOpen && <CollectorManager onClose={() => setCollectorOpen(false)} />}

      {themeOpen && (
        <ThemeEditor
          appearance={appearance}
          onAppearanceChange={setAppearance}
          onClose={() => {
            setThemeOpen(false)
            // 取消时要退回旧值，所以重新读一次库里的主题再应用
            void loadTheme().then((theme) => {
              themeRef.current = theme
              applyTheme(document.documentElement, theme, currentScheme())
            })
          }}
        />
      )}

      {libraryOpen && (
        <CardLibrary
          definitions={definitions}
          openIds={(apiRef.current?.panels ?? []).map((panel) =>
            definitionIdOfPanel(panel.id, panel.params),
          )}
          onOpen={openCard}
          onDelete={deleteCard}
          onClose={() => setLibraryOpen(false)}
        />
      )}

      {proposing && (
        <ChangeProposal
          existing={definitions}
          placementLabel={proposalPlacement}
          panels={(apiRef.current?.panels ?? []).map((panel) => ({
            id: panel.id,
            title: panel.title ?? panel.id,
          }))}
          onApply={applyProposal}
          onApplyWrites={async (operations, tasks) => {
            const applied = await applyTaskWrites(operations, tasks)
            // 卡片是从库里取数的，改完要让它们重读一次
            bumpRefresh()
            return applied
          }}
          onApplyLayout={applyLayoutOps}
          onApplyCollector={async (plan) => {
            await saveCollector({
              id: `collector-${Date.now().toString(36)}`,
              name: plan.name,
              url: plan.url,
              allowHost: plan.allowHost,
              source: plan.source,
              intervalSeconds: plan.intervalSeconds,
              enabled: true,
              nextRunAtUs: 0,
            })
          }}
          onClose={() => setProposing(false)}
        />
      )}

      {settingsOpen && (
        <SettingsPanel
          initialKey="theme"
          onClose={() => {
            setSettingsOpen(false)
            // 关闭设置时确保界面与已持久化主题保持一致（放弃未保存的实时预览）
            void Promise.all([loadTheme(), loadAppearance()]).then(([theme, stored]) => {
              themeRef.current = theme
              setAppearance(stored)
              const next = applyAppearance(document.documentElement, stored)
              applyTheme(document.documentElement, theme, next)
            })
          }}
          items={[
            {
              key: 'theme',
              group: '外观与界面',
              glyph: '◑',
              label: '外观与主题',
              hint: '管理浅色/深色色彩模式及全局设计令牌，两套主题独立保存并参与同步。',
              content: (
                <ThemeEditor
                  inline
                  appearance={appearance}
                  onAppearanceChange={setAppearance}
                  onSaved={(savedTheme) => {
                    themeRef.current = savedTheme
                  }}
                  onClose={() => setSettingsOpen(false)}
                />
              ),
            },
            {
              key: 'statusbar',
              group: '外观与界面',
              glyph: '▤',
              label: '状态栏配置',
              hint: '配置底部状态栏显示项、排列顺序及自定义系统/采集读数。',
              content: (
                <div className="settings__stack">
                  <StatusBarSettings
                    terms={statusTerms}
                    devMode={devMode}
                    onToggleDevMode={(next) => {
                      setDevMode(next)
                      void writeSetting('dev.mode', next ? '1' : '0').then(() => requestAutoSync())
                    }}
                    onChange={(next) => {
                      setStatusTerms(next)
                      void writeSetting('statusbar.terms', JSON.stringify(next)).then(() => requestAutoSync())
                    }}
                  />
                  <CustomStatusEditor
                    items={customItems}
                    onChange={(next) => {
                      setCustomItems(next)
                      void writeSetting('statusbar.custom', JSON.stringify(next)).then(() => requestAutoSync())
                    }}
                  />
                </div>
              ),
            },
            {
              key: 'collector',
              group: '数据与同步',
              glyph: '⇣',
              label: '数据采集',
              hint: '管理由内核定时执行的外部接口采集任务及本机站点凭据。',
              content: <CollectorManager inline onClose={() => setSettingsOpen(false)} />,
            },
            {
              key: 'sync',
              group: '数据与同步',
              glyph: '☁',
              label: '云端同步',
              hint: '通过对象存储以整库快照与条件写入方式备份或恢复工作台数据。',
              content: <SyncPanel inline onClose={() => setSettingsOpen(false)} />,
            },
            {
              key: 'shortcut',
              group: '系统',
              glyph: '⌨',
              label: '全局快捷键',
              hint: '配置系统级窗口唤出与隐藏组合键。',
              content: <ShortcutSettings />,
            },
            {
              key: 'new-card',
              group: '工作台操作',
              glyph: '＋',
              label: '新建卡片',
              hint: '选择卡片类型与放置区域，创建后自动打开编辑器。',
              content: (
                <NewCardChooser
                  inline
                  panels={(apiRef.current?.panels ?? []).map((panel) => ({
                    id: panel.id,
                    title: panel.title ?? panel.id,
                  }))}
                  defaultReference={activePanelId ?? 'today'}
                  onPick={addCard}
                  onClose={() => setSettingsOpen(false)}
                />
              ),
            },
            {
              key: 'edit-card',
              group: '工作台操作',
              glyph: '✎',
              label: '编辑当前卡片',
              hint: canEdit
                ? '修改当前激活区域所展示的卡片定义与外观。'
                : '请先在工作区选中一张可编辑的卡片。',
              content:
                activeDefinition === undefined ? (
                  <p className="settings__introHint">
                    当前未选中可编辑卡片。请先在工作区点击目标卡片，或从卡片库添加卡片。
                  </p>
                ) : activeDefinition.type === 'stack' ? (
                  <StackEditor
                    inline
                    definition={activeDefinition}
                    onSave={(next) => {
                      upsert(next)
                      syncPanelTitles(next.id, next.title ?? '复合卡片')
                      bumpRefresh()
                    }}
                    onClose={() => setSettingsOpen(false)}
                  />
                ) : (
                  <ComponentEditor
                    inline
                    definitionId={activeDefinition.id}
                    onClose={() => setSettingsOpen(false)}
                    onSaved={(saved) => {
                      syncPanelTitles(saved.id, saved.title ?? '组件')
                    }}
                    onDeleted={(id) => {
                      closePanelsOfDefinition(id)
                      setSettingsOpen(false)
                    }}
                  />
                ),
            },
            {
              key: 'new-task',
              group: '工作台操作',
              glyph: '✓',
              label: '新增待办',
              hint: '创建一条待办事项并保存至本地数据库。',
              content: (
                <TaskComposer inline task={{ kind: 'new' }} onClose={() => setSettingsOpen(false)} />
              ),
            },
            {
              key: 'proposal',
              group: '工作台操作',
              glyph: '✦',
              label: 'AI 变更助手',
              hint: '通过自然语言或 JSON 提案预览差异，经确认后再写入本地数据库。',
              content: (
                <ChangeProposal
                  inline
                  existing={definitions}
                  placementLabel={proposalPlacement}
                  panels={(apiRef.current?.panels ?? []).map((panel) => ({
                    id: panel.id,
                    title: panel.title ?? panel.id,
                  }))}
                  onApply={applyProposal}
                  onApplyWrites={async (operations, tasks) => {
                    const applied = await applyTaskWrites(operations, tasks)
                    bumpRefresh()
                    return applied
                  }}
                  onApplyLayout={applyLayoutOps}
                  onApplyCollector={async (plan) => {
                    await saveCollector({
                      id: `collector-${Date.now().toString(36)}`,
                      name: plan.name,
                      url: plan.url,
                      allowHost: plan.allowHost,
                      source: plan.source,
                      intervalSeconds: plan.intervalSeconds,
                      enabled: true,
                      nextRunAtUs: 0,
                    })
                  }}
                  onClose={() => setSettingsOpen(false)}
                />
              ),
            },
          ]}
        />
      )}

      {syncing && (
        <SyncPanel
          onClose={() => {
            setSyncing(false)
            refreshSyncState()
          }}
        />
      )}

      {choosing && (
        <NewCardChooser
          panels={(apiRef.current?.panels ?? []).map((panel) => ({
            id: panel.id,
            title: panel.title ?? panel.id,
          }))}
          defaultReference={activePanelId ?? 'today'}
          onPick={addCard}
          onClose={() => setChoosing(false)}
        />
      )}

      {editingId !== null &&
        definitions[editingId] !== undefined &&
        // 复合卡片走自己的三栏编辑器；其余类型走通用表单
        (definitions[editingId].type === 'stack' ? (
          <StackEditor
            key={editingId}
            definition={definitions[editingId]}
            onSave={(next) => {
              draftCardId.current = null // 存过就不再是草稿
              upsert(next)
              syncPanelTitles(next.id, next.title ?? '复合卡片')
              bumpRefresh()
            }}
            onClose={closeEditor}
          />
        ) : (
          <ComponentEditor
            key={editingId}
            definitionId={editingId}
            onClose={closeEditor}
            onSaved={(saved: ComponentDefinition) => {
              draftCardId.current = null // 存过就不再是草稿
              // 同步更新该定义对应的全部实例标签
              syncPanelTitles(saved.id, saved.title ?? '组件')
            }}
            onDeleted={(id) => {
              closePanelsOfDefinition(id)
              setEditingId(null)
            }}
          />
        ))}
    </div>
  )
}
