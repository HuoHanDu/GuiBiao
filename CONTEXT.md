# CONTEXT.md — 术语与分层（只做入口，不复制需求）

> 需求与设计细节全在 [`docs/00-需求与方案.md`](docs/00-需求与方案.md)。本文件只回答两件事：
> **这些词是什么意思**、**代码该放哪一层**。

---

## 术语表

| 术语 | 含义 |
|---|---|
| **工作区 Workspace** | 一整套布局（可有多套，如"学习模式/开发模式"） |
| **分割 Split** | 工作区树里的容器：横向或纵向，带各子项占比 |
| **面板堆叠 TabStack** | 一个格子里堆多个面板（浏览器式标签） |
| **面板 Pane** | 标签页里的一格，内含**一个组件实例** |
| **组件 Component** | 能显示数据的方块（指标卡、列表、表格、日历…） |
| **组件定义 ComponentDefinition** | 组件的**数据**描述：type + props + data 绑定 + style 覆盖 |
| **数据源 DataSource / 数据绑定 DataBinding** | 组件从哪取数（本地表 + 过滤/排序 + 聚合/表达式） |
| **表达式 Expr** | 沙箱内求值的小公式；**不是脚本**，禁止 `eval` |
| **组件目录 Catalog** | 编译期写死的"类型 → 渲染器"表。**不是插件系统** |
| **沙箱组件 Sandboxed Component** | 用户/AI 写的 HTML/CSS，跑在无同源权限的 iframe 里 |
| **令牌 Token** | 颜色/字号/间距的唯一来源（`src/styles`） |
| **快照 Snapshot** | 同步单位：整库序列化成一份 JSON，带格式与 schema 版本 |

---

## 分层（写代码前先看这张表）

| 目录 | 放什么 | **绝对不要放** |
|---|---|---|
| `src/core/` | 纯 TypeScript：领域模型、表达式求值、同步协议、布局树与校验 | React、Tauri API、SQLite、`window` |
| `src/data/` | SQLite 访问、迁移、仓储（**只有这里碰数据库**） | UI 逻辑、领域规则 |
| `src/shell/` | Tauri 命令的前端封装（`invoke` 的类型化包装） | 业务规则 |
| `src/ui/` | React 组件、停靠外壳、组件目录实现（**只展示与发事件**） | 直接查库、持久化 |
| `src/styles/` | design token（**唯一视觉值来源**） | 组件里写死颜色/字号 |
| `src-tauri/` | Rust：命令、SQLite、托盘、通知、窗口、沙箱桥 | 领域逻辑（那属于 `src/core` 的结论） |

**一句话判据**：能不能在没有窗口、没有数据库的情况下单测？能 → 它属于 `core`。

---

## 命名约定

- TypeScript：类/接口 `PascalCase`，函数与变量 `camelCase`，常量 `SCREAMING_SNAKE_CASE`；
- 数据库：表名与列名 `snake_case`，**表名用单数**（`task` / `event` / `area` / `component`）；
- 时间列一律以 `_us` 结尾（整数微秒），如 `created_at_us`、`due_at_us`；
- 软删除三件套：`created_at_us` / `updated_at_us` / `deleted_at_us`（NULL = 未删除）。

---

## 三条最容易写反的约定

1. **组件不查库**：组件只能通过 `data` 绑定声明取数，由数据层统一查询（否则缓存/离线/同步全做不了）。
2. **布局坏了要能开**：布局是偏好不是数据，解析失败一律回退默认布局。
3. **自定义组件永远在沙箱里**：不给 `allow-same-origin`、不给直连数据库的能力。
