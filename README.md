# 圭表 GuiBiao

> **以你的每一天为刻度。**
> 一个只服务作者一个人的本地优先「个人工作台」。

窗口内可自由分区（分割 + 标签页堆叠），每个格子里放一个组件；组件、数据绑定与样式由作者本人（以及 AI）自行构造。
Windows 桌面先发，iPhone 之后（同一份前端）。

---

## 现在是什么状态

**正在换栈重建**（2026-10-13 起）。

- 旧版是 **Flutter** 桌面应用，M0 阶段（本地库/同步/托盘/打包）已完成并验证；
  因为需要一个 Flutter 给不了的能力——**用户与 AI 自造 HTML/CSS 组件**——已换栈到 **Tauri 2 + React + TypeScript**；
  旧实现完整冻结在 git tag **`m0-flutter-freeze`**，文档与可移植参考代码归档在 [`docs/legacy/`](docs/legacy/)。
- **服务器侧不用重做**：[`deploy/`](deploy/)（MinIO + nginx + certbot）已在腾讯云跑通，与客户端语言无关。
- **M0′ 已达成**（2026-10-16）：窗口「圭表」＋ dockview 三栏停靠 ＋ **布局持久化**
  （关掉重开还在；库里的 JSON 改坏也能照常打开、回退默认）＋ 本地 SQLite 读写 ＋ 组件目录与指标卡。
  证据在 [`docs/evidence/m0/`](docs/evidence/m0/)。
- **M1′ 已达成**（2026-10-18）：**组件目录 8/8**（指标卡 / 进度 / 倒计时 / 文本 / 列表 / 表格 / 日历 / 按钮）＋
  统一的「＋ 新建」＋ 添加/编辑组件入口（改标签、改取数、写表达式带实时校验、删除走软删除）＋
  **`data` 绑定升级成"一份查询"**（表 ＋ 列 ＋ 命名过滤 ＋ 排序 ＋ 条数 ＋ **时间窗口**，名字全部过 Rust 白名单）＋
  **视图状态**（表格点表头排序、日历翻月，都不落库）＋ **写入闭环**（「＋ 待办」录入、列表行内改/删/勾完成；
  读写分两条路：组件只发意图，外壳执行并刷新；不可逆的操作要确认）＋ **动作是数据**（按钮只申请预设动作）。
  加一种组件只需动三处：core 的枚举、目录表里一行、core 的出厂默认值——格子渲染器与编辑器不用改。
  证据在 [`docs/evidence/m1/`](docs/evidence/m1/)。
- **M2′ 已达成**（2026-10-19）：**同步**——协议不变（整库快照 ＋ 对象存储 ＋ **ETag 条件写**），
  把旧 Flutter 实现移植成 TS：**SigV4 签名**（AWS 官方测试向量**逐字符**验证）＋ S3 条件写
  （对真服务器六步全绿，含真实 **412** 冲突）＋ 快照编解码 ＋ 同步编排（"远端变了就不许上传"已单测钉死）
  ＋ Rust 侧迁移 `0003_sync_state` / 导出 / 恢复 / 写命令自动标脏 ＋ App 内「☁ 同步」面板。
  **验收：换一台电脑（空库＋同一份程序）恢复出 15 个标签、10 个组件、7 条待办**——
  证据 [`docs/evidence/m2/`](docs/evidence/m2/)，服务器 `https://guibiao.huohandu.cn`（桶 `guibiao`）。
  **同步是自动的**：改完等一下（防抖 4 秒）就传上去；启动时只**读**一次远端、报告有没有新版本
  （**绝不自动下载**——替换你正看着的库是危险动作）；启动时若本地还有未上传的改动会补传。
  远端也被改过时**自动停手**，去「☁ 同步」面板人工处理。
- **M3′ 进行中**（2026-10-19）：**变更卡片**——提案（一份 `ComponentDefinition` JSON）
  先变成人能读的 diff（"会改哪几处、旧值 → 新值、落到哪个格子"），**你点确认才落库**
  （实测"确认之前定义数一个都没变"）。目前提交提案靠工具栏「✦ 提案」粘贴；
  接 AI 是下一步——AI 产出的正是同一种 JSON，走同一条路。
  证据 [`docs/evidence/m3/`](docs/evidence/m3/)。
- **外壳**（2026-10-19）：**无边框窗口**（自绘标题条：一枚「圭」印 ＋ 一排只有图标的动作 ＋
  右上窗口三键）＋ **可伸缩左栏**（收起 48px 只留汉字 今/板/单/AI，展开 200px 带名字）。
  无边框的代价补齐了：8 条不可见的缩放热区调 `startResizeDragging`，双击标题条最大化。
  **做不到**像 Obsidian 那样一条通栏的顶部标签栏（dockview 的标签条归各自分格）。
  证据 [`docs/evidence/shell-ui/`](docs/evidence/shell-ui/)，决定记在规格 §17 D-113。
- 命令：`pnpm test`（Vitest，core 层 **191** 个用例，含 **AWS 官方 SigV4 测试向量**）｜
  `cargo test`（Rust 14 个用例）｜`pnpm build`（tsc ＋ vite）｜`pnpm tauri dev`。
- 同步联调（默认跳过，要显式开）：把凭据放仓库根 `.sync-credentials.json`（**已 gitignore**），
  然后 `$env:GB_S3_IT='1'; pnpm vitest run src/core/sync/s3.integration.test.ts`
  —— 对真 MinIO 跑六步：HEAD → PUT → 条件写 → 过期条件写必 412 → GET。
  产品里凭据走应用数据目录的 `sync-credentials.json`（DPAPI 是 M3′ 的事）。
- 开发小工具：`python tools/inspect-db.py`（独立核对数据库）｜
  `node tools/cdp-eval.mjs --file tools/probes/xxx.js`（在运行中的窗口里跑真实操作；
  WebView2 的 DOM 不给 UI Automation，CDP 是唯一路子）｜
  `node tools/cdp-drag.mjs --tab 进度 --onto 导航 --where below`（**用真输入拖一个标签**并打印布局树变化）｜
  `GB_DB_PATH=<临时目录> guibiao.exe`（把应用当成"另一台电脑"，空库验换机恢复；
  第二个实例还要 `WEBVIEW2_USER_DATA_FOLDER`，否则 WebView2 报 0x8007139F）。
- **布局**：`＋ 新建` 时可以选"放到哪个格子 / 怎么放"（堆进去 / 右边新开一栏 / 下面新开一行）；
  标签也能用鼠标拖到任意位置，改动立刻落库（关掉重开还在）。

**下一步**（规格 §17 D-111）：先让同步"不用管"——**写操作后防抖自动上传**、**启动时 HEAD 一次远端**、
恢复完自动重载；然后进 **M3′（AI ＋ MCP）**。最烦的一件事已记录：同步全靠手动点。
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
