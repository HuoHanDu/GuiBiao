import { create } from 'zustand'
import type { ComponentDefinition } from '../core/component'
import {
  DEFINITION_FAILURE_TEXT,
  createSeedMetricDefinition,
  parseDefinition,
} from '../core/component'
import { loadDefinitions, writeStoredDefinition, deleteStoredDefinition } from '../shell/tauri'

/**
 * 工作台里的**组件实例**（第 5 步引入 Zustand）。
 *
 * 为什么不放在 React 的 useState 里：定义要被三处同时看见——格子的渲染器、
 * 顶部工具栏（新建）、以及将来 AI 生成的变更卡片。用一份共享状态比层层传 props 清楚。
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

  hydrate: (knownTypes: readonly string[]) => Promise<void>
  upsert: (definition: ComponentDefinition) => void
  remove: (id: string) => void
  bumpRefresh: () => void
}

export const useInstanceStore = create<InstanceState>((set) => ({
  definitions: {},
  skipped: [],
  saveError: null,
  refreshTick: 0,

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

      // 首次启动（库里一条定义都没有）：播种一张倒计时卡，工作区不该是空的。
      // 只在"一条都没有"时播——否则用户删掉的东西会被一次次复活。
      if (raw.length === 0) {
        const seed = createSeedMetricDefinition()
        definitions[seed.id] = seed
        await writeStoredDefinition(JSON.stringify(seed))
      }

      set({ definitions, skipped, saveError: null })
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

    writeStoredDefinition(JSON.stringify(definition)).catch((error: unknown) => {
      set({ saveError: String(error) })
    })
  },

  bumpRefresh() {
    set((state) => ({ refreshTick: state.refreshTick + 1 }))
  },

  /** 删一份定义：内存里先拿掉（界面立刻变），再让 Rust 侧软删除。 */
  remove(id) {
    set((state) => {
      const definitions = { ...state.definitions }
      delete definitions[id]
      return { definitions, saveError: null }
    })

    deleteStoredDefinition(id).catch((error: unknown) => {
      set({ saveError: String(error) })
    })
  },
}))
