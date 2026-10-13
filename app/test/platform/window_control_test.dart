/// 窗口控制通道的回归测试。
///
/// 背景（2026-10-13 实测踩到两次）：
/// 1. **右键托盘没菜单**：插件的 Windows 侧在 `WM_RBUTTONUP` 只回调 Dart，
///    不主动弹菜单——必须由 Dart 调 `popUpContextMenu()`。
/// 2. **点了退出没反应**：原生侧的 `guibiao/window` 处理器在
///    `FlutterWindow::OnCreate` 里注册，而 Dart 的 `main()` 可能已经开始跑，
///    调用撞上 `MissingPluginException` 后被静默吞掉。
///
/// 这条测试锁住第 2 条的修法：**遇到 MissingPluginException 要退避重试**。
library;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/platform/window_control.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('guibiao/window-test');
  final control = MethodChannelWindowControl(channel: channel);

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  test('原生侧还没注册好时（MissingPluginException）会自动重试并最终成功', () async {
    var attempts = 0;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      attempts++;
      // 前两次模拟"引擎刚起来、处理器还没注册"的竞态，之后正常返回
      if (attempts <= 2) {
        throw MissingPluginException('还没有处理器: ${call.method}');
      }
      return null;
    });

    await control.quit();

    expect(attempts, 3, reason: '应当重试到成功为止');
  });

  test('一直不可用时会抛出可诊断的错误（而不是静默失败）', () async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      throw MissingPluginException('永远没有处理器');
    });

    await expectLater(
      control.hide(),
      throwsA(isA<StateError>().having(
        (e) => e.message,
        'message',
        contains('guibiao/window 通道不可用'),
      )),
    );
  });

  test('参数正确传下去（setCloseToTray 带 bool）', () async {
    Object? received;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      received = call.arguments;
      return null;
    });

    await control.setCloseToTray(true);

    expect(received, isTrue);
  });
}
