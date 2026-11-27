# 形态融合分析：从 Daozai 的「岛」到圭表的「可定制岛」

> **状态**：提案（待作者拍板，见 §八）。**本轮不改任何业务代码。**
> **日期**：2026-11-25
> **取证附件**（可逐条复核，每条结论都能在里面找到 `文件:行号`）：
> - [`docs/evidence/island/01-daozai-form.md`](../evidence/island/01-daozai-form.md) —— Daozai 形态拆解（385 行）
> - [`docs/evidence/island/02-guibiao-state.md`](../evidence/island/02-guibiao-state.md) —— 圭表现状取证（350 行）
> - [`docs/evidence/island/03-tauri-windows.md`](../evidence/island/03-tauri-windows.md) —— Tauri 2 / Windows 能力核查（181 行）
> - 参考项目本地克隆：`_latest_build/research/xiaotang-daozai`（GitHub `Renly1994/xiaotang-daozai`，main @ `080e940`，`--depth 1`）
>
> **约定**：未标注的都是**读过代码/文档的事实**；标「（推断）」的是我从结构反推、但没有直接证据的结论；标「（未验）」的是**必须在本机跑一次**才能定的。

---

## 一、Daozai 形态拆解（含来源标注）

### 1.1 一句话本质

**它不是「功能很多的岛」，而是「一块 419×140 的固定画布 + 一套可打断的弹簧形变状态机 + 一层事后换色的皮肤」。**
页面是 9 个硬编码页，每页自己用绝对坐标画（没有统一的行渲染器）；"像岛"真正依赖的是 **Win32 层的窗口区域裁剪 + 独立命中表 + 系统模糊底板**，不是 egui 自带能力。

> 出处：`src/app.rs:23-54`（几何常量）、`src/app.rs:1813-1815`（按页变高）、`src/pages.rs:1-2`（面板局部坐标）、`src/paint.rs:17-72`（画布对象）、`src/native.rs:1-10`（窗口样式）、`src/native.rs:275-285`（`WM_NCHITTEST`）。

### 1.2 空间形态

| 量 | 值 | 出处 |
|---|---|---|
| 展开面板 | 419 × 140 | `src/app.rs:23-24` |
| 展开高度（按页） | 日历 216 / 天气 232 / 额度 176 / 邮件详情 236 / 其余 140 | `src/app.rs:37-38,1813-1815` |
| 收起药丸 | 163 × 30 | `src/app.rs:39-40` |
| 极简细条 | 44 × 4.5 | `src/app.rs:45-46` |
| 透明画布 | 640 × 270（实际分配 960 宽） | `src/app.rs:50-52` |
| 刘海外翻肩 | 宽 17.6、收敛高 16、底部圆角 33 | `src/app.rs:47-49` |
| 胶囊与顶边间隙 | 6 | `src/app.rs:54` |
| 侧边停靠画布 | 500 × 600，竖条宽 36 | `src/side_dock.rs:15-20` |

三档停靠 `Dock::{Top,Left,Right}`（`src/model.rs:164-185`）；侧边展开后**内容不变、锚点变**（`src/side_dock.rs:3-6`）。刘海与胶囊是两种 `IslandShape`，与皮肤、停靠边**三者正交**（`src/model.rs:199-288`）。

**关键手法**：圆角/肩宽随展开进度**插值**，不是固定值（`src/app.rs:2023-2027`）；**命中区 ≥ 绘制区**（收起时 `bw+12 × bh+4`，展开时 `PW+8 × h+2`），胶囊形态还会把命中区向上补 6pt 到屏幕最顶端（`src/app.rs:2292-2313`）；侧边停靠的命中区"外扩 4/6 点并一直延伸到屏幕边缘"（`src/side_dock.rs:82-96`）。

收起态与展开态是**同一份内容 + 裁剪**：内容不做缩放，按面板裁剪"揭开"（`reveal = smoothstep(0.50,0.97,p)`，`src/app.rs:2066-2068`）。

### 1.3 时间形态（这是最值得抄的一节）

状态机只有一个函数 `morph(want, inside, t, dt)`（`src/app.rs:2793-2794`），`want` 的完整表达式在 `src/app.rs:2000`：

```
want = (page_hover && !hover_lock && (compact_notices || notice.is_none() || open))
     || (open && on_notice)
     || (open && t < forced_open_until)
     || drag_hot || volume_dragging
     || (is_editing() && open)
```

- **触发展开 = 光标停留，不是点击**：`HOVER_INTENT = 0.20s`（极简模式 `0.40s`），门槛前只做轻微胀大 `SWELL = (1.075, 1.13)` 作为反馈（`src/app.rs:86-91,97`，用法 `2823-2830`）。
- **收起 = 离开宽限 120ms**：`LEAVE_DELAY = 0.12`，"这段时间内回来不会收"（`src/app.rs:89,2831-2845`）。
- **没有"展开 N 秒自动收"**；`forced_open_until` 是「保底**不**收起」4 秒（点未读/跳页时用，`src/app.rs:1533,2479`）。
- **没有热键**：`src/native.rs:10` 明说"不注册键盘钩子"；主窗口是 `NOACTIVATE`，日常收不到键盘事件。
- **动画 = 可打断的二阶弹簧**（`x'' = -k(x-target) - c·x'`，子步 ≤1/480s，30–240Hz 轨迹一致，`src/anim.rs:1-45`）：
  - 展开宽 `OPEN_W = (k 330, ζ 0.70)`（欠阻尼、末段 ~5% 过冲）、展开高 `OPEN_H = (290, 0.74)`（"高度略软于宽度，像垂落下来"）
  - 收起 `CLOSE = (620, 1.0)`（临界阻尼，约 0.18s，无回弹）
  - 出处 `src/app.rs:92-98`；"目标随时可改、速度保留，所以展开途中移开、收起途中回来都不会跳变"（`src/anim.rs:3-4`）
- **打断式临时展开**有两种，性质不同：①真的展开岛体 4 秒（`forced_open_until`）；②**不展开**，只在岛旁滑出一块 44 宽的提醒徽标（`notice_width.target = 44.0`，`src/app.rs:1868`），点了才出详情卡。

### 1.4 信息层级

- **收起态 = 一条常驻栏，按槽位排布**（不是自由布局）：槽位常量 `CLOCK/BATTERY/QUOTA/WEATHER/MUSIC/FOCUS/BELL/PET`，槽宽表 `WIDTHS = [44,20,27,27,27,38,14,focus_bar::WIDTH,20,32]`，槽距 12、左右各留 16（`src/bar_layout.rs:4-20,48-50`）。
- **塞不下就整体缩小**，不是隐藏/滚动：`width.min(WIN_W-32)` + 绘制时 `fit = ((WIN_W-32)/width).min(1.0)`（`src/app.rs:1794,2874`）。
- **展开态 = 一屏一页，没有标签条**：只有左右箭头 + 底部页码豆 + 滚轮（`src/app.rs:3120-3149`）；滚轮两段式（先喂内部列表、到边界才翻页，累计 ≥8.0 触发，`src/app.rs:1949-1997`）。
- **二级形态有三种**：岛旁徽标→岛旁详情卡（靠近屏幕右缘会向左翻，点外部关闭，`src/app.rs:2488-2495`）；岛旁未读胶囊（`src/app.rs:2400-2437`）；真正的独立 OS 子窗口（设置 690×560、邮件全文 700×620，`src/extras.rs:1458-1461`、`src/mail_reader.rs:85-86`）。

### 1.5 页面模型

- 页面是**硬编码 9 页**：`PAGE_NAMES = ["音乐","专注","健康","置物架","待办","邮箱","AI 额度","日程","天气"]`（`src/app.rs:81`），分派是 `match`，**没有注册表**（`src/app.rs:3157-3170`）。
- 页面内**没有统一行渲染器**，每页自己绝对坐标画（置物架 `slot=68`、待办 `row_y=46+r*22`、邮箱 `row_h` 两档 21.5/34，`src/pages.rs:716-720,934,1111`）。
- **可定制只有三份纯数据**（全部存 `%APPDATA%\Daozai\settings.txt`）：

| 关注点 | 结构 | 字段 | 默认 | 校验 |
|---|---|---|---|---|
| 页面开关 | `[bool; 9]` | `visible_pages` | 全 true | 不许关到零页（`src/app.rs:1600-1603`、`src/model.rs:421`） |
| 页面排序 | `[usize; 9]` | `page_order` | 0..8 | 9 个互不重复；旧 8 项自动补天气（`src/model.rs:345-372`） |
| 常驻栏排序 | `Vec<usize>` | `resident_order` | 空 = `DEFAULT_ORDER` | 7 项且每槽一次（`src/bar_layout.rs:21-23`） |

- 语义规则写在代码里：**关页 = 关模块**（`module_on(page) == visible_pages[page]`，关页后后台同步与提醒一起停，`src/app.rs:1574-1583`）。

### 1.6 状态与降级

| 场景 | 行为 | 出处 |
|---|---|---|
| 断网 | **没有全局离线指示**；各页自己表达（天气用缓存 + `stale` 色；额度用橙色小点；无数据给一句人话） | `src/app.rs:125-126,3034`；`src/weather_ui.rs:965-988`；`src/quota_ui.rs:381-406` |
| 未登录/过期 | provider 给「一句人话 + 冷却秒数」，**页面内文案，不弹窗** | `src/kiro_quota.rs:68`、`src/workbuddy_quota.rs:58`、`src/app.rs:1147` |
| 遮挡避让 | 应用列表（内置 18 个浏览器进程名 + 自定义）遮住岛 → **收成 44×4.5 细线并点穿**，不是隐藏 | `src/model.rs:214-218`、`src/avoidance.rs:46`、`src/app.rs:1766,1841-1849`、`src/system.rs:436-464` |
| 全屏前台 | 只隐藏**岛所在那块屏**的全屏（纯函数 `hide_for_fullscreen`） | `src/display_layout.rs:310-331` |
| 多显示器 | 枚举 + 稳定 id（`DeviceID`）、三级回退（指定屏→主屏→第一个）、位置是**比例**不是像素 | `src/display_layout.rs:19-47,59-88` |

### 1.7 视觉系统

- 皮肤是 **5 个枚举值**，与形状/停靠边正交（`src/model.rs:101-135`）。
- 落地方式**不是多套组件**，而是"一帧画完后对图形列表统一换色"（`src/skin_paint.rs:1-8`）：`Palette { paper, ink, accent, dark_alpha, lift, darken, chip }` 三份常量（`src/skin_paint.rs:12-35`），中性色按亮度插值、彩色只换主题蓝（`src/skin_paint.rs:90-133`）。`Classic`/`Fluid` 不参与换色，`Fluid` 是独立实现（`src/app.rs:2497-2500`、`src/fluid.rs`）。
- 毛玻璃**不在 egui 里**：DWM `DwmEnableBlurBehindWindow`（`src/native.rs:143-154`）+ 独立 backdrop 层；着色量按 **WCAG 4.8:1 反算**（`src/glass.rs:116-139`）；"玻璃厚度"是 `0..1` 标量，再喂给阴影强度（`src/glass.rs:37-45`）。

### 1.8 工程取舍

- **"为什么选 egui"没有任何作者自述**：`AGENTS.md`（2 行交付纪律）、`CONTRIBUTING.md`、`CHANGELOG.md` 都没有选型理由；只有 `README.md:22`「不依赖 Electron」和 `docs/DEPENDENCIES.md:7-8`「fork 了 eframe/egui 0.31.1 处理 WGL/缩放/焦点」。（推断：他们要的是像素级控制 Windows 窗口，Web 栈要绕。）
- **窗口**：单个 `WS_POPUP` 透明置顶窗（`with_decorations(false).with_transparent(true).with_active(false).with_taskbar(false)`，`src/main.rs:1080-1090`），样式在原生侧补 `WS_EX_TOPMOST|TOOLWINDOW|NOACTIVATE`（`src/native.rs:328-356`）。
- **动画状态**：全放 `App` 字段，每帧 `step(dt)`；时间来自 `Env::t`，"不读系统时钟，所以录屏可逐帧复现"（`src/app.rs:1-4`）。
- **避让/全屏检测不在绘制帧里**：后台线程采样 + `GetForegroundWindow` + 进程名 + 矩形相交（`src/system.rs:38-66,466-553`）。

### 1.9 对我们有移植价值 / 没有移植价值

**值得抄（规则层，与 UI 框架无关）**：①`want` 表达式 + 200/120ms 两个数；②可打断弹簧参数；③三份纯数据模型与严格校验（不许关空、不许重复、旧配置迁移）；④"命中区 ≥ 绘制区"；⑤避让/全屏/多屏的纯函数（可直接在 Rust 里落成函数 + 单测）；⑥降级一律"一句话 + 冷却、不弹窗"；⑦"厚度→阴影强度""对比度反算透明度"两条可测的视觉规则。

**不能抄（egui/Win32 专属）**：`SetWindowRgn` 轮廓裁剪、`HIT` 表 + `HTTRANSPARENT`、逐像素分层窗口兜底（`src/layered.rs`）、`Card` 绝对坐标画布、`recolor_layer` 事后换色、DWM 模糊底板每帧重建。（推断：这五项在 WebView2 下要么没有对应物，要么正是我们该用 CSS/窗口级能力替代的部分。）

---

## 二、与圭表的差距对照表

### 2.1 逐项对照

| # | 形态要素 | Daozai | 圭表现状（出处） | 差距 |
|---|---|---|---|---|
| 1 | 独立的常驻小窗 | 单 `WS_POPUP` 透明置顶窗 | 只有 `app.windows[0] = main`；全仓 0 处 `WebviewWindowBuilder`（`src-tauri/tauri.conf.json:13-26`） | **没有** |
| 2 | 无边框 | 是 | `decorations: false` + 自绘标题条（`tauri.conf.json:23`、`src/ui/TitleBar.tsx`） | 已有 |
| 3 | 透明 / 置顶 / 不进任务栏 | 原生样式位 | conf 里 `transparent`/`alwaysOnTop` 都没有；`set_always_on_top` 只在唤回时瞬时 true→false（`lib.rs:507-509`） | 没有 |
| 4 | 贴边 + 工作区 + DPI | 比例化位置、避开顶栏 | 全仓只有 `MonitorFromWindow`+`GetMonitorInfoW` 两处，且只服务全屏判定；无 `available_monitors`/`work_area`/`set_position`（`lib.rs:427-475`） | 没有 |
| 5 | 位置持久化 | `settings.txt` | 无 `tauri-plugin-window-state`，无 `set_size/outer_position`；每次启动 1200×800 | 没有 |
| 6 | 悬停展开（意图缓冲） | 200ms / 极简 400ms | 无；且 **Tauri 不转发 `CursorEntered/CursorLeft`**（tao 有、runtime 丢弃） | 没有（要绕） |
| 7 | 离开收起 | 120ms 宽限 | `toggle_main_window` 只判「前台是本进程」（`lib.rs:490-493`） | 半有 |
| 8 | 收起态的读数条 | 槽位 + 缩放兜底 | 状态条 `<footer>` 一行 nowrap，44px 高；只能「点 + 名称 + 文本」（`src/ui/StatusBar.tsx:4-14`、`StatusBar.css:3-17`） | 半有 |
| 9 | 常驻条「显示哪些 + 顺序」 | `resident_order` + 严格校验 | **已经是一样的模型**：`statusbar.terms` 有序数组（在数组=显示，顺序=顺序）+ `statusbar.custom`（`src/core/status-terms.ts:14,42-60`、`custom-status.ts:30-64`） | 已有 |
| 10 | 卡片体积可重复 | — | 定义 id ≠ 面板实例 id（`~随机4位`），同一张卡可放多份（`src/core/panel-instance.ts:16-45`） | 已有 |
| 11 | 可自造信息单元 | 无（内置页面） | HTML 沙箱卡 + `gbRender/gbOnData/gbQuery/gbWrite/gbFetch/gbOnRefresh`（`src/ui/components/SandboxCard.tsx:129-241`） | 已有（核心资产） |
| 12 | 卡片能在「条」里活 | 页面手绘 | `Envelope='panel'\|'bar'` **类型存在**（`component.ts:14`），但 `'bar'` 全仓只出现这一次；三个类型全 `envelopes:['panel']`（`catalog.ts:66,78,93`）；**无任何渲染器读它**；渲染器 props 里没有尺寸/信封入参（`src/ui/components/types.ts:27-47`）；唯一尺寸手段是 `zoom` 整体缩放（`component.ts:155-175`）——**正是规格 §5.2 明令禁止的做法** | **没有（规格有、代码无）** |
| 13 | 采集数据上常驻屏 | 各 provider | `collector_row` 已在沙箱查询白名单，`where:{source}` 可用（`src/core/sandbox.ts:37,117-139`）；后台线程 5s 扫描（`lib.rs:608-632`） | 已有 |
| 14 | 断网/失败降级 | 页面内一句话 | 状态条 `tone:'alert'` + 采集失败退避 30/60/120（`src/ui/StatusBar.tsx:13`、`db.rs:654-662`）；无全局离线态 | 半有 |
| 15 | 全屏抑制 | 只认岛所在屏 | `foreground_is_other_fullscreen()` 判据已被真机校准（±1px + 无 `WS_CAPTION`，`lib.rs:427-475`），**但开头 `pid==自己 → false`** | 半有（会自伤） |
| 16 | 遮挡避让（自定义应用名单） | 有 | 零基础 | 没有 |
| 17 | 多显示器跟随 | 稳定 id + 比例位置 | 零基础 | 没有 |
| 18 | 皮肤 / 毛玻璃 | 5 皮肤 + DWM 模糊 | 主题编辑器 14 个令牌（`docs/00-需求与方案.md` D-143）、`tokens.css:67 --gb-radius:3px`（几乎不圆）；无窗口级 vibrancy | 半有 |
| 19 | 多窗口命令令牌 | — | `TokenAuth(Mutex<String>)` **全局单值**；`on_page_load` 按 **URL**（不是 window label）轮换（`lib.rs:1746-1759,1811-1835`） | **冲突（最高风险）** |
| 20 | capability | — | `"windows": ["main"]`，整个目录只有这一个文件（`src-tauri/capabilities/default.json:5-7`） | **冲突** |
| 21 | 进程退出语义 | 单窗 | 用 `.run(generate_context!())` 无回调；窗口集合非空时不发 `ExitRequested`（`lib.rs:1985`） | **冲突** |
| 22 | 「条」的容器 | 自绘 | dockview 每组标签条 `--dv-tabs-and-actions-container-height: var(--gb-touch)` = **44px**（`dockview-theme.css:51`、`tokens.css:69`）；conf `minHeight: 600`（`:20`） | **冲突** |

### 2.2 四组冲突逐个判断

**① 常驻边缘的岛 vs 可自由分区的多面板工作台 —— 能共存，但不是并列关系。**
两者是**两种工作姿势**：岛是"扫一眼"，工作台是"动手改"。共存的唯一稳的分工是：**工作台是主，岛是副；岛只负责"看"和"跳"，不负责"改"。** 一旦允许在岛上编辑/写数据，岛就会长成第二个工作台（每个功能都想上岛），两组状态机、两套交互、两处 bug —— 这正是 Daozai 用"内置页面 + 不许写"换来的稳定。**结论：岛 = 工作台的取景器（viewfinder），不是第二个工作台。**

**② 内置页面（低定制） vs 沙箱卡片（高定制） —— 页面不是要抄的层级，卡片才是。**
Daozai 的「页面」= 一块内容；我们的「卡片」= 一块内容。**对应关系是"页面 ←→ 岛展开态的一屏卡片"，不是"页面 ←→ 标签页系统"。** 值得抄的只有页面那三份**纯数据**（开关/顺序/不许空），不抄"9 个硬编码页"。反过来说：Daozai 的页面之所以必须内置，是因为它没有"卡片即数据"这层；我们恰好有 —— 这是我们能比它**更可定制**的地方，也是本方案唯一真正的增量。

**③ 固定信息层级 vs 用户自定义布局 —— 可定制性放在"条目清单"，不放在"几何"。**
岛收起态只有一条，这是**产品识别度**（规格 §4.2 已经写过"整体外壳不可变"）。所以：几何（厚度、圆角、停靠边、展开高度）**不给改**；**给改的是"哪几格、什么顺序、哪块屏"**。这不是妥协 —— Daozai 的可定制也只有这一层（`resident_order` + `visible_pages`），而我们的"格子"可以指向**用户自己造的卡片**，定制上限比它高一档。

**④ egui 即时模式 vs Web/React 声明式 —— 状态机更便宜，窗口形状更贵。**

| 形态细节 | egui/Win32（Daozai） | Web/React + WebView2（我们） | 谁便宜 |
|---|---|---|---|
| 布局/排版/文字 | 手写绝对坐标 | flex/grid + CSS | **我们** |
| 主题/皮肤 | 整帧换色后处理 | CSS 变量（已有 14 令牌） | **我们** |
| 内容"揭开"与淡入 | 裁剪 + alpha | `clip-path`/`overflow` + transition | **我们** |
| 可打断弹簧 | 20 行 | 要自己写 rAF `useSpring`（CSS transition 不能中途保速度） | 平（一次性成本） |
| 窗口形状（凹肩/非矩形） | `SetWindowRgn` 任意多边形 | 只能"透明矩形 + CSS 圆角"，**矩形外的透明区仍然吃点击** | **它**（我们做不到） |
| 逐像素命中/点穿 | 自定义 HIT 表 | 只能整窗开关 `set_ignore_cursor_events` | **它** |
| 展开时窗口尺寸动画 | 每帧 `SetWindowPos`，无 WebView 重排 | 每帧 `set_size` 会触发 WebView2 重排 → **（未验）可能卡** | **它** |
| 悬停检测（窗口外） | `GetCursorPos`/钩子 | Tauri 没有 cursor 事件 → 同样要 `GetCursorPos` 轮询 | 平 |
| 毛玻璃 | DWM 底板手工摆位 | `set_effects`（内部就是 window-vibrancy 0.8.1），但要求 `transparent:true` | **我们**（接口现成，效果需实测） |
| 调试/迭代 | Rust 重编译 | 浏览器 devtools + HMR | **我们** |

**④的结论**：把"形变手感"原样搬过来是**最贵且最不确定**的一项；把"状态机 + 三条降级规则 + 三份数据模型"搬过来是最便宜的。方案里应默认"放弃果冻形变，换取可落地"，只在探针证明不卡时才加回来。

---

## 三、三个融合方案（ASCII 线框 + 代价）

### 方案 A：双形态并存（第二个窗口 = 岛）

**形态长什么样**

```
┌──────────────────── 屏幕顶边（可以是第二块屏） ────────────────────────┐
│                                                                       │
│              ╭─────────────────────────────────────────╮              │
│  收起态 46×28 │ ●同步 · 采集2 · 09:41 · 额度 5h 23%     │              │
│              ╰─────────────────────────────────────────╯              │
│              ╭─────────────────────────────────────────╮              │
│  悬停 200ms   │ 09:41 周四                     ╭─────╮  │  展开 480×300 │
│  展开         │ 本月已用 23%  ▓▓▓▓▓▓░░░░░░░░    │  ⤢  │  │              │
│              │ ┌───────────────┐ ┌───────────────┐╰─────╯  │              │
│              │ │ 待办 3 件      │ │ 5h 额度 2%    │       │              │
│              │ │ (沙箱卡 bar 版) │ │ (内置读数格)   │       │              │
│              │ └───────────────┘ └───────────────┘       │              │
│              │  点任意格 → 主窗口打开那张卡并高亮           │              │
│              ╰─────────────────────────────────────────╯              │
└───────────────────────────────────────────────────────────────────────┘

主窗口（原样：可最小化、不置顶、dockview 自由分区）  ← 主
```

**用户怎么用**：平时岛贴在顶边（或左右边）当取景器；光标靠近展开；点某一格 → 主窗口被唤回并定位到那张卡；改布局、编辑卡片仍回工作台。

**要改哪些代码**：新增第二窗口（`src-tauri/src/island.rs` + `tauri.conf.json` 或 setup 里建窗）、岛前端入口（`island.html` + `src/island/*`）、capability 新文件、令牌模型改造、托盘加一项、热键语义修正、显示器/工作区/DPI 计算、悬停状态机（Rust 侧轮询 `GetCursorPos`）。

**代价**：
1. **令牌（最贵）**：现状是"一个窗口一把钥匙"（`TokenAuth` 单值 + 按 URL 轮换）。双窗口必现"岛一加载 → 主窗口全部命令失效"（`lib.rs:1746-1759,1811-1835`）。
2. 第二个 WebView2 实例（内存/启动时间，量级待测）。
3. 两套渲染链要同时维护（同一张卡的 panel 版与 bar 版）。
4. 窗口形变（每帧 resize）是否流畅 **（未验）**。
5. 退出语义反转：主窗口关掉进程不退（`tauri-runtime-wry` 窗口集合非空不抛 `ExitRequested`），必须显式处理。
6. `skip_taskbar` 在 Windows 走 `ITaskbarList::DeleteTab`，**不进任务栏但可能仍在 Alt+Tab**（未验，需补 `WS_EX_TOOLWINDOW`）。

**放弃了什么**：放弃"单窗口简单"；放弃"形变一定丝滑"（先按不丝滑设计）；第一版放弃岛上的任何写操作。

### 方案 B：工作台可折叠（同一窗口缩成一条）

**形态长什么样**

```
┌───────────────────── 主窗口（同一个窗口） 1200×800 ─────────────────────┐
│ 标题条                                                                  │
├─────────────────────────────────────────────────────────────────────────┤
│  dockview 工作台（展开态原样）                                           │
├─────────────────────────────────────────────────────────────────────────┤
│ ●同步 · 采集2 · 09:41 · 5h 23%                              [收起 ▲]     │
└─────────────────────────────────────────────────────────────────────────┘
        │ 点「收起」→ 同一个窗口改成 1200×48 并贴顶
        ▼
┌──────────────────────────── 1200×48 ───────────────────────────────────┐
│ ●同步 · 采集2 · 09:41 · 5h 23%                              [展开 ▼]    │
└─────────────────────────────────────────────────────────────────────────┘
   仍是普通窗口：在任务栏 / Alt+Tab 里；不置顶；只能在一处；展开会盖住屏幕
```

**用户怎么用**：Alt+Q 或按钮在"工作台/条"之间切换；条上点一格展开成工作台。

**要改哪些代码**：`tauri.conf.json` 的 `minHeight`/`decorations` 配合、窗口 resize 与贴顶逻辑（Rust 新命令）、状态条升级为"常驻条 + 可点格子"、`App.css` 栅格加一条折叠态、`island.items` 数据模型（与 A 共用）。

**代价**：便宜（无第二窗口、无令牌改造、无 capability）；但**形态上限很硬**：它不是常驻环境物，只是"窗口被压扁"，条和工作台互斥（不能一边看条一边干活），且 dockview 每次折叠/展开要重排。

**放弃了什么**：放弃"环境物"（ambient）这个性质本身 —— 这正是 Daozai 的全部价值。**结论：B 不是 A 的替代，而是 A 的降级路线**（若第二窗口被证明太贵/太卡，退到 B，产品退化为"随时一键压扁的工作台"）。

### 方案 C：卡片声明式形态（把形态差异下沉到卡片契约）

**形态长什么样**

```jsonc
// 卡片定义（数据，可同步、可 diff、可让 AI 生成）
{
  "type": "sandbox",
  "envelopes": ["panel", "bar"],
  "props": {
    "html":     "……完整版（任意尺寸，可滚动）……",
    "barHtml":  "……单行版（固定高，不滚动，只显示一个数）……"
  }
}
        │
        ├── panel 信封 → 工作台格子（现有渲染器，原样）
        └── bar   信封 → 岛/条里的 24–30px 单行（新渲染器）
```

**用户怎么用**：写卡时可选"顺便写一个条版"；没写条版的卡在岛的设置里显示"不可用于条"。

**要改哪些代码**：`src/core/catalog.ts`（`envelopes` 加 `'bar'`）、`src/core/component.ts`（`SandboxProps` 加 `barHtml/barCss` 校验）、`src/ui/components/types.ts`（`CardRenderProps` 加 `envelope`/尺寸）、新 `src/ui/island/BarSlot.tsx`、AI 说明书 + 防漂移测试（D-132 那套）。

**代价**：这是一层**契约**，不是形态 —— 它自己没有窗口，必须寄生于 A 或 B。改造成本中等，但**收益最大**：它把"高可定制"真正接到了岛上，而且只动数据、不动安全边界（还是同一个沙箱、同一套 `gbQuery` 白名单）。

**放弃了什么**：放弃"任何卡都能上岛"（只写 panel 版的卡上不去）；放弃"外壳替卡片自适应"（不透支"把 panel 缩小"这条路，那是规格明令禁止的）。

---

## 四、推荐方案与理由（明确说出放弃了什么）

### 4.1 推荐：**C 先落地（契约层）→ A 分三步落地（第二窗口）→ B 只作降级备份**

理由三条，都能落到证据上：

1. **C 是唯一"零风险高收益"的一步**：`Envelope` 与 `envelopes` 已经存在但**没有消费方**（`component.ts:14`、`catalog.ts:66-93`、`ComponentPane.tsx:188-196`）——这是规格 §5.2/D-106 留下的一笔"声明债"，**补上消费方不改变任何现有行为**，而且它同时是 A 和 B 的前置条件。先做它，可以独立验证、独立回退。
2. **A 的能力面已经被核实为"开箱可用"，真正的成本集中在三处**（不是"能不能做"）：令牌模型（`lib.rs:1746-1759`）、capability（`capabilities/default.json:5-7`）、窗口形变手感（未验）。前两处有明确解法（见 4.3），第三处可以先按"不形变"设计 —— 所以 A 的风险是**可拆解、可阶段验证**的。
3. **B 不能单独成立**：它的"条"仍在任务栏、不置顶、与工作台互斥，**恰好把 Daozai 唯一的产品价值（环境常驻）丢掉了**。它只值得作为"如果 A 的窗口形变/透明在真机上不可接受"的退路。

### 4.2 核心问题逐个回答

**Q1「高可定制」具体落在岛的哪一层？**
落在**三层里的第二、三层，第一层不给改**：

| 层 | 内容 | 谁定 | 为什么 |
|---|---|---|---|
| ① 岛壳 | 厚度、圆角、停靠边、展开高度、动效 | **产品定（不可改）** | 产品识别度；规格 §4.2 已有"整体外壳不可变"；一旦开放几何，就会退化成"又一个 dockview" |
| ② 条目清单 | 哪几格、什么顺序、哪块屏 | **数据定（可改，`setting['island.items']`）** | 与现有 `statusbar.terms` 同一套模型（有序数组=显示+顺序），已在用、已验证（`status-terms.ts:42-60`） |
| ③ 条目内容 | 内置读数格（metric/collector/expr）｜沙箱卡的 bar 版 | **用户定（可改，卡片定义里）** | 这才是"岛也高可定制"的实质：格子可以指向**你自己造的卡**，而不是只有内置项 |

**收起态显示什么由谁决定？** 由**条目清单**决定，不看工作台布局 —— 岛和工作台是两套视图，同一张卡可以在两处各出现一次（多实例机制已就位，`panel-instance.ts:16-45`）。**用户能加自己的格子吗？** 能（`custom-status.ts` 的 `kind=metric|collector` + 点路径 + 单位 + 受限表达式，`custom-status.ts:30-64`）。**能放自己的卡片吗？** 能，但要那张卡声明并实现了 `bar` 版（这就是 C 存在的意义）。

**Q2 沙箱卡片在"岛"这种极窄空间里怎么活？**
四条硬规则，全部有依据：
1. **不许缩**：`zoom` 是现有唯一尺寸手段，而规格 §5.2 明说"不是把 panel 渲染缩小"（`component.ts:155-175` vs 规格 §5.2:123-124）。所以条版必须是**卡片自己写的另一份 HTML**（`barHtml`），不是同一份 HTML 缩放。
2. **单行、不滚动**：条版固定高（24–30px），`overflow:hidden`；现有 `.card` 容器的 `overflow:auto`（`Card.css:19`）必须在条版里被覆盖。
3. **点击穿透只在极简态**：正常收起态要能点条目，所以**不能**整窗点穿；只有"被遮挡避让收成细线"或"用户切到极简"时才开 `set_ignore_cursor_events(true)`（Daozai 同款语义：`app.rs:2280`）。
4. **数量与性能上限**：条版是 iframe，每个都是独立文档。建议上限 **≤5 个条版卡**，且**收起态只挂条版、不挂展开页**（展开页的 iframe 在收起时卸载）——这样"常驻"不会变成"常驻跑 5 个定时器"。

**Q3 采集/刷新节奏在"常驻可见"形态下要不要变？**
**不该变快，该变慢，而且分层**：
- 采集**不要动**：调度器是内核线程、5 秒扫一次、默认 300 秒级别（`lib.rs:608-632`，D-162 的两条计划 300 秒）。岛只是读者，**没有任何理由让它更频繁抓取**。反而要显示数据新鲜度：`collector_row.fetched_at_us` 在白名单列里（`db.rs:209`），"3 分钟前"比"每 30 秒重抓"更诚实。
- 本机指标**分层**：现有 2 秒轮询只在"存在 metric 格子"时启动（`App.tsx:318-336`）。岛常驻时建议：**收起态 10s、悬停/展开态 2s、隐藏/全屏 0**（一个 `visibility`→周期的映射，落在岛自己的 store 里）。
- 沙箱卡**只在外壳推数据时刷新**：复用现有 `refreshToken → gb:refresh` 通道（`state.ts:150-151`、`SandboxCard.tsx:282-286`），**条版卡不许自己 `setInterval`**（写进卡片契约；今天 opencode 卡有 60s 自轮询、Vikunja 仓库副本没有 —— 见证据 02 §7.3 的不一致，落 P3 时顺手统一）。

**Q4 多显示器 + 遮挡避让 + 全屏应用忽略，状态机怎么设计？**
**一个状态机、四个输入、三个输出**，跑在 **Rust 侧**（窗口操作只能在 Rust，且它要在页面重载后仍然成立）：

```
输入：cursor(轮询 GetCursorPos 8–10Hz) / foreground(前台窗口+进程+矩形) / focus / monitors(1–2s 轮询)
输出：window.set_size/set_position / set_ignore_cursor_events / set_always_on_top + 可见性 / 事件 island://state → 前端只渲染内容

状态：
        ┌───────────┐  岛所在屏出现全屏（无标题栏+盖满）   ┌────────┐
        │ collapsed │ ─────────────────────────────────▶ │ hidden │
        └─────┬─────┘ ◀───────────────────────────────── └────────┘
   光标入热区│ 200ms（极简 400ms）        光标离开 120ms │
              ▼                                        ▲
        ┌───────────┐ ─────────────────────────────────┘
        │ expanded  │
        └─────┬─────┘
              │ 前台是"避让名单里的应用"且矩形与岛相交
              ▼
        ┌──────────────┐  名单应用离开 → 回 collapsed
        │ minimal_strip│  44×4.5 + 整窗点穿（不隐藏）
        └──────────────┘
```

- **全屏**：复用现有 `foreground_is_other_fullscreen()` 的两个判据（无 `WS_CAPTION` + 四边让 1px 盖满 `rcMonitor`，`lib.rs:450-474`），但**必须去掉开头那个 `pid==自己 → false`**（`lib.rs:443-447`）—— 岛常驻置顶后"前台经常就是岛自己"，这条会让判据永远失效。再把"盖满"换成"盖满**岛所在那块屏**"。
- **遮挡避让**：这是**新增**（零基础）。判据照抄 Daozai 的形状：名单（进程名/路径）+ 前台窗口矩形与岛矩形相交 → 收成细线并点穿。默认名单**留空**（不做"18 个浏览器"那种内置猜测，那是别人的产品决策）。
- **多显示器**：`Monitor` 在 tauri 2.12.4 **有 `work_area`（物理像素）**，贴边算式成立；但**没有任何显示器热插拔/分辨率变化事件**（`tao` 无 `WM_DISPLAYCHANGE` 分支），只能 1–2s 轮询 `available_monitors()` + "若当前位置不在任何 monitor 内则回主屏"的兜底。位置**存比例不存像素**（照 Daozai：`island_offset ∈ [-100,100]` 映射到屏宽百分比，`display_layout.rs:59-76`），换屏/改缩放才不跑偏。
- **热键语义要修**：现有 Alt+Q 判据是"前台是本进程就隐藏主窗口"（`lib.rs:490-493`），岛一出现就会**反转**（岛有前台时按 Alt+Q 会隐藏主窗口）。必须细化到"前台 HWND 是不是 main"。

### 4.3 两个必须先拍板的技术岔路（都有推荐）

**岔路 1：双窗口的令牌怎么发？**

| 方案 | 做法 | 代价 | 安全 |
|---|---|---|---|
| A1 每窗口一把钥匙 | `TokenAuth` 改 `HashMap<label, String>`，命令加 `webview: WebviewWindow` 参数取 label | 30+ 个命令签名要改（机械但量大） | **放宽**：攻击面从 1 个 webview 变 2 个；且现在 `csp: null`（`tauri.conf.json`），`lib.rs:1740` 那句"CSP 挡住 IPC"与实际不符，不能当第二道防线 |
| **A2 岛走独立只读命令域（推荐）** | Rust 在 `on_page_load` 判 `webview.label()=="island"` 时注入**另一把**岛令牌；岛只有 5–6 个命令：`island_snapshot`（指标+采集快照+设置一次拿走）、`island_query`（只读、复用同一套白名单校验）、`island_save_ui`（只写 `island.*` 设置）、`island_open_card`（唤回主窗口并定位）、`island_set_passthrough` | 新写一小套命令（约 150–250 行），岛前端不 import 主应用 | **收窄**：岛令牌换不到任何写数据/凭据/同步/AI 能力 |
| A3 不开新窗口 | 岛 = 主窗口内一块浮层 | 零令牌改动 | 维持现状，但**贴不到屏幕边缘**（窗口内浮层），形态名存实亡 |

推荐 **A2**：它把"岛只读"这条产品纪律**变成了机制**（不是靠自觉），而且改动集中、不动 30 个命令。

**岔路 2：展开时窗口怎么变大？**

| 方案 | 做法 | 优点 | 风险 |
|---|---|---|---|
| ① 每帧 `set_size` | Rust 60fps 改窗口尺寸，复刻 Daozai 的弹簧 | 手感最好 | WebView2 每帧重排，**（未验）可能掉帧**；需 P1 探针量化 |
| **② 瞬时改尺寸 + 内容过渡（推荐先做）** | 一次 `set_size` 到展开尺寸，内容 120ms 淡入/裁开 | 稳、代码少 | 少了"果冻"感 |
| ③ 双窗口（条窗 + 面板窗） | 展开时换窗 | 形变可以纯 CSS | 两把令牌、两个 WebView，复杂度翻倍 |

推荐先用 ②，**把"是否值得做 ①"变成一个探针结论**（验收点：展开/收起 20 次，录屏 60fps 数掉帧）。这是全案唯一"产品手感 vs 工程量"的正面冲突，不该靠猜。

### 4.4 我们放弃了什么（说清楚）

1. **放弃了"岛与工作台同一时刻同一套布局"**：它们是两套视图（同一批卡片定义，不同的信封与摆放）。想"岛就是工作台的缩略图"的期待，不做。
2. **放弃了岛上的编辑与写操作**（第一版）：岛上只能看与跳。理由：一旦可写，就需要完整令牌域 + 确认流程 + 撤销，岛会变成第二个工作台。
3. **放弃了 60fps 的果冻形变**（暂时）：先按瞬时改尺寸做，只在探针通过后才加回来。
4. **放弃了岛内的自由拖拽分区**：岛内不用 dockview（44px 标签条 + `minHeight:600` 直接冲突，`dockview-theme.css:51`、`tauri.conf.json:20`）。岛内是"一列条目 + 一屏卡片"，不是停靠系统。
5. **放弃了"任意卡片都能上岛"**：只写 panel 版的卡上不去，必须补 `barHtml`。这不是偷懒，是规格 §5.2 早就定下的原则（"不是把 panel 渲染缩小"）。
6. **放弃了皮肤市场式的多皮肤**：岛跟随现有主题令牌；毛玻璃（`set_effects`）作为可选开关延后，因为 `set_effects` 返回 `Ok` **不代表特效真的挂上**（失败静默），只能看像素验收。
7. **放弃了"窗口形状即轮廓"**：凹肩刘海这类非矩形轮廓在纯 Web/CSS 路径下只能"透明矩形"，矩形外的透明区仍吃点击 —— 岛做成**胶囊**（矩形 + 圆角），不做刘海。

> **补充（2026-11-26，避免把话说死）**：上面这条针对的是"纯 Web/CSS + Tauri API"路径。**顶层窗口本身仍是真 HWND**，理论上可以在 Rust 侧对 Tauri 窗口 `SetWindowRgn`（裁剪形状）+ `SetWindowSubclass` 拦 `WM_NCHITTEST` 返回 `HTTRANSPARENT`（让命中区外的点击落到下层），也就是把 Daozai 那套"形状区域 + 命中表"搬过来。但两件事**未验**：①透明窗口的 DWM blur 区域与 `SetWindowRgn` 裁剪叠加会不会互相打架；②WebView2 的子窗口在这些消息下会不会自己吃掉鼠标。所以它算"深水区 Win32"，**不纳入承诺**，列为 P1 之后的可选实验（验收点：岛体外的透明区点击能落到下面的记事本，岛体内的按钮照常可点）。

---

## 五、架构映射（我们的哪些模块要改，怎么改）

> 路径是**预期落点**，不是已存在的文件。分层纪律沿用 `AGENTS.md`：`core` 纯 TS、`data` 碰库、`shell` 只做 invoke、`ui` 只展示、`src-tauri` 窗口与系统。

### 5.1 新增（core，纯 TS，可单测）

| 文件 | 职责 | 关键约束 |
|---|---|---|
| `src/core/island.ts` | 岛的数据模型：`IslandItem`（`{kind:'readout'\|'card', ref, label?, width?}`）、`island.items` 有序数组、`island.dock: 'top'\|'left'\|'right'`、`island.monitorId`、`island.offset`、`island.mode: 'auto'\|'pinned'\|'minimal'`；解析/校验/默认值/迁移 | **照抄 `status-terms.ts` 的形状**：在数组=显示、顺序=顺序；不许空（至少 1 项）；未知 kind 丢弃；旧配置缺字段走默认。这是"一次只引入一个新概念"里那个**新概念：一个可校验的有序视图模型** |
| `src/core/island.test.ts` | 上面全部的用例（空、重复、非法 kind、引用不存在的卡、关到零项） | 与 `status-terms` 同款测试密度 |

### 5.2 修改（core / ui）

| 文件 | 改什么 | 为什么 |
|---|---|---|
| `src/core/component.ts` | `SandboxProps` 加 `barHtml?/barCss?`（长度上限同 64 KiB）；`bar` 信封要求"有 barHtml 才算支持" | 补上规格 §5.2 的"紧凑渲染"在数据层的表达；**不动安全边界**（还是同一 iframe 策略） |
| `src/core/catalog.ts` | `sandbox` 的 `envelopes` 变 `['panel','bar']`（**有条件**：bar 需要 barHtml） | 现在三个类型全 `['panel']`，等于声明层否认岛 |
| `src/ui/components/types.ts` | `CardRenderProps` 加 `envelope: 'panel'\|'bar'` 与 `box: {width,height}`（只读） | 现在渲染器**拿不到尺寸**，不可能知道自己被塞进 30px 的条（`types.ts:27-47`） |
| `src/ui/components/ComponentPane.tsx` | 按信封分派：`panel` 走现有渲染，`bar` 走新 `BarSlot` | 消费 `envelopes`（今天 `ComponentPane.tsx:188-196` 完全不看） |
| `src/ui/App.tsx` | 把"状态条读数源"（约 180 行 `allRows` 构造，`App.tsx:663-842`）抽成 `src/ui/readouts.ts` | 岛要复用同一份读数；不抽就会分叉两套（本项目已多次踩"两处实现必分叉"，见 D-135/D-173） |
| `src/ui/components/StatusBar.tsx` | 接 `readouts.ts`；行为与视觉**不变** | 抽离的验收标准就是"像素不变" |

### 5.3 新增（ui，岛的前端）

| 文件 | 职责 |
|---|---|
| `island.html`（Vite 第二入口） | 岛窗口的页面骨架（不用主 `index.html`，避免把 dockview/App 拖进岛） |
| `src/island/main.tsx` | 装配：`waitForToken()` → 拉 `island_snapshot` → 渲染条/展开页 |
| `src/island/IslandStrip.tsx` | 收起态：按 `island.items` 渲染 N 个格子（内置读数格 / `BarSlot`） |
| `src/island/IslandPanel.tsx` | 展开态：一屏卡片（≤3 张，`panel` 信封但按岛宽渲染），点卡片 → `island_open_card` |
| `src/island/BarSlot.tsx` | 沙箱卡的 bar 版渲染：**复用 `SandboxCard` 的运行时**，注入 `barHtml`，固定高、不滚动 |
| `src/island/island.css` | 岛内样式（全部走 `tokens.css` 令牌，不新造色） |

### 5.4 修改（shell）

| 文件 | 改什么 |
|---|---|
| `src/shell/tauri.ts` | 令牌来源改为"按窗口"（当前只读本窗口 `window.__GB_TOKEN__`，`tauri.ts:65-74` —— 这个方向其实天然正确，岛窗口只需自己的令牌）；为岛加 `island*` 命令的封装（**不复用**主应用的 `invokeAuthed` 白名单） |
| `src/shell/island.ts`（新） | 岛专用命令封装：`islandSnapshot/islandQuery/islandSaveUi/islandOpenCard/islandSetPassthrough` |

### 5.5 修改（Rust）

| 文件 | 改什么 | 备注 |
|---|---|---|
| `src-tauri/src/island.rs`（新） | 岛窗口：创建、贴边定位（`work_area` 物理像素 + `scale_factor` 换算）、置顶/透明/`skip_taskbar`/`shadow(false)`、`set_ignore_cursor_events`、状态机、显示器轮询、位置持久化（写 `setting['island.*']`） | **新概念：窗口是内核的资源，不是前端的状态**。窗口操作只能在 Rust（ACL 也不给前端这些权限） |
| `src-tauri/src/lib.rs` | ①`TokenAuth` 增加岛令牌（**不改现有 30 个命令**）：`island: Mutex<String>` + `guard_island`；②`on_page_load` 按 `webview.label()` 分支（`main` 轮换主令牌，`island` 注入岛令牌）；③新增 5 个岛命令；④`foreground_is_other_fullscreen` 去掉自引用短路并支持"指定显示器"；⑤`toggle_main_window` 判据细化到前台 HWND；⑥托盘加"岛"一项；⑦退出语义：`on_window_event(CloseRequested)` 里显式决定"关主窗口是否退进程" | ③④⑤是**修现有缺陷**，不只是加功能 |
| `src-tauri/tauri.conf.json` | 新增 `island` 窗口项（或 setup 里建窗）：`transparent:true`、`alwaysOnTop:true`、`skipTaskbar:true`、`shadow:false`、`decorations:false`、`resizable:false`、`visible:false`、`label:"island"` | `minHeight:600` 只属于 main，不影响岛 |
| `src-tauri/capabilities/island.json`（新） | `windows:["island"]` 的最小窗口权限（`set-ignore-cursor-events`/`set-position`/`set-size`/`set-always-on-top`/`set-effects`/`cursor-position`） | 现有 `default.json` 的 `windows:["main"]` 不能覆盖岛 |
| `src-tauri/Cargo.toml` | 通常**不需要**新依赖（`windows` crate 已在，`window-vibrancy` 已是 tauri 传递依赖） | 这是好消息：不加 crate 就能做 |

### 5.6 不动（明确划界）

`src/core/sandbox.ts`（白名单）、`src/core/expr/*`、`src/data/*`、`src/core/sync/*`、`src/core/workspace.ts`（工作台布局）、dockview 相关、采集调度器、凭据链路 —— **一律不动**。岛只读、只订阅、只跳转。

---

## 六、分阶段落地计划（含验收观察点）

> 教学纪律：每阶段**只引入一个新概念**，先讲为什么再给代码；每阶段结束必须真用一次，并记录"用起来最烦的一件事"。

### P0 —— 契约与读数源（不碰窗口，可独立回退）

**新概念**：*一个"可校验视图模型"如何决定界面能显示什么*（对应 `island.items`）。
**改哪些文件**：`src/core/island.ts` + 测试；`src/core/component.ts`（`barHtml`）；`src/core/catalog.ts`（`envelopes`）；`src/ui/components/types.ts`（`envelope`/`box`）；`src/ui/components/ComponentPane.tsx`（按信封分派）；`src/ui/readouts.ts`（从 `App.tsx:663-842` 抽离）+ `StatusBar.tsx` 接回。
**验收（行为指标）**：
1. `pnpm test` 全绿且**新增**用例覆盖"空清单/重复项/引用不存在的卡/关到零项"；`npx tsc -b` 0 错误。
2. 状态条**像素不变**（同一份数据截图对比），主窗口功能不受影响。
3. 在工作台里给一张卡加 `barHtml`，它出现在"可用于条"的候选里；不加的卡显示"不可用于条"。
**风险/回退**：纯新增 + 一次抽离；回退 = revert 这一个 commit（`App.tsx` 的读数源保持原样即可）。

### P1 —— 岛窗口最小可用（只放内置读数格，只读）

**新概念**：*一个窗口是一份独立的内核资源*（窗口归 Rust 管，内容归前端管；令牌按窗口分域）。
**改哪些文件**：`src-tauri/src/island.rs`（创建/贴边/置顶/点穿/状态机/显示器轮询）、`lib.rs`（令牌分域 + 5 个岛命令 + 全屏自引用修复 + 托盘项 + 退出语义）、`tauri.conf.json`、`capabilities/island.json`、`island.html` + `src/island/*`、`src/ui/App.tsx`（设置里加「岛」页：条目/顺序/停靠边/显示器）。
**验收（行为指标，逐条可肉眼验）**：
1. 岛贴在顶边/左边/右边三处都能贴齐（换 125%/150% 缩放与双屏后仍贴齐）。
2. 光标移到热区，**~200ms 后**展开；移开 **~120ms** 后收起；来回快速进出不闪、不跳。
3. 切到全屏游戏/视频：岛**自动隐藏**；退出全屏自动回来（用现有"无标题栏 + 盖满"判据）。
4. 把岛拖到副屏再拔掉副屏：岛在 2 秒内回到主屏，不落在屏幕外。
5. 岛刷新（F5）后，**主窗口的命令不报令牌错误**；主窗口刷新后岛也不报（这是 A2 的核心验收）。
6. 岛在任务栏里不出现；**Alt+Tab 里是否出现 —— 记录实测结果**（`skip_taskbar` 走 `ITaskbarList`，可能挡不住 Alt+Tab；若出现，补 `WS_EX_TOOLWINDOW`）。
7. 主窗口关闭后进程**不退出**（岛还在）—— 与作者确认这是否是期望行为，再决定是否在 `CloseRequested` 里 `app.exit(0)`。
8. 常驻 30 分钟：岛收起态 CPU 均值 < 1%（用任务管理器/`Get-Counter` 记一下），内存增量可接受。
**风险/回退**：窗口透明/置顶在个别显卡上发黑（Daozai 在 AMD 上就踩过，`docs/USAGE.md:73`）→ 回退开关 `island.effects: false`；整体回退 = 删 `island.rs` + conf 项，主程序不受影响（P1 不改主窗口结构）。

### P2 —— 岛可配置 + 打通"跳转"

**新概念**：*两个窗口之间的最小协议*（岛只发"打开哪张卡"这一个意图，主窗口负责执行）。
**改哪些文件**：`src/island/IslandPanel.tsx`（展开态卡片）、`src/island/BarSlot.tsx`（沙箱卡首次上岛）、`src-tauri/src/island.rs`（`island_open_card` → show/focus main + emit 事件）、`src/ui/App.tsx` + `Workspace.tsx`（接收 `open-card` 事件 → `activateOrCreate` + 高亮）。
**验收**：
1. 岛里点一张卡：主窗口在 1 秒内被唤回、切到那张卡所在工作区/标签并高亮该格。
2. 岛展开态 3 张卡 → DevTools 里 iframe 数 = 3；收起后回到 1（**收起即卸载展开页**，不留下定时器）。
3. 岛内条目增删/排序后重启仍在；删掉被岛引用的卡 → 岛显示"这张卡已被删除"而不是空白。
4. 岛写 `setting` 后，4 秒防抖内完成一次整库上传（复用 `auto-sync.ts:44`），不产生额外往返。
**风险/回退**：两窗口状态分叉（岛显示的卡片标题与工作台不一致）→ 岛每次展开时重拉定义；回退 = 关闭"岛引用卡片"，只留内置读数格。

### P3 —— 卡片声明式条形态（把"高可定制"真正接到岛上）

**新概念**：*一份定义、两个信封*（同一定义在不同宿主里渲染不同版本，而不是缩放同一个版本）。
**改哪些文件**：`src/core/component.ts`（校验 `bar` 需要 `barHtml`）、`src/core/catalog.ts`（`sandbox` 声明 `['panel','bar']`）、`src/ui/island/BarSlot.tsx`（渲染 `barHtml`、固定高、禁滚动、禁自轮询）、AI 说明书（`src/data/ai.ts` 里 `DEFINITION_SPEC`）+ 防漂移测试（D-132 那套）、`tools/cards/*` 补一张 `barHtml` 示例卡。
**验收**：
1. 写一张只有 `barHtml` 的卡 → 岛里单行显示、不滚动、不溢出；点击 → 展开主窗口那张卡。
2. 没写 `barHtml` 的沙箱卡：岛设置里显示"不可用于条"，**不出现缩小的 panel**（规格 §5.2 的硬红线）。
3. 条版卡**不注册 `setInterval`**（探针：卡片运行 10 分钟，内核日志里该卡无自取数）。
4. AI 说"做一张能上岛的余额卡"→ 产出带 `barHtml` 的定义且过 `parseDefinition`。
**风险/回退**：卡片作者（=作者本人）要为每张卡写两遍 HTML → 用"模板/片段"缓解（`core/template.ts` 那套思路），或接受"只给最常看的 3 张卡写条版"。回退 = 岛只保留内置读数格。

---

## 七、风险清单

| # | 风险 | 证据/推断 | 应对 |
|---|---|---|---|
| R1 | **令牌失效连锁**：岛一加载就把主窗口令牌顶掉 | `TokenAuth` 单值 + `on_page_load` 按 URL 轮换（`lib.rs:1746-1759,1811-1835`） | A2 独立令牌域；P1 验收第 5 条钉死 |
| R2 | **capability 挡死岛**：`windows:["main"]` 不匹配 | `capabilities/default.json:5-7` | 新增 `island.json`；P1 第一步就验"岛能不能调窗口命令" |
| R3 | **退出语义反转**：有常驻窗口时关主窗口不退进程 | `tauri-runtime-wry` 窗口集合非空不发 `ExitRequested`；项目 `.run()` 无回调（`lib.rs:1985`） | 显式在 `CloseRequested` 里决定；P1 验收第 7 条 |
| R4 | **展开卡顿**：每帧 `set_size` 触发 WebView2 重排 | （未验） | 先做"瞬时改尺寸 + 内容过渡"（4.3 方案②），探针量化后再决定 |
| R5 | **透明窗口发黑/闪白**：`transparent+decorations(false)` 在部分显卡上异常（Daozai 在 AMD 上踩过） | `xiaotang-daozai/docs/USAGE.md:73`；（未验） | `shadow(false)` + `no_redirection_bitmap` 提示；留 `island.effects:false` 开关 |
| R6 | **Alt+Tab 里出现岛**：`skip_taskbar` 走 `ITaskbarList::DeleteTab` 而非 `WS_EX_TOOLWINDOW` | tauri 源码核查（证据 03 §2） | 实测；不行就补 `WS_EX_TOOLWINDOW`（项目已有 Win32 直调先例） |
| R7 | **点穿与悬停互斥**：整窗点穿后收不到任何鼠标事件，"离开收起"必须靠窗口外信号 | `set_ignore_cursor_events` 语义（证据 03 §3） | 点穿只在 `minimal_strip` 态；收起/展开靠 Rust 轮询 `GetCursorPos`，不依赖窗口内事件 |
| R8 | **"不抢焦点"与"点外部收起"不可兼得** | `focused(false)`+`set_focusable(false)` 永不触发 `Focused(false)`（证据 03 §5） | 用 `SetWinEventHook(EVENT_SYSTEM_FOREGROUND)` 或前台轮询；岛只在展开态可交互，且不在展开时抢键盘焦点 |
| R9 | **显示器热插拔无事件**：拔屏/改分辨率后岛可能跑到屏幕外 | tao 无 `WM_DISPLAYCHANGE`（证据 03 §4） | 1–2s 轮询 + "不在任何 monitor 内 → 回主屏"兜底；位置存比例 |
| R10 | **全屏判定自伤**：岛常驻后"前台是自己"，现有函数第一行就返回 false | `lib.rs:443-447` | 去掉自引用短路 + 改成"岛所在屏"；P1 验收第 3 条 |
| R11 | **热键语义反转**：岛有前台时 Alt+Q 会隐藏主窗口 | `lib.rs:490-493` 只判 pid | 判据细化到前台 HWND 是否 main |
| R12 | **两个渲染链分叉**：panel 版与 bar 版各写一遍，最终两套行为 | 本项目已两次踩"两处实现必分叉"（D-135、D-173） | bar 版**复用同一份运行时与取数**（`useStackValues`/`SandboxCard` 的运行时），只换 HTML 与容器 |
| R13 | **"岛"长出第二工作台**：每个功能都想上岛，最后两组交互都难用 | Daozai 自己用"内置页面 + 不许写"换稳定（证据 01 §4） | 写死一条：**岛只读、只跳转**；要写就回工作台。写进 §17 决策 |
| R14 | **常驻轮询耗电**：把主窗口的 2s 指标轮询直接搬来常驻 | `App.tsx:318-336` | 岛按可见性分层（10s/2s/0）；P1 验收第 8 条 |
| R15 | **条版卡成了"缩小版 panel"**：违反规格 §5.2 的红线 | 现有唯一尺寸手段就是 `zoom`（`component.ts:155-175`） | 契约层强制 `barHtml` 独立存在；没有就不许上岛 |
| R16 | **同步噪音**：岛位置/条目变更写库 → 每次都传整库 | 整库快照 + 4s 防抖（`auto-sync.ts:44`） | 位置变更做 2 秒防抖后再写；或只在岛关闭/移动结束时写一次 |

---

## 八、需要作者拍板的开放问题（5 条，每条给选项）

**Q-A 岛的定位到底是什么？**（决定后面所有设计）
- (a) **只读取景器（推荐）**：只能看 + 点开工作台对应卡片。令牌域最小、风险最低。
- (b) 可做少量写：如"勾掉一条待办"、"暂停采集"。需要写命令 + 确认/撤销机制，岛会变复杂。
- (c) 第二个工作台：岛上也能编辑卡片、改布局。**不建议**——会与主工作台抢同一份状态。

**Q-B 双窗口的令牌怎么发？**
- (a) **A2 岛独立只读令牌域（推荐）**：新增 5–6 个岛命令，不动现有 30 个命令；安全边界最清楚。
- (b) A1 每窗口一把钥匙：改 30+ 命令签名，攻击面从 1 个 webview 变 2 个。
- (c) A3 不开第二窗口：退到方案 B，"岛"变成主窗口内的一条，贴不到屏幕边缘。

**Q-C 收起态第一批放什么？**
- (a) **只放内置读数格（推荐先做）**：metric/collector/expr，零 iframe，最省电。约等于把状态条搬到屏幕边缘。
- (b) 直接支持沙箱卡 bar 版：一步到位，但要同时改契约、令牌、iframe 管理。
- (c) 两者都放但上限 ≤5：能力最全，但 P1 就变复杂。

**Q-D 展开时窗口尺寸怎么做？**
- (a) **瞬时改尺寸 + 120ms 内容过渡（推荐先做）**：稳，代价是少了果冻感。
- (b) 每帧 `set_size` 复刻弹簧：手感最好，但 WebView2 重排是否掉帧**必须实测**。
- (c) 双窗口切换（条窗 + 面板窗）：形变可用纯 CSS，但两把令牌、两个 WebView。

**Q-E 岛和工作台的关系怎么表达？**
- (a) **点岛 → 唤回主窗口并定位到那张卡（推荐）**：岛是入口，工作台是目的地。
- (b) 岛独立预览：点岛内卡片不唤回主窗口，岛里能滚动看完整卡（岛 = 迷你阅读器）。
- (c) 展开岛时主窗口自动最小化（岛临时接管屏幕）：会把"扫一眼"变成"切换"，不建议。

---

## 九、我建议你现在做的第一件事

**不要开第二窗口。先做 P0 里的第一步：把 `envelopes` 从"没人读的字段"变成"有消费方的契约"，并且只改数据层、不改窗口。**

具体到一个文件、一条命令：

```powershell
cd D:\Code\GuiBiao
# 1) 先看现在"声明悬空"到什么程度（应该只有 4 行输出：类型 1 行 + 三处 ['panel']）
Select-String -Path src\core\component.ts,src\core\catalog.ts,src\ui\components\ComponentPane.tsx -Pattern "Envelope|envelopes"
# 2) 再确认渲染器确实拿不到尺寸（应该只看到 refreshToken/definition/values/sort/onSort/onIntent/onWindow）
Get-Content src\ui\components\types.ts -TotalCount 47 | Select-Object -Last 21
```

第一步的**唯一交付物**是：`src/core/island.ts` + `island.test.ts`（岛条目模型与校验，纯 TS、可单测、不碰任何窗口），以及 `CardRenderProps` 增加只读的 `envelope` 字段（先只传 `'panel'`，不改任何渲染结果）。

理由：这是**唯一一步既不会失败、又能立刻验证"高可定制能不能落到岛上"的实验**——如果连"条目清单 + 信封"这层都做不顺，就不该去开第二个窗口。做完这一步，我们再决定 Q-A 到 Q-E。
