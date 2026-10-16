# 学习路线：跟着圭表一点一点学 Tauri

> 这份文档是**学习**用的，不是需求文档。每完成一步，在 [学习日志.md](学习日志.md) 追加一行。
> 原则（见 `AGENTS.md` §2）：**一次只引入一个新概念**，先讲为什么，再给代码，每步都有"你应该看到什么"。

---

## 全景：Tauri 只有三个角色，先记住这张图

```
┌─────────────────────────────────────────────────────────┐
│  Rust 进程（src-tauri/）    ← 原生能力：文件、SQLite、托盘 │
│      ▲                                                  │
│      │  IPC：命令（invoke 调用）＋ 事件（后端推前端）      │
│      ▼                                                  │
│  WebView（src/）           ← 你的界面：HTML/CSS/React     │
│      = 系统自带浏览器（Windows 上是 WebView2/Chromium）   │
│      而不是打包一个浏览器（这是和 Electron 最大的差别）    │
└─────────────────────────────────────────────────────────┘
```

- 前端**不能**直接读文件/连数据库——必须让 Rust 侧做，通过 IPC 拿结果（**这就是安全边界**）
- 所以我们的分层天然落地：`src/ui` ↔ `src/shell`（IPC 封装）↔ `src-tauri`（真本事）

---

## 第 0 步 · 跑起来（概念：三个角色 + dev 模式）

**要理解的一句话**：`pnpm tauri dev` 会同时启动 Vite（前端热更新）和 Rust（编译一次，改了后端才重编）。

命令：
```bash
pnpm create tauri-app@latest      # 或手工 vite + tauri init
pnpm install
pnpm tauri dev
```

✅ **你应该看到**：一个原生窗口打开，里面是网页内容；改 `src/` 里的字，窗口**不用重启**就变了。
❓ **自测**：为什么改前端不用重编 Rust，而改 Rust 要？

---

## 第 1 步 · 第一个命令（概念：`#[tauri::command]` + `invoke` + `Result`）

**要理解的一句话**：前端"请求"后端做事的唯一正规方式是 **command**；Rust 用 `Result<T, E>` 表达"可能失败"。

```rust
#[tauri::command]
fn app_version() -> String { env!("CARGO_PKG_VERSION").to_string() }
```
```ts
const v = await invoke<string>('app_version');
```

✅ **你应该看到**：界面上显示出 Rust 侧的版本号。
❓ **自测**：`Result<T, String>` 里的 `E` 为什么用 `String` 而不是随便一个类型？（提示：它要能跨 IPC 序列化）

---

## 第 2 步 · SQLite 落地（概念：crate、`State`、迁移）

**要理解的一句话**：数据库连接是**全局状态**，用 `tauri::State` 注入到命令里；**迁移脚本只增不改**。

要做的：
- 选 `rusqlite`（同步、简单）或 `sqlx`（异步、编译期检查）——先 `rusqlite`，够用且好学
- 建 `src-tauri/migrations/0001_init.sql`：`areas` / `tasks` / `events` / `settings` / `components`
- 时间列一律 **`INTEGER` 微秒**（旧项目踩过的坑，见 AGENTS.md §8）

✅ **你应该看到**：第一次启动后，`%APPDATA%` 下出现 `.sqlite` 文件；用命令能读出表名。
❓ **自测**：为什么 `created_at` 不用 `TEXT` 存 ISO 时间？

---

## 第 3 步 · 停靠布局（概念：React 组件 + dockview 的 model）

**要理解的一句话**：**布局是一份数据（JSON），不是一堆 if/else**。dockview 的 `DockviewComponent` 吃一份 `model`，拖拽后 model 自己会变。

要做的：三栏 + 中上下 + 标签堆叠 + 拖动合并（旧 Flutter 版做过一版，结论可参考 `docs/legacy`）

✅ **你应该看到**：能拖分隔条、能把标签拖到另一个格子合并。
❓ **自测**：布局数据该存在哪里，为什么不能只存在 React 的 `useState` 里？

---

## 第 4 步 · 布局持久化（概念：UI 状态进数据库 + 纯函数单测）

**要理解的一句话**：**"读不懂就回退默认"**。布局是偏好不是数据，坏了绝不能让应用打不开。

要做的：`src/core/workspace.ts`（纯 TS：树 + 序列化 + 校验），用 **Vitest** 测边界（版本不认识、引用不存在的组件、重复组件）。

✅ **你应该看到**：关掉重开，布局还在；把数据库里的布局 JSON 改坏，应用**照样能开**（回默认）。
❓ **自测**：为什么这一层不放在 `src/ui` 里？

---

## 第 5 步 · 第一个组件 = 指标卡（概念：Zustand + 组件目录）

**要理解的一句话**：`组件目录`是**编译期写死的表**（类型 → 渲染函数 + 参数 schema），**不是插件系统**。

要做的：`src/ui/components/registry.ts` + `MetricCard.tsx`；数据从 `data` 绑定声明来，**组件自己不查库**。

✅ **你应该看到**：能往格子里加一个"距离考研还有 N 天"的卡片。
❓ **自测**：如果让每个组件自己 `invoke('query')`，会有什么问题？

---

## 第 6 步 · 表达式求值器（概念：递归下降解析 + 纯函数）

**要理解的一句话**：**自写求值器，禁止 `eval`**。因为表达式将来是 AI 生成的，不能给它执行任意代码的机会。

要做的：`src/core/expr/`（tokenizer → parser → evaluator，函数白名单 ~20 个），Vitest 覆盖。

✅ **你应该看到**：`days_between(now(), date('2026-12-26'))` 在界面上算出正确天数；写错语法给出**人话**错误。
❓ **自测**：为什么不用 `new Function('return ...')`？

---

## 第 7 步 · 托盘、通知、打包（概念：Tauri 插件 + capabilities 权限）

**要理解的一句话**：Tauri 的能力是**按权限开放**的（`capabilities/*.json`），不是默认全给。

要做的：托盘常驻（关窗不退出）、本地通知、`pnpm tauri build` 出安装包。

✅ **你应该看到**：关窗口后托盘图标还在；点托盘能召回；安装包能双击安装。
❓ **自测**：为什么旧项目在 Windows 上"未打包时通知根本不送达"，而 Tauri 这边也要打包才验？

---

## 第 8 步 · 同步（概念：HTTP 客户端 + 把旧协议移植过来）

**要理解的一句话**：协议**没变**——整库快照 + 对象存储 + ETag 条件写 + 409/412 当冲突。变的是语言。

要做的：把 `docs/legacy/reference-code/` 里的 SigV4 与条件写逻辑移植成 TS，接你已经跑通的 MinIO。

✅ **你应该看到**：`docs/legacy` 里那套 `s3_smoke` / `sync_e2e` 的等价测试在 TS 上重跑通过；换机恢复成功。
❓ **自测**：为什么 412 之后不能复用同一个 HTTP 连接？

---

## 第 9 步 · HTML 沙箱组件（概念：iframe 沙箱 + postMessage + CSP）

**要理解的一句话**：**自由和安全可以同时要**——给他 HTML/CSS，但关在没有同源权限的 iframe 里。

要做的：`sandbox="allow-scripts"`、`postMessage` 白名单 API（只读 `query`）、把 token 以 CSS 变量注入。

✅ **你应该看到**：贴一段 HTML 变成一个组件；在组件里 `fetch('http://127.0.0.1:...')` 或读 `localStorage` **失败**。
❓ **自测**：为什么**不能**给 `allow-same-origin`？

---

## 第 10 步 · AI 与 MCP（概念：本地 stdio 子进程 + 安全存密钥）

**要理解的一句话**：AI 产出**数据**（组件定义 JSON），你点确认才落库；密钥只在本机。

要做的：变更卡片（diff 预览 → 确认）、MCP server（本地 stdio）、密钥存 Windows 凭据管理器。

✅ **你应该看到**：说一句"给我加个本月完成率卡片"，出现一张待确认的变更卡片。
❓ **自测**：AI 想直接写数据库时，应该走什么流程？

---

## 学习节奏建议

| 阶段 | 目标 | 预期投入 |
|---|---|---|
| 第 0–2 步 | 能跑、能通信、能存 | 一周（每天 1 小时） |
| 第 3–6 步 | 界面骨架 + 组件框架（M0'/M1'） | 两到三周 |
| 第 7–8 步 | 打包 + 同步（M2'） | 一周 |
| 第 9–10 步 | 沙箱组件 + AI（M3'/M4'） | 两到三周 |

**每步都要真的用一次**（不是跑测试）：这是旧项目留下来的纪律。
