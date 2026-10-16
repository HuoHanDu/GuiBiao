# src/ui —— React 界面层

**放什么**：React 组件、停靠外壳、组件目录实现（`docs/00-需求与方案.md` §8）。
**绝对不要放**：直接查库、持久化、`invoke` 调用（走 `src/shell`）。

规则：**只展示与发事件**；所有视觉值取自 `src/styles` 的令牌，不写死颜色/字号/间距（V-1）。

现状（第 5 步）：`App.tsx`（外壳：顶栏＋工具栏 ＋ 工作区 ＋ 状态条）、
`Workspace.tsx`（dockview 停靠外壳 ＋ 布局存取）、`StatusBar.tsx`（刻度尺 ＋ 读数）、
`state.ts`（Zustand：组件实例定义）、
`components/`（`registry.ts` 组件目录 ＋ `MetricCard` 展示 ＋ `MetricPane` 格子渲染器）、
`panels/PlaceholderPane.tsx`（占位面板）。
