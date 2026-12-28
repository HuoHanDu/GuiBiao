import { useEffect, useRef } from 'react'
import { DockviewReact, themeDark, themeLight } from 'dockview-react'
import type {
  DockviewApi,
  DockviewReadyEvent,
  DockviewTheme,
  IDockviewReactProps,
  SerializedDockview,
} from 'dockview-react'
import { DEFAULT_PANES } from '../core/layout'
import { CARD_DRAG_TYPE } from './components/CardShelf'
import { definitionIdOfPanel, newPanelId } from '../core/panel-instance'
import { useInstanceStore } from './state'
import type { PaneSpec } from '../core/layout'
import {
  WORKSPACE_VERSION,
  parseWorkspace,
  serializeWorkspace,
  workspaceFingerprint,
} from '../core/workspace'
import type { ParseFailure } from '../core/workspace'
import { readStoredLayout, writeStoredLayout } from '../shell/tauri'
import { requestAutoSync } from './sync-bridge'
import { CARD_TYPES, knownComponentNames } from './components/registry'
import { ComponentPane } from './components/ComponentPane'
import { PlaceholderPane } from './panels/PlaceholderPane'
import './Workspace.css'

/** 布局这一格的状态。回退也要说出来，不能悄悄换掉用户的布局（规格 §4.1）。 */
export type LayoutState =
  | { kind: 'pending' }
  | { kind: 'default' }
  | { kind: 'restored' }
  | { kind: 'fallback'; reason: ParseFailure }
  | { kind: 'unavailable'; message: string }
  | { kind: 'save-failed'; message: string }

/**
 * 我们的主题：借用 dockview 内置亮/暗档的**行为**设置（间距、拖拽指示样式…），
 * 配色交给 `.gb-dock` 这一层接到我们的令牌上（见 src/styles/dockview-theme.css）。
 * 不这么做，界面里就会混进 dockview 自带的调色板（违反 V-1/V-2）。
 *
 * 为什么是函数：外观可以在设置里切（跟随系统/亮/暗），不能再在模块加载时拍死。
 */
function themeFor(scheme: 'light' | 'dark'): DockviewTheme {
  return {
    ...(scheme === 'dark' ? themeDark : themeLight),
    name: 'guibiao',
    className: 'gb-dock',
    // 视觉 v2：格与格之间留 12px 的缝，白卡才浮得起来（见 docs/31-外壳视觉方案-v2.md）
    gap: 12,
    dndTabIndicator: 'line',
  }
}

/** 校验时要知道"哪些组件是认识的"——不认识就回退，别让 dockview 去猜。 */
const KNOWN_COMPONENTS = knownComponentNames()

/**
 * dockview 只认"渲染器名字 → React 组件"，名字就是组件类型。
 * 卡片型组件**共用一个渲染器**（ComponentPane 再按目录分派到具体卡片），
 * 只有 `pane`（占位面板）用它自己的渲染器。
 */
const PANE_COMPONENTS = Object.fromEntries([
  ['pane', PlaceholderPane],
  ...CARD_TYPES.map((type) => [type, ComponentPane] as const),
]) as IDockviewReactProps['components']

/** 拖拽时布局变化事件会连珠炮一样触发，等它安静 400ms 再落库。 */
const SAVE_DEBOUNCE_MS = 400

function toParams(pane: PaneSpec): { title: string; note: string } {
  return { title: pane.title, note: pane.note }
}

/**
 * 把 `DEFAULT_PANES` 这份**数据**翻译成 dockview 的调用。
 * 注意这里没有 if/else 描述"界面长什么样"——长什么样完全由数据决定。
 */
/**
 * 把库里现有的卡片摆进工作台（恢复出空布局、或首次启动时用）。
 *
 * 为什么要这一步：布局是"卡片怎么摆"，卡片本身在另一张表。
 * 两者一旦不同步（比如布局存成了空），用户打开就是一片空白——**卡片不能因为布局坏了而消失**。
 */
function placeExistingCards(api: DockviewApi) {
  const definitions = useInstanceStore.getState().definitions
  const reference = api.getPanel('today') ? 'today' : undefined
  for (const definition of Object.values(definitions)) {
    if (api.getPanel(definition.id)) continue
    try {
      api.addPanel({
        id: definition.id,
        title: definition.title ?? definition.id,
        component: definition.type,
        position:
          reference === undefined
            ? undefined
            : { referencePanel: reference, direction: 'within' },
      })
    } catch (error) {
      console.warn("[圭表] 摆卡片失败：", definition.id, error)
    }
  }
}

/**
 * 卡片从底部卡片库**拖到工作区**时，按落点在格子里的位置决定怎么放（D-176）。
 *
 * 之前固定 within —— 只能叠成标签页，作者反馈"只能拖到标签栏"。
 * 现在与 dockview 自己拖标签一致：中间叠放，四边分区。边缘带取 25%。
 */
function dropDirection(
  target: HTMLElement,
  // 只要两个坐标：React 的 DragEvent 与 DOM 的 DragEvent 是两种类型，
  // 用结构类型接收就不用为它们各写一遍。
  point: { clientX: number; clientY: number },
): 'within' | 'left' | 'right' | 'above' | 'below' {
  const rect = target.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return 'within'
  const x = (point.clientX - rect.left) / rect.width
  const y = (point.clientY - rect.top) / rect.height
  const EDGE = 0.25
  if (x < EDGE) return 'left'
  if (x > 1 - EDGE) return 'right'
  if (y < EDGE) return 'above'
  if (y > 1 - EDGE) return 'below'
  return 'within'
}

function buildDefaultLayout(api: DockviewApi) {
  // 出厂布局**不再有那四个占位格子**（作者明确说"今天/看板/清单/功能·AI 没什么用"）。
  // 有卡片就直接把卡片铺开；一张卡都没有时，只留一个空格子提示去卡片库取。
  const cards = Object.values(useInstanceStore.getState().definitions)
  if (cards.length > 0) {
    cards.forEach((definition, index) => {
      const first = api.panels[0]
      try {
        api.addPanel({
          id: definition.id,
          title: definition.title ?? definition.id,
          component: definition.type,
          position:
            first === undefined
              ? undefined
              : { referencePanel: first.id, direction: index % 2 === 1 ? 'right' : 'below' },
        })
      } catch (error) {
        console.warn('[圭表] 摆卡片失败：', definition.id, error)
      }
    })
    return
  }

  // 库里一张卡都没有（第一次装）：留一个空格子，别给四块占位板
  const only = DEFAULT_PANES[0]
  if (only !== undefined) {
    api.addPanel({
      id: only.id,
      title: only.title,
      component: only.component,
      params: toParams(only),
    })
  }
  return
}

function markSashOrientation(): void {
  for (const sash of document.querySelectorAll<HTMLElement>('.dv-sash')) {
    const rect = sash.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) continue
    sash.dataset.gbOrientation = rect.width <= rect.height ? 'v' : 'h'
  }
}

export function Workspace({
  onLayoutState,
  onApiReady,
  onEditPanel,
  scheme,
}: {
  onLayoutState: (state: LayoutState) => void
  /** 把 dockview 的 api 交给外壳（顶部工具栏要往里加卡片） */
  onApiReady?: (api: DockviewApi) => void
  /** 双击格子时回调（外壳据此打开编辑器） */
  onEditPanel?: (panelId: string, definitionId: string) => void
  /** 当前生效的明暗（外观设置算出来的），dockview 的主题档跟着它走 */
  scheme: 'light' | 'dark'
}) {
  const saveTimer = useRef<number | null>(null)
  const alive = useRef(true)
  /** dockview 的 api：拖放卡片时要拿它 addPanel */
  const apiRef = useRef<DockviewApi | null>(null)
  /** 工作区容器：标签条"靠近顶部才展开"的鼠标判定挂在这里 */
  const hostRef = useRef<HTMLDivElement | null>(null)
  // 上次真正写进库的布局"内容指纹"（不含保存时间）：内容没变就不再写、也不触发同步
  const lastFingerprint = useRef<string | null>(null)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    }
  }, [])

  /**
   * 视觉 v2：标签条静止时高度为 0，鼠标进到格子顶部 14px 才展开（`.is-hot`）。
   *
   * ⚠️ 关键坑（2026-11-27 作者实测发现）：卡片内容是 **iframe**（沙箱），鼠标移进去
   * 之后的 mousemove 只发给 iframe 自己的文档，**父文档收不到**。所以光在宿主上听
   * mousemove 是不够的 —— 光标在上沿时根本没有事件。
   *
   * 做法：给每个格子塞一条 14px 高的透明"感应带"（`.gb-zone`，DOM 子节点，盖在 iframe 上面），
   * 指针落在它上面时事件目标是这个 div（会冒泡到宿主），于是能触发。
   * 展开后（`.is-hot`）感应带隐藏，避免挡住标签本身的点击。
   *
   * 收起靠"静默计时"：鼠标进 iframe 后没有事件，450ms 无事件就收回。
   */
  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const OPEN_DELAY_MS = 90
    const CLOSE_DELAY_MS = 240
    const IFRAME_IDLE_MS = 300
    const TRIGGER_ZONE_PX = 14
    const KEEP_OPEN_ZONE_PX = 48

    let frame = 0
    let idle = 0
    let pointer: MouseEvent | null = null
    const openTimers = new WeakMap<HTMLElement, number>()
    const closeTimers = new WeakMap<HTMLElement, number>()

    const ensureZones = () => {
      for (const group of host.querySelectorAll<HTMLElement>('.dv-groupview')) {
        if (group.querySelector(':scope > .gb-zone') !== null) continue
        if (window.getComputedStyle(group).position === 'static') {
          group.style.position = 'relative'
        }
        const zone = document.createElement('div')
        zone.className = 'gb-zone'
        zone.setAttribute('aria-hidden', 'true')
        group.appendChild(zone)
      }
    }

    const cancelTimers = (group: HTMLElement) => {
      const ot = openTimers.get(group)
      if (ot !== undefined) {
        window.clearTimeout(ot)
        openTimers.delete(group)
      }
      const ct = closeTimers.get(group)
      if (ct !== undefined) {
        window.clearTimeout(ct)
        closeTimers.delete(group)
      }
    }

    const isHoveringTabBar = (group: HTMLElement): boolean => {
      const bar = group.querySelector<HTMLElement>(':scope > .dv-tabs-and-actions-container')
      return bar !== null && bar.matches(':hover')
    }

    const scheduleOpen = (group: HTMLElement) => {
      const ct = closeTimers.get(group)
      if (ct !== undefined) {
        window.clearTimeout(ct)
        closeTimers.delete(group)
      }
      if (group.classList.contains('is-hot') || openTimers.has(group)) return
      const timer = window.setTimeout(() => {
        openTimers.delete(group)
        group.classList.add('is-hot')
      }, OPEN_DELAY_MS)
      openTimers.set(group, timer)
    }

    const scheduleClose = (group: HTMLElement, delay = CLOSE_DELAY_MS) => {
      const ot = openTimers.get(group)
      if (ot !== undefined) {
        window.clearTimeout(ot)
        openTimers.delete(group)
      }
      if (!group.classList.contains('is-hot') || closeTimers.has(group)) return
      const timer = window.setTimeout(() => {
        closeTimers.delete(group)
        if (group.classList.contains('is-pinned') || isHoveringTabBar(group)) return
        group.classList.remove('is-hot')
      }, delay)
      closeTimers.set(group, timer)
    }

    const clearAll = (force = false) => {
      for (const group of host.querySelectorAll<HTMLElement>('.dv-groupview')) {
        if (!force && (group.classList.contains('is-pinned') || isHoveringTabBar(group))) continue
        cancelTimers(group)
        group.classList.remove('is-hot')
      }
    }

    // 光标移入沙箱 iframe 后父文档不再收到 mousemove：
    // 若此时指针并不停留在标签栏上，静默 IFRAME_IDLE_MS 后自然收起；
    // 若指针正停在标签栏上阅读/选择标签，则绝不自动收起。
    const touchIdle = () => {
      window.clearTimeout(idle)
      idle = window.setTimeout(() => clearAll(false), IFRAME_IDLE_MS)
    }

    const apply = () => {
      frame = 0
      const event = pointer
      if (event === null) return
      for (const group of host.querySelectorAll<HTMLElement>('.dv-groupview')) {
        const rect = group.getBoundingClientRect()
        const insideX = event.clientX >= rect.left && event.clientX <= rect.right
        const opened = group.classList.contains('is-hot')
        const limitY = opened ? KEEP_OPEN_ZONE_PX : TRIGGER_ZONE_PX
        const near = insideX && event.clientY >= rect.top && event.clientY <= rect.top + limitY
        if (near || (opened && isHoveringTabBar(group))) {
          scheduleOpen(group)
        } else {
          scheduleClose(group)
        }
      }
    }

    const onMove = (event: MouseEvent) => {
      pointer = event
      touchIdle()
      if (frame === 0) frame = window.requestAnimationFrame(apply)
    }

    const onLeave = () => {
      window.clearTimeout(idle)
      clearAll(true)
    }

    const pin = (event: Event) => {
      const target = event.target as HTMLElement | null
      target?.closest('.dv-groupview')?.classList.add('is-pinned')
    }

    const unpin = () => {
      for (const group of host.querySelectorAll<HTMLElement>('.dv-groupview.is-pinned')) {
        group.classList.remove('is-pinned')
      }
    }

    // dockview 新建分组时补感应带（也覆盖"恢复布局"后一次性建出来的那些）
    ensureZones()
    const observer = new MutationObserver(() => ensureZones())
    observer.observe(host, { childList: true, subtree: true })

    host.addEventListener('mousemove', onMove)
    host.addEventListener('mouseleave', onLeave)
    host.addEventListener('dragstart', pin)
    document.addEventListener('dragend', unpin)
    window.addEventListener('blur', unpin)
    return () => {
      observer.disconnect()
      window.clearTimeout(idle)
      if (frame !== 0) window.cancelAnimationFrame(frame)
      for (const group of host.querySelectorAll<HTMLElement>('.dv-groupview')) {
        cancelTimers(group)
      }
      host.removeEventListener('mousemove', onMove)
      host.removeEventListener('mouseleave', onLeave)
      host.removeEventListener('dragstart', pin)
      document.removeEventListener('dragend', unpin)
      window.removeEventListener('blur', unpin)
    }
  }, [])

  function report(state: LayoutState) {
    if (alive.current) onLayoutState(state)
  }

  /** 防抖后把当前布局写进库（**内容没变就不写**）。 */
  function scheduleSave(api: DockviewApi) {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      const layout = api.toJSON()
      // **空布局不写库**：把面板全关掉之后，dockview 会给出一个 0 面板的布局，
      // 一旦存下来，下次启动就是空工作台（实测踩到：卡片"消失"，布局 JSON 里连 grid 都没有）。
      // 想清空工作台可以从卡片库重新摆，但绝不能因为"关光了"就把上一次的好布局覆盖掉。
      if (api.panels.length === 0) {
        console.warn('[圭表] 当前没有任何面板，跳过保存布局')
        return
      }
      const fingerprint = workspaceFingerprint(layout)
      // 挂载、窗口尺寸变化都会让 dockview 重算布局。内容没变就别写库——
      // 否则每次都标脏、触发一次整库自动上传（实测每次启动传 11992 字节）。
      if (fingerprint === lastFingerprint.current) return

      const json = serializeWorkspace(layout, Math.round(Date.now() * 1000))
      writeStoredLayout(json, WORKSPACE_VERSION)
        .then(() => {
          lastFingerprint.current = fingerprint
          // 布局也是用户的数据：真的变了，就让自动同步安排一次上传
          requestAutoSync()
        })
        .catch((error: unknown) => {
          // 保存失败**要看得见**：悄悄失败＝用户以为布局存住了，下次开却是旧的
          report({ kind: 'save-failed', message: String(error) })
        })
    }, SAVE_DEBOUNCE_MS)
  }

  function handleReady(event: DockviewReadyEvent) {
    const api = event.api
    apiRef.current = api
    onApiReady?.(api)

    // 订阅建在生命周期里、只建一次（旧项目教训：在 build 里订阅 → 无限重订阅）
    api.onDidLayoutChange(() => {
      scheduleSave(api)
      window.requestAnimationFrame(markSashOrientation)
    })

    void (async () => {
      let raw: string | null = null
      try {
        raw = await readStoredLayout()
      } catch (error) {
        report({ kind: 'unavailable', message: String(error) })
        buildDefaultLayout(api)
        return
      }

      if (raw === null) {
        report({ kind: 'default' })
        buildDefaultLayout(api)
        placeExistingCards(api)
        markSashOrientation()
        scheduleSave(api) // 首次启动：把出厂布局也存下来
        return
      }

      const parsed = parseWorkspace(raw, KNOWN_COMPONENTS)
      if (parsed.ok) {
        try {
          // core 层不认识 dockview 的类型（分层纪律），这里是唯一一次转换
          api.fromJSON(parsed.workspace.layout as unknown as SerializedDockview)
          // 恢复出来一个**空**布局（历史遗留的坏数据）：别让用户对着空窗口发呆，
          // 直接把库里现有的卡片摆回默认布局里。
          if (api.panels.length === 0) {
            buildDefaultLayout(api)
            placeExistingCards(api)
            markSashOrientation()
            // 清空上次指纹，确保 scheduleSave 真的把修复后的布局落盘（不能先写新指纹再保存）
            lastFingerprint.current = null
            report({ kind: 'fallback', reason: 'bad-layout-shape' })
            scheduleSave(api)
            return
          }

          // 外壳改造：左栏从停靠树搬到了窗口外壳（ui/SideRail），
          // 老布局里那格 `nav` 就成了"多出来的一列" —— 恢复后把它关掉。
          // 关闭会让布局变化事件把它从库里也抹掉，所以下次存库就干净了。
          const legacyNav = api.getPanel('nav')
          if (legacyNav) legacyNav.api.close()
          markSashOrientation()
          // **几何检查**：坏布局可能把格子压成一条缝（实测遇到 100px 宽、窗口 1200px），
          // 那时标签页其实都在、只是窄到看不见，用户会以为"卡片全没了"。
          // 判据：所有格子加起来的宽度不到工作区的一半，就当这个布局坏了。
          window.requestAnimationFrame(() => {
            const host = document.querySelector<HTMLElement>(".workspace")
            const groups = Array.from(document.querySelectorAll<HTMLElement>(".dv-groupview"))
            if (host === null || groups.length === 0) return
            const covered = groups.reduce((sum, group) => sum + group.getBoundingClientRect().width, 0)
            if (covered < host.getBoundingClientRect().width * 0.4) {
              console.warn("[圭表] 布局被压成一条缝，重建默认布局", { covered, hostWidth: host.getBoundingClientRect().width })
              api.clear()
              buildDefaultLayout(api)
              placeExistingCards(api)
              lastFingerprint.current = null
              report({ kind: "fallback", reason: "bad-layout-shape" })
              scheduleSave(api)
            }
          })

          // 记下"恢复之后 dockview 实际长什么样"：挂载时它会按窗口大小重算尺寸，
          // 以这一刻为准，后面同样的重复布局事件就不会被当成"用户改了布局"
          lastFingerprint.current = workspaceFingerprint(api.toJSON())
          report({ kind: 'restored' })
          return
        } catch (error) {
          console.warn('[圭表] 校验过了但 dockview 不认：', error)
          report({ kind: 'fallback', reason: 'bad-layout-shape' })
        }
      } else {
        report({ kind: 'fallback', reason: parsed.reason })
      }

      // 读不懂 → 回默认，并且**把坏数据覆盖掉**，免得每次启动都踩一遍
      buildDefaultLayout(api)
      scheduleSave(api)
    })()
  }

  return (
    <div
      className="workspace"
      ref={hostRef}
      // 从底部卡片库拖过来的卡片：落在哪个格子里就放进哪个格子
      // 双击格子 = 改这张卡（比"设置 → 编辑这张卡"顺手）
      onDoubleClick={(event) => {
        const api = apiRef.current
        if (api === null || onEditPanel === undefined) return
        const target = event.target as HTMLElement
        // 多标签组里优先命中该组当前激活的标签，而不是永远取第一个面板
        const group = api.groups.find((candidate) => candidate.element.contains(target))
        const panel = group?.activePanel ?? group?.panels[0]
        if (panel === undefined) return
        onEditPanel(panel.id, definitionIdOfPanel(panel.id, panel.params))
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(CARD_DRAG_TYPE)) {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={(event) => {
        const id = event.dataTransfer.getData(CARD_DRAG_TYPE)
        const api = apiRef.current
        if (id === "" || api === null) return
        event.preventDefault()
        const definition = useInstanceStore.getState().definitions[id]
        if (definition === undefined) return

        // 找到落点所在的那个分组当前激活面板（找不到就放到第一个格子旁边）
        const target = event.target as HTMLElement
        const targetGroup = api.groups.find((group) => group.element.contains(target))
        const host = targetGroup?.activePanel ?? targetGroup?.panels[0] ?? api.panels[0]
        const direction =
          host === undefined ? 'within' : dropDirection(host.group.element as HTMLElement, event)

        // 拖进来就是"再放一份"：每次新建实例（D-175）
        api.addPanel({
          id: newPanelId(id),
          title: definition.title ?? id,
          component: definition.type,
          params: { definitionId: id },
          position: host === undefined ? undefined : { referencePanel: host.id, direction },
        })
      }}
    >
      <DockviewReact theme={themeFor(scheme)} components={PANE_COMPONENTS} onReady={handleReady} />
    </div>
  )
}
