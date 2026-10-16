# src/ui —— React 界面层

**放什么**：React 组件、停靠外壳、组件目录实现（`docs/00-需求与方案.md` §8）。
**绝对不要放**：直接查库、持久化、`invoke` 调用（走 `src/shell`）。

规则：**只展示与发事件**；所有视觉值取自 `src/styles` 的令牌，不写死颜色/字号/间距（V-1）。

现状（第 3 步）：`App.tsx`（外壳：顶栏 ＋ 工作区 ＋ 状态条）、
`Workspace.tsx`（dockview 停靠外壳）、`StatusBar.tsx`（刻度尺 ＋ 读数）、
`panels/PlaceholderPane.tsx`（占位面板；第 5 步换成组件目录）。
