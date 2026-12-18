// 圭表 · Rust 侧入口
//
// 前端（WebView）与这里（Rust 进程）是两个世界，唯一的正规通信方式就是**命令（command）**：
//   前端 invoke('名字', 参数)  →  Rust 里被 #[tauri::command] 标注的同名函数  →  返回值被序列化回前端
//
// 分层（和前端那套一一对应）：命令只做"翻译"，真正的活儿在 db.rs 里。

mod db;
mod metrics;
mod mcp;
mod power;
mod taskbar;

use std::sync::Mutex;
use tauri::{Manager, State};

use crate::db::{
  validate_due, validate_task_id, validate_title, Countable, Db, DefinitionRow, NewTask, QuerySpec,
  RestoreError, RowFilter, SyncStateRow, TableRows,
  CollectorPlan,
};

/// 写操作之后**统一标脏**（M2′）：本地改过东西，下次同步要把它传上去。
///
/// 为什么不让每个界面自己记得调：一处收口才不会漏。
/// 标脏失败只记日志、**不让写操作失败**——数据已经写进去了，回滚反而更糟；
/// 代价是"脏标记可能没写上"这件事目前只有日志看得见（记在 §12 的开放问题里）。
fn touch_sync(db: &Db) {
  if let Err(error) = db.mark_dirty() {
    log::error!("标记本地改动失败（同步可能漏传这次修改）：{error}");
  }
}

/// 第 1 步的第一个命令：把 Rust 侧的版本号交给前端。
///
/// `#[tauri::command]` 是个**过程宏**：编译期它替我们生成一份胶水代码——
/// 把前端传来的 JSON 参数反序列化成 Rust 值、调用这个普通函数、再把返回值序列化成 JSON。
/// 所以它本身只是个普通函数（可以直接单测），"能被前端调用"是宏额外加的。
#[tauri::command]
fn app_version(token: String, auth: State<'_, TokenAuth>) -> Result<String, String> {
  guard(&auth, &token)?;
  // env! 是编译期宏：版本号在**编译时**就被写进二进制（取自 Cargo.toml 的 version），
  // 运行时不做任何 IO，也就不可能失败——所以这个命令没必要返回 Result。
  Ok(env!("CARGO_PKG_VERSION").to_string())
}

/// 前端画完第一帧后调用：把主窗口显示出来。
///
/// 主窗口在 `tauri.conf.json` 里是 `visible: false` —— 窗口一创建就以系统底色/透明背板
/// 出现，实机上是一圈芥末黄，过一会内容画好才"踩实"成暗色。先藏后显，用户看不到那一帧。
/// Rust 侧在 setup 里另有 4 秒兜底（前端没起来也会显示）。
#[tauri::command]
fn window_ready(
  token: String,
  auth: State<'_, TokenAuth>,
  app: tauri::AppHandle,
) -> Result<(), String> {
  guard(&auth, &token)?;
  if let Some(window) = app.get_webview_window("main") {
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
  }
  Ok(())
}

/// 第 2 步：数据库文件在哪。
///
/// 参数里的 `State<'_, Db>` 不是前端传的，而是 Tauri 从"应用级储物柜"里**注入**进来的：
/// setup 时用 `app.manage(db)` 存进去，这里按类型 `State<Db>` 取出来。
/// 前端调用 `invoke('db_path')` 时**不需要**、也不能传这个参数。
#[tauri::command]
fn db_path(db: State<'_, Db>, token: String, auth: State<'_, TokenAuth>) -> Result<String, String> {
  guard(&auth, &token)?;
  Ok(db.path().display().to_string())
}

/// 第 2 步：库里有哪些表。
///
/// 这个命令**会失败**（文件被占用、库损坏、SQL 写错……），所以它返回 `Result<Vec<String>, String>`：
/// - `Ok(vec!["area", "task", ...])` → 前端拿到一个 JSON 数组
/// - `Err(String)` → 前端 promise 变 reject，拿到一句人能看懂的话
///
/// 为什么错误用 `String` 而不是自定义错误类型？因为**错误也要跨 IPC 序列化成 JSON**，
/// 字符串是最省事、又一定能序列化的选择。
#[tauri::command]
fn list_tables(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>) -> Result<Vec<String>, String> {
  guard(&auth, &token)?;
  // map_err：把 rusqlite 的错误换成 String。`|error|` 是闭包，"把 error 变成 error.to_string()"。
  db.table_names().map_err(|error| error.to_string())
}

/// 第 4 步：把布局存进库。
///
/// 参数名在 Rust 里是 `layout_json`，前端要用 **camelCase** 传：`{ layoutJson, formatVersion }`
/// ——Tauri 会自动把 snake_case 的参数名翻译成 camelCase，两边对不上就会报 invalid args。
#[tauri::command]
fn save_layout(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>, layout_json: String, format_version: i64) -> Result<(), String> {
  guard(&auth, &token)?;
  let changed = db
    .save_layout(&layout_json, format_version)
    .map_err(|error| error.to_string())?;
  // 内容没变就别标脏：否则每次启动（挂载时存一次同样的布局）都会触发一次整库自动上传
  if changed {
    touch_sync(&db);
  }
  Ok(())
}

/// 第 4 步：把布局读回来。没存过就是 `None`（前端按"首次启动"处理，不是错误）。
#[tauri::command]
fn load_layout(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>) -> Result<Option<String>, String> {
  guard(&auth, &token)?;
  db.load_layout().map_err(|error| error.to_string())
}

/// 第 5 步：前端传进来的组件定义。
///
/// `serde` 直接把它反序列化成 Rust 结构（`#[derive(Deserialize)]` 是编译期生成的解析代码）；
/// `#[serde(rename = "type")]` 是因为 `type` 在 Rust 里是关键字，字段得改名。
/// `#[serde(default)]` = 字段可以缺，缺了就用默认值——前端少传一个字段不该直接报错。
#[derive(serde::Deserialize)]
struct DefinitionIn {
  id: String,
  #[serde(rename = "type")]
  kind: String,
  #[serde(default)]
  title: Option<String>,
  #[serde(default)]
  props: serde_json::Value,
  #[serde(default)]
  data: serde_json::Value,
  #[serde(default)]
  style: Option<serde_json::Value>,
  version: i64,
}

/// 第 5 步：数一数某张表有多少行（指标卡的取数来源之一）。
///
/// 表名是前端传的，所以**先过白名单**（`Countable::parse`），不认识就报错——
/// 绝不放任意表名进 SQL。
#[tauri::command]
fn count_rows(
  token: String,
  auth: State<'_, TokenAuth>,
  db: State<'_, Db>,
  table: String,
  filter: Option<String>,
) -> Result<i64, String> {
  guard(&auth, &token)?;
  let what = Countable::parse(&table).ok_or_else(|| format!("不能数这张表：{table}"))?;
  db.count_active(what, filter.as_deref())
    .map_err(|error| error.to_string())
}

// 注：原先的 `fetch_external` / `append_collector_rows` 沙箱直连命令已按“采集归内核、沙箱绝对断网只读”
// 决策移除；外部数据抓取与 `collector_row` 写入统一走内核定时采集器（`save_collector` / `run_collector_now`）。

/// 校验 + 抓取（命令与内核调度器共用）。
///
/// 安全点全在这里：只 http/https、主机必须在白名单、只 GET、10 秒超时、响应 ≤512 KiB。
/// 现在（微秒）。内核侧统一用它，避免各处各写一份时间换算。
/// **发一条 Windows 通知**（采集失败时用）。
///
/// 为什么绕道 PowerShell：本机的 cargo 镜像源目前不可达，加不了 `tauri-plugin-notification`；
/// 而 Windows 的 toast 需要一个"有身份"的进程——未打包的 guibiao.exe 没有身份，
/// 直接从它发会被系统静默丢弃。**powershell.exe 自己有身份**，所以让它代发。
///
/// 实测（2026-10-28）：从 PowerShell 调 WinRT toast，屏幕上真的弹出来了；
/// 代价是每次发通知要起一个 powershell 进程（几百毫秒）——失败告警是低频事件，可以接受。
/// **发一条 Windows 通知**（采集失败时用）。
///
/// 为什么绕道 PowerShell：Windows 的 toast 需要一个"有身份"的进程；
/// 未打包的 guibiao.exe 没有 AUMID，直接发会被系统静默丢弃，
/// 而 powershell.exe 自己有身份——所以让它代发（实测能弹出来）。
///
/// 代价：每次发通知要起一个 powershell 进程（几百毫秒）。失败告警是低频事件，可接受。
/// 安装版的应用身份（NSIS 装机时写进开始菜单快捷方式的 AUMID）。
const APP_AUMID: &str = "com.huohandu.guibiao";

/**
 * **原生 toast**（快）：直接调 Windows 的 ToastNotification API，几毫秒就弹。
 *
 * 前提是进程有"应用身份"——安装版有（开始菜单快捷方式带 AUMID），开发版没有。
 * 没有身份时 Show() 可能不报错但被丢弃，所以调用方还要有兜底。
 */
#[cfg(windows)]
fn toast_native(title: &str, body: &str) -> Result<(), String> {
  use windows::core::HSTRING;
  use windows::Data::Xml::Dom::XmlDocument;
  use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

  let escape = |text: &str| {
    text.replace('&', "&amp;")
      .replace('<', "&lt;")
      .replace('>', "&gt;")
      .replace('"', "&quot;")
      .replace('\'', "&apos;")
  };
  let xml = format!(
    "<toast><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual></toast>",
    escape(title),
    escape(body)
  );

  let document = XmlDocument::new().map_err(|error| error.to_string())?;
  document
    .LoadXml(&HSTRING::from(xml))
    .map_err(|error| error.to_string())?;
  let notification =
    ToastNotification::CreateToastNotification(&document).map_err(|error| error.to_string())?;
  let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_AUMID))
    .map_err(|error| error.to_string())?;
  notifier.Show(&notification).map_err(|error| error.to_string())?;
  Ok(())
}

// ─────────────────────────────────────────────────────────────
// 全局热键 Alt+Q：隐藏 / 显示主窗口（作者要"只有托盘那种隐藏"）
//
// 实现要点：
//  · Win32 的 RegisterHotKey 必须在**有消息循环的线程**里注册，否则收不到 WM_HOTKEY；
//  · 所以这里起一个独立线程：注册 → GetMessageW 循环 → 收到就切换窗口可见性；
//  · 不需要新依赖（windows crate 已经在用），也不用托盘插件。
// ─────────────────────────────────────────────────────────────
#[cfg(windows)]
// 快捷键：默认 Alt+Q，可在设置里改（D-177）
//
// Win32 的 RegisterHotKey 只能在"有消息循环的线程"里注册；改快捷键要"注销 + 重新注册"，
// 所以这里用一个自定义消息唤醒热键线程。

/// 库里的设置键：快捷键写在这里。
const SHORTCUT_SETTING_KEY: &str = "shortcut.toggle";
/// 默认值。
const DEFAULT_SHORTCUT: &str = "Alt+Q";
/// 唤醒热键线程的自定义消息（WM_APP + 17）。
const WM_RELOAD_HOTKEY: u32 = 0x0400 + 17;
/// 热键的 id（随便取的固定值，注销时要用同一个）。
const HOTKEY_ID: i32 = 0x4249;
/// 热键线程的 Win32 线程 id（0 = 还没起来）。
static HOTKEY_THREAD_ID: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
/// 当前生效的快捷键字符串。
static HOTKEY_SPEC: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
/// 最近一次注册的结果：0 = 还没试 / 1 = 成功 / 2 = 失败。
/// 设置界面改快捷键时要**立刻知道成没成**，所以由热键线程回填。
static HOTKEY_LAST_RESULT: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(0);

/// 解析好的快捷键：修饰键位 + 虚拟键码。
#[cfg(windows)]
#[derive(Clone, Copy)]
struct ParsedShortcut {
  modifiers: u32,
  vk: u32,
}

/// 把 "Alt+Q" / "Ctrl+Shift+K" / "Alt+F5" 解析成 RegisterHotKey 的参数。
#[cfg(windows)]
fn parse_shortcut(spec: &str) -> Result<ParsedShortcut, String> {
  use windows::Win32::UI::Input::KeyboardAndMouse::{MOD_ALT, MOD_CONTROL, MOD_SHIFT, MOD_WIN};

  let mut modifiers = 0u32;
  let mut key: Option<u32> = None;
  for part in spec.split('+').map(|piece| piece.trim()).filter(|piece| !piece.is_empty()) {
    match part.to_ascii_lowercase().as_str() {
      "alt" => modifiers |= MOD_ALT.0,
      "ctrl" | "control" => modifiers |= MOD_CONTROL.0,
      "shift" => modifiers |= MOD_SHIFT.0,
      "win" | "super" => modifiers |= MOD_WIN.0,
      other => {
        if key.is_some() {
          return Err(format!("「{spec}」里只能有一个主键（比如 Q）"));
        }
        let upper = other.to_ascii_uppercase();
        let chars: Vec<char> = upper.chars().collect();
        if chars.len() == 1 && chars[0].is_ascii_alphanumeric() {
          key = Some(chars[0] as u32);
        } else if let Some(number) = upper.strip_prefix('F').and_then(|rest| rest.parse::<u32>().ok()) {
          if (1..=24).contains(&number) {
            key = Some(0x70 + number - 1); // VK_F1 = 0x70
          } else {
            return Err(format!("F 键只支持 F1–F24（写的是「{other}」）"));
          }
        } else {
          return Err(format!("不认识的主键「{other}」：用 A–Z / 0–9 / F1–F24"));
        }
      }
    }
  }

  if modifiers == 0 {
    return Err("要带一个修饰键（Alt / Ctrl / Shift / Win），否则会抢正常输入".to_string());
  }
  let Some(vk) = key else {
    return Err(format!("「{spec}」里没有主键（比如 Alt+Q 的 Q）"));
  };
  Ok(ParsedShortcut { modifiers, vk })
}

/// 按当前 spec 注册（先注销旧的）。
#[cfg(windows)]
unsafe fn register_current_shortcut() -> bool {
  use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS,
  };

  let _ = unsafe { UnregisterHotKey(None, HOTKEY_ID) };
  let spec = HOTKEY_SPEC
    .lock()
    .ok()
    .and_then(|value| value.clone())
    .unwrap_or_else(|| DEFAULT_SHORTCUT.to_string());
  match parse_shortcut(&spec) {
    Ok(parsed) => {
      if unsafe { RegisterHotKey(None, HOTKEY_ID, HOT_KEY_MODIFIERS(parsed.modifiers), parsed.vk) }
        .is_ok()
      {
        log::info!("已注册全局快捷键 {spec}：隐藏/显示窗口");
        HOTKEY_LAST_RESULT.store(1, std::sync::atomic::Ordering::SeqCst);
        true
      } else {
        log::warn!("快捷键 {spec} 注册失败（可能被别的程序占用）");
        HOTKEY_LAST_RESULT.store(2, std::sync::atomic::Ordering::SeqCst);
        false
      }
    }
    Err(message) => {
      log::warn!("快捷键设置有问题：{message}");
      HOTKEY_LAST_RESULT.store(2, std::sync::atomic::Ordering::SeqCst);
      false
    }
  }
}

/// 校验并应用新的快捷键（设置界面用）。若新快捷键被占用导致注册失败，自动回滚恢复原快捷键。
#[cfg(windows)]
fn apply_shortcut(spec: &str) -> Result<(), String> {
  use windows::Win32::UI::WindowsAndMessaging::PostThreadMessageW;

  let trimmed = spec.trim();
  parse_shortcut(trimmed)?;
  let thread_id = HOTKEY_THREAD_ID.load(std::sync::atomic::Ordering::SeqCst);
  if thread_id == 0 {
    return Err("热键线程还没起来（应用刚启动？稍后再试）".to_string());
  }

  // 先备份旧快捷键，失败时恢复它，避免旧快捷键被注销后彻底失效
  let previous = HOTKEY_SPEC
    .lock()
    .ok()
    .map(|mut current| {
      let old = current.clone();
      *current = Some(trimmed.to_string());
      old
    })
    .unwrap_or(None);

  let wake_hotkey_thread = || {
    HOTKEY_LAST_RESULT.store(0, std::sync::atomic::Ordering::SeqCst);
    unsafe {
      let _ = PostThreadMessageW(
        thread_id,
        WM_RELOAD_HOTKEY,
        windows::Win32::Foundation::WPARAM(0),
        windows::Win32::Foundation::LPARAM(0),
      );
    }
  };

  wake_hotkey_thread();

  // 等热键线程回填结果：注册是它做的，命令不能"发出去就算成功"
  for _ in 0..60 {
    match HOTKEY_LAST_RESULT.load(std::sync::atomic::Ordering::SeqCst) {
      1 => return Ok(()),
      2 => {
        if let Ok(mut current) = HOTKEY_SPEC.lock() {
          *current = previous;
        }
        wake_hotkey_thread();
        return Err(format!("「{trimmed}」注册失败：可能已被别的程序占用，已保留原快捷键"));
      }
      _ => std::thread::sleep(std::time::Duration::from_millis(10)),
    }
  }
  if let Ok(mut current) = HOTKEY_SPEC.lock() {
    *current = previous;
  }
  Err("注册超时：热键线程没有响应".to_string())
}

fn spawn_hotkey_listener(handle: tauri::AppHandle) {
  std::thread::spawn(move || unsafe {
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::Input::KeyboardAndMouse::UnregisterHotKey;
    use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, WM_HOTKEY};

    // 记下线程 id：设置界面改快捷键时用它发消息唤醒
    HOTKEY_THREAD_ID.store(GetCurrentThreadId(), std::sync::atomic::Ordering::SeqCst);
    register_current_shortcut();

    let mut message = MSG::default();
    while GetMessageW(&mut message, None, 0, 0).as_bool() {
      // 设置里改了快捷键：注销旧的、按新值重新注册
      if message.message == WM_RELOAD_HOTKEY {
        register_current_shortcut();
        continue;
      }
      if message.message != WM_HOTKEY {
        continue;
      }
      // 别的程序在全屏（游戏/视频）：**忽略这次按键**，不抢前台
      if foreground_is_other_fullscreen() {
        log::info!("前台有全屏程序，Alt+Q 已忽略");
        continue;
      }
      toggle_main_window(&handle);
    }
    let _ = UnregisterHotKey(None, HOTKEY_ID);
  });
}

/// 切换主窗口可见性（隐藏 → 显示并聚焦）。
/**
 * 前台是不是**别的程序的全屏窗口**（游戏、视频、全屏浏览器）。
 *
 * 作者的要求：这种时候按 Alt+Q 应该**什么都不做** ——
 * 全屏场景下把圭表硬拉出来，等于打断别人正在看/玩的东西。
 *
 * 判据：前台窗口属于别的进程，且它的矩形**盖满整块显示器**（允许 1px 误差）。
 */
/** 前台窗口属于哪个进程（拿不到就返回 0）。 */
#[cfg(windows)]
fn foreground_pid() -> u32 {
  unsafe {
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    let foreground = GetForegroundWindow();
    if foreground.is_invalid() {
      return 0;
    }
    let mut pid = 0u32;
    GetWindowThreadProcessId(foreground, Some(&mut pid));
    pid
  }
}

/**
 * 前台是不是**别的程序的真正全屏窗口**（游戏、全屏视频、无边框全屏）。
 *
 * 作者的要求：这种时候按 Alt+Q 应该**什么都不做**。
 *
 * 两个条件同时满足才算：
 *   1. 窗口矩形盖满整块显示器（±1px）；
 *   2. 窗口**没有标题栏**（`WS_CAPTION` 不在样式里）。
 *
 * 为什么加第 2 条：**最大化窗口也铺满屏幕**，但它有标题栏，属于正常窗口。
 * 只按尺寸判断会把"最大化"误判成全屏 —— 实测踩到（终端最大化时热键被忽略了）。
 */
#[cfg(windows)]
fn foreground_is_other_fullscreen() -> bool {
  use windows::Win32::Foundation::RECT;
  use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
  };
  use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowLongW, GetWindowRect, GetWindowThreadProcessId, GWL_STYLE,
    WS_CAPTION,
  };

  unsafe {
    let foreground = GetForegroundWindow();
    if foreground.is_invalid() {
      return false;
    }

    let mut pid = 0u32;
    GetWindowThreadProcessId(foreground, Some(&mut pid));
    if pid == std::process::id() {
      return false; // 前台就是我们自己
    }

    // 有标题栏 = 正常窗口（哪怕被最大化了），不算全屏
    let style = GetWindowLongW(foreground, GWL_STYLE) as u32;
    if style & WS_CAPTION.0 != 0 {
      return false;
    }

    let mut rect = RECT::default();
    if GetWindowRect(foreground, &mut rect).is_err() {
      return false;
    }

    let monitor = MonitorFromWindow(foreground, MONITOR_DEFAULTTONEAREST);
    let mut info = MONITORINFO {
      cbSize: std::mem::size_of::<MONITORINFO>() as u32,
      ..Default::default()
    };
    if !GetMonitorInfoW(monitor, &mut info).as_bool() {
      return false;
    }

    let screen = info.rcMonitor;
    rect.left <= screen.left + 1
      && rect.top <= screen.top + 1
      && rect.right >= screen.right - 1
      && rect.bottom >= screen.bottom - 1
  }
}


#[cfg(windows)]
fn toggle_main_window(handle: &tauri::AppHandle) {
  use tauri::Manager;
  let Some(window) = handle.get_webview_window("main") else {
    log::warn!("找不到主窗口，热键无事可做");
    return;
  };
  // 三种"不在前台"的情形都要**唤回**，而不是隐藏：
  //   · 最小化（is_visible 仍是 true，之前被误当成"可见"就隐藏了）
  //   · Win+D 回到桌面（窗口可见但不是前台）
  //   · 被别的窗口挡住（同上）
  // 只有"可见 + 未最小化 + 前台就是它"时，才理解成"再按一次收起来"。
  let visible = window.is_visible().unwrap_or(false);
  let minimized = window.is_minimized().unwrap_or(false);
  let ours_in_front = foreground_pid() == std::process::id();
  let should_hide = visible && !minimized && ours_in_front;

  if should_hide {
    if let Err(error) = window.hide() {
      log::warn!("隐藏窗口失败：{error}");
    } else {
      log::info!("Alt+Q：窗口已隐藏（再按一次恢复）");
    }
    return;
  }

  let _ = window.show();
  let _ = window.unminimize();
  // 抢前台的稳妥手法：短暂置顶再取消置顶
  let _ = window.set_always_on_top(true);
  let _ = window.set_focus();
  let _ = window.set_always_on_top(false);
  log::info!("Alt+Q：窗口已唤回前台（visible={visible} minimized={minimized}）");
}

/// PowerShell 兜底通知脚本（**纯静态常量，绝不拼接外部文本**）。
///
/// 标题与正文通过子进程环境变量（`GB_TOAST_TITLE` / `GB_TOAST_BODY`）传入：
/// 这样无论外部报错里含 ASCII 单引号还是 Unicode 弯引号（`’` U+2019），都只是数据，
/// 永远不会变成 PowerShell 代码（数据与代码彻底分离）。
const TOAST_PS_SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
try {
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  $content = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
  $texts = $content.GetElementsByTagName('text')
  $texts.Item(0).AppendChild($content.CreateTextNode([string]$env:GB_TOAST_TITLE)) | Out-Null
  $texts.Item(1).AppendChild($content.CreateTextNode([string]$env:GB_TOAST_BODY)) | Out-Null
  $toast = [Windows.UI.Notifications.ToastNotification]::new($content)
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('GuiBiao').Show($toast)
} catch {
  Write-Error $_.Exception.Message
}
"#;

fn show_toast(title: &str, body: &str) {
  // 先试原生（几毫秒）；开发版没有应用身份会失败 → 落到 PowerShell 兜底（约 1 秒）
  #[cfg(windows)]
  match toast_native(title, body) {
    Ok(()) => {
      log::info!("已发通知（原生）：{title}");
      return;
    }
    Err(error) => log::debug!("原生通知不可用（{error}），改用 PowerShell"),
  }

  // Windows 环境变量值不能含 NUL（\0），先剥掉避免 Command::env 报错
  let safe_title = title.replace('\0', "");
  let safe_body = body.replace('\0', "");

  let outcome = std::process::Command::new("powershell")
    .env("GB_TOAST_TITLE", &safe_title)
    .env("GB_TOAST_BODY", &safe_body)
    .args([
      "-NoProfile",
      "-WindowStyle",
      "Hidden",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      TOAST_PS_SCRIPT,
    ])
    .output();
  match outcome {
    Ok(result) if !result.status.success() => {
      let stderr = String::from_utf8_lossy(&result.stderr);
      log::warn!("发通知失败：{}", stderr.trim());
    }
    Err(error) => log::warn!("起不了 powershell（通知没发出去）：{error}"),
    _ => log::info!("已发通知（powershell 兜底）：{title}"),
  }
}


fn now_micros() -> i64 {
  std::time::SystemTime::now()
    .duration_since(std::time::UNIX_EPOCH)
    .map(|d| d.as_micros() as i64)
    .unwrap_or(0)
}

/// 校验一条采集计划（保存时拦，运行时不信任库里已有的数据）。
fn validate_collector(plan: &CollectorPlan) -> Result<(), String> {
  use tauri_plugin_http::reqwest;
  if plan.name.trim().is_empty() || plan.name.len() > 80 {
    return Err("名字要填，最多 80 字".to_string());
  }
  let parsed = reqwest::Url::parse(&plan.url).map_err(|error| format!("URL 不合法：{error}"))?;
  match parsed.scheme() {
    "http" | "https" => {}
    other => return Err(format!("只允许 http/https（收到 {other}）")),
  }
  let host = parsed.host_str().ok_or("URL 里没有主机名")?.to_ascii_lowercase();
  if host != plan.allow_host.to_ascii_lowercase() {
    return Err(format!("允许的主机（{}）和 URL 的主机（{host}）不一致", plan.allow_host));
  }
  if plan.interval_seconds < 10 {
    return Err("间隔至少 10 秒（再小就没意义了，也容易给别人添麻烦）".to_string());
  }
  if plan.source.is_empty()
    || plan.source.len() > 64
    || !plan.source.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
  {
    return Err("来源标识只能是字母/数字/-/_（最长 64）".to_string());
  }
  Ok(())
}

/// 抓一次并写库（调度器与"立刻跑一次"共用）。返回写入行数。
/// 抓一次并写库（调度器用；命令里走 `run_collector_once_inner`）。
fn run_collector_once(handle: &tauri::AppHandle, plan: &CollectorPlan) -> Result<i64, String> {
  let db = handle.state::<Db>();
  let headers = headers_for_host(handle, &plan.allow_host);
  tauri::async_runtime::block_on(run_collector_once_inner(&db, plan, &headers))
}

fn spawn_collector_scheduler(handle: tauri::AppHandle) {
  std::thread::spawn(move || loop {
    std::thread::sleep(std::time::Duration::from_secs(5));
    let due = {
      let db = handle.state::<Db>();
      db.due_collectors(now_micros()).unwrap_or_default()
    };
    for plan in due {
      match run_collector_once(&handle, &plan) {
        Ok(count) => log::info!("采集 {} 成功：{count} 行", plan.name),
        Err(error) => {
          log::warn!("采集 {} 失败：{error}", plan.name);
          // 节流：第一次失败必发，之后每 5 次发一次——否则一个坏计划能刷屏
          let next_fail = plan.fail_count + 1;
          if next_fail == 1 || next_fail % 5 == 0 {
            show_toast(
              &format!("采集失败：{}", plan.name),
              &format!("{error}\n（连续失败 {next_fail} 次，内核会退避重试）"),
            );
          }
        }
      }
    }
  });
}

#[tauri::command]
fn list_collectors(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>) -> Result<Vec<CollectorPlan>, String> {
  guard(&auth, &token)?;
  db.list_collectors().map_err(|error| error.to_string())
}

#[tauri::command]
fn save_collector(
  token: String,
  auth: State<'_, TokenAuth>,
  db: State<'_, Db>,
  plan: CollectorPlan,
) -> Result<(), String> {
  guard(&auth, &token)?;
  validate_collector(&plan)?;
  let mut plan = plan;
  if plan.next_run_at_us <= 0 {
    plan.next_run_at_us = now_micros();
  }
  db.save_collector(&plan).map_err(|error| error.to_string())?;
  // collector 表是本机运行态配置、不在 SYNCED_TABLES 内，无需标脏触发整库同步
  Ok(())
}

#[tauri::command]
fn delete_collector(
  token: String,
  auth: State<'_, TokenAuth>,
  db: State<'_, Db>,
  id: String,
) -> Result<(), String> {
  guard(&auth, &token)?;
  db.delete_collector(&id).map_err(|error| error.to_string())?;
  Ok(())
}

#[tauri::command]
async fn run_collector_now(
  token: String,
  auth: State<'_, TokenAuth>,
  db: State<'_, Db>,
  app: tauri::AppHandle,
  id: String,
) -> Result<i64, String> {
  guard(&auth, &token)?;
  let plan = db
    .list_collectors()
    .map_err(|error| error.to_string())?
    .into_iter()
    .find(|item| item.id == id)
    .ok_or_else(|| format!("没有这条采集计划：{id}"))?;
  // 用应用句柄跑（run_collector_once 需要 AppHandle 取 Db）
  let headers = headers_for_host(&app, &plan.allow_host);
  run_collector_once_inner(db.inner(), &plan, &headers).await
}

/// 不依赖 AppHandle 的版本（命令里已经有 `State<Db>` 了）。
async fn run_collector_once_inner(
  db: &Db,
  plan: &CollectorPlan,
  headers: &[(String, String)],
) -> Result<i64, String> {
  let started = now_micros();
  let hosts = vec![plan.allow_host.clone()];
  let outcome = fetch_text(&plan.url, &hosts, headers).await;
  let (ok, written, message) = match outcome {
    Ok(response) => {
      // 非 2xx 当作失败：401/404 的响应体是**错误信息**，不是数据
      if response.status >= 400 {
        let snippet: String = response.text.chars().take(120).collect();
        (false, 0, format!("HTTP {} · {}", response.status, snippet))
      } else {
      let rows: Vec<serde_json::Value> = match serde_json::from_str::<serde_json::Value>(&response.text) {
        Ok(serde_json::Value::Array(items)) => items,
        Ok(value @ serde_json::Value::Object(_)) => vec![value],
        _ => vec![serde_json::json!({ "text": response.text, "status": response.status })],
      };
      match db.append_collector_rows(&plan.source, &rows) {
        Ok(count) => (true, count as i64, format!("HTTP {} · 写入 {count} 行", response.status)),
        Err(error) => (false, 0, format!("写库失败：{error}")),
      }
      }
    }
    Err(error) => (false, 0, error),
  };
  if let Err(error) = db.finish_collector_run(plan, ok, written, &message, started) {
    log::error!("记录采集运行失败：{error}");
  }
  if ok { Ok(written) } else { Err(message) }
}

#[tauri::command]
fn recent_collector_runs(
  token: String,
  auth: State<'_, TokenAuth>,
  db: State<'_, Db>,
  limit: i64,
) -> Result<Vec<serde_json::Value>, String> {
  guard(&auth, &token)?;
  db.recent_collector_runs(limit.clamp(1, 200))
    .map_err(|error| error.to_string())
}


// ─────────────────────────────────────────────────────────────
// 采集凭据（Q26）：存在应用数据目录的一个 JSON 文件里，**不入库、不进仓库、不同步**。
//
// 形状：{ "api.example.com": { "authorization": "Bearer xxx" } }
//
// 两条纪律：
//   1. **凭据值永远不回前端**：列表只返回主机名与头部名（值用掩码），避免 XSS/误出示；
//   2. **只给内核定时采集用**：卡片发起的 gbFetch 不带凭据（卡片是 AI 写的，不能让它顺走密钥）。
// ─────────────────────────────────────────────────────────────

fn credentials_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
  Ok(app
    .path()
    .app_data_dir()
    .map_err(|error| format!("找不到应用数据目录：{error}"))?
    .join("collector-credentials.json"))
}

fn load_credentials(app: &tauri::AppHandle) -> Result<serde_json::Map<String, serde_json::Value>, String> {
  let path = credentials_path(app)?;
  if !path.exists() {
    return Ok(serde_json::Map::new());
  }
  let text = std::fs::read_to_string(&path).map_err(|error| format!("读不了凭据文件：{error}"))?;
  match serde_json::from_str::<serde_json::Value>(&text) {
    Ok(serde_json::Value::Object(map)) => Ok(map),
    _ => Err(format!("凭据文件格式不对（要一个 JSON 对象）：{}", path.display())),
  }
}

fn save_credentials(
  app: &tauri::AppHandle,
  map: &serde_json::Map<String, serde_json::Value>,
) -> Result<(), String> {
  let path = credentials_path(app)?;
  let text = serde_json::to_string_pretty(&serde_json::Value::Object(map.clone()))
    .map_err(|error| format!("序列化失败：{error}"))?;
  std::fs::write(&path, text).map_err(|error| format!("写不了凭据文件：{error}"))?;
  Ok(())
}

/// 某个主机的凭据头（内核抓取时注入；找不到就返回空）。
fn headers_for_host(app: &tauri::AppHandle, host: &str) -> Vec<(String, String)> {
  let host = host.to_ascii_lowercase();
  let Ok(map) = load_credentials(app) else {
    return Vec::new();
  };
  let Some(serde_json::Value::Object(headers)) = map.get(&host) else {
    return Vec::new();
  };
  headers
    .iter()
    .filter_map(|(name, value)| value.as_str().map(|text| (name.clone(), text.to_string())))
    .collect()
}

/// 列出"配了凭据的主机"——**只返回主机名与头部名，脚不出值**。
#[tauri::command]
fn list_credential_sites(
  token: String,
  auth: State<'_, TokenAuth>,
  app: tauri::AppHandle,
) -> Result<Vec<serde_json::Value>, String> {
  guard(&auth, &token)?;
  let map = load_credentials(&app)?;
  Ok(map
    .iter()
    .map(|(host, value)| {
      let names: Vec<String> = value
        .as_object()
        .map(|headers| headers.keys().cloned().collect())
        .unwrap_or_default();
      serde_json::json!({ "host": host, "headerNames": names })
    })
    .collect())
}

/// 保存某个主机的凭据（整体替换该主机的头部集合）。
#[tauri::command]
fn save_credential(
  token: String,
  auth: State<'_, TokenAuth>,
  app: tauri::AppHandle,
  host: String,
  headers: std::collections::HashMap<String, String>,
) -> Result<(), String> {
  guard(&auth, &token)?;
  let host = host.trim().to_ascii_lowercase();
  if host.is_empty() || host.len() > 253 {
    return Err("主机名要填（不含 http://）".to_string());
  }
  if headers.is_empty() {
    return Err("至少要有一个头部".to_string());
  }
  let mut map = load_credentials(&app)?;
  let mut object = serde_json::Map::new();
  for (name, value) in headers {
    let name = name.trim().to_ascii_lowercase();
    if name.is_empty() || name.len() > 64 || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
      return Err(format!("头部名不合法：{name}"));
    }
    if value.trim().is_empty() {
      return Err(format!("头部 {name} 的值是空的"));
    }
    object.insert(name, serde_json::Value::String(value));
  }
  map.insert(host, serde_json::Value::Object(object));
  save_credentials(&app, &map)
}

/// 删掉某个主机的凭据。
#[tauri::command]
fn delete_credential(
  token: String,
  auth: State<'_, TokenAuth>,
  app: tauri::AppHandle,
  host: String,
) -> Result<(), String> {
  guard(&auth, &token)?;
  let mut map = load_credentials(&app)?;
  map.remove(&host.trim().to_ascii_lowercase());
  save_credentials(&app, &map)
}

/// 外部采集单次响应体上限（512 KiB）：流式边读边计数，超限立刻中止，防 OOM。
const MAX_EXTERNAL_BYTES: usize = 512 * 1024;

/// 校验一个 URL 是否允许被抓取（初始地址与每一跳 HTTP 重定向共用这一道关）。
fn check_allowed_url(
  parsed: &tauri_plugin_http::reqwest::Url,
  allow_hosts: &[String],
) -> Result<(), String> {
  match parsed.scheme() {
    "http" | "https" => {}
    other => return Err(format!("只允许 http/https（收到 {other}）")),
  }
  let host = parsed.host_str().ok_or("URL 里没有主机名")?.to_ascii_lowercase();
  let allowed = allow_hosts.iter().any(|item| item.to_ascii_lowercase() == host);
  if !allowed {
    return Err(format!(
      "不允许访问 {host}（不在允许的主机白名单内）"
    ));
  }
  Ok(())
}

/// 把一条自定义凭据头解析成 reqwest 的 `(HeaderName, HeaderValue)`。
/// 解析失败直接拒绝，绝不回退到 `User-Agent`（避免把密钥值塞进 User-Agent 发出去）。
fn parse_header_pair(
  name: &str,
  value: &str,
) -> Result<
  (
    tauri_plugin_http::reqwest::header::HeaderName,
    tauri_plugin_http::reqwest::header::HeaderValue,
  ),
  String,
> {
  use tauri_plugin_http::reqwest::header::{HeaderName, HeaderValue};
  let parsed_name = HeaderName::from_bytes(name.as_bytes())
    .map_err(|_| format!("凭据头部名不合法：{name}"))?;
  let parsed_value = HeaderValue::from_str(value)
    .map_err(|_| format!("凭据头部 {name} 的值包含非法字符"))?;
  Ok((parsed_name, parsed_value))
}

async fn fetch_text(
  url: &str,
  allow_hosts: &[String],
  headers: &[(String, String)],
) -> Result<ExternalResponse, String> {
  use tauri_plugin_http::reqwest;

  let parsed = reqwest::Url::parse(url).map_err(|error| format!("URL 不合法：{error}"))?;
  check_allowed_url(&parsed, allow_hosts)?;

  let mut header_map = reqwest::header::HeaderMap::new();
  for (name, value) in headers {
    let (parsed_name, parsed_value) = parse_header_pair(name, value)?;
    header_map.insert(parsed_name, parsed_value);
  }

  // 重定向也要过同一套白名单：防止白名单主机 302 跳转到 127.0.0.1 或外部站点，
  // 同时防止自定义凭据头（如 X-API-Key）在跨主机跳转时泄漏。
  let redirect_hosts: Vec<String> = allow_hosts.to_vec();
  let redirect_policy = reqwest::redirect::Policy::custom(move |attempt| {
    if attempt.previous().len() >= 3 {
      return attempt.error("重定向次数过多（最多 3 次）");
    }
    match check_allowed_url(attempt.url(), &redirect_hosts) {
      Ok(()) => attempt.follow(),
      Err(message) => attempt.error(message),
    }
  });

  let client = reqwest::Client::builder()
    .pool_max_idle_per_host(0)
    .timeout(std::time::Duration::from_secs(10))
    .redirect(redirect_policy)
    .build()
    .map_err(|error| format!("建不了 HTTP 客户端：{error}"))?;

  let mut response = client
    .get(parsed)
    .header("user-agent", "GuiBiao/0.1 (personal workbench collector)")
    .headers(header_map)
    .send()
    .await
    .map_err(|error| format!("请求没发出去：{error}"))?;

  let status = response.status().as_u16();
  let content_type = response
    .headers()
    .get("content-type")
    .and_then(|value| value.to_str().ok())
    .unwrap_or("")
    .to_string();

  if let Some(len) = response.content_length()
    && len > MAX_EXTERNAL_BYTES as u64
  {
    return Err(format!("响应太大（{} KiB），最多 512 KiB", len / 1024));
  }

  // 流式分块读取：边读边检查上限，避免服务端返回超大响应把内存打爆
  let mut bytes = Vec::new();
  while let Some(chunk) = response
    .chunk()
    .await
    .map_err(|error| format!("读响应失败：{error}"))?
  {
    if bytes.len().saturating_add(chunk.len()) > MAX_EXTERNAL_BYTES {
      return Err("响应太大（超过 512 KiB），已中止读取".to_string());
    }
    bytes.extend_from_slice(&chunk);
  }

  Ok(ExternalResponse {
    status,
    content_type,
    text: String::from_utf8_lossy(&bytes).to_string(),
  })
}

/// 内核代发的响应（仅内核定时采集器使用）。
struct ExternalResponse {
  status: u16,
  #[allow(dead_code)]
  content_type: String,
  text: String,
}

/// 某一**数值列**求和（M6′：预算 / 金额 / 时长这类卡片用）。
///
/// 列名同样要过白名单：`sum_column` 里只认 `TableSpec.columns` 里 kind 为 int 的列。
#[tauri::command]
fn sum_column(
  token: String,
  auth: State<'_, TokenAuth>,
  db: State<'_, Db>,
  table: String,
  column: String,
  filter: Option<String>,
) -> Result<f64, String> {
  guard(&auth, &token)?;
  let what = Countable::parse(&table).ok_or_else(|| format!("不能数这张表：{table}"))?;
  db.sum_column(what, &column, filter.as_deref())
    .map_err(|_| format!("不能把 {table}.{column} 求和（只支持这张表的数值列）"))
}

/// 第 5 步：存一份组件定义（props / data / style 拆进三列 JSON）。
#[tauri::command]
fn save_definition(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>, definition_json: String) -> Result<(), String> {
  guard(&auth, &token)?;
  let input: DefinitionIn =
    serde_json::from_str(&definition_json).map_err(|error| format!("定义不是合法 JSON：{error}"))?;

  // 把三块结构再序列化成文本存进列里（列存 JSON 是为了将来能 diff、能同步）
  let to_text = |value: &serde_json::Value| serde_json::to_string(value).unwrap_or_default();

  let row = DefinitionRow {
    id: input.id,
    kind: input.kind,
    title: input.title,
    props_json: to_text(&input.props),
    data_json: to_text(&input.data),
    style_json: input.style.as_ref().map(to_text),
    version: input.version,
  };

  db.save_definition(&row).map_err(|error| error.to_string())?;
  touch_sync(&db);
  Ok(())
}

/// 第 5 步：把定义读回来。
///
/// 这里把三列重新拼成一段 JSON 交给前端——**校验属于 TypeScript 那边**（core/component.ts），
/// Rust 侧不重复实现一套同样的规则。
#[tauri::command]
fn load_definitions(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>) -> Result<Vec<String>, String> {
  guard(&auth, &token)?;
  let rows = db.load_definitions().map_err(|error| error.to_string())?;

  let mut out = Vec::with_capacity(rows.len());
  for row in rows {
    let definition = serde_json::json!({
      "id": row.id,
      "type": row.kind,
      "title": row.title,
      "props": serde_json::from_str::<serde_json::Value>(&row.props_json)
        .unwrap_or_else(|_| serde_json::json!({})),
      "data": serde_json::from_str::<serde_json::Value>(&row.data_json)
        .unwrap_or_else(|_| serde_json::json!([])),
      "style": row
        .style_json
        .as_deref()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(text).ok()),
      "version": row.version,
    });
    out.push(definition.to_string());
  }
  Ok(out)
}

/// M1′：删一份组件定义（软删除）。删 0 行也当成功——前端只关心"它不在了"。
#[tauri::command]
fn delete_definition(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>, id: String) -> Result<(), String> {
  guard(&auth, &token)?;
  db.delete_definition(&id).map_err(|error| error.to_string())?;
  touch_sync(&db);
  Ok(())
}

/// M1′：**写入一条待办**（写入闭环的第一步）。
///
/// 写路径和读路径是分开的：读走白名单查询，写只有几个现成操作；
/// 参数在这里先过 `NewTask::validate`（标题非空、id 形状、时间范围），再落库。
/// id 由前端生成（`crypto.randomUUID`）——离线优先的应用必须能在本地分配身份。
#[tauri::command]
fn create_task(token: String, auth: State<'_, TokenAuth>, 
  db: State<'_, Db>,
  id: String,
  title: String,
  due_at_us: Option<i64>,
) -> Result<(), String> {
  guard(&auth, &token)?;
  let task = NewTask::validate(id, title, due_at_us)?;
  db.create_task(&task)
    .map_err(|error| format!("没写进去：{error}"))?;
  touch_sync(&db);
  Ok(())
}

/// M1′：勾选 / 取消勾选完成（软字段 `completed_at_us`，不删行）。
#[tauri::command]
fn set_task_done(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>, id: String, done: bool) -> Result<(), String> {
  guard(&auth, &token)?;
  let changed = db.set_task_done(&id, done).map_err(|error| error.to_string())?;
  if changed == 0 {
    return Err("这条待办不在了（可能已被删除）".into());
  }
  touch_sync(&db);
  Ok(())
}

/// M1′：改一条待办的标题 / 截止时间。和新建共用同一套校验规则。
#[tauri::command]
fn update_task(token: String, auth: State<'_, TokenAuth>, 
  db: State<'_, Db>,
  id: String,
  title: String,
  due_at_us: Option<i64>,
) -> Result<(), String> {
  guard(&auth, &token)?;
  let id = validate_task_id(&id)?;
  let title = validate_title(&title)?;
  let due_at_us = validate_due(due_at_us)?;

  let changed = db
    .update_task(&id, &title, due_at_us)
    .map_err(|error| error.to_string())?;
  if changed == 0 {
    return Err("这条待办不在了（可能已被删除）".into());
  }
  touch_sync(&db);
  Ok(())
}

/// M1′：删一条待办（软删除）。
#[tauri::command]
fn delete_task(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>, id: String) -> Result<(), String> {
  guard(&auth, &token)?;
  let id = validate_task_id(&id)?;
  let changed = db.delete_task(&id).map_err(|error| error.to_string())?;
  if changed == 0 {
    return Err("这条待办不在了（可能已被删除）".into());
  }
  touch_sync(&db);
  Ok(())
}

/// M1′：把"能查哪些表、每张表有哪些列"告诉前端。
///
/// 这些名字来自 Rust 里的常量（**白名单**），前端拿它去生成下拉框；
/// 前端永远不能自己编一个列名——编了也会在 `query_rows` 那一步被挡住。
#[tauri::command]
fn table_schema(token: String, auth: State<'_, TokenAuth>) -> Result<serde_json::Value, String> {
  guard(&auth, &token)?;
  let tables = ["area", "task", "event", "component"];
  let mut out = serde_json::Map::new();

  for name in tables {
    let Some(table) = Countable::parse(name) else {
      continue;
    };
    let spec = table.spec();

    let columns: Vec<serde_json::Value> = spec
      .columns
      .iter()
      .map(|column| serde_json::json!({ "name": column.name, "kind": column.kind }))
      .collect();

    // 这张表可用的**命名过滤**（不是任意条件）：前端据此给选项，Rust 再校验一次
    let filters: Vec<&str> = match table {
      Countable::Task => vec!["all", "open", "done"],
      Countable::Event => vec!["all", "upcoming", "past"],
      _ => vec!["all"],
    };

    out.insert(
      name.to_string(),
      serde_json::json!({
        "columns": columns,
        "defaultColumns": spec.default_columns,
        "defaultOrder": spec.default_order,
        "filters": filters,
      }),
    );
  }

  Ok(serde_json::Value::Object(out))
}

/// M1′：前端传进来的查询请求（**每一个字符串都要过白名单**）。
///
/// `rename_all = "camelCase"`：这样前端写 `orderBy`，Rust 这边收到 `order_by`——
/// 参数名的翻译交给 serde，前端不用为了跨 IPC 去记 snake_case。
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct QueryIn {
  table: String,
  #[serde(default)]
  columns: Option<Vec<String>>,
  #[serde(default)]
  filter: Option<String>,
  #[serde(default)]
  order_by: Option<String>,
  #[serde(default)]
  descending: bool,
  #[serde(default)]
  limit: Option<i64>,
  /// 时间窗口（日历用）：按哪一列、左闭右开。三个要么都给，要么都不给。
  /// 等值过滤（Q27）：`{ "source": "oc-usage" }`。
  ///
  /// 字段名里 `where` 是 Rust 关键字，所以用 `equals` 存、用 serde 改名。
  #[serde(rename = "where", default)]
  equals: Option<std::collections::BTreeMap<String, String>>,
  #[serde(default)]
  range_column: Option<String>,
  #[serde(default)]
  range_from_us: Option<i64>,
  #[serde(default)]
  range_to_us: Option<i64>,
}

/// M1′：查若干行（列表 / 表格组件的数据来源）。
///
/// 校验顺序：表 → 过滤 → 列 → 排序列 → 条数。任何一步不认，就把**能用的值**列在错误里，
/// 前端可以直接把它显示给人看（"列名写错了"这种事得说清哪个能用）。
#[tauri::command]
fn query_rows(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>, spec: QueryIn) -> Result<serde_json::Value, String> {
  guard(&auth, &token)?;
  let table = Countable::parse(&spec.table).ok_or_else(|| {
    format!(
      "不能查这张表：{}（能查的是 area / task / event / component / collector_row）",
      spec.table
    )
  })?;

  let filter = RowFilter::parse(table, spec.filter.as_deref().unwrap_or("all")).ok_or_else(|| {
    format!(
      "这张表不支持这个过滤条件：{}",
      spec.filter.as_deref().unwrap_or("all")
    )
  })?;

  let columns = match &spec.columns {
    Some(requested) if !requested.is_empty() => {
      for column in requested {
        if !table.allows_column(column) {
          return Err(format!("没有这一列：{column}（{}）", allowed_columns(table)));
        }
      }
      requested.clone()
    }
    _ => table
      .spec()
      .default_columns
      .iter()
      .map(|name| (*name).to_string())
      .collect(),
  };

  let order_by = match &spec.order_by {
    Some(column) if !column.is_empty() && column != "none" => {
      if !table.allows_column(column) {
        return Err(format!("不能按这一列排：{column}（{}）", allowed_columns(table)));
      }
      Some(column.clone())
    }
    _ => None,
  };

  const MAX_LIMIT: i64 = 500;
  let limit = spec.limit.unwrap_or(20).clamp(1, MAX_LIMIT);

  // 等值过滤（Q27）：列名必须在表的白名单里，值限长；数量也限，防止被塞爆
  let mut equals: Vec<(String, String)> = Vec::new();
  if let Some(map) = &spec.equals {
    if map.len() > 4 {
      return Err("等值过滤最多 4 组条件".to_string());
    }
    for (column, value) in map {
      if !table.allows_column(column) {
        return Err(format!("不能按这一列过滤：{column}（{}）", allowed_columns(table)));
      }
      if value.is_empty() || value.chars().count() > 200 {
        return Err(format!("过滤值要么不写、要么 1–200 字（{column}）"));
      }
      equals.push((column.clone(), value.clone()));
    }
  }

  // 时间窗口：三样要么都给、要么都不给；列名同样过白名单
  let range = match (&spec.range_column, spec.range_from_us, spec.range_to_us) {
    (None, None, None) => None,
    (Some(column), Some(from), Some(to)) => {
      if column.is_empty() || column == "none" {
        None
      } else {
        if !table.allows_column(column) {
          return Err(format!("不能按这一列开窗：{column}（{}）", allowed_columns(table)));
        }
        if from >= to {
          return Err("时间窗口的起点必须早于终点".into());
        }
        Some((column.clone(), from, to))
      }
    }
    _ => return Err("时间窗口要么三样都给（列/起点/终点），要么都不给".into()),
  };

  let result = db
    .query_rows(&QuerySpec {
      table,
      columns,
      filter,
      order_by,
      descending: spec.descending,
      limit,
      range,
      equals,
    })
    .map_err(|error| error.to_string())?;

  // rusqlite 的值 → JSON。SQLite 里没有"布尔"，我们约定 0/1 就是布尔（列名 is_* 的都是）。
  let rows: Vec<serde_json::Value> = result
    .rows
    .iter()
    .map(|row| {
      let mut object = serde_json::Map::new();
      for (index, column) in result.columns.iter().enumerate() {
        let value = match row.get(index) {
          Some(rusqlite::types::Value::Null) | None => serde_json::Value::Null,
          Some(rusqlite::types::Value::Integer(number)) => serde_json::json!(number),
          Some(rusqlite::types::Value::Real(number)) => serde_json::json!(number),
          Some(rusqlite::types::Value::Text(text)) => serde_json::json!(text),
          Some(rusqlite::types::Value::Blob(_)) => serde_json::Value::Null,
        };
        object.insert(column.clone(), value);
      }
      serde_json::Value::Object(object)
    })
    .collect();

  Ok(serde_json::json!({ "columns": result.columns, "rows": rows }))
}

/// 把某张表能用的列拼成一句话（放在错误里）。
fn allowed_columns(table: Countable) -> String {
  table
    .spec()
    .columns
    .iter()
    .map(|column| column.name)
    .collect::<Vec<_>>()
    .join(" / ")
}

// ─────────────────────────── M2′ 同步（第 8 步）───────────────────────────

/// M2′：本机的**表结构版本**（迁移账本里最大的版本号）。数据包信封要用它。
#[tauri::command]
fn app_schema_version(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>) -> Result<i64, String> {
  guard(&auth, &token)?;
  db.app_schema_version().map_err(|error| error.to_string())
}

/// M2′：把六张同步表整表取出来给前端打包。
///
/// 返回 `{ tables: { 表名: [ {列名: 值} ] }, appSchemaVersion }`。
/// **信封由 TS 那边拼**（`core/sync/snapshot.ts`）：格式只允许有一个实现。
#[tauri::command]
fn export_tables(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>) -> Result<serde_json::Value, String> {
  guard(&auth, &token)?;
  let dumps = db.export_tables().map_err(|error| error.to_string())?;
  let version = db.app_schema_version().map_err(|error| error.to_string())?;

  let mut tables = serde_json::Map::new();
  for dump in dumps {
    let rows: Vec<serde_json::Value> = dump
      .rows
      .iter()
      .map(|row| {
        let mut object = serde_json::Map::new();
        for (index, column) in dump.columns.iter().enumerate() {
          object.insert(column.clone(), value_to_json(row.get(index)));
        }
        serde_json::Value::Object(object)
      })
      .collect();
    tables.insert(dump.table, serde_json::Value::Array(rows));
  }

  Ok(serde_json::json!({ "appSchemaVersion": version, "tables": tables }))
}

/// rusqlite 的值 → JSON（和 query_rows 里那套一致：SQLite 没有布尔，0/1 由列名约定）。
fn value_to_json(value: Option<&rusqlite::types::Value>) -> serde_json::Value {
  match value {
    Some(rusqlite::types::Value::Null) | None => serde_json::Value::Null,
    Some(rusqlite::types::Value::Integer(number)) => serde_json::json!(number),
    Some(rusqlite::types::Value::Real(number)) => serde_json::json!(number),
    Some(rusqlite::types::Value::Text(text)) => serde_json::json!(text),
    Some(rusqlite::types::Value::Blob(_)) => serde_json::Value::Null,
  }
}

/// JSON（数据包里的行）→ rusqlite 的值。**只接受标量**：数据来自服务器，不可信。
fn json_to_value(value: &serde_json::Value) -> Result<rusqlite::types::Value, String> {
  match value {
    serde_json::Value::Null => Ok(rusqlite::types::Value::Null),
    serde_json::Value::Bool(flag) => Ok(rusqlite::types::Value::Integer(i64::from(*flag))),
    serde_json::Value::Number(number) => {
      if let Some(integer) = number.as_i64() {
        Ok(rusqlite::types::Value::Integer(integer))
      } else if let Some(real) = number.as_f64() {
        Ok(rusqlite::types::Value::Real(real))
      } else {
        Err(format!("数值超出范围：{number}"))
      }
    }
    serde_json::Value::String(text) => Ok(rusqlite::types::Value::Text(text.clone())),
    _ => Err("数据包里出现了对象或数组（只允许标量：字符串/数字/null）".into()),
  }
}

/// 把 `{ 表名: [ {列: 值} ] }` 转成 db 层要的形状（表名/列名的白名单校验在 db 层做）。
fn parse_tables_json(value: &serde_json::Value) -> Result<Vec<TableRows>, String> {
  let object = value
    .as_object()
    .ok_or_else(|| "tables 应该是一个对象（表名 → 行数组）".to_string())?;

  let mut tables: Vec<TableRows> = Vec::with_capacity(object.len());
  for (table, rows) in object {
    let rows = rows
      .as_array()
      .ok_or_else(|| format!("{table} 的内容应当是行数组"))?;
    let mut parsed: Vec<Vec<(String, rusqlite::types::Value)>> = Vec::with_capacity(rows.len());
    for row in rows {
      let row = row
        .as_object()
        .ok_or_else(|| format!("{table} 里有一行不是对象"))?;
      let mut columns: Vec<(String, rusqlite::types::Value)> = Vec::with_capacity(row.len());
      for (column, cell) in row {
        columns.push((column.clone(), json_to_value(cell)?));
      }
      parsed.push(columns);
    }
    tables.push((table.clone(), parsed));
  }
  Ok(tables)
}

/// M2′：用数据包**替换**本地内容（"换一台电脑恢复全部数据"就是走这条）。
///
/// 这是全项目唯一会**物理删除**的地方（恢复的语义就是"我的库应该长成远端那样"）。
/// 表名/列名都要过白名单校验，整个替换在一个事务里。
#[tauri::command]
fn restore_tables(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>, tables: serde_json::Value) -> Result<serde_json::Value, String> {
  guard(&auth, &token)?;
  let parsed = parse_tables_json(&tables)?;
  let counts = db.restore_tables(&parsed).map_err(|error: RestoreError| error.to_string())?;

  let mut object = serde_json::Map::new();
  for (table, count) in counts {
    object.insert(table, serde_json::json!(count));
  }
  Ok(serde_json::Value::Object(object))
}

/// M2′：读本机的同步进度（设备号 / 远端 ETag / 脏标记 / 上次同步时间）。
#[tauri::command]
fn read_sync_state(token: String, auth: State<'_, TokenAuth>, db: State<'_, Db>) -> Result<serde_json::Value, String> {
  guard(&auth, &token)?;
  let state = db.read_sync_state().map_err(|error| error.to_string())?;
  Ok(serde_json::json!({
    "deviceId": state.device_id,
    "remoteEtag": state.remote_etag,
    "remoteVersion": state.remote_version,
    "localVersion": state.local_version,
    "dirty": state.dirty,
    "lastSyncedAtUs": state.last_synced_at_us,
  }))
}

/// M2′：写回同步进度（上传/下载成功后由前端调用）。
#[tauri::command]
fn save_sync_state(token: String, auth: State<'_, TokenAuth>, 
  db: State<'_, Db>,
  device_id: String,
  remote_etag: Option<String>,
  remote_version: i64,
  local_version: i64,
  dirty: bool,
  last_synced_at_us: Option<i64>,
) -> Result<(), String> {
  guard(&auth, &token)?;
  db.save_sync_state(&SyncStateRow {
    device_id,
    remote_etag,
    remote_version,
    local_version,
    dirty,
    last_synced_at_us,
  })
  .map_err(|error| error.to_string())
}

/// M2′：一次 HTTP 请求的结果（前端把它喂给 core 的 S3 客户端）。
#[derive(serde::Serialize)]
struct HttpResponse {
  status: u16,
  /// 头名一律小写（前端按小写取 `etag` / `content-length`）
  headers: std::collections::HashMap<String, String>,
  /// 响应体当成文本。**够用**：我们传/收的都是 JSON 数据包；
  /// 真需要二进制时再引入 base64（那时也说明协议变了）。
  body: String,
}

/// M2′：**在 Rust 里发 HTTP**（前端只给"要发什么"）。
///
/// 为什么不直接在 WebView 里 `fetch`：
///   1. WebView 的 fetch 会撞 **CORS**（Origin 是 `http://localhost:1420` 或 `tauri.localhost`），
///      而 nginx/MinIO 没必要为我们开跨域；
///   2. 走 Rust 之后，**AK/SK 不必交给 WebView**（签名在 TS、密钥读取在 Rust，
///      两者只在"拼一次请求"时碰面——这个取舍记在 §12）。
///
/// 两个刻意的设置：
///   · `pool_max_idle_per_host(0)`：**不留空闲连接**。旧项目实测过——真实 MinIO 在 412 拒绝后
///     连接池里那条连接是坏的，而复用会让**下一个**请求报
///     `Connection closed before full header was received`。同步一天只发几个请求，不复用不亏。
///   · 超时 30 秒 + 不跟随重定向：同步是显式动作，卡住要能失败，不能悄悄转去别处。
#[tauri::command]
async fn sync_http(
  token: String,
  auth: State<'_, TokenAuth>,
  method: String,
  url: String,
  headers: std::collections::HashMap<String, String>,
  body: Option<String>,
) -> Result<HttpResponse, String> {
  guard(&auth, &token)?;
  use tauri_plugin_http::reqwest;

  let parsed = reqwest::Url::parse(&url).map_err(|error| format!("URL 不合法：{error}"))?;
  match parsed.scheme() {
    "http" | "https" => {}
    other => return Err(format!("只允许 http/https（收到 {other}）")),
  }

  let client = reqwest::Client::builder()
    .pool_max_idle_per_host(0)
    .redirect(reqwest::redirect::Policy::none())
    .timeout(std::time::Duration::from_secs(30))
    .build()
    .map_err(|error| format!("建不了 HTTP 客户端：{error}"))?;

  let method = reqwest::Method::from_bytes(method.as_bytes())
    .map_err(|error| format!("不认识的 HTTP 方法：{error}"))?;

  let mut request = client.request(method, parsed);
  for (name, value) in headers {
    request = request.header(name, value);
  }
  if let Some(text) = body {
    request = request.body(text);
  }

  let response = request
    .send()
    .await
    .map_err(|error| format!("请求没发出去：{error}"))?;

  let status = response.status().as_u16();
  let headers = response
    .headers()
    .iter()
    .map(|(name, value)| {
      (
        name.as_str().to_lowercase(),
        value.to_str().unwrap_or_default().to_string(),
      )
    })
    .collect();

  let body = response
    .text()
    .await
    .map_err(|error| format!("读响应体失败：{error}"))?;

  Ok(HttpResponse {
    status,
    headers,
    body,
  })
}

/// M2′：读同步凭据。
///
/// 放在 `<应用数据目录>/sync-credentials.json`（**不在仓库里、也不入库**）。
/// 这是**过渡方案**：规格 §9 把"密钥存 Windows 凭据管理器"排在 M3′，
/// 那时这里换成 DPAPI，前端调用方式不用改。
#[tauri::command]
fn read_sync_credentials(token: String, auth: State<'_, TokenAuth>, app: tauri::AppHandle) -> Result<serde_json::Value, String> {
  guard(&auth, &token)?;
  let path = app
    .path()
    .app_data_dir()
    .map_err(|error| format!("找不到应用数据目录：{error}"))?
    .join("sync-credentials.json");

  if !path.exists() {
    return Err(format!(
      "还没有同步凭据。请把 {{endpoint, bucket, region, accessKeyId, secretAccessKey}} 写进：{}",
      path.display()
    ));
  }

  let text = std::fs::read_to_string(&path).map_err(|error| format!("读不了凭据文件：{error}"))?;
  serde_json::from_str(&text).map_err(|error| format!("凭据文件不是合法 JSON：{error}"))
}

/// M3′：读 AI 提供商的凭据。
///
/// 和同步凭据一样放在 `<应用数据目录>/ai-credentials.json`（**不在仓库里、也不入库**），
/// 形状是 `{ baseURL, model, apiKey }`。这是过渡方案：规格 §6.4 要的是 Windows 凭据管理器，
/// 收尾时换掉它——前端调用方式不用改。
#[tauri::command]
fn read_ai_credentials(token: String, auth: State<'_, TokenAuth>, app: tauri::AppHandle) -> Result<serde_json::Value, String> {
  guard(&auth, &token)?;
  let path = app
    .path()
    .app_data_dir()
    .map_err(|error| format!("找不到应用数据目录：{error}"))?
    .join("ai-credentials.json");

  if !path.exists() {
    return Err(format!(
      "还没有 AI 凭据。请把 {{baseURL, model, apiKey}} 写进：{}",
      path.display()
    ));
  }

  let text = std::fs::read_to_string(&path).map_err(|error| format!("读不了凭据文件：{error}"))?;
  serde_json::from_str(&text).map_err(|error| format!("凭据文件不是合法 JSON：{error}"))
}

/// 读所有设置（主题偏好等）。`setting` 表会跟着同步走。
/// **测试通知通道**（验收用）。
/// **读系统指标**（CPU / 内存 / 网速）：给"自定义状态栏格子"用。
/// **看某个采集来源最近抓到了什么**（采集器界面的"看返回"按钮）。
/// **设置隐藏/显示窗口的全局快捷键**（设置界面用）。
///
/// 顺序很重要：先校验并真正注册成功，再落库 ——
/// 否则用户填了个被占用的组合，库里存着但实际没生效，下次启动才发现。
#[tauri::command]
fn set_toggle_shortcut(
  token: String,
  auth: State<'_, TokenAuth>,
  db: State<'_, Db>,
  spec: String,
) -> Result<(), String> {
  guard(&auth, &token)?;
  apply_shortcut(&spec).or_else(|error| {
    // 开发版（非 Windows）没有热键，这里仍然允许保存，只是不会生效
    #[cfg(not(windows))]
    {
      let _ = error;
      Ok(())
    }
    #[cfg(windows)]
    Err(error)
  })?;
  db
    .write_setting(SHORTCUT_SETTING_KEY, spec.trim())
    .map_err(|error| format!("保存快捷键失败：{error}"))?;
  // setting 表在同步范围内，写完要统一标脏
  touch_sync(&db);
  Ok(())
}

#[tauri::command]
fn collector_preview(
  token: String,
  auth: State<'_, TokenAuth>,
  db: State<'_, Db>,
  source: String,
) -> Result<Vec<CollectorSample>, String> {
  guard(&auth, &token)?;
  let rows = db
    .collector_rows_sample(&source, 3)
    .map_err(|error| format!("读采集样本失败：{error}"))?;
  Ok(
    rows
      .into_iter()
      .map(|(payload, fetched_at_us)| CollectorSample {
        payload_json: payload,
        fetched_at_us,
      })
      .collect(),
  )
}

/// 采集样本（一行 = 外部接口返回的一个对象/数组元素）。
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct CollectorSample {
  payload_json: String,
  fetched_at_us: i64,
}

#[tauri::command]
fn read_system_metrics(
  token: String,
  auth: State<'_, TokenAuth>,
  metrics: State<'_, metrics::MetricsState>,
) -> Result<metrics::SystemMetrics, String> {
  guard(&auth, &token)?;
  Ok(metrics.sample())
}

/// 电源 / 电池 / 网络状态（状态栏「电源 / 电池 / 网络」三格用）。
/// 只读、无副作用；前端按需轮询（30 秒一次足够）。
#[tauri::command]
fn read_power_status(
  token: String,
  auth: State<'_, TokenAuth>,
) -> Result<power::PowerStatus, String> {
  guard(&auth, &token)?;
  Ok(power::read())
}

/// **消息检测探针**（只读，开发期）：把任务栏按钮的名字 / ItemStatus / 进程名列出来。
/// 不做轮询、不做判定——先让人看清"新消息来了到底哪个字段会变"。
#[tauri::command]
fn taskbar_probe(
  token: String,
  auth: State<'_, TokenAuth>,
) -> Result<Vec<taskbar::TaskbarItem>, String> {
  guard(&auth, &token)?;
  taskbar::probe()
}

#[tauri::command]
fn notify_test(
  token: String,
  auth: State<'_, TokenAuth>,
  title: String,
  body: String,
) -> Result<(), String> {
  guard(&auth, &token)?;
  show_toast(&title, &body);
  Ok(())
}

#[tauri::command]
fn read_settings(db: State<'_, Db>, token: String, auth: State<'_, TokenAuth>) -> Result<serde_json::Value, String> {
  guard(&auth, &token)?;
  let rows = db.read_settings().map_err(|error| error.to_string())?;
  let mut map = serde_json::Map::new();
  for (key, value) in rows {
    map.insert(key, serde_json::Value::String(value));
  }
  Ok(serde_json::Value::Object(map))
}

/// 写一条设置（值必须是字符串；复杂结构自己 JSON 化）。
#[tauri::command]
fn write_setting(
  db: State<'_, Db>,
  token: String,
  auth: State<'_, TokenAuth>,
  key: String,
  value: String,
) -> Result<(), String> {
  guard(&auth, &token)?;
  db.write_setting(&key, &value).map_err(|error| error.to_string())?;
  touch_sync(&db);
  Ok(())
}

/// **MCP 模式**（`guibiao.exe --mcp`，规格 §6.3）：不建窗口，只在 stdio 上答 JSON-RPC。
///
/// 数据库路径的取值顺序与正常启动一致，但这里**没有 Tauri 的 app handle**，
/// 所以用 `%APPDATA%` 拼出同样的位置；`GB_DB_PATH` / `--db <路径>` 依然可以覆盖。
///
/// 用**只读连接**打开（`Db::open_read_only`）：这条路上的一切都只能读。
pub fn run_mcp() {
  let path = match std::env::var("GB_DB_PATH") {
    Ok(custom) if !custom.trim().is_empty() => std::path::PathBuf::from(custom.trim()),
    _ => {
      let app_data = std::env::var("APPDATA")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|_| std::path::PathBuf::from("."));
      app_data.join("com.huohandu.guibiao").join("guibiao.sqlite")
    }
  };

  match Db::open_read_only(path.clone()) {
    Ok(db) => mcp::serve(db),
    Err(error) => {
      eprintln!(
        "[guibiao-mcp] 打不开数据库 {}：{error}\n\
         （提示：先用圭表启动一次，或者用 --db / GB_DB_PATH 指定库文件）",
        path.display()
      );
      std::process::exit(1);
    }
  }
}
/// **命令令牌**（D-124 的残余风险硬化，做法见 D-125）。
///
/// 为什么需要它：wry 在 Windows 上**无法**把初始化脚本限制在主框架
/// （它的文档原话："scripts are always added to subframes regardless of the
/// `for_main_frame_only` option"），所以沙箱里仍能看见 `__TAURI_INTERNALS__`。
/// 今天它调不通（CSP 把 IPC 挡死），但"碰巧安全"不能当保证——
/// 于是所有命令都要求一个只有**主页面**拿得到的令牌。
///
/// 令牌怎么发：**每次主框架页面加载完成**时，Rust 换一个新令牌并用
/// `webview.eval` 写进主框架的 `window.__GB_TOKEN__`（`eval` 只作用于主框架）。
/// 这样刷新页面会自动拿到新令牌，而沙箱既不参与换届、也读不到主页面的 window。
pub struct TokenAuth(Mutex<String>);

impl TokenAuth {
  /// 换一个新令牌并返回它（页面加载完成时调用）。
  fn rotate(&self) -> String {
    let token = random_token();
    *self.0.lock().expect("锁被毒化") = token.clone();
    token
  }

  fn new() -> Self {
    Self(Mutex::new(random_token()))
  }
}

/// 256 位密码学随机令牌（64 位小写十六进制）。
///
/// 使用操作系统提供的密码学安全随机数（Windows：`BCryptGenRandom`，Unix：`/dev/urandom`），
/// 替代早先用 `RandomState`（非 CSPRNG 的 SipHash）＋ 时间戳拼出来的弱随机串。
fn random_token() -> String {
  let mut bytes = [0u8; 32];
  fill_os_random(&mut bytes);
  let mut hex = String::with_capacity(bytes.len() * 2);
  for byte in bytes {
    hex.push_str(&format!("{byte:02x}"));
  }
  hex
}

#[cfg(windows)]
fn fill_os_random(buffer: &mut [u8]) {
  use windows::Win32::Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG};
  let status = unsafe { BCryptGenRandom(None, buffer, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
  assert!(
    status.is_ok(),
    "操作系统随机数生成器（BCryptGenRandom）调用失败：{status:?}"
  );
}

#[cfg(not(windows))]
fn fill_os_random(buffer: &mut [u8]) {
  use std::io::Read;
  let mut file = std::fs::File::open("/dev/urandom").expect("打不开 /dev/urandom");
  file.read_exact(buffer).expect("从 /dev/urandom 读随机数失败");
}

/// 判断一个页面 URL 是否属于“我们的应用主页面”，决定是否向其注入会话令牌。
///
/// 关键收紧：`http://localhost:1420`（Vite 开发服务器）**只在 debug 构建里放行**，
/// 打包后的 release 版绝不信任本机 1420 端口，避免其它本机进程冒领令牌。
fn is_trusted_app_url(url: &str, debug: bool) -> bool {
  let prod = url.starts_with("http://tauri.localhost/")
    || url == "http://tauri.localhost"
    || url.starts_with("https://tauri.localhost/")
    || url == "https://tauri.localhost"
    || url.starts_with("tauri://localhost/")
    || url == "tauri://localhost";
  if prod {
    return true;
  }
  debug && (url.starts_with("http://localhost:1420/") || url == "http://localhost:1420")
}

/// 每个命令的第一行：校验令牌。**没有令牌＝不是主页面在调**。
fn guard(auth: &State<'_, TokenAuth>, token: &str) -> Result<(), String> {
  verify_token(auth.inner(), token)
}

/// 纯令牌校验逻辑（拆出来方便 Rust 单测，不用构造 Tauri 的 State 包装）。
fn verify_token(auth: &TokenAuth, token: &str) -> Result<(), String> {
  let expected = auth.0.lock().expect("锁被毒化");
  if !constant_time_eq(&expected, token) {
    return Err("缺少或错误的会话令牌：拒绝执行（这条命令只接受主页面调用）".to_string());
  }
  Ok(())
}

/// 定长比较，避免"逐字节提前返回"泄漏信息（这里其实很难被利用，但便宜且正确）。
fn constant_time_eq(a: &str, b: &str) -> bool {
  let (a, b) = (a.as_bytes(), b.as_bytes());
  if a.len() != b.len() {
    return false;
  }
  let mut diff = 0u8;
  for (x, y) in a.iter().zip(b.iter()) {
    diff |= x ^ y;
  }
  diff == 0
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_http::init())
    // 每次**主框架**页面加载完成就换一次令牌，并写进主框架的 window。
    // ⚠️ wry 会把初始化脚本也注入子框架，所以这里必须自己判断 URL：
    //    只在"我们自己的应用页面"上轮换——沙箱 iframe 的 about:srcdoc 会被跳过，
    //    否则一个卡片加载就能把令牌换掉（应用会崩，虽然不泄漏数据）。
    .on_page_load(|webview, payload| {
      if !matches!(
        payload.event(),
        tauri::webview::PageLoadEvent::Finished
      ) {
        return;
      }
      let url = payload.url().as_str();
      if !is_trusted_app_url(url, cfg!(debug_assertions)) {
        return;
      }
      let Some(state) = webview.try_state::<TokenAuth>() else {
        return;
      };
      let token = state.rotate();
      if let Ok(quoted) = serde_json::to_string(&token) {
        let _ = webview.eval(&format!("window.__GB_TOKEN__ = {quoted};"));
      }
    })
    .manage(TokenAuth::new())
  .manage(metrics::MetricsState::default())
    .setup(|app| {
      // **日志在发布版也要有**。
      //
      // 之前这段被 `if cfg!(debug_assertions)` 包着 —— 于是打包版一行日志都不写，
      // 排查"托盘有没有建/热键有没有注册/采集跑没跑"时完全抓瞎（作者踩到，我也踩到）。
      // 现在：debug 下同时写 stdout（开发时看得见），release 下写文件。
      {
        let mut log_builder = tauri_plugin_log::Builder::default()
          .clear_targets()
          .level(log::LevelFilter::Info)
          .target(tauri_plugin_log::Target::new(
            tauri_plugin_log::TargetKind::LogDir {
              file_name: Some("guibiao".into()),
            },
          ));
        if cfg!(debug_assertions) {
          log_builder = log_builder.target(tauri_plugin_log::Target::new(
            tauri_plugin_log::TargetKind::Stdout,
          ));
        }
        app.handle().plugin(log_builder.build())?;
      }

      // 数据库放"应用数据目录"：Windows 上是 %APPDATA%\<identifier>\
      // 注意 identifier 就在 src-tauri/tauri.conf.json 里，改了它这个目录也会跟着变。
      //
      // `GB_DB_PATH` 是**开发期的口子**：换机恢复验收要一台"空机器"，
      // 用它指到临时目录就等于新电脑（同一份程序 + 空库）——不用第二台机器，也不用改 identifier。
      let dir = app.path().app_data_dir()?;
      let database_path = match std::env::var("GB_DB_PATH") {
        Ok(custom) if !custom.trim().is_empty() => {
          log::info!("用 GB_DB_PATH 指定的数据库：{custom}");
          std::path::PathBuf::from(custom)
        }
        _ => dir.join("guibiao.sqlite"),
      };
      let database = Db::open(database_path)?;
      log::info!("数据库就绪：{}", database.path().display());
      // 存进"应用级储物柜"，命令里用 State<Db> 取回
      // 先把"用户设置的快捷键"读进内存 —— 必须在 `app.manage(database)` **之前**，
      // 因为 manage 会把 database move 走（借用检查会直接拦下来）。
      if let Ok(settings) = database.read_settings() {
        if let Some((_, spec)) = settings.iter().find(|(key, _)| key == SHORTCUT_SETTING_KEY) {
          if let Ok(mut current) = HOTKEY_SPEC.lock() {
            *current = Some(spec.clone());
          }
        }
      }

      app.manage(database);

      // **内核定时**：起一个后台线程看有没有到点的采集计划。
      // 放在 setup 里＝应用一启动就开跑，和界面开着没开没关系。
      spawn_collector_scheduler(app.handle().clone());

      // 全局快捷键：隐藏 / 显示主窗口
      spawn_hotkey_listener(app.handle().clone());

      // **兜底显示**：主窗口在配置里是隐藏的（避免启动时先闪一块系统底色）。
      // 前端画完第一帧会调 `window_ready` 显示；万一前端没起来（Vite 没开、JS 报错），
      // 4 秒后强制显示 —— 否则用户会以为程序没打开。
      {
        let handle = app.handle().clone();
        std::thread::spawn(move || {
          std::thread::sleep(std::time::Duration::from_secs(4));
          if let Some(window) = handle.get_webview_window("main") {
            if !window.is_visible().unwrap_or(false) {
              let _ = window.show();
              let _ = window.unminimize();
              let _ = window.set_focus();
            }
          }
        });
      }

      // **托盘图标**（作者要的"只有托盘那种"隐藏）：右键有菜单，单击图标就回来。
      {
        use tauri::menu::{Menu, MenuItem};
        use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

        let show_item = MenuItem::with_id(app, "show", "显示窗口", true, None::<&str>)?;
        let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
        let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

        let mut builder = TrayIconBuilder::with_id("main")
          .tooltip("圭表")
          .menu(&menu)
          .show_menu_on_left_click(false)
          .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => {
              if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
              }
            }
            "quit" => app.exit(0),
            _ => {}
          })
          .on_tray_icon_event(|tray, event| {
            // 左键单击/双击都当"把我叫回来"
            if let TrayIconEvent::Click { button, button_state, .. } = event {
              if button == MouseButton::Left && button_state == MouseButtonState::Up {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("main") {
                  let _ = window.show();
                  let _ = window.unminimize();
                  let _ = window.set_focus();
                }
              }
            }
          });

        // 用窗口图标当托盘图标（打包后图标在可执行文件里）
        if let Some(icon) = app.default_window_icon() {
          builder = builder.icon(icon.clone());
        }
        builder.build(app)?;
      }

      Ok(())
    })
    // 登记命令名单：**不登记的命令，前端调用会得到 "Command xxx not found"**
    .invoke_handler(tauri::generate_handler![
      app_version,
      window_ready,
      db_path,
      list_tables,
      save_layout,
      load_layout,
      count_rows,
      save_definition,
      load_definitions,
      delete_definition,
      table_schema,
      query_rows,
      create_task,
      set_task_done,
      update_task,
      delete_task,
      app_schema_version,
      export_tables,
      restore_tables,
      read_sync_state,
      save_sync_state,
      sync_http,
      read_sync_credentials,
      read_ai_credentials,
      read_settings,
      write_setting,
      sum_column,
      list_collectors,
      save_collector,
      delete_collector,
      run_collector_now,
      recent_collector_runs,
      list_credential_sites,
      save_credential,
      delete_credential,
      notify_test,
      read_system_metrics,
      read_power_status,
      taskbar_probe,
      collector_preview,
      set_toggle_shortcut
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}

#[cfg(test)]
mod security_tests {
  use super::{
    check_allowed_url, is_trusted_app_url, parse_header_pair, random_token, verify_token,
    TokenAuth, TOAST_PS_SCRIPT,
  };
  use tauri_plugin_http::reqwest::Url;

  #[test]
  fn random_token_is_256bit_hex_and_unique() {
    let a = random_token();
    let b = random_token();
    assert_eq!(a.len(), 64);
    assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
    assert_ne!(a, b);
  }

  #[test]
  fn trusted_app_url_blocks_localhost_in_release_and_allows_in_debug() {
    // release 下绝不向 localhost:1420 注入令牌
    assert!(!is_trusted_app_url("http://localhost:1420/", false));
    assert!(!is_trusted_app_url("http://localhost:1420", false));
    assert!(is_trusted_app_url("http://tauri.localhost/", false));
    assert!(is_trusted_app_url("http://tauri.localhost", false));
    assert!(is_trusted_app_url("tauri://localhost/index.html", false));

    // debug 下放行 Vite 开发服，但仍拒沙箱与外域
    assert!(is_trusted_app_url("http://localhost:1420/", true));
    assert!(!is_trusted_app_url("about:srcdoc", true));
    assert!(!is_trusted_app_url("https://evil.example.com/", true));
    assert!(!is_trusted_app_url("http://localhost:1420.evil.com/", true));
  }

  #[test]
  fn verify_token_accepts_current_and_rejects_wrong_or_rotated() {
    let auth = TokenAuth::new();
    let current = auth.rotate();
    assert!(verify_token(&auth, &current).is_ok());
    assert!(verify_token(&auth, "").is_err());
    assert!(verify_token(&auth, "wrong-token").is_err());

    let next = auth.rotate();
    assert!(verify_token(&auth, &current).is_err());
    assert!(verify_token(&auth, &next).is_ok());
  }

  #[test]
  fn check_allowed_url_blocks_bad_scheme_and_unlisted_redirect_host() {
    let allow = vec!["api.example.com".to_string()];

    let ok = Url::parse("https://API.EXAMPLE.COM/v1/status").unwrap();
    assert!(check_allowed_url(&ok, &allow).is_ok());

    let redirect_localhost = Url::parse("http://127.0.0.1:8080/admin").unwrap();
    assert!(check_allowed_url(&redirect_localhost, &allow).is_err());

    let redirect_other = Url::parse("https://evil.example.net/steal").unwrap();
    assert!(check_allowed_url(&redirect_other, &allow).is_err());

    let file_url = Url::parse("file:///C:/Windows/win.ini").unwrap();
    assert!(check_allowed_url(&file_url, &allow).is_err());
  }

  #[test]
  fn parse_header_pair_rejects_invalid_headers_instead_of_fallback() {
    assert!(parse_header_pair("authorization", "Bearer abc").is_ok());
    assert!(parse_header_pair("bad header name", "secret-token").is_err());
    assert!(parse_header_pair("x-key", "line1\r\nEvil: 1").is_err());
  }

  #[test]
  fn toast_ps_script_uses_env_vars_and_has_no_string_placeholders() {
    assert!(TOAST_PS_SCRIPT.contains("$env:GB_TOAST_TITLE"));
    assert!(TOAST_PS_SCRIPT.contains("$env:GB_TOAST_BODY"));
    assert!(!TOAST_PS_SCRIPT.contains("__TITLE__"));
    assert!(!TOAST_PS_SCRIPT.contains("__BODY__"));
  }
}