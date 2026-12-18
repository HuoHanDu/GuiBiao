//! **消息检测探针**（只读，开发期用）。
//!
//! 目的：不猜，先看清 Windows 任务栏上到底有什么。岛仔的"微信/QQ 未读"是靠**任务栏按钮状态**
//! 判断的（不读聊天正文），但具体哪个字段会随新消息变化，得实测。
//!
//! 所以这里只做一件事：用 **UI Automation** 把任务栏（`Shell_TrayWnd`）的按钮列出来，
//! 返回名称、ItemStatus、控件类型、是否离屏、位置、以及原生窗口句柄和进程名。
//! **不修改任何东西**，也不做轮询——由前端点一下才跑。
//!
//! 安全：只读 UIA 属性；不开任何写操作，不注入目标进程。

use windows::core::BSTR;
use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::System::Com::{
  CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
  COINIT_APARTMENTTHREADED,
};
use windows::Win32::System::Threading::{
  OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Accessibility::{
  CUIAutomation, IUIAutomation, TreeScope_Descendants, UIA_ButtonControlTypeId, UIA_CONTROLTYPE_ID,
};
use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetWindowThreadProcessId};

/// 任务栏上的一个按钮（给前端看的一行）。
#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskbarItem {
  /// 按钮上显示的名字（窗口标题）
  pub name: String,
  /// UIA 的 ItemStatus：任务栏用它表示"需要响应/有未读"这类状态
  pub item_status: String,
  /// UIA 的 HelpText / AutomationId / ClassName：未读信息也可能藏在这几个里
  pub help_text: String,
  pub automation_id: String,
  pub class_name: String,
  /// 控件类型 id（按钮是 50000）
  pub control_type: i32,
  /// 是否离屏（滚出可视区的按钮会是 true）
  pub offscreen: bool,
  /// 屏幕坐标（左、上、宽、高）
  pub left: i32,
  pub top: i32,
  pub width: i32,
  pub height: i32,
  /// 原生窗口句柄（十六进制字符串，方便人看）
  pub hwnd: String,
  /// 进程名（如 WeChat.exe）；取不到就是空
  pub process_name: String,
}

/// 跑一次探针。仅当 `CoInitializeEx` 本次调用成功（`S_OK` / `S_FALSE`）时才配对反初始化，
/// 避免返回 `RPC_E_CHANGED_MODE` 时误减宿主线程的 COM 引用计数。
pub fn probe() -> Result<Vec<TaskbarItem>, String> {
  unsafe {
    let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
    let result = probe_inner();
    if initialized {
      CoUninitialize();
    }
    result
  }
}

fn probe_inner() -> Result<Vec<TaskbarItem>, String> {
  unsafe {
    let automation: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
      .map_err(|error| format!("创建 UI Automation 失败：{error}"))?;

    let taskbar = FindWindowW(windows::core::w!("Shell_TrayWnd"), None).map_err(|error| format!("找任务栏失败：{error}"))?;
    if taskbar.0.is_null() {
      return Err("没找到任务栏窗口（Shell_TrayWnd）。".to_string());
    }

    let root = automation
      .ElementFromHandle(taskbar)
      .map_err(|error| format!("读任务栏元素失败：{error}"))?;
    let condition = automation
      .CreateTrueCondition()
      .map_err(|error| format!("创建条件失败：{error}"))?;
    let elements = root
      .FindAll(TreeScope_Descendants, &condition)
      .map_err(|error| format!("枚举任务栏元素失败：{error}"))?;

    let count = elements.Length().unwrap_or(0);
    let mut items = Vec::new();
    for index in 0..count {
      let Ok(element) = elements.GetElement(index) else {
        continue;
      };
      let control_type = element.CurrentControlType().unwrap_or(UIA_CONTROLTYPE_ID(0)).0 as i32;
      let name = element.CurrentName().unwrap_or_else(|_| BSTR::new()).to_string();
      // 只要按钮，且名字不能为空（空名字的是分隔符/容器）
      if control_type != UIA_ButtonControlTypeId.0 as i32 || name.is_empty() {
        continue;
      }
      let item_status = element
        .CurrentItemStatus()
        .unwrap_or_else(|_| BSTR::new())
        .to_string();
      let help_text = element.CurrentHelpText().unwrap_or_else(|_| BSTR::new()).to_string();
      let automation_id = element.CurrentAutomationId().unwrap_or_else(|_| BSTR::new()).to_string();
      let class_name = element.CurrentClassName().unwrap_or_else(|_| BSTR::new()).to_string();
      let offscreen = element.CurrentIsOffscreen().map(|value| value.as_bool()).unwrap_or(false);
      let rect = element.CurrentBoundingRectangle().unwrap_or_default();
      let native = element.CurrentNativeWindowHandle().unwrap_or_default();
      let hwnd = native;
      items.push(TaskbarItem {
        name,
        item_status,
        help_text,
        automation_id,
        class_name,
        control_type,
        offscreen,
        left: rect.left,
        top: rect.top,
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
        hwnd: format!("0x{:X}", native.0 as usize),
        process_name: process_name_of(hwnd).unwrap_or_default(),
      });
    }

    Ok(items)
  }
}

/// 从窗口句柄反查进程可执行文件名（只读）。
fn process_name_of(hwnd: HWND) -> Option<String> {
  if hwnd.0.is_null() {
    return None;
  }
  unsafe {
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == 0 {
      return None;
    }
    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
    let mut buffer = [0u16; 512];
    let mut size = buffer.len() as u32;
    let ok = QueryFullProcessImageNameW(
      handle,
      Default::default(),
      windows::core::PWSTR(buffer.as_mut_ptr()),
      &mut size,
    );
    let _ = CloseHandle(handle);
    if ok.is_err() {
      return None;
    }
    let path = String::from_utf16_lossy(&buffer[..size as usize]);
    path.rsplit('\\').next().map(str::to_string)
  }
}
