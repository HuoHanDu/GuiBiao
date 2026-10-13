/// 亮/暗主题模式控制器（**可手动切换并记住**）。
///
/// 为什么单独一个类：主题模式属于"用户偏好"，要落到本地库（`settings` 表），
/// 而且要在应用启动时读回来。UI 只拿一个 [ValueNotifier] 就够，不必自己管持久化。
library;

import 'package:flutter/material.dart';

import '../data/sync/settings_store.dart';

/// 设置键：`ui.themeMode`，取值 `system` / `light` / `dark`。
const String kThemeModeSettingKey = 'ui.themeMode';

class ThemeModeController extends ValueNotifier<ThemeMode> {
  ThemeModeController(this._store, {ThemeMode initial = ThemeMode.system})
      : super(initial);

  final SettingsStore? _store;

  /// 启动时读回上次的选择；读不到就跟随系统。
  Future<void> load() async {
    final raw = await _store?.get(kThemeModeSettingKey);
    value = _fromName(raw);
  }

  /// 设置并持久化。
  Future<void> setMode(ThemeMode mode) async {
    value = mode;
    await _store?.set(kThemeModeSettingKey, mode.name);
  }

  /// 循环：跟随系统 → 亮 → 暗 → 跟随系统。
  /// 顺序这样定是因为"跟随系统"是默认态，从它出发最容易回到它。
  Future<void> cycle() => setMode(switch (value) {
        ThemeMode.system => ThemeMode.light,
        ThemeMode.light => ThemeMode.dark,
        ThemeMode.dark => ThemeMode.system,
      });

  static ThemeMode _fromName(String? name) => switch (name) {
        'light' => ThemeMode.light,
        'dark' => ThemeMode.dark,
        _ => ThemeMode.system,
      };

  /// 当前模式的短标签（按钮 tooltip 用，中文）。
  String get label => switch (value) {
        ThemeMode.system => '主题：跟随系统',
        ThemeMode.light => '主题：亮色',
        ThemeMode.dark => '主题：暗色',
      };

  /// 当前模式对应的图标：显示的是"点了会变成什么"还是"现在是什么"？
  /// 这里选**显示当前状态**（与系统设置的惯例一致）。
  IconData get icon => switch (value) {
        ThemeMode.system => Icons.brightness_auto_outlined,
        ThemeMode.light => Icons.light_mode_outlined,
        ThemeMode.dark => Icons.dark_mode_outlined,
      };
}
