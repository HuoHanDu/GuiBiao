#include "flutter_window.h"

#include <dwmapi.h>
#include <flutter/encodable_value.h>
#include <flutter/method_result_functions.h>

#include <optional>
#include <string>

#include "flutter/generated_plugin_registrant.h"

namespace {

// Must match the channel name used by lib/platform/window_control.dart.
constexpr char kWindowChannelName[] = "guibiao/window";

}  // namespace

FlutterWindow::FlutterWindow(const flutter::DartProject& project)
    : project_(project) {}

FlutterWindow::~FlutterWindow() {}

bool FlutterWindow::OnCreate() {
  if (!Win32Window::OnCreate()) {
    return false;
  }

  RECT frame = GetClientArea();

  // The size here must match the window dimensions to avoid unnecessary surface
  // creation / destruction in the startup path.
  flutter_controller_ = std::make_unique<flutter::FlutterViewController>(
      frame.right - frame.left, frame.bottom - frame.top, project_);
  // Ensure that basic setup of the controller was successful.
  if (!flutter_controller_->engine() || !flutter_controller_->view()) {
    return false;
  }
  RegisterPlugins(flutter_controller_->engine());
  SetChildContent(flutter_controller_->view()->GetNativeWindow());

  flutter_controller_->engine()->SetNextFrameCallback([&]() {
    this->Show();
  });

  // Flutter can complete the first frame before the "show window" callback is
  // registered. The following call ensures a frame is pending to ensure the
  // window is shown. It is a no-op if the first frame hasn't completed yet.
  flutter_controller_->ForceRedraw();

  RegisterWindowChannel();

  return true;
}

// Window-control channel. The Dart side (tray) uses it to toggle
// "close means hide", to bring the window back, and to really quit.
//
// Why this exists instead of relying on didRequestAppExit: see ADR-0005 --
// measured on Windows, the engine never asks Dart about WM_CLOSE.
void FlutterWindow::RegisterWindowChannel() {
  window_channel_ =
      std::make_unique<flutter::MethodChannel<flutter::EncodableValue>>(
          flutter_controller_->engine()->messenger(), kWindowChannelName,
          &flutter::StandardMethodCodec::GetInstance());

  window_channel_->SetMethodCallHandler(
      [this](const flutter::MethodCall<flutter::EncodableValue>& call,
             std::unique_ptr<flutter::MethodResult<flutter::EncodableValue>>
                 result) {
        const std::string& method = call.method_name();
        if (method == "setCloseToTray") {
          const bool* enabled = std::get_if<bool>(call.arguments());
          if (enabled == nullptr) {
            result->Error("bad_arguments", "setCloseToTray expects a bool");
            return;
          }
          close_to_tray_ = *enabled;
          result->Success(flutter::EncodableValue(close_to_tray_));
          return;
        }
        if (method == "hide") {
          HWND handle = GetHandle();
          if (handle != nullptr) {
            ShowWindow(handle, SW_HIDE);
          }
          result->Success();
          return;
        }
        if (method == "show") {
          HWND handle = GetHandle();
          if (handle != nullptr) {
            ShowWindow(handle, SW_SHOW);
            SetForegroundWindow(handle);
          }
          result->Success();
          return;
        }
        if (method == "setDarkTitleBar") {
          // Keep the OS title bar in sync with the app theme. Without this the
          // title bar follows the *system* preference (see Win32Window::
          // UpdateTheme) while the app itself may be switched manually, so a
          // light app ends up with a dark title bar.
          const bool* dark = std::get_if<bool>(call.arguments());
          if (dark == nullptr) {
            result->Error("bad_arguments", "setDarkTitleBar expects a bool");
            return;
          }
          HWND handle = GetHandle();
          if (handle != nullptr) {
            BOOL enable = *dark ? TRUE : FALSE;
            DwmSetWindowAttribute(handle, DWMWA_USE_IMMERSIVE_DARK_MODE,
                                  &enable, sizeof(enable));
            // The title bar does not repaint on its own after this change.
            SetWindowPos(handle, nullptr, 0, 0, 0, 0,
                         SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER |
                             SWP_FRAMECHANGED);
          }
          result->Success();
          return;
        }
        if (method == "quit") {
          // Quit gracefully instead of calling PostQuitMessage from inside a
          // platform-channel callback: that kills the process while the engine
          // is still mid-callback and exits with 0xC000041D
          // (STATUS_FATAL_USER_CALLBACK_EXCEPTION) -- measured 2026-10-13.
          //
          // Disable the close-to-tray interception first (otherwise this
          // WM_CLOSE would be swallowed and turned into another hide), then let
          // the window close normally: WM_CLOSE -> DestroyWindow -> WM_DESTROY
          // -> PostQuitMessage(0) (see win32_window.cpp; main.cpp sets
          // SetQuitOnClose(true)).
          close_to_tray_ = false;
          HWND handle = GetHandle();
          if (handle != nullptr) {
            PostMessage(handle, WM_CLOSE, 0, 0);
          }
          result->Success();
          return;
        }
        result->NotImplemented();
      });
}

void FlutterWindow::OnDestroy() {
  window_channel_.reset();
  if (flutter_controller_) {
    flutter_controller_ = nullptr;
  }

  Win32Window::OnDestroy();
}

LRESULT
FlutterWindow::MessageHandler(HWND hwnd, UINT const message,
                              WPARAM const wparam,
                              LPARAM const lparam) noexcept {
  // GuiBiao "close to tray": intercept WM_CLOSE before the engine and before
  // DefWindowProc, otherwise the window gets destroyed first.
  if (message == WM_CLOSE && close_to_tray_) {
    ShowWindow(hwnd, SW_HIDE);
    return 0;  // handled: keep DefWindowProc from calling DestroyWindow
  }

  // Give Flutter, including plugins, an opportunity to handle window messages.
  if (flutter_controller_) {
    std::optional<LRESULT> result =
        flutter_controller_->HandleTopLevelWindowProc(hwnd, message, wparam,
                                                      lparam);
    if (result) {
      return *result;
    }
  }

  switch (message) {
    case WM_FONTCHANGE:
      flutter_controller_->engine()->ReloadSystemFonts();
      break;
  }

  return Win32Window::MessageHandler(hwnd, message, wparam, lparam);
}
