# M0′ 证据 · 第 0–5 步（里程碑达成）

这些是**真机实拍**（`tools/capture-window.ps1`，PrintWindow ＋ DPI 感知，2026-10-16，
本机系统为深色模式），对应 [docs/学习日志.md](../../学习日志.md) 的各节。

## 第 0–2 步：骨架、第一个命令、SQLite

| 图 | 拍的是什么 | 证明了什么 |
|---|---|---|
| `01-window-shell.png` | 原生窗口，标题栏「圭表」；通道一行写着"尚未接通" | Tauri 2 外壳能起来；窗口标题来自 `src-tauri/tauri.conf.json` |
| `02-hmr-frontend-error.png` | **只改了前端**之后：通道一行是红点 ＋ `调用失败：Command app_version not found` | 前端改动**不重编 Rust**（Vite HMR 生效）；没登记的命令前端确实要不到 |
| `03-command-app_version-ok.png` | 登记 `app_version` 并重编后：绿点 ＋ `0.1.0` | `invoke` → Rust 命令 → 返回值 这条 IPC 通了 |
| `04-sqlite-ready.png` | 五格读数全绿：数据库路径 ＋ `6 张: area · component · event · schema_migration · setting · task` | Rust 侧开库、跑迁移建表，再把结果经命令交给前端 |

数据库**不是**只看截图就算数：同一份文件另用 `python tools/inspect-db.py` 独立核过
（`journal_mode=wal`、表清单、13 列的 `task`、5 个索引、微秒时间戳）。

## 第 3 步：dockview 停靠外壳

| 图 | 拍的是什么 | 证明了什么 |
|---|---|---|
| `05-dockview-workspace.png` | 深色档：左「导航」｜中上「今天」+「看板」标签堆叠｜中下「清单」｜右「功能 · AI」＋底部刻度状态条 | dockview 起来了；配色走的是我们的令牌（主题类 `.gb-dock`），没混进 dockview 自带调色板 |
| `06-light-mode.png` | 亮色档（临时停用深色块后拍摄，拍完即还原） | 规格 §10 的暖灰纸面/冷静蓝在亮色下也成立；深色只是同一套语义换明度 |

⚠️ `05` 这张里「清单」**横到了右栏底下**、右栏没占满高度——那是面板添加顺序不对的**反例**，
保留它就是为了对比：`08` / `09` 才是正确结构。顺序坑已写进单测。

## 第 4 步：布局持久化

| 图 | 拍的是什么 | 证明了什么 |
|---|---|---|
| `07-layout-default-order.png` | 修好顺序后的出厂布局（右栏占满整列） | 默认布局的结构正确：`nav \| [ today/agenda \| assistant ]` |
| `08-layout-restored.png` | 重载后：状态条「布局 **已恢复上次**」 | 布局能从库里的 JSON 走 `fromJSON` 还原 |
| `09-restart-keeps-layout.png` | **杀进程重开**之后：布局与状态条照旧 | 验收点「关掉重开，布局还在」 |
| `10-restored-patched-sizes.png` | 用 Python 把库里 `nav` 改成 420、`agenda` 改成 180 后重载 | 恢复的是**库里的**布局，不是代码里的默认值（左栏明显变宽、清单变矮） |
| `11-corrupt-layout-fallback.png` | 把 `layout_json` 写成 `{ 这不是 json` 之后：应用**照常打开**，状态条红点「布局 **回退默认**」 | 「读不懂就回退默认」这条纪律真的生效，而且坏数据被写回（自愈） |

窗口尺寸 1518×1047 px 是 **DPI 感知**下的真实像素（1200×800 逻辑像素 @125%）——
这正是 `AGENTS.md` §8 那条教训要防的坑。

## 第 5 步：组件目录 ＋ 指标卡

| 图 | 拍的是什么 | 证明了什么 |
|---|---|---|
| `12-first-run-metric-card.png` | 清空库之后首次启动：工具栏两个按钮 ＋ 中间那格出现「倒计时」标签，卡片显示「距离考研 **71 天**」来源「日期 2026-12-26」；状态条「布局 出厂默认 · 组件 1 个」 | 首次启动会播种一张指标卡；`data` 声明（`days-until`）被解析成值；组件是从目录里按类型渲染的 |
| `13-added-card-and-count.png` | 用 CDP 点「＋ 任务数」之后：标签变成 `今天/看板/倒计时/任务数`，卡片显示「待办任务 **1 条**」来源「本地表 task」；状态条「组件 2 个」 | 「往格子里加一张卡片」这条路真的通；`count` 取数走 `count_rows` → SQLite（值 1 与库里那条 task 对得上）；「重新读一次」会让卡片重新取数 |
| `14-restart-keeps-cards.png` | **杀进程重开**之后 | M0′ 验收点：布局、卡片、数值都还在（`布局 已恢复上次`、`组件 2 个`） |

> 点击不是鼠标点的：WebView2 的 DOM 不暴露给 Windows UI Automation，所以用
> `tools/cdp-eval.mjs`（CDP，`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`）
> 在页面里触发了一次**真实点击**（`el.click()`），返回值也贴在了命令输出里。
> **真·鼠标拖拽仍未验证**——这是本项目目前唯一没有机器证据的交互。

## 第 6 步：自写表达式求值器

| 图 | 拍的是什么 | 证明了什么 |
|---|---|---|
| `15-expr-card.png` | 点「＋ 表达式」之后：卡片显示「距离考研（表达式算的）**71 天**」，来源写着 `表达式 days_between(now(), date('2026-12-26'))`；状态条「组件 3 个」 | 自己写的 tokenizer→parser→evaluator 真的把**路线第 6 步那个表达式**算对了（71 天与单测一致） |
| `16-expr-human-error.png` | 把库里那行的表达式改成**少一个右括号**之后：卡片显示 `第 39 个字符处：函数参数后面少了右括号「)」` ＋ 原串 ＋ 箭头 | 「写错语法给出人话错误」——有位置、有原串、有箭头，而不是 `SyntaxError` |

> 16 拍完之后我已把库里那行**改回正确表达式**（不留一张坏卡片）。
