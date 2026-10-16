import { DockviewReact, themeDark, themeLight } from 'dockview-react'
import type {
  DockviewApi,
  DockviewReadyEvent,
  DockviewTheme,
  IDockviewReactProps,
} from 'dockview-react'
import { DEFAULT_PANES } from '../core/layout'
import type { PaneSpec } from '../core/layout'
import { PlaceholderPane } from './panels/PlaceholderPane'
import './Workspace.css'

/**
 * 我们的主题：借用 dockview 内置亮/暗档的**行为**设置（间距、拖拽指示样式…），
 * 配色交给 `.gb-dock` 这一层接到我们的令牌上（见 src/styles/dockview-theme.css）。
 * 不这么做，界面里就会混进 dockview 自带的调色板（违反 V-1/V-2）。
 */
const prefersDark =
  typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches

const GUIBIAO_THEME: DockviewTheme = {
  ...(prefersDark ? themeDark : themeLight),
  name: 'guibiao',
  className: 'gb-dock',
  gap: 0,
  dndTabIndicator: 'line',
}

/** 组件目录的雏形：`component` 名字 → 渲染器。第 5 步会长成真正的组件目录。 */
const PANE_COMPONENTS: IDockviewReactProps['components'] = {
  pane: PlaceholderPane,
}

function toParams(pane: PaneSpec): { title: string; note: string } {
  return { title: pane.title, note: pane.note }
}

/**
 * 把 `DEFAULT_PANES` 这份**数据**翻译成 dockview 的调用。
 * 注意这里没有 if/else 描述"界面长什么样"——长什么样完全由数据决定。
 */
function buildDefaultLayout(api: DockviewApi) {
  for (const pane of DEFAULT_PANES) {
    if (pane.placement.kind === 'root') {
      api.addPanel({
        id: pane.id,
        title: pane.title,
        component: pane.component,
        params: toParams(pane),
      })
      continue
    }

    const { reference } = pane.placement
    const direction =
      pane.placement.kind === 'stack'
        ? 'within' // 挤进同一格 → 变成标签页
        : pane.placement.kind === 'below'
          ? 'below'
          : 'right'

    api.addPanel({
      id: pane.id,
      title: pane.title,
      component: pane.component,
      params: toParams(pane),
      position: { referencePanel: reference, direction },
      // 叠进去的第二个标签页不抢焦点，否则「今天」会被「看板」顶掉
      inactive: pane.placement.kind === 'stack',
    })
  }

  // 出厂比例：拖过一次之后就以用户拖的为准。`size` 是宽还是高，看它是怎么分出来的。
  for (const pane of DEFAULT_PANES) {
    if (pane.size === undefined) continue
    const panelApi = api.getPanel(pane.id)?.api
    if (!panelApi) continue
    panelApi.setSize(pane.placement.kind === 'below' ? { height: pane.size } : { width: pane.size })
  }
}

export function Workspace() {
  return (
    <div className="workspace">
      <DockviewReact
        theme={GUIBIAO_THEME}
        components={PANE_COMPONENTS}
        onReady={(event: DockviewReadyEvent) => buildDefaultLayout(event.api)}
      />
    </div>
  )
}
