# src/core —— 纯 TypeScript 领域层（占位）

**放什么**：领域模型、表达式求值、同步协议、布局树与校验（`docs/00-需求与方案.md` §8）。
**绝对不要放**：`react`、`@tauri-apps/*`、SQLite 驱动、任何 `window` / DOM API。

**一句话判据**：能不能在"没有窗口、没有数据库"的情况下单测？能 → 它属于这里。

现状：`layout.ts`（默认工作区的数据描述，第 3 步）、
`workspace.ts` ＋ `workspace.test.ts`（布局快照的校验/序列化，第 4 步）、
`component.ts` ＋ `dates.ts`（组件契约与日期算术，第 5 步）、
`expr/`（自写表达式求值器：tokenizer → parser → evaluator ＋ 函数白名单，第 6 步）。
