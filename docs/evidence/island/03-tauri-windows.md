# Tauri 2 / Windows「岛」形态能力核查（GuiBiao 本轮）

> 核查对象：`D:\Code\GuiBiao` 实际锁定的版本，而非记忆中的 Tauri 版本。
> 证据分级：**【源码】**= 本机 cargo registry 源码逐行读到，路径与行号可复查；**【官网】**= docs.rs / tauri.app 对应页面（已 HEAD 200）；**【需实测】**= 源码只能给出机制、结论依赖在 Windows 上跑一次。

## 0. 版本事实（先钉死）

| 组件 | 版本 | 出处 |
|---|---|---|
| `tauri` | **2.12.4** | `src-tauri/Cargo.lock`；`src-tauri/Cargo.toml:20` |
| `tauri-runtime` | **2.12.2** | Cargo.lock |
| `tauri-runtime-wry` | **2.12.2** | Cargo.lock |
| `wry` | **0.57.0** | Cargo.lock |
| `tao` | **0.37.1** | Cargo.lock（wry 的窗口层，Windows 行为真正的实现处） |
| `tauri-utils` | **2.10.2** | Cargo.lock（`WindowEffect` 等配置类型） |
| `tauri-build` | **2.7.3** | Cargo.toml / Cargo.lock |
| `window-vibrancy` | **0.8.1** | Cargo.lock（**已是 tauri 的传递依赖**，Windows 分支直接用它） |
| `@tauri-apps/api` | **2.12.4** | `node_modules/@tauri-apps/api/package.json` |
| `@tauri-apps/cli` | ^2.12.3 | `package.json` |
| WebView2 运行时 | **158.0.4370.33** | 本机 `EdgeUpdate\Clients\{F3017226-…}` 注册表实测（注意：`AGENTS.md` 写的 155 已过期） |

registry 根：`C:\Users\HuoHanDu\.cargo\registry\src\rsproxy.cn-e3de039b2554c837\`（下文简体 `REG\`）。

---

## 1. 第二个窗口

**结论：Rust 侧开箱即用；前端侧开箱可用但需要额外 ACL；Windows 上有一个「同步上下文创建必死锁」的硬坑。**

- 【源码】Rust 工厂：`WebviewWindowBuilder::new(manager: &'a M, label: L, url: WebviewUrl) -> Self`，`REG\tauri-2.12.4\src\webview\webview_window.rs:101`；`.build() -> tauri::Result<WebviewWindow<R>>` 同文件 `:497`。示例（setup 里建第二窗口）见官网 <https://docs.rs/tauri/2.12.4/tauri/webview/struct.WebviewWindowBuilder.html>。
- 【源码】前端工厂：`constructor(label: WebviewLabel, options?: Omit<WebviewOptions,'x'|'y'|'width'|'height'> & WindowOptions)`，`node_modules\@tauri-apps\api\webviewWindow.d.ts:82`；查回：`static getByLabel(label: string): Promise<WebviewWindow | null>` `:94`。
- 【源码】前端建窗口要权限 `core:webview:allow-create-webview-window`（`src-tauri/gen/schemas/desktop-schema.json` 权限清单里有；**不在** `core:webview:default` 里）。Rust 侧建窗口不经过 ACL。
- **已知坑（官方原文，必须遵守）**：`WebviewWindowBuilder::new` / `from_config` 在 Windows 上「deadlocks when used in a synchronous command and event handlers」（wry#583），官方建议用 **async command 或独立线程**创建。所以：不要在前端 `invoke` 的同步 command 里建岛窗口。
- **同一 bundle 区分窗口**：`WebviewUrl::App("index.html".into())` 让两个窗口跑同一份前端；区分靠 window label（`WebviewWindow::label()` `:1638`，`Webview::label()` `REG\tauri-2.12.4\src\webview\mod.rs:1525`），前端拿 `getCurrentWebviewWindow().label`。URL query（`index.html?role=island`）是否被保留**未确认**（`WebviewUrl::App` 的路径拼接行为未读到期），要用就实测；更稳的是 Vite 多页（第二个 `island.html` 入口）。
- **生命周期（最容易被忽略的事实）**：本项目的退出条件是「所有窗口都销毁」。`tauri-runtime-wry` 在窗口集合变空时发 `RunEvent::ExitRequested{code:None}`（`REG\tauri-runtime-wry-2.12.2\src\lib.rs:4262`）。而本项目用的是 `.run(tauri::generate_context!())`（`src-tauri/src/lib.rs:1985`），**没有回调** → 无法 `api.prevent_exit()`。
  - 推论：**加第二个常驻窗口后，关掉主窗口不再退出进程**（windows 非空），托盘还在、岛还在。这是行为反转，必须显式处理；反之若想「主窗口关掉就退」，得在 `CloseRequested` 里手工 `app.exit(0)`。
- 【需实测】探针：`setup` 里起线程建一个 `label="island"` 的空窗口，再关主窗口，看进程是否退出、托盘是否还在（`tasklist | findstr guibiao`）。

---

## 2. 「岛」的窗口属性

**结论：`decorations/transparent/always_on_top/skip_taskbar/shadow/focused/resizable` 本版本全部有；`visible_on_all_workspaces` 在 Windows 上不支持；真正要小心的不是「有没有」而是 `shadow` 的语义反转和 `transparent` 的实现代价。**

| 属性 | API（源码位置） | Windows 事实 |
|---|---|---|
| `decorations(false)` | `:601`（builder）/ `:2110`（setter） | 无边框、无标题栏；`WS_CAPTION` 被去掉，这正好和现有全屏判据 `foreground_is_other_fullscreen()` 里「有标题栏=正常窗口」的逻辑对齐 |
| `transparent(true)` | `:1146`；文档见 `REG\tauri-2.12.4\src\window\mod.rs:917-923` | 【源码】tao 在创建时用 `DwmEnableBlurBehindWindow` + 空区域实现（`REG\tao-0.37.1\src\platform_impl\windows\window.rs:1203-1212`），wry 把 WebView2 默认背景刷成 `(0,0,0,0)`（`REG\wry-0.57.0\src\webview2\mod.rs:127-131`、`:463-466`）；官方提示配 `no_redirection_bitmap(true)` 可避免白闪（`webview_window.rs:653-661`） |
| `always_on_top(true)` | `:615` / `:2168` | 全屏游戏/独占全屏下仍可能被盖住（DWM 层序），属 Windows 常识，需实测 |
| `skip_taskbar(true)` | `:641` / `:2219` | 【源码】实现是 COM `ITaskbarList::DeleteTab`（`REG\tao-0.37.1\…\window.rs:1543-1550`），不是 `WS_EX_TOOLWINDOW`。【需实测】explorer 重启后是否重新出现在任务栏 |
| `shadow(false)` | `:673` / `:2123` | **文档明确的语义反转**：对无边框窗口 `shadow(true)` 会带来 1px 白边 + Win11 圆角；`false` 才是干净（`webview_window.rs:663-671`）。岛必须 `shadow(false)` |
| `focused(false)` | `:586` | 只是「创建时不抢焦点」；运行期是否完全不抢焦点需实测。更硬的手段是 `set_focusable(false)`（`REG\tauri-2.12.4\src\window\mod.rs:1976-1985`），但它会让 `Focused` 事件永不触发（见 §5 的矛盾） |
| `resizable(false)` | `:901` | 同时禁用原生最大化按钮 |
| `visible_on_all_workspaces` | `:622` / `:2173` | **Windows / iOS / Android: Unsupported**（`window\mod.rs:577-583`），Windows 上等于空操作，别指望「虚拟桌面都显示」 |
| `accept_first_mouse` | `:962` | 该属性的语义是 macOS「点一下即生效」；Windows 无对应概念，**推断**为无效，需实测 |

- 【源码】`transparent` + effects 的耦合关系在配置层写明：「Window effects. **Requires the window to be transparent**」（`REG\tauri-utils-2.10.2\src\config.rs:2149-2151`）。
- 【需实测】透明窗口的性能/点击代价：WebView2 透明背景 + DWM blur region 会增加合成开销；预期「展开态比收起态贵」，但数值必须实测（探针：岛上挂一个 `requestAnimationFrame` 计数器，对比 `transparent(true)` 与 `false` 两版）。

---

## 3. 点击穿透

**结论：有，而且是窗口级真穿透（鼠标消息落到下面别的程序），运行期可动态开关；但一开穿透就收不到任何鼠标事件，这会直接决定 §5 的方案。**

- 【源码】签名：`WebviewWindow::set_ignore_cursor_events(&self, ignore: bool) -> tauri::Result<()>`，`webview_window.rs:2260`（`Window` 上同名，`window\mod.rs`）；前端 `setIgnoreCursorEvents(boolean)`，`node_modules\@tauri-apps\api\window.d.ts:1425`，权限 `core:window:allow-set-ignore-cursor-events`（**不在** `core:window:default` 里）。
- 【源码】调用链：`tauri-runtime-wry…lib.rs:2292` → `WindowMessage::SetIgnoreCursorEvents` → 事件循环里 `window.set_ignore_cursor_events(ignore)`（`:3490-3492`）→ tao `…\window.rs:530-540` → `WindowFlags::IGNORE_CURSOR_EVENT` → **`style_ex |= WS_EX_TRANSPARENT | WS_EX_LAYERED`**（`REG\tao-0.37.1\…\window_state.rs:282-284`）。
- **动态开关可行**：它是运行期窗口消息，不是创建期属性，`展开 → false`、`收起 → true` 的切换在机制上没有障碍。
- **与 `pointer-events` 的区别（关键）**：`pointer-events:none` 只是 DOM 层不命中，**窗口仍然吃掉这次点击**，点不到岛下面的浏览器/桌面；`WS_EX_TRANSPARENT` 是窗口层，鼠标消息根本不进本窗口，能点到底下的其他程序。两者不是替代关系。
- **副作用（需实测）**：`WS_EX_LAYERED` 会把窗口变成分层窗口。透明窗口本来是靠 DWM blur-behind 做的，再叠加 layered 之后合成路径不同，可能出现重绘闪烁/残影。探针：收起态开穿透，在岛正下方放一个记事本，肉眼点几下并录屏。
- **对 iframe 内容的影响（推断，标注）**：穿透是 HWND 级，对窗口内所有框架（含 `sandbox` iframe 卡片）一致生效，没有「只让卡片区可点、空白区穿透」的 per-element 能力。想要「岛区域内精确可点」，只能靠窗口几何/分块窗口来做，不能靠 DOM。
- **最大的坑**：一旦 `ignore=true`，`WM_MOUSEMOVE`/`WM_MOUSELEAVE` 都收不到 → **无法用鼠标事件判断「鼠标离开岛」来收起**。收起信号必须来自窗口外部（见 §5）。

---

## 4. 显示器与几何

**结论：`Monitor` 本版本**有** `work_area`（任务栏占位）；贴边对齐的算式成立；但「显示器热插拔/分辨率变化」**没有任何事件**，只能轮询。**

- 【源码】`Monitor` 结构（`REG\tauri-runtime-2.12.2\src\monitor.rs`）：`name: Option<String>`、`size: PhysicalSize<u32>`、`position: PhysicalPosition<i32>`、**`work_area: PhysicalRect<i32, u32>`**、`scale_factor: f64`。Tauri 侧访问器 `Monitor::work_area() -> &PhysicalRect<i32,u32>`（`REG\tauri-2.12.4\src\window\mod.rs:96-99`），官网 <https://docs.rs/tauri/2.12.4/tauri/window/struct.Monitor.html>；前端 `Monitor.workArea: { position, size }`（`window.d.ts:67-70`）。
- 【源码】枚举：`AppHandle::available_monitors()`（`app.rs:906`）、`primary_monitor()`（`:888`）、`monitor_from_point(x,y)`（`:897`）；窗口侧 `current_monitor()`（`window\mod.rs:1686`）、`available_monitors()`（`:1718`）。
- 【源码】**贴边算式**：`work_area.position` / `work_area.size` 都是**物理像素**。贴右边 → `x = work_area.position.x + work_area.size.width as i32 - window_outer_width`；贴底部同理。`outer_position() -> PhysicalPosition<i32>`（`webview_window.rs:1829`）、`inner_size() -> PhysicalSize<u32>`（`:1836`）、`set_position<Pos: Into<Position>>`（`:2382`，接受 `PhysicalPosition` 或 `LogicalPosition`）。
- 【源码】换算工具：`PhysicalPosition::to_logical(scale_factor)` / `to_physical(scale_factor)`（`REG\dpi-0.1.2\src\lib.rs:486` / `:410`），`PhysicalSize` 版本 `:635` / `:562`；`PixelUnit` 的 `to_logical/to_physical` 在 `:352/:359`。
- **混合 DPI 的坑**：`Monitor.scale_factor` 是**该屏**的比例，不是全局；用 `LogicalPosition` 定位时必须用**目标显示器**的 `scale_factor`，用主屏的会偏。跨屏拖动的窗口会收 `ScaleFactorChanged`（`tauri-runtime-2.12.2\src\window.rs:53-58`），tao 在 `WM_DPICHANGED` 里会调整窗口尺寸（`REG\tao-0.37.1\…\event_loop.rs:1837`）——即「逻辑尺寸不变、物理尺寸变」，贴边坐标要在事件里重算而不是缓存的旧值。
- **热插拔/分辨率变化：没有事件**。`WindowEvent` 只有 `Resized / Moved / CloseRequested / Destroyed / Focused / ScaleFactorChanged / DragDrop / ThemeChanged`（`tauri-runtime-2.12.2\src\window.rs:30-87`）；tao 的事件循环只处理 `WM_DPICHANGED` 与 `WM_SETTINGCHANGE`（后者仅刷主题，`event_loop.rs:2070-2072`），**没有 `WM_DISPLAYCHANGE` 分支**。
  - 结论：监视器拔掉/改分辨率/任务栏换边 → 只能**轮询** `available_monitors()`（1–2 s 一次足够）或自己 `RegisterWindowMessage("WM_DISPLAYCHANGE")`/`SetWinEventHook`。
  - 【需实测】探针：把岛贴到副屏右缘，拔掉副屏，记 `available_monitors()` 数量与 `outer_position()` 是否落回主屏（预期：窗口被系统挪到主屏但坐标可能仍是旧的物理值，需要兜底「若 position 不在任何 monitor 内则回到主屏」）。
- 现成捷径：`prevent_overflow()` / `prevent_overflow_with_margin(margin)`（`webview_window.rs:521-551`）在创建时把窗口限制在 work area 内 —— 只对创建生效，不解决后续漂移。

---

## 5. 焦点与自动收起

**结论：`Focused(bool)` 有；`CursorLeft/CursorEntered` **没有**（tao 有、Tauri 不转发）。「鼠标靠近展开」和「点岛外收起」都**不能**只靠 Tauri 事件，必须加 Win32 侧手段，这是本节最贵的一条。**

- 【源码】`WindowEvent::Focused(bool)`，`tauri-runtime-2.12.2\src\window.rs:45`；注册 `WebviewWindow::on_window_event<F: Fn(&WindowEvent) + Send + 'static>`（`webview_window.rs:1643`，内部转 `window.on_window_event`）。
- 【源码】**Cursor 事件缺失的证据**：tao 有 `WindowEvent::CursorEntered` / `CursorLeft`（`REG\tao-0.37.1\src\event.rs:392` / `:395`），但 `tauri-runtime-wry` 里 grep `CursorEntered|CursorLeft` **零命中**，Tauri 的 `WindowEvent` 枚举也没有它们 → 这两个事件被丢弃。
- **「鼠标靠近岛就展开」的三条可行路（按代价升序）**：
  1. 前端轮询 `cursorPosition(): Promise<PhysicalPosition>`（`window.d.ts:2354`，权限 `core:window:allow-cursor-position` **在** `core:window:default` 内）——最省事，但只有窗口活着才轮询，收起态（`visible(false)` 或 `ignore_events(true)`）时仍能轮询，只是精度受 100–200 ms 定时器限制。【需实测】收起态是否仍能跑 JS（`backgroundThrottlingPolicy` 默认值会影响）。
  2. Rust 线程 `GetCursorPos` + `available_monitors()` 算「是否进入热区」——已有 `windows` crate 依赖，无新依赖。
  3. 对 `hwnd()`（`webview_window.rs:1966`）子类化，`TrackMouseEvent` + `WM_MOUSELEAVE`——最精确，但要自己做窗口过程替换，风险最高。
- **「点岛外任意处自动收起」的可靠性**：`Focused(false)` 只有在**岛曾经拿到焦点**时才会来。如果岛一开始就 `focused(false)` + `set_focusable(false)`（为了不抢焦点），那它**永远不会触发失焦事件** —— 这是一个真实矛盾：**「不抢焦点」与「靠失焦收起」二选一**。
  - 可靠替代：`SetWinEventHook(EVENT_SYSTEM_FOREGROUND)`（前台窗口变化）+ 判断新前台是不是岛，或直接 `GetForegroundWindow()` 轮询。`windows` crate 已依赖，无新 crate。
  - 【需实测】探针：岛展开且聚焦，点一下桌面/别的窗口，看 `Focused(false)` 是否在 1 帧内到达；再把岛设为 `set_focusable(false)` 重复，确认失焦事件确实不来。
- **`set_focus` + `set_always_on_top` 组合的坑**：项目现有的唤回手法是 `set_always_on_top(true) → set_focus() → set_always_on_top(false)`（`src-tauri\src\lib.rs:507-509`）。这套在岛窗口上会把它顶到最前并抢走前台焦点——与「岛不该抢焦点」冲突，不建议照搬。

---

## 6. 窗口特效

**结论：Tauri 2.12.4 **自带** Windows 特效（内部就是 window-vibrancy 0.8.1），不需要额外接 crate；但要求窗口 `transparent(true)`，且失败是静默的。**

- 【源码】依赖已存在：`REG\tauri-2.12.4\Cargo.toml:417-418` `[target."cfg(windows)".dependencies.window-vibrancy] version = "0.8.1"`；实现 `REG\tauri-2.12.4\src\vibrancy\windows.rs`：按 `Effect` 映射到 `window_vibrancy::apply_blur / apply_acrylic / apply_mica / apply_tabbed`，`clear_effects` 会**同时**清 blur+acrylic+mica。
- 【源码】API：builder `effects(effects: WindowEffectsConfig)`（`webview_window.rs:852`）、运行期 `set_effects<E: Into<Option<WindowEffectsConfig>>>(&self, effects: E) -> Result<()>`（`:2155`；`Window` 版 `window\mod.rs:2173`）、`clear_effects`。前端 `setEffects(effects: Effects)` / `clearEffects()`（`window.d.ts:1034` / `:1051`），权限 `core:window:allow-set-effects`（不在默认集）。官网 <https://docs.rs/tauri/2.12.4/tauri/window/struct.Window.html#method.set_effects>。
- 【源码】枚举与平台边界（`REG\tauri-utils-2.10.2\src\lib.rs:120-146`）：`Mica / MicaDark / MicaLight` = Win11；`Acrylic` = Win10/11，且在 **Win10 1903+ / Win11 22000 上拖拽/缩放会卡**；`Blur` = Win7/10/11(22H1)，在 **Win11 22621 上拖拽/缩放会卡**；`Tabbed*` = Win11。
- 【源码】`window-vibrancy 0.8.1` 的 Windows 分支按系统能力自动降级：Win11 22H2+ 走 `DWMWA_SYSTEMBACKDROP_TYPE`，老系统走 `SetWindowCompositionAttribute`（`REG\window-vibrancy-0.8.1\src\windows.rs:62-85` acrylic、`:104-125` mica）。
- **两个坑**：
  1. `apply_effects` 内部对 `apply_*` 的返回值**丢弃**（`vibrancy\windows.rs` 里直接调用、不向上传递），所以 `set_effects` 返回 `Ok` **不代表**特效真的挂上了。要确认只能看像素。
  2. 官方 Windows 备注：用 decorations 或 shadow 时建议套 tao#72 的 workaround（`window\mod.rs:2169-2172`）——对岛（`decorations(false)` + `shadow(false)`）应该不需要，但需实测。
- 【推断，标注】毛玻璃对**卡片内 HTML 渲染**的影响：特效作用于窗口背景，WebView2 默认有不透明底色——必须 `transparent(true)` + 页面根节点背景透明才能透出。透明之后文字可读性、`backdrop-filter` 叠加是否双层模糊、以及每次展开/收起的重绘成本，都只能实测。

---

## 7. 多窗口 × 本项目「会话令牌」安全机制（重点）

**结论：`on_page_load` 能区分窗口、`eval` 按 webview 隔离，但**当前令牌是全局单值**——第二个窗口一加载就会把主窗口的令牌顶掉。方案 A（双窗口）不是不可行，代价集中在这一节。**

**① `on_page_load` 如何区分窗口**
- 【源码】app 级钩子 `Builder::on_page_load<F: Fn(&Webview<R>, &PageLoadPayload<'_>)>`（`REG\tauri-2.12.4\src\app.rs:1848`）对**每个** webview 都触发；分发处在 `REG\tauri-2.12.4\src\manager\webview.rs:291-311`，按 label 取回 webview 后先调 app 钩子、再调该 webview 自己的 `on_page_load`。
- 因此 `webview.label()`（`webview\mod.rs:1525`）可在钩子里直接区分 `main` / `island`；单窗口替代方案是 `WebviewWindowBuilder::on_page_load`（`webview_window.rs:421`）。

**② `eval` 是否按 webview 隔离**
- 【源码】`Webview::eval(js: impl Into<String>) -> Result<()>`（`webview\mod.rs:2173`）走**该 webview 的 dispatcher**，只作用于那一个 webview。`WebviewWindow::eval` 同为 `:2576`。
- **但这正是第一个硬伤**：令牌容器是 `pub struct TokenAuth(Mutex<String>)`（`src-tauri\src\lib.rs:1746`），`rotate()` 直接覆盖**唯一**的字符串（`:1750-1754`），`guard()` 拿唯一期望值做定长比较（`:1782-1788`）。钩子里 `state.rotate()` + `webview.eval(...)`（`:1830-1832`）。
  - 推论：**岛窗口加载完成 → rotate → 主窗口手里的旧令牌全部失效**（所有命令返回「缺少或错误的会话令牌」）。刷新主窗口能恢复，岛再刷新又坏，来回打。
  - 这不是理论：当前 `on_page_load` 的 URL 白名单（`:1819-1823`）对岛窗口同样命中（同一份 bundle），所以岛一定进这个分支。

**③ capability 的 `windows` 字段与要改什么**
- 【源码】`Capability` 的 `windows` 是「精确 label 或 glob（`*`、`admin-*`）」，另有 `webviews` 可做更细粒度（`src-tauri\gen\schemas\desktop-schema.json` 的 `definitions.Capability` 原文；机制说明 <https://tauri.app/security/capabilities/>）。
- 现状：`src-tauri\capabilities\default.json` 只有 `"windows": ["main"]`，权限只到 `core:default` + 几个 `core:window:allow-*`。
- 加第二个窗口**必须**做的事：新增一个 capability 文件（或把 `"island"` 加进数组），否则岛窗口「不匹配任何 capability → 完全没有 IPC 访问」（schema 原话）。岛要用的窗口能力需逐条加：`core:window:allow-set-ignore-cursor-events`、`allow-set-position`、`allow-set-size`、`allow-set-always-on-top`、`allow-set-effects`、`core:webview:allow-create-webview-window`（若要前端建窗）。
- **但 app 自己的命令默认对所有窗口开放**：官方原文「By default, all commands that you registered in your app (using `tauri::Builder::invoke_handler`) are allowed to be used by all the windows and webviews of the app」，要按窗口限制必须改 `build.rs` 用 `tauri_build::AppManifest::new().commands(&[...])`（`REG\tauri-build-2.7.3\src\acl.rs:91-107`）。项目现在 `src-tauri\build.rs` 只有 `tauri_build::build()`。
  - 推论：**ACL 层不会挡住岛窗口调业务命令**；今天唯一的门就是 `guard(token)`。要「让岛拿不到主窗口令牌所代表的能力」，靠 capability 不够，得改命令集或 build.rs。

**④ 「岛窗口也拿到令牌」的候选做法（含风险）**
- **方案 A1：每窗口各注入 + 按 label 存令牌**。把 `TokenAuth(Mutex<String>)` 改成 `Mutex<HashMap<String, String>>`，`guard` 增加一个窗口参数——`WebviewWindow` 本身实现了 `CommandArg`（`webview_window.rs:1606-1614`，从 `command.message.webview()` 取），所以命令签名加 `webview: tauri::WebviewWindow` 就能拿到 caller 的 label。改动量：`TokenAuth` + `guard` + 每个命令多一个参数（30+ 处，机械但量不小）。
  - 风险：**安全前提被放宽**——原来「只有主页面拿得到令牌」，现在「每个窗口都有一把钥匙」。岛窗口若承载用户/卡片 HTML，攻击面从 1 个 webview 变成 2 个；且 `wry` 的初始化脚本会注入子框架（`lib.rs:1737-1739` 已记录这一点），沙箱里能看见 `__TAURI_INTERNALS__`，而 `tauri.conf.json` 当前是 `"csp": null`（`src-tauri\tauri.conf.json`）——**没有 CSP 兜底**，所以 `lib.rs:1740` 那句「CSP 把 IPC 挡死」与实际配置不符，别把它当第二道防线。
- **方案 A2：岛窗口走独立命令集**。岛只暴露「岛自身窗口操作 + 少量只读」的 command（例如 `island_state`、`island_resize`），由 Rust 在岛 `on_page_load(label=="island")` 时注入**独立的** island 令牌，与主令牌互不影响。改动小、隔离最好；代价是岛不能直接复用现有业务命令，要新写一小套。
- **方案 A3：岛与主窗口共用同一个 renderer（不新建 webview）**。令牌机制零改动、CSP/沙箱边界不变；代价是岛只能是主窗口内的一块 DOM —— 无法贴到屏幕边缘之外/另一块屏，形态上是「窗口内浮层」不是「屏幕边缘的岛」。这条是「最便宜的退路」。
- **方案 A4：岛窗口不渲染任何用户内容**（纯静态岛壳，只有内置控件）→ 风险接近零，但「可高定制卡片」这个目的落空。
- **可直接落地的判断**：双窗口本身不贵（§1/§2 都是开箱能力）；**贵的是 A1**（改令牌模型 + 改 build.rs/capabilities + 逐命令改签名），而 A1 恰好会削弱现有安全边界。若 Lead 要保住令牌模型不变，只能走 A2（独立命令集）或 A3（不新开窗口）。

---

## 8. 托盘 / 热键 / 全屏检测复用

**结论：热键线程与托盘**技术上**不需要为多窗口改动；但三处语义会立刻出问题——岛不会被 `Alt+Q` 带着隐藏、岛拿焦点时 `Alt+Q` 行为反转、全屏检测把「岛在前台」判成「不是全屏」。**

- 【源码】**热键线程与窗口无关**：`spawn_hotkey_listener`（`src-tauri\src\lib.rs:359-388`）起独立 Win32 线程 `RegisterHotKey` + `GetMessageW`，收到 `WM_HOTKEY` 后只调 `toggle_main_window(&handle)`（`:384`）。多窗口下线程模型不变，不需要第二个热键、也不需要迁到 Tauri 的 global-shortcut 插件。
- 【源码】**岛不会跟着隐藏**：`toggle_main_window` 只碰 `get_webview_window("main")`（`:481`），`window.hide()` 对独立顶层岛窗口无影响。→ `Alt+Q` 后主窗口没了、岛还在屏幕上。要么接受，要么在 toggle 里显式 `hide/show` 岛。
- 【源码】**岛拿焦点会让 `Alt+Q` 反转**：`should_hide = visible && !minimized && foreground_pid() == std::process::id()`（`:490-493`），而 `foreground_pid()` 只看「前台是不是本进程」（`:401-412`）——岛窗口属于本进程，所以「岛在前台 + 主窗口可见」时按 `Alt+Q` 会**隐藏主窗口**，用户预期可能是「唤回主窗口」。判据需要细化到「前台 HWND 是不是 main」。
- 【源码】**全屏检测的自引用漏洞**：`foreground_is_other_fullscreen()` 开头就用 `pid == std::process::id()` 直接 `return false`（`:443-447`）。岛常驻置顶后，前台经常就是岛自己 → 判据失效（全屏游戏里岛照样显示，热键也照样生效）。
  - 现有判据的另外两个条件仍可复用：`WS_CAPTION` 不在样式里 + 窗口矩形盖满 `rcMonitor`（`:450-474`）。
  - 若要把「全屏时不显示岛」做对，需要新增：`GetForegroundWindow()` → 若全屏且其矩形与岛的目标矩形相交，则岛降级/隐藏。这是**新增逻辑**，不是复用。
- 【源码】**托盘**只有一个 `TrayIconBuilder::with_id("main")`（`lib.rs:1904`），菜单项 `show` / `quit` 都只操作 main（`:1908-1918`）。岛需要自己的一对菜单项（或干脆不做），否则用户无法单独收起岛。
- 【需实测】探针：岛展开置顶 + 全屏视频，按 `Alt+Q`，看主窗口是否被隐藏、岛是否仍在；再在岛获得前台时按 `Alt+Q`，确认行为是否符合预期。

---

## 附：需要实测的清单（一句话探针）

1. 主窗口关闭后进程是否退出（岛存在时）—— `tasklist | findstr guibiao`。
2. `transparent(true)+decorations(false)+shadow(false)` 是否有白边/黑角/圆角 —— 截图看四角。
3. `skip_taskbar` 在 explorer 重启后是否失效 —— 重启 explorer，看任务栏。
4. 穿透开/关两种状态下，岛正下方的记事本能否被点到 —— 肉眼/录屏。
5. `Focused(false)` 在 `set_focusable(false)` 下是否真的不来 —— 两个事件打 `log::info`。
6. 收起态（`visible(false)` / 穿透开）JS 定时器是否被节流 —— 页面上打时间戳。
7. 拔掉副屏后 `available_monitors()` 与 `outer_position()` 的漂移 —— 打日志。
8. `set_effects` 返回 `Ok` 但像素没变 —— 截图对比。
9. 岛窗口加载后主窗口命令是否全部报令牌错误 —— 复现 §7② 的推断。
10. 前端 `new WebviewWindow(...)` 在 `core:default` 下是否被拒 —— 看控制台报错（预期缺 `allow-create-webview-window`）。
