# 圭表现状取证 —— 为"屏幕边缘常驻岛"做差距表用

- 取证对象：`D:\Code\GuiBiao`，HEAD = `42b53b8`。**只读代码**，未运行 build、未改任何源文件。
- 约定：每条写成「**现状** → 出处 → 对岛形态的意义」；意义分四档：**已有**（可直接用）、**半有**（有部件但缺口明确）、**没有**（零基础）、**冲突**（现有实现会直接挡住）。未标注的均为**事实**，推断写「（推断）」。
- 行号以当前工作区文件为准；`node_modules/`、`src-tauri/gen/` 与 `_latest_build/research/xiaotang-daozai/` 不在取证范围。

---

## 1 窗口与外壳

**1.1 只有一份窗口声明，没有第二窗口的代码。**
现状：`app.windows` 数组里唯一一项 `label: "main"`，`title: "圭表"`，1200×800，`minWidth 880`，`minHeight 600`，`resizable: true`，`fullscreen: false`，`decorations: false`，`dragDropEnabled: false`。**没有** `transparent`、`alwaysOnTop`、`shadow`、`visible`、`center`、`skipTaskbar`。
出处：`src-tauri/tauri.conf.json:13-26`
意义：**没有**。岛需要的"无边框＋可透明＋置顶＋固定高度"里只有"无边框"这一项已配好；`minHeight: 600` 与岛（典型 32–56px）在**同一个窗口里根本不成立**，必须开新窗口或改这条约束。

**1.2 bundle identifier 决定数据目录。**
现状：`identifier: "com.huohandu.guibiao"`；数据库落在 `app_data_dir()` 下 `guibiao.sqlite`（`%APPDATA%\com.huohandu.guibiao\`）。
出处：`src-tauri/tauri.conf.json:5`；`src-tauri/src/lib.rs:1865-1873`
意义：**已有**。岛若作为新窗口/新进程，只要不换 identifier 就共用同一个库（采集快照、卡片定义都能直接读）。

**1.3 窗口创建完全交给配置，Rust 侧没有任何建窗代码。**
现状：`run()` 里只有 plugin/log/db/scheduler/hotkey/tray 与 `invoke_handler`；全仓 `src-tauri` 搜 `WebviewWindow` / `WebviewWindowBuilder` / `WindowBuilder` → **0 命中**。窗口只以 `get_webview_window("main")` 的形式被取用。
出处：`src-tauri/src/lib.rs:1804-1987`；`get_webview_window("main")` 见 `lib.rs:481`、`1910`、`1924`
意义：**没有**。岛窗口要新建（`WebviewWindowBuilder` 或第二条 conf 项），这块是从零写。

**1.4 托盘：显示/退出，左键唤回。**
现状：`TrayIconBuilder::with_id("main")`，tooltip「圭表」，菜单两项「显示窗口」「退出」，左键单击 show + unminimize + set_focus；图标取 `app.default_window_icon()`。
出处：`src-tauri/src/lib.rs:1896-1938`（菜单 1900-1902，菜单事件 1908-1918，左键 1919-1931，图标 1934-1936）
意义：**已有**。岛可以挂同一个托盘（右键菜单加一项"岛"即可），不必另设托盘。

**1.5 全局热键 Alt+Q 可配置：自建 Win32 `RegisterHotKey`，不走插件。**
现状：设置键 `shortcut.toggle`，默认 `Alt+Q`；解析支持 `Alt/Ctrl/Shift/Win` + `A–Z/0–9/F1–F24`，必须带修饰键；注册在有消息循环的独立线程里，改键通过 `PostThreadMessageW(WM_RELOAD_HOTKEY)` 唤醒重注册，并等线程回填结果（60×10ms 超时）。设置成功后先真注册、再落库。
出处：`lib.rs:224-237`（常量）、`249-288`（parse）、`292-321`（register）、`325-357`（apply，等待结果 349-356）、`359-388`（线程）、`1604-1626`（`set_toggle_shortcut` 命令，先注册后落库 1612-1624）、启动时读设置 `1878-1884`、线程启动 `1893`
意义：**已有**。岛"呼出/收起"的快捷键需求可完全复用这套（它是通用"按 spec 注册一个全局键"，只差把回调从 `toggle_main_window` 换成岛的展开/收起）。

**1.6 `toggle_main_window` 的三态判据（隐藏 vs 唤回）。**
现状：只有「可见 && 未最小化 && 前台是本进程」才隐藏；其余（最小化 / Win+D / 被遮挡）一律 show + unminimize + 短暂 `set_always_on_top(true)` → `set_focus()` → `set_always_on_top(false)`。
出处：`lib.rs:479-511`（判据 490-493，隐藏 495-501，唤回 504-510）
意义：**半有**。这套"唤回"手法（短暂置顶抢前台）可以直接搬到岛展开；但 `always_on_top` 在这里是**瞬时**的，不是常驻置顶。

**1.7 `foreground_is_other_fullscreen()`：两条判据 + 逐条理由。**
现状：`GetForegroundWindow` 取前台 → 同 pid 立刻 `false`（445-447）→ 有 `WS_CAPTION` 立刻 `false`（450-453，理由：最大化窗口也铺满屏，但它有标题栏，实测踩过"终端最大化时热键被忽略"）→ `GetWindowRect` 拿矩形（455-458）→ `MonitorFromWindow(..., MONITOR_DEFAULTTONEAREST)` + `GetMonitorInfoW` 取 `rcMonitor`（460-467）→ 矩形四边各让 1px 盖满显示器才算全屏（470-473）。命中时热键**直接忽略、不抢前台**。
出处：`lib.rs:427-475`；调用点 `lib.rs:380-383`；`foreground_pid()` 见 `lib.rs:401-412`
意义：**已有**。岛最怕的"在全屏游戏/视频上弹出来"这件事，判据已经写好且被真实场景校准过（±1px + 无标题栏），可直接拿来做岛的"全屏时不显示/不展开"。

**1.8 DPI 处理：代码里没有 DPI 分支。**
现状：全仓无 `scale_factor` / `dpi` / `LogicalSize` / `PhysicalSize` / `set_size` / `set_position` 调用；仅 `TitleBar.tsx:32` 用 `onResized` 同步最大化状态。`foreground_is_other_fullscreen` 里的 `GetWindowRect` 与 `MONITORINFO.rcMonitor` 同为**物理像素**，两侧口径一致，不做换算。
出处：`src-tauri/src/lib.rs:427-475`；`src/ui/TitleBar.tsx:23-37`；（推断）Tauri/tao 已按 Per-Monitor 设置进程 DPI 感知，所以物理像素口径成立
意义：**没有**。岛要把自己贴在"工作区边缘"，必须自己做物理↔逻辑换算与 `work_area` 计算，这段是零基础。

**1.9 WindowFrame：8 条不可见缩放热区。**
现状：四边 + 四角共 8 个 `Direction`，`onPointerDown` 里 `getCurrentWindow().startResizeDragging(direction)`；热区 6px，只有光标形状作线索（注释明确"不做可见装饰边框"）。
出处：`src/ui/WindowFrame.tsx:26-35`、`49-53`；尺寸见 `src/ui/TitleBar.css:150-187`（`block-size: 6px`）
意义：**半有**。岛若是无边框小窗，同样需要这圈热区（但岛通常**不该可缩放**，更可能是"整条拖动 + 固定厚度"），复用价值低。

**1.10 窗口按钮只有三键，且窗口尺寸/位置不持久化。**
现状：自绘标题条只有 最小化 / 最大化(还原) / 关闭；无"收进托盘"按钮（那是 Alt+Q 与托盘的事）。标题条高 `2.5rem`，整条是 drag region，双击 = 最大化。依赖里**没有** `tauri-plugin-window-state`，也没有任何 `setSize/outerPosition` 调用 →（推断）每次启动都是 1200×800、系统默认位置。
出处：`src/ui/TitleBar.tsx:41-93`；`src/ui/TitleBar.css:12`；`src-tauri/Cargo.toml:20-29`（依赖清单）
意义：**没有**。岛的"靠边位置/厚度/所在显示器"必须新做持久化（可复用 `setting` 表，见 4.12）。

**1.11 外壳结构：标题条 ｜ 工作区 ｜ 状态条 三行栅格。**
现状：`.app` 是 `grid-template-rows: auto 1fr auto`，外面一根 hairline 边框、无圆角；`.app__body` 只剩工作区一列（注释记录：删掉左栏后工作区落进 `auto` 列被算成 0 宽，"主界面看不到任何内容"就是这么来的）。
出处：`src/ui/App.css:6-13`、`16-27`、`31-35`；装配见 `src/ui/App.tsx:854-929`
意义：**半有**。若岛是"主窗口里的一条"，它就是往这个三行栅格里加第四行（或替换状态条），成本最低；若岛是独立窗口，这套外壳只能当参考，不能复用。

**1.12 `SideRail` 仍在仓库里但已不渲染（死代码）。**
现状：`SideRail.tsx` 导出组件，但 `App.tsx` 没有 import / 渲染；`App.css` 注释写明"左栏已经删掉（功能进设置窗口）"，`Workspace.tsx:283-287` 还在关闭遗留的 `nav` 面板。
出处：`src/ui/SideRail.tsx:33-102`；`src/ui/App.css:16-22`；`src/ui/Workspace.tsx:283-287`；grep `SideRail` 在 `App.tsx` → 0 命中
意义：**半有**。它至少证明"48px 收起 / 200px 展开 + 汉字字形图标 + 一次点击切换"这套交互在本项目里被接受过；但代码是死的，要用得重接。

**对岛形态的结论**：窗口外壳层已经具备"无边框 + 托盘常驻 + 可配置全局热键 + 全屏抑制 + 唤回前台"这四件事（1.4–1.7 可直接复用），**但"岛"必须解决的第一件事恰恰是当前配置直接禁止的**——`minHeight: 600` 与"无 transparent / 无 alwaysOnTop / 无第二个窗口"意味着岛要么开新窗口（1.1/1.3 从零），要么改主窗口约束；多显示器与工作区边缘计算（1.8）零基础。

---

## 2 卡片契约与"信封"

**2.1 `Envelope` 类型存在，值域恰好是岛需要的两档。**
现状：`export type Envelope = 'panel' | 'bar'`，注释「组件能活在哪种"信封"里（D-106）。现在是 panel；将来条模式只是多一个值。」
出处：`src/core/component.ts:13-14`
意义：**半有**。类型定义是真的，但 `'bar'` 这个字面量在全仓**只出现这一次**（其余所有出现都是 `'panel'`）。

**2.2 `ComponentTypeSpec` 不在 `core/component.ts`，而在 `ui/components/registry.ts`，且是"数据 + UI"的合并体。**
现状：`core` 侧的类型叫 `CatalogEntry`（含 `envelopes: Envelope[]`）；`ui` 侧 `ComponentTypeSpec = CatalogEntry & { fields: FieldSpec[]; render: FunctionComponent<CardRenderProps> }`；`CATALOG` 由 `CARD_TYPES.map` 把两者拼起来。
出处：`src/core/catalog.ts:22-40`、`61-100`；`src/ui/components/registry.ts:117-122`、`160-162`
意义：**半有**。规格 §5.2 里那个 `interface ComponentTypeSpec { type; envelopes }` 在代码里被拆成两层实现了；"声明在"是事实，别照规格原文找同名字段。

**2.3 三种卡片的 `envelopes` 全是 `['panel']`，没有任何类型声称支持 `bar`。**
现状：`sandbox` / `stack` / `text` 各自 `envelopes: ['panel']`。
出处：`src/core/catalog.ts:66`、`78`、`93`；清单本身 `catalog.ts:57`
意义：**没有**。要上岛，三种卡都得显式加 `'bar'`（或新增一种"条卡"类型），否则声明层就已经否认了岛。

**2.4 `envelopes` 从未被任何渲染器读取 —— 声明是悬空的。**
现状：全仓 grep `envelopes` / `Envelope`：除 `catalog.ts:16/29/66/78/93` 与 `component.ts:14` 之外，只剩 `sync.ts` 里完全无关的 `SnapshotEnvelope`。渲染路径 `ComponentPane → CATALOG[type].render` 不看这个字段。
出处：`src/ui/components/ComponentPane.tsx:133`、`188-196`；grep 结果见上
意义：**半有（且是最典型的"规格有、代码无"）**。字段在，语义不在：加 `'bar'` 不会触发任何紧凑渲染，必须同时加"按信封分派"的分支。

**2.5 渲染器 props 里没有任何尺寸/信封信息。**
现状：`CardRenderProps = { refreshToken?, definition, values, sort?, onSort?, onIntent?, onWindow? }`；`ComponentPane` 传的正是这 7 个，**没有 width / height / envelope / compact**。
出处：`src/ui/components/types.ts:27-47`；`ComponentPane.tsx:188-196`
意义：**没有**。卡片现在不可能"知道自己被塞进了 32px 的条里"，2.4 的紧凑渲染契约缺的正是这个入参。

**2.6 `props.style.zoom` 是唯一的"大小"旋钮，且是整块缩放。**
现状：`CARD_ZOOMS = ['0.85','1','1.15','1.3']`；`ComponentPane` 把 `zoom / align / font / background / opacity` 翻译成内联样式，包在 `.card-appearance` 上。
出处：`src/core/component.ts:155-175`、`164-175`（标签）；`ComponentPane.tsx:166-187`
意义：**冲突**。规格 §5.2:124 明确说"不是把 panel 渲染缩小"；而现有唯一的尺寸手段就是缩放——岛若沿用 `zoom`，会正好踩中规格禁止的做法。

**2.7 `SandboxCard` 的 props 契约与安全边界。**
现状：组件签名 `{ definition, values, refreshToken }`（`243`）；`props` 按 `SandboxProps` 读 `html/css`（`247-249`），`role / allowHosts / scopes` 是**用 `as` 强转**读的（`252-256`）——`SandboxProps` 类型里只声明了 `scopes?/html/css`。iframe 属性是 `sandbox="allow-scripts"`（**不给** `allow-same-origin`）；文档 CSS 内嵌 CSP `default-src 'none'`，只放 `style-src/script-src 'unsafe-inline'`、`img-src data:`。
出处：`src/ui/components/SandboxCard.tsx:243`、`247-256`、`451-458`（iframe）；`src/core/component.ts:206-214`（`SandboxProps`）；CSP 见 `SandboxCard.tsx:71`
意义：**已有（核心资产）**。沙箱卡片是纯 iframe + srcDoc，不依赖外部尺寸，塞进 32px 高的条里能渲染；**但**它在窄条里会不会溢出/滚动完全由卡片自己的 CSS 决定 → 岛需要一条"条内不滚动、单行"的约定（这与 2.4 的契约缺口是同一件事）。

**2.8 沙箱 API 白名单：五个门面 + 一条 RPC + 一条写入 + 一条联网。**
现状：注入运行时的 API 只有 `gbOnData`（`134`）、`gbOnRefresh`（`150`，并额外派发 DOM 事件 `gb:refresh` 兜底 `156`）、`gbQuery`（`162`，8s 超时）、`gbFetch`（`182`，15s 超时）、`gbWrite`（`192`，8s 超时）；渲染回调是卡片自己定义的 `window.gbRender`（`137`）。父窗口侧只接受 `event.source === 本 iframe` 的消息，并按 `role === 'collector'` 才放行 `gbFetch`/`gbWrite`。
出处：`src/ui/components/SandboxCard.tsx:129-241`（运行时）、`298-339`（fetch 门）、`346-376`（write 门）、`385-424`（query 门）
意义：**已有**。这张"卡片↔内核"的 API 表直接就是岛里那些小组件的能力边界；`gbQuery` 甚至能查 `collector_row`（见 5.4），岛的信息展示不用新开通道。

**2.9 `core/sandbox.ts` 的白名单与配额。**
现状：可查表集合 `area/task/event/component/collector_row`；命名过滤 `all/open/done/upcoming/past` 且校验"表×过滤"组合；单次 ≤200 行、5 秒窗口 ≤20 次、结果 ≤256KiB；`where` 只允许 ≤4 组"列=字符串"，值 1–200 字，列名过标识符正则与 scope 列白名单；联网主机名只认域名（可放行 localhost/127.0.0.1，最多 8 个）。
出处：`src/core/sandbox.ts:20-28`、`37-40`、`71-183`（含 `where` 117-139）、`220-278`
意义：**已有**。岛的读数刷新完全可以用现成的配额化查询，不需要放宽任何白名单。

**对岛形态的结论**：卡片契约这一层**已经为岛预留了名词、没预留动词**——`Envelope = 'panel' | 'bar'` 与 `envelopes` 字段真实存在（2.1/2.3），但没有任何渲染器读它（2.4），渲染器也拿不到尺寸/信封入参（2.5），唯一的尺寸手段是 `zoom`（2.6，与规格 §5.2 的"不得缩小 panel"直接冲突）。真正能直接复用的是沙箱运行时与查询白名单（2.7–2.9）：岛里的每个读数格子本质上就是一张 32px 高的沙箱卡。

---

## 3 布局与实例

**3.1 布局是一棵可序列化的 dockview 格子树，带方向。**
现状：`StoredWorkspace = { version, layout, savedAtUs }`；`SerializedLayout.grid` 含 `root/width/height/orientation`；根节点 `type: 'leaf'|'branch'`，branch 的 `data` 是子节点数组、leaf 的 `data.views` 是堆叠的标签 id。
出处：`src/core/workspace.ts:13-46`、`79-97`；版本常量 `workspace.ts:10`
意义：**半有**。"横向单行 N 格"在**数据结构上完全可表达**（根 branch + `orientation: 'HORIZONTAL'` + N 个 leaf），单测夹具就是这么写的：`workspace.test.ts:18-27`（`orientation: 'HORIZONTAL'`）。但这只是"树能这么长"，不是"有一种条模式"。

**3.2 校验与回退：读不懂就回退出厂布局，绝不抛。**
现状：`parseWorkspace` 校验版本、grid/panels 形状、面板 id 去重、引用的组件是否在 `knownComponentNames()` 里；失败返回 `{ok:false, reason}`，`WORKSPACE_VERSION` 对不上也算读不懂。
出处：`src/core/workspace.ts:103-164`；失败文案 `48-69`；`knownComponentNames` = `['pane', ...CARD_TYPES]`（`registry.ts:170-172`）
意义：**半有**。岛若用"另一种布局"（条布局），**不能**复用同一个 `version` 常量：现在只有一套布局、一个 `workspace` 行（3.5），加条布局要么加版本号、要么加一行。

**3.3 工作台没有"单行"约束，默认布局反而是两级分割。**
现状：`buildDefaultLayout` 把卡片按 `index % 2` 交替 `right` / `below` 铺开；出厂 `DEFAULT_PANES` 现在是 today(+board/seed 叠放) + assistant(right) + agenda(below)。
出处：`src/ui/Workspace.tsx:129-164`；`src/core/layout.ts:124-163`
意义：**没有**。所谓"条 = 横向单行 Workspace"目前只是能手动拖成一行，没有任何代码保证/生成它。

**3.4 dockview 的每个格子都自带 44px 标签条 —— 条高不会只有 32px。**
现状：`--dv-tabs-and-actions-container-height: var(--gb-touch)`（`--gb-touch` 按 V-6 取 44px 量级），标签背景/文字色全部接到令牌上；卡片型组件共用一个渲染器 `ComponentPane`，占位面板用 `PlaceholderPane`。
出处：`src/styles/dockview-theme.css:51`、`15-23`；`src/ui/Workspace.tsx:62-65`
意义：**冲突**。哪怕把 Workspace 压成一行，视觉高度至少是「44px 标签条 + 内容」，再叠一条 44px 状态条（4.2）就接近 90px——这与"收起一条"的 32–40px 相差一个量级；要真做，必须能隐藏 group 的 header（代码里没有任何 `hideHeader` 设置）。

**3.5 布局落库只有一行 `id='default'`。**
现状：`workspace` 表有 `is_active` 为"多套工作区"留了位置，但注释明确"**本轮只写一行**（id='default'）"；`save_layout` 先比内容（含 format_version）再决定是否写，内容没变返回 `changed=false` 不标脏；`load_layout` 读 `id='default' AND deleted_at_us IS NULL`。
出处：`src-tauri/migrations/0002_workspace.sql:9-21`（表+索引，注释 4-5）；`src-tauri/src/db.rs:503`（`save_layout`：先去重查询再 upsert `'default'`）；`lib.rs:76-93`（命令与 `changed` 分支）
意义：**半有**。岛的布局只能"塞进 default 这一行"或"新开一行 + 定 is_active"，后者需要新增"当前工作区是谁"的选择逻辑（目前没有）。
**3.6 布局保存：400ms 防抖 + 内容指纹 + 空布局不写。**
现状：`SAVE_DEBOUNCE_MS = 400`；`onDidLayoutChange` 只订阅一次；写库前先算 `workspaceFingerprint`（不含 `savedAtUs`），相同就跳过（注释记录：不这么做每次启动都上传 11992 字节）；`api.panels.length === 0` 时**故意不写**（否则关光卡片后下次启动是空工作台）；写成功后 `requestAutoSync()`。
出处：`src/ui/Workspace.tsx:68`、`205-234`（空布局 213-216、指纹 217-220、保存 222-232）、`242-245`；指纹定义 `src/core/workspace.ts:186-188`
意义：**半有**。岛若也走"一个 dockview 实例"，这套保存/防抖/指纹逻辑可整段复用；但注意"空布局不写"这条会让"岛里一张卡都没有"变成"永远不保存"。

**3.7 恢复路径上有几何自检：格子总宽不足工作区 40% 就当布局坏了重建。**
现状：恢复后 `requestAnimationFrame` 里累加 `.dv-groupview` 宽度，`covered < hostWidth * 0.4` 则 `api.clear()` + 重建 + 记为 `fallback/bad-layout-shape`。
出处：`src/ui/Workspace.tsx:289-306`
意义：**冲突（潜在）**。这条阈值是按"1200px 主窗口"校准的；岛如果复用同一套 Workspace 且宽度很窄（比如侧边竖岛），这个判据可能把正常布局判成坏的（推断：取决于岛宽度与实际格宽，需实测）。

**3.8 定义 id ≠ 面板实例 id，同一张卡可放多份。**
现状：面板 id 形如 `定义id~4位随机`（`Math.random().toString(36).slice(2,6)`）；`definitionIdOfPanel` 优先读 `params.definitionId`，老布局回退"面板 id 即定义 id"；`panelBelongsTo` 用前缀判断。
出处：`src/core/panel-instance.ts:16-45`；拖入新实例 `Workspace.tsx:361-368`
意义：**已有**。岛要"同一张卡既在工作台又在条里"，这个多实例机制已经就位——岛上那份只是另一个面板实例。

**对岛形态的结论**：布局层证明了"条 = 横向单行 Workspace"这句话**只在数据结构层成立**（3.1），没有任何"单行模式"的实现，且 dockview 每组自带 44px 标签条（3.4）会让条的最小视觉高度翻倍、布局落库只有一行（3.5）、几何自检按大窗口校准（3.7）。可复用度最高的是多实例与保存防抖（3.6/3.8）；若要做岛内条布局，正解更像是"另起一个极简渲染器 + 自己的一行配置"，而**不是**把 Workspace 压扁。

---

## 4 状态栏

**4.1 它是什么：窗口内 `<footer>`，一行读数 + 右侧三个动作。**
现状：`.status` 用 `border-block-start` 一根 hairline；`.status__rows` 是 flex、`flex-wrap: nowrap`、`min-block-size: var(--gb-touch)`（44px 起，因为里面有按钮，V-6）；动作区 `margin-inline-start: auto` 靠右、`flex: none` 不被挤。
出处：`src/ui/StatusBar.css:3-17`、`88-92`、`132-145`、`106-108`
意义：**半有**。它已经是一条"常驻可见"的单行条，位置/高度/密度都接近岛的收起态；但它是主窗口内的一行，**不能脱离主窗口存在**。

**4.2 每一格的结构固定为「状态点 + term + 值」。**
现状：`StatusRow = { term, status: 'pending'|'ok'|'error', text, hint?, tone?: 'alert' }`；渲染成 `<span.status__row title=hint data-tone=alert><点/><term/><value/></span>`；值 `white-space: nowrap` + 省略号（注释记录了"折行被压成一列一个字符"的踩坑）。
出处：`src/ui/StatusBar.tsx:4-14`、`37-62`；`StatusBar.css:100-123`
意义：**半有**。这是"文本读数条"的完备实现——但**只能放文本**，不能放卡片 HTML/图形；岛若想显示"图/进度环"，得新开渲染通道（或把沙箱卡塞进条里，见 2.9）。

**4.3 内建 7 个 term，默认只显示 1 个。**
现状：`STATUS_TERMS = ['通道','库','表','布局','组件','同步','采集']`；`STATUS_TERM_DEV_ONLY` = 除"同步"以外全部；`DEFAULT_STATUS_TERMS = ['同步']`；`parseStatusTerms` 只认已知 term、去重、丢未知项；`orderByStatusTerms` 按数组重排（数组即顺序、即可见性）。
出处：`src/core/status-terms.ts:14`、`33`、`36`、`42-60`、`63-77`
意义：**半有**。"一个有序数组同时表达显示与顺序"这个模型很适合岛（岛的格子也天然是"有序、可隐藏"的），可整体借用；但 term 是**写死的 7 个**，岛要自定义格子得走 4.4 的自定义项。

**4.4 自定义格子的数据模型：`kind=metric|collector` + 点路径 + 后缀 + 受限表达式。**
现状：`CustomStatusItem = { id, label, kind, metric?, source?, field?, suffix?, expr? }`；`kind=metric` 可选 6 个内核指标 `cpu/mem/net-rx/net-tx/disk-free/uptime`；`kind=collector` 用采集计划的 `source`，`field` 是极小点路径（`status` / `data.count` / `items.0.name`，数组支持数字下标，取到对象显示 `[N 项]`/`{…}`，取不到 `null` → 界面「—」），`suffix` 是单位，`expr` 走 `core/expr` 白名单求值器（变量见 4.5）。
出处：`src/core/custom-status.ts:18`、`30-64`、`98-129`（解析）、`279-306`（`pickField`）
意义：**已有（最接近岛的东西）**。这套 `{来源 → 字段 → 单位 → 表达式}` 就是岛格子的最小数据模型，缺的只是"渲染成图形/卡片"和"装载进独立窗口"两件事。

**4.5 状态条表达式的变量白名单只有 12 个。**
现状：`cpu / mem_percent / mem_used_gb / mem_total_gb / net_rx_kb / net_tx_kb / disk_free_gb / disk_total_gb / uptime_hours / collector_rows / collector_ok / label`，由 `statusExprVars` 从指标快照与采集结论摊平而来。
出处：`src/core/custom-status.ts:229-242`、`247-266`
意义：**半有**。表达式能力现成，但变量面很窄（没有本地库的 task/event 计数，那要走 `data` 绑定或 `gbQuery`）。

**4.6 刷新节奏：3 个不同周期并存。**
现状：系统指标 **2 秒**轮询（仅当存在 `kind=metric` 自定义格子时才起定时器）；采集快照 **10 秒**（仅当存在 `kind=collector` 格子；其中配了 `field` 的格子才会额外调 `collector_preview`）；采集器概况 **30 秒**；同步状态是事件驱动（订阅自动同步 + `refreshTick`）。
出处：`src/ui/App.tsx:318-336`（2s，`331`）、`339-381`（10s，`376`）、`182-210`（30s，`205`）、`224-246`（同步订阅）
意义：**已有**。岛"每 2 秒更新的读数"在机制上已经存在；只要岛复用这些轮询（或把它们提到一个共享 store），节奏不用重新发明。

**4.7 行的拼装：内建行 → 按 term 过滤排序 → 追加自定义行。**
现状：`allRows` 逐格构造（通道=版本、库=文件名、表=张数、布局=恢复状态、组件=卡片数、同步=自动同步状态优先、采集=计划数/失败数带 `tone:'alert'`）；开发者关着时按 `STATUS_TERM_DEV_ONLY` 过滤；自定义格子追加在后，`expr` 出错时显示"表达式错误"+ hint，而不是假装正常。
出处：`src/ui/App.tsx:663-842`（`layoutRow` 663、`componentRow` 681、`collectorRow` 691、`syncRow` 709、`allRows` 738、dev 过滤 774、`customRows` 777-841、合并 842）
意义：**半有**。这 180 行是"状态条能显示什么"的全部答案，逻辑与 UI 耦合在 `App.tsx` 里；岛要复用需要先把它抽成"读数源"（目前不可直接 import）。

**对岛形态的结论**：状态条是圭表里**最接近"收起一条"的现成物**（4.1 一行 nowrap、4.3 有序数组模型、4.4 自定义格子数据模型、4.6 三级刷新节奏），它已经能承载"常驻可见信息"，但形态上限很硬——只显示"点 + 名称 + 文本值"（4.2），不能显示卡片/图形，且它是主窗口的 `<footer>`，没有独立窗口、没有置顶、不能脱离主窗口存在。岛的信息层可以照抄这套模型，容器层必须重做。

---

## 5 采集器

**5.1 调度器：独立线程，5 秒扫一次，与界面无关。**
现状：`spawn_collector_scheduler` = 死循环 `sleep(5s)` → `db.due_collectors(now)` → 逐条 `run_collector_once`；成功/失败都写日志；失败通知**节流**（第一次必发，之后每 5 次发一次，避免一条坏计划刷屏）；线程在 `setup` 里启动，与窗口是否可见无关。
出处：`src-tauri/src/lib.rs:608-632`（sleep `610`、取 due `611-614`、通知节流 `620-627`）；启动点 `lib.rs:1888-1890`
意义：**已有**。岛不需要自己抓数据——内核已经在跑了，岛只读结果。

**5.2 失败退避：30s → 60s → 120s…，但不超过用户设的间隔。**
现状：失败时 `backoff = 30 * 2^clamp(fail_count,0,4)`，取 `min(backoff, max(interval,10))` 秒；成功则按 `interval_seconds`；每次运行都插一行 `collector_run`；`fail_count` 成功归零。
出处：`src-tauri/src/db.rs:644-686`（退避 `654-662`、`next_fail_count 663`、UPSERT `665-669`、`collector_run` 插入 `670-683`）
意义：**已有**。

**5.3 三张表与索引。**
现状：`collector_row(id, source, payload_json, fetched_at_us, created_at_us, updated_at_us, deleted_at_us)` + `idx_collector_row_source(source, deleted_at_us)`；`collector(id, name, url, allow_host, source, interval_seconds, enabled, next_run_at_us, last_run_at_us, last_status, last_rows, …)` + `idx_collector_due(enabled, next_run_at_us, deleted_at_us)`；`collector_run(id, collector_id, started_at_us, finished_at_us, ok, rows_written, message, …)` + `idx_collector_run(collector_id, started_at_us)`；`0006` 追加 `fail_count`。
出处：`src-tauri/migrations/0004_collector.sql:9-19`；`0005_collector_plan.sql:26-61`；`0006_collector_failcount.sql:66`
意义：**已有**。岛若只显示"最新快照"，现有的 `(source, deleted_at_us)` 索引就够；注意 `payload_json` 是**文本**，按字段过滤只能在应用层（见 4.4 的 `pickField`）。

**5.4 写入语义：**每次抓取替换该来源的全部旧行**（先删后写）。**
现状：`append_collector_rows` 在一个事务里 `DELETE FROM collector_row WHERE source = ?1`，再逐行插入 `id = {source}-{now}-{index}`；注释解释了动机（Vikunja 每 300 秒写 19 行，一小时后 200+ 条"重复"，卡片照单全收，用户以为数据坏了）。Rust 侧 `collector_row` 的列白名单与 `default_columns` 都登记在 `Countable::CollectorRow` 里，因此沙箱 `gbQuery` 可以直接 `where: {source: ...}` 读它。
出处：`src-tauri/src/db.rs:711-741`（删 `724-727`、插 `729-738`）；白名单 `db.rs:149`、`160`、`199-212`；前端可查表含 `collector_row`：`src/core/sandbox.ts:37`
意义：**已有（关键捷径）**。岛 = "读某个 source 的最新快照并渲染"，这条链路今天就是通的，不需要新的数据管道。

**5.5 凭据：单独 JSON 文件、只给内核用、值不回前端。**
现状：路径 `app_data_dir()/collector-credentials.json`，形状 `{ "host": { "header-name": "value" } }`；`headers_for_host` 只在调度器（`run_collector_once` 604）与"立刻跑一次"（`run_collector_now` 687）注入；**卡片发起的 `gbFetch` 不注入**（`fetch_external` → `fetch_text(&url, &allow_hosts, &[])`）；列表接口只返回主机名与头部名。
出处：`src-tauri/src/lib.rs:749-755`、`757-778`、`781-793`、`796-814`；注入点 `604`、`687`；不注入 `140-148`（`147`）；纪律注释 `739-747`（第 2 条在 `746`）
意义：**已有**。岛与凭据完全无关（它只读本地库），这条边界不用重谈。

**5.6 抓取约束：GET、http(s)、单主机、10s 超时、≤512KiB、最多 3 次重定向。**
现状：`fetch_text` 校验 scheme 与主机白名单（host 不在 `allow_hosts` 里直接报"没有联网权限"），`pool_max_idle_per_host(0)`、`timeout(10s)`、`redirect(limited(3))`、固定 UA `GuiBiao/0.1 (personal workbench collector)`；响应 >512KiB 报错。`validate_collector` 额外要求：名字 ≤80 字、`allow_host` 必须与 URL 主机一致、间隔 ≥10 秒、`source` 只允许 `[A-Za-z0-9-_]` ≤64。
出处：`src-tauri/src/lib.rs:863-925`（约束 `870-886`、UA `890`、体积 `917-919`）；`validate_collector` `574-598`
意义：**已有**。岛要显示外部数据只能靠已有的采集计划，这个约束决定了"岛能显示什么"的上限（不能任意 URL）。

**5.7 `CollectorManager` 界面能做什么。**
现状：列出计划（名字/URL/间隔/上次状态/行数）、新增与编辑（同 id 覆盖）、立即跑一次、启停、删除、看返回（最近 3 条样本，`collector_preview`）、运行历史（`recent_collector_runs`）、凭据增删（只显示主机名+头部名）、发一条测试通知。交互口径明确写着"定时是内核的事，这里不参与"。
出处：`src/ui/components/CollectorManager.tsx:20-27`（注释）、`79-112`（refresh/add）、`112-140`（新增，间隔校验 `117`）、`142-172`（凭据）、`208-254`（看返回 / run·toggle·delete）、`256-278`（页头与看返回面板）、`293-346`（表单）、`351-408`（凭据表单）、`445-460`（行内按钮）
意义：**已有**。岛的"数据源配置"可以完全复用这个管理界面，岛本身只需读。

**对岛形态的结论**：采集这一层是圭表最适合岛的部分——**采集与展示已经解耦**（5.1 后台线程 + 5.4 本地快照表 + 5.5 凭据隔离），岛只读 `collector_row` 就能拿到"最多 X 秒前"的外部数据，无需新增任何抓取/调度代码；唯一的限制是抓取约束本身（5.6）与"文本 payload 只能应用层取字段"（4.4）。

---

## 6 多窗口与命令令牌（关键风险）

**6.1 令牌是应用级单例，谁加载主页面 URL 谁就轮换它。**
现状：`TokenAuth(Mutex<String>)` 由 `.manage()` 挂成全局状态（只此一份）；`rotate()` 直接把内部字符串换掉。`on_page_load` 里：只处理 `PageLoadEvent::Finished`（`1811-1817`）→ 按 URL 前缀判定"是不是我们自己的页面"（`http://localhost:1420/`、`http://tauri.localhost/`、`tauri://localhost/` 及两个无斜杠变体）（`1818-1826`）→ 取全局 state → `rotate()` → `webview.eval("window.__GB_TOKEN__ = ...")`（`1827-1833`）。
出处：`src-tauri/src/lib.rs:1746-1759`、`1811-1835`、`1782-1801`（`guard`/定长比较）；前端读取 `src/shell/tauri.ts:23-26`、`34-59`、`61-75`
意义：**冲突（最高风险）**。过滤条件是按 **URL**，不是按 **window label**：第二个 webview 只要加载同一个 `tauri://localhost/`（或同一个 devUrl），就会 `rotate()` 掉全局令牌 → 主窗口手里那份立刻作废。主窗口前端的补救只有"再读一次**自己 window** 上的 `__GB_TOKEN__`"（`tauri.ts:65-74`），拿不到别的窗口的新值 →（推断）主窗口会持续收到"缺少或错误的会话令牌"，直到页面重载。**这是加岛窗口前必须先改的一处。**

**6.2 单窗口是硬事实，不是习惯。**
现状：`tauri.conf.json` 的 `windows` 只有 `main`；`src-tauri` 全量搜 `WebviewWindow` / `WebviewWindowBuilder` / `WindowBuilder` → **0 命中**；窗口只通过 `get_webview_window("main")` 取用（`481`、`1910`、`1924`）。命令令牌、托盘、热键、日志、数据库、指标采样全部围绕"一个窗口"写。
出处：`src-tauri/tauri.conf.json:13-26`；`src-tauri/src/lib.rs:479-484`、`1908-1931`；grep 结果见上
意义：**没有**。岛若是第二窗口 = 从零建；岛若是主窗口内的一条 = 不动这层。

**6.3 capability 只授权给 `main`。**
现状：`{"windows": ["main"], "permissions": ["core:default", "core:window:allow-minimize", "core:window:allow-toggle-maximize", "core:window:allow-close", "core:window:allow-is-maximized", "core:window:allow-start-dragging", "core:window:allow-start-resize-dragging"]}`。整个 `capabilities/` 目录只有这一个文件。
出处：`src-tauri/capabilities/default.json:5-16`（`windows` 在 `5-7`）；目录清单（只有一个 `default.json`）
意义：**冲突**。新窗口 label 不在 `windows` 白名单里 → 该窗口没有任何 capability（推断：Tauri 2 的 ACL 语义是按 label 匹配；表现为该窗口的 IPC 全被拒）。修法是把 label 加进数组或改成通配。另注意：现有授权里**没有** `set-always-on-top` / `set-position` / `set-size`，岛的"贴边 + 置顶 + 改尺寸"这三件事，即使开了新窗口也必须补权限（或者全部走 Rust 侧——Rust 侧调用不受 ACL 约束，`lib.rs:507-509` 就是 Rust 侧直接 `set_always_on_top`）。

**6.4 Rust 侧命令不受 ACL 约束，但受令牌约束。**
现状：所有命令第一行 `guard(&auth, &token)?`；`guard` 与全局唯一令牌做定长比较，不匹配返回"这条命令只接受主页面调用"。岛窗口即便拿到 capability，只要它没有主令牌，`read_system_metrics`、`query_rows` 这些照样拒。
出处：`lib.rs:1782-1788`、`1791-1801`；命令名单 `1943-1984`（41 个命令全部带 token 形参）
意义：**冲突**。岛若独立窗口要读指标，必须解决"第二个窗口如何合法拿到令牌"——要么改 `on_page_load` 按 label 分发给不同令牌、要么给岛一条独立的最小令牌域。现状是"一个令牌 = 一个窗口"。

**6.5 `transparent` 与 `alwaysOnTop` 都还没配。**
现状：conf 的窗口项里没有这两个键；`set_always_on_top` 只在唤回时瞬时 true→false（`lib.rs:507-509`）；`Cargo.toml` 的 tauri features 只开了 `tray-icon`；无 `tauri-plugin-window-state`。
出处：`src-tauri/tauri.conf.json:13-26`；`lib.rs:504-510`；`src-tauri/Cargo.toml:20-29`
意义：**没有**。岛若要做"圆角/半透明/悬浮阴影"，需要 `transparent: true`（Windows 上还牵扯 WebView2 的透明合成）＋ `alwaysOnTop: true` ＋ 可能的 `skipTaskbar`，三项配置全是新增。

**6.6 沙箱 iframe 与令牌的关系已经收口（不会误伤）。**
现状：`on_page_load` 的 URL 过滤就是为了跳开沙箱的 `about:srcdoc`（注释写明"否则一个卡片加载就能把令牌换掉"）；前端 `waitForToken` 给 3 秒窗口轮询，超时报"没等到会话令牌…这不是网络问题，是外壳没完成握手"。
出处：`lib.rs:1806-1810`（注释）、`1818-1826`；`src/shell/tauri.ts:28-59`
意义：**已有**。岛里跑的沙箱卡不会碰令牌；风险只在"新窗口的页面加载事件"上（6.1）。

**对岛形态的结论**：如果岛做成**第二个 Tauri 窗口**，现有实现有三处会直接挡死：①`capabilities/default.json` 的 `windows: ["main"]`（6.3）；②`on_page_load` 按 URL（而不是 window label）轮换全局单例令牌，第二窗口一加载就把主窗口令牌打废（6.1）；③conf 里没有第二个窗口、也没有 `transparent/alwaysOnTop`（6.5）。如果岛做成**主窗口内的一条**，这三处都不触发，但要接受 `minHeight: 600`、窗口必须可见、无法覆盖在全屏应用之上等形态限制。

---

## 7 节奏与多显示器

**7.1 自动同步：4 秒防抖，合并式，不排队。**
现状：`DEFAULT_DEBOUNCE_MS = 4000`；`schedule()` 先清定时器再重设（真正的防抖）；上传在跑时再来的请求只记 `again=true`，跑完再排一次（注释"合并成一次，不排队堆积"）；`diverged` 不自动重试。
出处：`src/data/auto-sync.ts:44`、`125-133`、`73-79`、`93-112`；接线 `src/ui/App.tsx:228-246`；布局变化触发 `Workspace.tsx:226-227`
意义：**已有**。岛里的设置/位置变更若也存 `setting` 表，写一次也会被这条防抖合并进同一次整库上传——不需要新机制。

**7.2 沙箱卡刷新通道：`refreshToken` → `gb:refresh` → `gbOnRefresh`。**
现状：`bumpRefresh()` 让 `refreshTick + 1`；`ComponentPane` 把它作为 `refreshToken` 传给渲染器；`SandboxCard` 在 `refreshToken` 变化时 `postMessage({type:'gb:refresh', token})`；沙箱运行时调用卡片注册的 `gbOnRefresh` handler，并额外派发同名 DOM 事件兜底。
出处：`src/ui/state.ts:150-151`；`ComponentPane.tsx:190`；`SandboxCard.tsx:282-286`；运行时 `SandboxCard.tsx:149-157`
意义：**已有**。岛要"外壳一刷新，条里的卡跟着重取"，这条通道直接可用。

**7.3 两张真数据卡的自刷新周期：一张有 60s 定时器，另一张仓库副本里没有。**
现状：`tools/cards/opencode-usage.html` 注册 `gbOnRefresh(load)` 并 `setInterval(load, 60000)`；`tools/cards/vikunja-tasks.html` 只在末尾 `load()` 一次，**没有** `gbOnRefresh`、**没有** `setInterval`。
出处：`tools/cards/opencode-usage.html:213`、`215`；`tools/cards/vikunja-tasks.html:159`、`193`（全文 194 行，grep `setInterval|gbOnRefresh` 无命中）
意义：**半有 + 一处不一致**。规格 D-178（`docs/00-需求与方案.md:458`）写"Vikunja 卡注册 `gbOnRefresh(load)` 并每 60 秒自动重读、显示「更新于 HH:MM」"，但仓库里的卡片副本没有这段——**卡片真实内容在库里的 `component` 表，不在仓库**（推断：库里那张可能是更新版本，也可能规格描述的是当时状态）。岛如果要依赖"卡片自带定时刷新"，这一点必须先核实库里实况。

**7.4 采集侧节奏：间隔 ≥10s、扫描 5s、退避 30/60/120。**
现状：`validate_collector` 要求 `interval_seconds ≥ 10`；调度器每 5 秒扫一次 due；退避见 5.2；采集结果每轮"先删后写"，所以卡片看到的永远是"某一次抓取的全量快照"。
出处：`lib.rs:588-590`、`610`；`db.rs:654-662`；`db.rs:719-727`
意义：**已有**。岛显示"数据新鲜度"可以用 `collector_row.fetched_at_us`（白名单列，`db.rs:209`）直接算。

**7.5 外壳侧节奏汇总（岛可参照的三个档）。**
现状：系统指标 2s、采集快照 10s、采集器概况 30s、同步防抖 4s、布局保存防抖 400ms、（沙箱卡）1 次/分钟。没有任何"全局统一的 tick"。
出处：`App.tsx:331`、`376`、`205`；`auto-sync.ts:44`；`Workspace.tsx:68`；`tools/cards/opencode-usage.html:215`
意义：**半有**。岛的收起态不该跑 2s 级轮询（岛常驻、电池与 CPU 敏感）；现有节奏里 10s / 30s 两档更适合"常驻"，但这需要岛自己有节流策略，代码里没有。

**7.6 多显示器：只有一处 Win32 查询，且只用于全屏判断。**
现状：全仓（`src/` + `src-tauri/src/`）关于显示器的调用只有 `MonitorFromWindow` + `GetMonitorInfoW`（在 `foreground_is_other_fullscreen` 里）；**没有** `available_monitors`、`monitor_from_point`、`current_monitor`、`primary_monitor`、`work_area` 的任何调用；**没有** `set_position` / `outer_position` / `set_size`；没有窗口状态持久化插件。
出处：`src-tauri/src/lib.rs:430`、`460-467`；（反证）grep 上述符号在业务代码中 0 命中；依赖 `src-tauri/Cargo.toml:20-29`
意义：**没有**。岛的核心几何（贴哪块屏、哪条边、工作区（扣除任务栏）多高、DPI 缩放多少、多屏切换后怎么跟随）在圭表里零基础；唯一可借的是"用 Win32 直接算"的既有风格（`lib.rs:427-475` 已经在做 Win32 直调）。

**7.7 capability 里没有授予任何窗口几何/显示器命令（但 `core:default` 可能已含只读部分）。**
现状：`default.json` 显式列了 6 条窗口命令（最小化/切换最大化/关闭/是否最大化/开始拖动/开始缩放拖动），其余靠 `core:default`。`core:default` 是否含 `available_monitors` 等只读命令未逐行核实（schema 文件过大）。
出处：`src-tauri/capabilities/default.json:8-16`
意义：**半有**。即使只读显示器信息在默认权限里可用，代码也从未调用；写类命令（`set-position` / `set-size` / `set-always-on-top`）明确**不在**授权里——岛要贴边定位，要么补 ACL，要么全在 Rust 侧做（Rust 不受 ACL 限制，见 6.3）。

**对岛形态的结论**：节奏这一层基本齐备且可直接复用（7.1 同步防抖、7.2 刷新通道、7.4 采集间隔），岛只要"不引入更快的轮询"就不会破坏现有负载；真正的空白是 **7.6 显示器/工作区/边缘吸附/位置持久化 —— 零基础**。同时要警惕一个反向风险：岛若复用主窗口的 2s 指标轮询（4.6），常驻场景下的频率是过高的。

---

## 附录 A：可写进差距表的"规格有、代码无"清单

| # | 规格/文档说法 | 代码实况 | 出处 |
|---|---|---|---|
| A1 | §5.2 有 `Envelope = 'panel' \| 'bar'`（规格 `:101`） | **有**：类型真实存在 | `component.ts:14` |
| A2 | §5.2"每个类型必须声明支持哪些信封"（规格 `:123`） | **声明有、无人读**：`envelopes` 只出现在三处数据字面量，无任何渲染器分支读它 | `catalog.ts:66/78/93`；反证见 `ComponentPane.tsx:133,188-196` |
| A3 | §5.2"若支持 bar 就必须提供紧凑渲染（单行、不可滚动、详情走悬停/弹出），不是把 panel 缩小"（规格 `:123-124`） | **无**：没有任何紧凑渲染实现；唯一尺寸手段是 `zoom` 整体缩放（正是规格禁止的做法） | `component.ts:155-175`；`ComponentPane.tsx:168-184` |
| A4 | 规格 §5.2 的接口名 `ComponentTypeSpec`（规格 `:114`） | 代码里 `ComponentTypeSpec` 在 **ui 层**（= `CatalogEntry` + `fields` + `render`），`core` 层对应物叫 `CatalogEntry` | `registry.ts:117-122`；`catalog.ts:22-40` |
| A5 | D-105"条模式在架构上不必重写（= 横向单行的 Workspace）"（规格 `:373`） | **半真**：格子树能表达单行（`orientation: 'HORIZONTAL'`），但无"单行模式"、无 bar 容器、每组自带 44px 标签条 | `workspace.ts:37-46`；`workspace.test.ts:18-27`；`dockview-theme.css:51` |
| A6 | D-106"组件契约现在就加 `envelopes` 声明"（规格 `:374`） | 声明加了，但**没有任何消费方**，等于只加了一个未被读的字段 | 同 A2 |
| A7 | D-178"Vikunja 卡…每 60 秒自动重读"（规格 `:458`） | 仓库里的卡片副本**没有** `gbOnRefresh`/`setInterval`（只有 opencode 额度卡有 60s） | `tools/cards/vikunja-tasks.html:159,193`；`tools/cards/opencode-usage.html:213,215` |
| A8 | §12 问题 6 / M6' 条形态"等明确后再决定"（规格 `:270`、`:313-317`） | 与之一致：条形态的渲染、容器、窗口、多屏**全部零基础** | 见第 1、2、3、7 节 |
| A9 | 岛/边缘常驻/多显示器（本轮新需求） | 代码里**没有任何**相关实现（无 monitor 查询、无 position 设置、无 windows 状态持久化） | 见 7.6 |

## 附录 B：未确认 / 无法只读确认的条目

1. **库里实际的卡片 HTML**（`component` 表）与仓库 `tools/cards/*.html` 是否一致——卡定义是用户数据，只读代码无法确认；A7 的"60 秒"真伪取决于库里那张卡。建议查库或让作者确认。
2. **第二窗口加载同一 URL 时令牌轮换的实际表现**（主窗口是否彻底失效、是否必须重载）——上述为读代码得出的推断（6.1），未运行验证（纪律：不跑 build/不改文件）。
3. **`core:default` 是否已包含 `available_monitors` 等只读窗口命令**——capability schema 文件过大，未逐行核对（7.7）。
4. **Windows 上 `transparent: true` + `decorations: false` + WebView2 的实测效果**（圆角/阴影/点击穿透）——未运行，属实现风险而非现状。
5. **`--mcp` 只读模式的细节**（`run_mcp` / `Db::open_read_only`）本轮未展开，只在 `lib.rs:1712-1734` 确认其存在（岛若想纯只读外部进程，这条路径是另一种可选形态）。
