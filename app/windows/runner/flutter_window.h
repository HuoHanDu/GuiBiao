#ifndef RUNNER_FLUTTER_WINDOW_H_
#define RUNNER_FLUTTER_WINDOW_H_

#include <flutter/dart_project.h>
#include <flutter/flutter_view_controller.h>
#include <flutter/method_channel.h>
#include <flutter/standard_method_codec.h>

#include <memory>

#include "win32_window.h"

// A window that does nothing but host a Flutter view.
//
// GuiBiao addition (see docs/adr/0005): on Windows the engine does NOT ask Dart
// about WM_CLOSE (measured: a didRequestAppExit handler is never called), so
// "closing the window must not quit the app" has to be intercepted here.
// When close_to_tray_ is true, WM_CLOSE hides the window instead of destroying it.
//
// The switch is turned on by Dart over the `guibiao/window` channel, and only
// after the tray icon was created successfully -- otherwise a failed tray init
// would leave the user with a window that cannot be closed nor restored.
//
// NOTE for windows/: keep these sources pure ASCII. The template does not build
// with /utf-8, so non-ASCII bytes trigger warning C4819 which /WX turns into an
// error (see docs/adr/0004).
class FlutterWindow : public Win32Window {
 public:
  // Creates a new FlutterWindow hosting a Flutter view running |project|.
  explicit FlutterWindow(const flutter::DartProject& project);
  virtual ~FlutterWindow();

 protected:
  // Win32Window:
  bool OnCreate() override;
  void OnDestroy() override;
  LRESULT MessageHandler(HWND window, UINT const message, WPARAM const wparam,
                         LPARAM const lparam) noexcept override;

 private:
  // Registers the `guibiao/window` channel (setCloseToTray / hide / show / quit).
  void RegisterWindowChannel();

  // The project to run.
  flutter::DartProject project_;

  // The Flutter instance hosted by this window.
  std::unique_ptr<flutter::FlutterViewController> flutter_controller_;

  // Method channel used by the tray / window-control code in Dart.
  std::unique_ptr<flutter::MethodChannel<flutter::EncodableValue>>
      window_channel_;

  // When true, clicking the window close button hides the window instead of
  // quitting the process (the app stays resident in the tray).
  bool close_to_tray_ = false;
};

#endif  // RUNNER_FLUTTER_WINDOW_H_
