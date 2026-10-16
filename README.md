# 圭表 GuiBiao

> **以你的每一天为刻度。**
> 一个只服务作者一个人的本地优先「个人工作台」。

窗口内可自由分区（分割 + 标签页堆叠），每个格子里放一个组件；组件、数据绑定与样式由作者本人（以及 AI）自行构造。
Windows 桌面先发，iPhone 之后（同一份前端）。

---

## 现在是什么状态

**正在换栈重建**（2026-10-13）。

- 旧版是 **Flutter** 桌面应用，M0 阶段（本地库/同步/托盘/打包）已完成并验证；
- 因为需要一个 Flutter 给不了的能力——**用户与 AI 自造 HTML/CSS 组件**——已换栈到 **Tauri 2 + React + TypeScript**；
- 旧实现完整冻结在 git tag **`m0-flutter-freeze`**，文档与可移植参考代码归档在 [`docs/legacy/`](docs/legacy/)；
- **服务器侧不用重做**：[`deploy/`](deploy/)（MinIO + nginx + certbot）已在腾讯云跑通，与客户端语言无关；
- **M0′ 已达成**（2026-10-16）：窗口「圭表」；dockview 三栏停靠 ＋ **布局持久化**（关掉重开还在，
  库里的 JSON 改坏也能照常打开、回退默认）；本地 SQLite 读写（迁移 0001/0002）；
  **组件目录 ＋ 指标卡**（「距离考研 N 天」「待办任务 N 条」，组件只声明 `data`、自己不查库）。
  实拍证据在 [`docs/evidence/m0/`](docs/evidence/m0/)，过程记在 [`docs/学习日志.md`](docs/学习日志.md)。
- 命令：`pnpm test`（Vitest，core 层 35 个用例）｜`pnpm build`（tsc ＋ vite）｜`pnpm tauri dev`。
- 开发小工具：`python tools/inspect-db.py`（独立核对数据库）｜`node tools/cdp-eval.mjs --click "…"`
  （在运行中的窗口里触发真实点击，WebView2 的 DOM 不给 UI Automation）。

- **M1′ 进行中**（2026-10-16/17）：**组件目录 4/8**（指标卡 / 进度 / 倒计时 / 文本）＋
  **统一的「＋ 新建」**＋ **添加/编辑组件入口**（改标签、改取数、写表达式带实时校验、删除走软删除）。
  加一种组件只需动三处：core 的枚举、目录表里一行、core 的出厂默认值——格子渲染器与编辑器不用改。
  证据在 [`docs/evidence/m1/`](docs/evidence/m1/)。还差：列表/表格这类**多行数据**组件、
  日历与按钮（规格 §5.3 剩的 4 个），以及 `data` 绑定从"一个数"升级成"一份查询"。
- 命令：`pnpm test`（Vitest，core 层 69 个用例）｜`pnpm build`（tsc ＋ vite）｜`pnpm tauri dev`。
- 开发小工具：`python tools/inspect-db.py`（独立核对数据库）｜`node tools/cdp-eval.mjs --file tools/probes/xxx.js`
  （在运行中的窗口里触发真实操作；WebView2 的 DOM 不给 UI Automation，CDP 是唯一路子）。

**下一步**：M1′ 剩下一半——列表 / 表格（**多行数据**，`data` 绑定升级成"带过滤/排序的查询"），
然后日历与按钮；做完 M1′ 的验收才成立：**不改一行代码，能造出一个卡片并绑上自己的数据**。
新对话直接用 [`docs/开工Prompt.md`](docs/开工Prompt.md) 里的 prompt 开场。

---

## 文档导航

| 文档 | 作用 |
|---|---|
| [AGENTS.md](AGENTS.md) | ★ 给编码 agent 的工作指令（约束、教学伴读模式、安全边界、旧项目教训） |
| [docs/00-需求与方案.md](docs/00-需求与方案.md) | ★ 需求与方案基线（唯一需求来源） |
| [docs/10-Tauri-学习路线.md](docs/10-Tauri-学习路线.md) | 跟着项目学 Tauri 的路线（每步一个新概念） |
| [docs/学习日志.md](docs/学习日志.md) | 边做边记：学到的概念、验证过的命令、未解的疑问 |
| [docs/开工Prompt.md](docs/开工Prompt.md) | 新对话开场用的 prompt |
| [docs/adr/](docs/adr/) | 架构决策记录 |
| [docs/legacy/](docs/legacy/) | 旧 Flutter 项目存档（规格 / ADR / 证据 / 参考代码） |
| [deploy/](deploy/) | 服务器侧：MinIO + 反向代理（已跑通） |

---

## 技术栈

| 层 | 选型 |
|---|---|
| 外壳 | Tauri 2（系统 WebView；Windows 上是 WebView2） |
| 前端 | React + TypeScript + Vite |
| 停靠布局 | dockview |
| 数据库 | SQLite（Rust 侧访问，唯一事实来源） |
| 状态 | Zustand |
| 测试 | Vitest + Playwright + Rust 单测 |
| 同步 | 对象存储快照 + ETag 条件写（复用旧项目已验证的协议） |

**本机环境**（已确认）：Rust 1.96 · Node 22.19 · pnpm 11.20 · WebView2 155 · VS2022 17.14（含 C++ 工具链）。

---

## 它不是什么

不是插件市场，不是主题市场，不是多用户协作产品，不是官方托管服务；
也不是"日程管理软件"或"某个开源产品的替代品"。

---

## 许可

Apache-2.0（见 [LICENSE](LICENSE)）。仓库当前**私有**，许可证是为将来开源预留。
**代码与文案里不要声称"这是开源项目"。**
