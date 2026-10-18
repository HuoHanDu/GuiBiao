# tools/capture-window.ps1 —— 给原生窗口截图，用于留验收证据
#
# 用法（在仓库根目录）：
#   pwsh -File tools/capture-window.ps1 -Out docs/evidence/m0/window.png
#
# 两种取图方式：
#   -Method print  （默认）PrintWindow + PW_RENDERFULLCONTENT：让窗口"自己重绘一遍"，
#                  **被别的窗口挡住也能截到**，WebView2 需要这个 flag 才不是黑图。
#   -Method screen 直接从屏幕坐标抓：快，但窗口被挡住 / 不在前台时会抓到别人的画面。
#
# 为什么要在脚本里显式声明 DPI 感知：
#   不声明时，进程被系统当成 DPI 不感知，`GetWindowRect` 返回的是"虚拟化"过的尺寸
#   （125% / 150% 缩放下会小于真实像素），截出来的图看起来像"界面缺了一块"。
#   —— 这是旧 Flutter 项目踩过的坑，见 AGENTS.md §8。

param(
  [string]$Out = 'docs\evidence\m0\window.png',
  [string]$ProcessName = 'guibiao',
  # 同名的多个实例（换机恢复验收会开两个）要靠 PID 指定，否则抓到哪一个是随机的
  [int]$ProcessId = 0,
  [ValidateSet('print', 'screen')]
  [string]$Method = 'print'
)

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class GbWin32 {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
'@
Add-Type -AssemblyName System.Drawing

[GbWin32]::SetProcessDPIAware() | Out-Null

$proc = if ($ProcessId -ne 0) {
  Get-Process -Id $ProcessId -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 }
} else {
  Get-Process -Name $ProcessName -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 } |
    Select-Object -First 1
}
if (-not $proc) { throw "找不到可见窗口（PID=$ProcessId / 进程名=$ProcessName；应用没在跑？）" }

$handle = $proc.MainWindowHandle
[GbWin32]::ShowWindow($handle, 9) | Out-Null   # SW_RESTORE：从最小化恢复
[GbWin32]::SetForegroundWindow($handle) | Out-Null
Start-Sleep -Milliseconds 500

$rect = New-Object 'GbWin32+RECT'
[GbWin32]::GetWindowRect($handle, [ref]$rect) | Out-Null
$width = $rect.Right - $rect.Left
$height = $rect.Bottom - $rect.Top

$bitmap = New-Object System.Drawing.Bitmap $width, $height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)

if ($Method -eq 'print') {
  $hdc = $graphics.GetHdc()
  $ok = [GbWin32]::PrintWindow($handle, $hdc, 2)   # 2 = PW_RENDERFULLCONTENT
  $graphics.ReleaseHdc($hdc)
  if (-not $ok) { throw "PrintWindow 失败（返回 false）" }
} else {
  $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size)
}

$dir = Split-Path -Parent $Out
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
$target = if ([System.IO.Path]::IsPathRooted($Out)) { $Out } else { Join-Path (Get-Location).Path $Out }
$bitmap.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bitmap.Dispose()

"window title = {0}" -f $proc.MainWindowTitle
"window rect  = {0},{1} {2}x{3} (px, DPI 感知)" -f $rect.Left, $rect.Top, $width, $height
"method       = {0}" -f $Method
"saved        = {0}" -f $target
