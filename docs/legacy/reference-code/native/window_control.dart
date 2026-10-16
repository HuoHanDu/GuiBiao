/// 窗口控制抽象（**把"隐藏/召回/退出"与具体实现隔开**）。
///
/// 为什么要有这层：M0-6 的"关窗不退出"必须在原生层拦 `WM_CLOSE`
/// （ADR-0005 实测：Windows 引擎不会为 WM_CLOSE 询问 Dart）。
/// 拦法有两种，取舍还没定：
///   - **A**：引 `window_manager`（社区事实标准，多一个依赖）；
///   - **B**：自己改 `windows/runner`（零依赖，原生代码由我维护）。
/// 现在实现的是 B（[MethodChannelWindowControl] 走 `guibiao/window` 通道）。
/// 将来若改用 A，只需让 `window_manager` 实现同一个接口，其余代码一行不动。
library;

import 'package:flutter/services.dart';

abstract class WindowControl {
  /// 打开/关闭"点 X 只隐藏窗口"的行为。
  /// 只有托盘真正建好之后才该打开——否则会出现"没窗口也没托盘"的死角。
  Future<void> setCloseToTray(bool enabled);

  Future<void> hide();

  /// 从托盘召回窗口（显示并置前）。
  Future<void> show();

  /// 真的退出进程。
  Future<void> quit();

  /// 让操作系统的标题栏跟随应用主题。
  ///
  /// 不调它的话，标题栏只跟**系统**偏好走（Flutter 模板的 `UpdateTheme` 读注册表），
  /// 于是"应用切到亮色、标题栏还是黑的"——看着像坏了。
  Future<void> setDarkTitleBar(bool dark);
}

/// 实现 B：走 runner 里的 `guibiao/window` 方法通道。
class MethodChannelWindowControl implements WindowControl {
  MethodChannelWindowControl({MethodChannel? channel})
      : _channel = channel ?? const MethodChannel('guibiao/window');

  final MethodChannel _channel;

  /// 带退避重试的调用。
  ///
  /// ⚠️ 为什么需要重试（2026-10-13 实测踩到）：原生侧的 `guibiao/window` 处理器是在
  /// `FlutterWindow::OnCreate` 里注册的，而 Dart 的 `main()` 可能**已经开始执行**——
  /// 此时调用会抛 `MissingPluginException`，而异常被忽略的话，"退出"就静默失效了
  /// （症状：点了退出没反应，只能任务管理器杀进程）。
  Future<void> _invoke(String method, [Object? arguments]) async {
    Object? lastError;
    for (var attempt = 0; attempt < 6; attempt++) {
      try {
        await _channel.invokeMethod<void>(method, arguments);
        return;
      } on MissingPluginException catch (e) {
        lastError = e;
        await Future<void>.delayed(Duration(milliseconds: 120 * (attempt + 1)));
      }
    }
    throw StateError('guibiao/window 通道不可用（$method）：$lastError');
  }

  @override
  Future<void> setCloseToTray(bool enabled) =>
      _invoke('setCloseToTray', enabled);

  @override
  Future<void> hide() => _invoke('hide');

  @override
  Future<void> show() => _invoke('show');

  @override
  Future<void> quit() => _invoke('quit');

  @override
  Future<void> setDarkTitleBar(bool dark) => _invoke('setDarkTitleBar', dark);
}

/// 不做任何事（非 Windows 平台、或单元测试里用）。
class NoopWindowControl implements WindowControl {
  const NoopWindowControl();

  @override
  Future<void> setCloseToTray(bool enabled) async {}

  @override
  Future<void> hide() async {}

  @override
  Future<void> show() async {}

  @override
  Future<void> quit() async {}

  @override
  Future<void> setDarkTitleBar(bool dark) async {}
}
