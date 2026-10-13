/// 主题模式控制器的测试：切换顺序、持久化、读回。
library;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/sync/settings_store.dart';
import 'package:guibiao/ui/theme_mode_controller.dart';

import '../support/test_env.dart';

void main() {
  late GuiBiaoDatabase db;
  late SettingsStore settings;

  setUp(() {
    db = newTestDb();
    settings = SettingsStore(db, newTestWriteClock());
  });

  tearDown(() async => db.close());

  test('没有存过时跟随系统', () async {
    final controller = ThemeModeController(settings);
    await controller.load();
    expect(controller.value, ThemeMode.system);
  });

  test('切换后写进本地库，新实例能读回来', () async {
    final first = ThemeModeController(settings);
    await first.setMode(ThemeMode.dark);

    // 模拟"重启应用"：新实例 + load
    final second = ThemeModeController(settings);
    await second.load();
    expect(second.value, ThemeMode.dark);

    final raw = await settings.get(kThemeModeSettingKey);
    expect(raw, 'dark', reason: '存的是 ThemeMode.name，便于人肉查看');
  });

  test('循环顺序：跟随系统 → 亮 → 暗 → 跟随系统', () async {
    final controller = ThemeModeController(settings);
    expect(controller.value, ThemeMode.system);

    await controller.cycle();
    expect(controller.value, ThemeMode.light);
    await controller.cycle();
    expect(controller.value, ThemeMode.dark);
    await controller.cycle();
    expect(controller.value, ThemeMode.system);
  });

  test('三个模式都有中文标签与图标（按钮不会出现空白）', () async {
    final controller = ThemeModeController(settings);
    for (final mode in ThemeMode.values) {
      controller.value = mode;
      expect(controller.label, contains('主题'));
      expect(controller.icon, isA<IconData>());
    }
  });
}
