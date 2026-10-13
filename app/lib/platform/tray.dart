/// 系统托盘常驻（M0-6；规格 §2 选型、§5.4 的代价说明）。
///
/// 行为约定：
/// - 托盘菜单只有两项：**打开圭表** 与 **退出**；
/// - 点 X → 隐藏到托盘（进程不退）；托盘"退出" → 真的退出；
/// - **只有托盘建好之后才打开"关窗即隐藏"**：否则托盘插件初始化失败时，
///   用户会面对一个关不掉又找不回来的进程。
library;

import 'package:desktop_tray/desktop_tray.dart';
import 'package:flutter/foundation.dart';

import 'window_control.dart';

/// 托盘菜单项的 key（与界面文案分离，改文案不会改行为）。
abstract final class TrayMenuKeys {
  static const String show = 'show';
  static const String quit = 'quit';
}

class TrayPresence with DesktopTrayListener {
  TrayPresence(
    this._windowControl, {
    this.iconAssetPath = 'assets/icon/app_icon.png',
    this.tooltip = '圭表',
  });

  final WindowControl _windowControl;

  /// Flutter 资源路径；`desktop_tray` 会去 `data/flutter_assets/<path>` 取。
  final String iconAssetPath;
  final String tooltip;

  bool _started = false;

  bool get isStarted => _started;

  /// 建托盘。成功返回 true（此时才允许"关窗即隐藏"）。
  Future<bool> start() async {
    try {
      if (!await desktopTray.checkAvailable()) {
        debugPrint('托盘不可用：checkAvailable 返回 false（Linux 需要 appindicator）');
        return false;
      }
      await desktopTray.setIcon(iconAssetPath);
      await desktopTray.setToolTip(tooltip);
      await desktopTray.setContextMenu(
        TrayMenu(items: [
          TrayMenuItem(key: TrayMenuKeys.show, label: '打开圭表'),
          TrayMenuItem.separator(),
          TrayMenuItem(key: TrayMenuKeys.quit, label: '退出'),
        ]),
      );
      desktopTray.addListener(this);
      _started = true;

      // 关键顺序：托盘就绪后才接管关窗行为。
      await _windowControl.setCloseToTray(true);
      debugPrint('托盘已就绪：关窗即隐藏到托盘，托盘菜单里可退出。');
      return true;
    } catch (e, st) {
      debugPrint('托盘初始化失败：$e\n$st');
      _started = false;
      return false;
    }
  }

  Future<void> dispose() async {
    if (!_started) {
      return;
    }
    try {
      desktopTray.removeListener(this);
      await desktopTray.destroy();
    } catch (e) {
      debugPrint('托盘清理失败：$e');
    }
    _started = false;
  }

  // ── DesktopTrayListener ────────────────────────────────────────────────

  @override
  void onTrayIconMouseDown() {
    // 左键点托盘图标 = 召回窗口（最小意外：与大多数桌面应用一致）
    _windowControl.show();
  }

  @override
  void onTrayIconRightMouseUp() {
    // ⚠️ 必须显式弹菜单。实测（读包源码 windows/desktop_tray_plugin.cpp:322）：
    // 插件在 WM_RBUTTONUP 时**只回调 Dart，不会自己弹菜单**；
    // 不在这里调 popUpContextMenu()，右键就毫无反应——用户只能去任务管理器杀进程。
    // （2026-10-13 用户实测反馈后的修复。）
    desktopTray.popUpContextMenu();
  }

  @override
  void onTrayMenuItemClick(TrayMenuItem item) {
    switch (item.key) {
      case TrayMenuKeys.show:
        _windowControl.show();
      case TrayMenuKeys.quit:
        _windowControl.quit();
    }
  }
}
