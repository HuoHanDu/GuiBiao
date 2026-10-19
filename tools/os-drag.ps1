# tools/os-drag.ps1 —— 用 **Win32 真实鼠标事件** 拖一次（验证"真鼠标能不能拖标签"）
#
# 为什么需要它：CDP 的 Input.dispatchMouseEvent 走的是 Chromium 内部路径，
# 而**真鼠标**在 Windows 上会经过 WebView2/外层的 OLE 拖放处理器——
# 那条路才是用户实际走的路。所以"合成能拖、鼠标不能拖"的时候，
# 只有这里能复现/验证（`dragDropEnabled: false` 就是为这条路准备的开关）。
#
# 用法（CSS 坐标由 tools/probes/dnd-points.js 给）：
#   pwsh -File tools/os-drag.ps1 -ProcessId 1234 -FromX 800 -FromY 63 -ToX 1400 -ToY 500 -CssWidth 1200
#
# 它会：把窗口拿到前台 → 算缩放（窗口物理宽 / CSS 宽）→ 移过去按下 → 分步移动 → 松开。
# 注意：这会**真的移动你的鼠标**（大约一两秒）。

param(
  [int]$ProcessId = 0,
  [double]$FromX = 0,
  [double]$FromY = 0,
  [double]$ToX = 0,
  [double]$ToY = 0,
  [double]$CssWidth = 1200,
  [int]$Steps = 30,
  [int]$StepDelayMs = 20
)

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class GbMouse {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT point);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int x, int y, int cx, int cy, uint flags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  public const uint LEFTDOWN = 0x0002;
  public const uint LEFTUP = 0x0004;
  public const uint GA_ROOT = 2;
  public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
  public static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
  public const uint SWP_NOMOVE = 0x0002;
  public const uint SWP_NOSIZE = 0x0001;
  public const uint SWP_NOACTIVATE = 0x0010;
}
'@

[GbMouse]::SetProcessDPIAware() | Out-Null

$proc = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
if (-not $proc -or $proc.MainWindowHandle -eq 0) { throw "找不到进程 $ProcessId 的窗口" }
$handle = $proc.MainWindowHandle

# 把窗口拿到前台：Windows **不允许**后台进程随便抢焦点，
# 所以先 SW_RESTORE，再用 WScript.Shell 的 AppActivate（它走的是另一条路，通常能成），
# 最后**校验** GetForegroundWindow 是不是它——不校验的话，鼠标事件会落到别的窗口上，
# 而现象是"页面一个事件都没收到"（我第一版就栽在这，白验了一次）。
[GbMouse]::ShowWindow($handle, 9) | Out-Null
[GbMouse]::SetForegroundWindow($handle) | Out-Null
try {
  $shell = New-Object -ComObject WScript.Shell
  $shell.AppActivate($proc.Id) | Out-Null
} catch { }
Start-Sleep -Milliseconds 300

# 前台抢不到是常态（Windows 不给后台进程焦点）。真正的目的只是"鼠标落到这个窗口上"——
# 所以改成**临时置顶**（topmost 不改焦点，也不需要前台权限），用完再取消。
[GbMouse]::SetWindowPos(
  $handle,
  [GbMouse]::HWND_TOPMOST,
  0, 0, 0, 0,
  ([GbMouse]::SWP_NOMOVE -bor [GbMouse]::SWP_NOSIZE -bor [GbMouse]::SWP_NOACTIVATE)
) | Out-Null
Start-Sleep -Milliseconds 400

$foreground = [GbMouse]::GetForegroundWindow()
if ($foreground -ne $handle) {
  "（提示）窗口不在前台（前台句柄 $foreground ≠ 窗口 $handle）——已临时置顶，鼠标事件仍会落到它上面"
}

$rect = New-Object 'GbMouse+RECT'
[GbMouse]::GetWindowRect($handle, [ref]$rect) | Out-Null
$physicalWidth = $rect.Right - $rect.Left
$scale = $physicalWidth / $CssWidth

$startX = [int]($rect.Left + $FromX * $scale)
$startY = [int]($rect.Top + $FromY * $scale)
$endX = [int]($rect.Left + $ToX * $scale)
$endY = [int]($rect.Top + $ToY * $scale)

"窗口 : ${physicalWidth}x$($rect.Bottom - $rect.Top) 物理 / $CssWidth CSS  → 缩放 $([Math]::Round($scale, 4))"
"起点 : 屏幕 ($startX,$startY)   终点 : 屏幕 ($endX,$endY)"

# 校验：起点下面那个窗口（往上找顶层）真的是我们的窗口吗？不是就别拖了，
# 否则只会得到"页面一个事件都没收到"这种误导性结果。
$point = New-Object 'GbMouse+POINT'
$point.X = $startX
$point.Y = $startY
$under = [GbMouse]::WindowFromPoint($point)
$underRoot = [GbMouse]::GetAncestor($under, [GbMouse]::GA_ROOT)
if ($underRoot -ne $handle) {
  [GbMouse]::SetWindowPos(
    $handle, [GbMouse]::HWND_NOTOPMOST, 0, 0, 0, 0,
    ([GbMouse]::SWP_NOMOVE -bor [GbMouse]::SWP_NOSIZE -bor [GbMouse]::SWP_NOACTIVATE)
  ) | Out-Null
  throw "起点 ($startX,$startY) 下面的窗口不是应用窗口（$underRoot ≠ $handle）——没拖，避免误判"
}
"起点校验：落在应用窗口上 ✓"

[GbMouse]::SetCursorPos($startX, $startY) | Out-Null
Start-Sleep -Milliseconds 150
[GbMouse]::mouse_event([GbMouse]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 120

for ($i = 1; $i -le $Steps; $i++) {
  $x = [int]($startX + (($endX - $startX) * $i / $Steps))
  $y = [int]($startY + (($endY - $startY) * $i / $Steps))
  [GbMouse]::SetCursorPos($x, $y) | Out-Null
  Start-Sleep -Milliseconds $StepDelayMs
}

Start-Sleep -Milliseconds 250
[GbMouse]::mouse_event([GbMouse]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 400

# 取消临时置顶，别把窗口永久钉在最上面
[GbMouse]::SetWindowPos(
  $handle, [GbMouse]::HWND_NOTOPMOST, 0, 0, 0, 0,
  ([GbMouse]::SWP_NOMOVE -bor [GbMouse]::SWP_NOSIZE -bor [GbMouse]::SWP_NOACTIVATE)
) | Out-Null

"真鼠标拖拽完成（如果页面收到了 dragstart，window.__gbDnd 会记下来）"
