import { create } from 'zustand'
import type { ComponentDefinition } from '../core/component'
import {
  DEFINITION_FAILURE_TEXT,
  DEFINITION_VERSION,
  parseDefinition,
} from '../core/component'
import { SEED_CARD_ID } from '../core/layout'
import * as shell from '../shell/tauri'
import {
  deleteStoredDefinition,
  loadDefinitions,
  readTableSchema,
  writeStoredDefinition,
} from '../shell/tauri'
import type { TableSchema } from '../shell/tauri'
import { requestAutoSync } from './sync-bridge'

/**
 * 待办对话框要显示哪一种（M1′ 写入闭环）。
 *
 * 为什么放进 store 而不是某个组件的 state：**发起方是卡片里的行操作**（列表每行的 ✎ / ✕），
 * 而对话框归外壳渲染——中间隔着组件边界，用共享状态最省事，也保证同一时刻只有一个对话框。
 */
export type TaskDialog =
  | { kind: 'new' }
  | { kind: 'edit'; id: string; title: string; dueAtUs: number | null }
  | { kind: 'delete'; id: string; title: string }

/**
 * 首次启动播种的那张**欢迎卡**。
 *
 * 为什么是沙箱卡片：内置组件已经收缩成三种，沙箱是主力形态；
 * 拿它当默认也顺便说明"卡片就是一段 HTML"。正文只用外壳注入的默认样式
 * （`gb-value` / `gb-muted`），所以明暗主题自动跟随，不用写死任何颜色。
 */
function createSeedWelcomeDefinition(): ComponentDefinition {
  return {
    id: SEED_CARD_ID,
    type: 'sandbox',
    title: '欢迎',
    props: {
      html: `<h1>圭表</h1>
<p class="gb-muted">这是你的个人工作台，数据全在本机。</p>
<p>内置组件只剩三种：<strong>HTML 卡片</strong>（想画什么自己写）、<strong>复合卡片</strong>（一张卡里摆几块）、<strong>文本</strong>（随手标注）。</p>
<p class="gb-value">3</p>
<p class="gb-muted">种就够用了，其余形态都能用 HTML 卡片写出来。左栏「＋」新建卡片，或者打开「卡」库把收起来的卡放回来。</p>`,
    },
    data: [],
    version: DEFINITION_VERSION,
  }
}

/**
 * 工作台里的**组件实例**（第 5 步引入 Zustand）。
 *
 * 为什么不放在 React 的 useState 里：定义要被三处同时看见——格子的渲染器、
 * 顶部工具栏（新建）、编辑器。用一份共享状态比层层传 props 清楚。
 *
 * 它只管"有哪些组件、长什么样"；**取数不在这里**（那是 src/data 的活，
 * 组件只拿 data 声明，见规格 §5.2）。
 */
type InstanceState = {
  definitions: Record<string, ComponentDefinition>
  /** 读库时被跳过的定义（读不懂的）——显示在状态条上，不静默 */
  skipped: string[]
  /** 最近一次落库/读库失败的原因 */
  saveError: string | null
  /** 「重新读一次」时 +1：卡片据此重新取数 */
  refreshTick: number
  /** Rust 给的"能查哪些表、每张表有哪些列"（编辑器的下拉框用它） */
  schema: TableSchema | null
  /** 当前要显示的待办对话框（null = 没有） */
  taskDialog: TaskDialog | null

  hydrate: (knownTypes: readonly string[]) => Promise<void>
  hydrateSchema: () => Promise<void>
  upsert: (definition: ComponentDefinition) => void
  remove: (id: string) => void
  bumpRefresh: () => void
  openTaskDialog: (dialog: TaskDialog) => void
  closeTaskDialog: () => void
}

export const useInstanceStore = create<InstanceState>((set) => ({
  definitions: {},
  skipped: [],
  saveError: null,
  refreshTick: 0,
  schema: null,
  taskDialog: null,

  /** 启动时从库里把所有定义读回来，逐条校验；读不懂的跳过并记账。 */
  async hydrate(knownTypes) {
    try {
      const raw = await loadDefinitions()
      const definitions: Record<string, ComponentDefinition> = {}
      const skipped: string[] = []

      for (const text of raw) {
        const parsed = parseDefinition(text, knownTypes)
        if (parsed.ok) definitions[parsed.definition.id] = parsed.definition
        else skipped.push(DEFINITION_FAILURE_TEXT[parsed.reason])
      }

      // 首次启动（**从没播过种** 且 库里一条定义都没有）：播一张欢迎卡，工作区不该是空的。
      //
      // 为什么要记一个标记：原来只看"库里空不空"，于是把卡片全删掉之后，下次启动它又被播回来——
      // 用户想清空都清不空（实测踩到：删了 30 张，重启后又冒出一张）。
      // 现在用 setting 里的 library.seeded 记"播过了"，从此不再复活。
      if (raw.length === 0) {
        const seeded = (await shell.readSettings())['library.seeded']
        if (seeded === undefined) {
          const seed = createSeedWelcomeDefinition()
          definitions[seed.id] = seed
          await writeStoredDefinition(JSON.stringify(seed))
        }
        await shell.writeSetting('library.seeded', '1')
      }

      set({ definitions, skipped, saveError: null })
    } catch (error) {
      set({ saveError: String(error) })
    }
  },

  /** 问 Rust 要表结构（一次就够）。拿不到不影响用，只是编辑器的下拉框会空着。 */
  async hydrateSchema() {
    try {
      set({ schema: await readTableSchema() })
    } catch (error) {
      set({ saveError: String(error) })
    }
  },

  /** 新增/更新一份定义：先改内存（界面立刻变），再落库（失败要看得见）。 */
  upsert(definition) {
    set((state) => ({
      definitions: { ...state.definitions, [definition.id]: definition },
      saveError: null,
    }))

    writeStoredDefinition(JSON.stringify(definition))
      .then(() => requestAutoSync())
      .catch((error: unknown) => {
        set({ saveError: String(error) })
      })
  },

  bumpRefresh() {
    set((state) => ({ refreshTick: state.refreshTick + 1 }))
    // 这里被调用的时机基本等于"刚刚写过库"（新建/改/删待办、恢复数据……），
    // 所以自动同步挂在这里，比让每个界面自己记得调可靠。
    requestAutoSync()
  },

  /** 打开一个待办对话框（新建 / 修改 / 删除）。发起方可以是工具栏，也可以是卡片里的行操作。 */
  openTaskDialog(dialog) {
    set({ taskDialog: dialog })
  },

  closeTaskDialog() {
    set({ taskDialog: null })
  },

  /** 删一份定义：内存里先拿掉（界面立刻变），再让 Rust 侧软删除。 */
  remove(id) {
    set((state) => {
      const definitions = { ...state.definitions }
      delete definitions[id]
      return { definitions, saveError: null }
    })

    deleteStoredDefinition(id)
      .then(() => requestAutoSync())
      .catch((error: unknown) => {
        set({ saveError: String(error) })
      })
  },
}))
