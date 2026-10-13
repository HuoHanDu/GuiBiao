/// 圭表 GuiBiao —— 组装入口（composition root）。
///
/// 只有这里把"具体实现"接起来：数据库 → 仓储 → 领域数据流 → 界面。
/// 其他文件都只依赖接口，所以领域与界面都能在测试里用假实现驱动。
library;

import 'dart:io';

import 'package:flutter/material.dart';

import 'data/db/database.dart';
import 'data/db/database_open.dart';
import 'data/db/startup.dart';
import 'data/db/write_clock.dart';
import 'data/repository/drift_area_repository.dart';
import 'data/repository/drift_event_repository.dart';
import 'data/repository/drift_task_repository.dart';
import 'data/sync/secret_store.dart';
import 'data/sync/settings_store.dart';
import 'data/workspace_store.dart';
import 'data/sync/sync_config.dart';
import 'data/sync/sync_coordinator.dart';
import 'domain/clock.dart';
import 'domain/today_feed.dart';
import 'platform/notification_self_check.dart';
import 'platform/secret_store_self_check.dart';
import 'platform/tray.dart';
import 'platform/window_control.dart';
import 'ui/app.dart';
import 'ui/theme_mode_controller.dart';

Future<void> main(List<String> args) async {
  WidgetsFlutterBinding.ensureInitialized();

  // ── 密钥存储自检（验证 Windows DPAPI 通路，见 platform/secret_store_self_check.dart）──
  // 为什么要有它：单元测试用的都是内存假实现，flutter_secure_storage 的真实通路
  // 一次都没被跑过——它要是坏的，症状是你第一次保存同步凭据就报错。
  if (args.contains('--selfcheck-secrets')) {
    final report = await runSecretStoreSelfCheck();
    stdout.writeln(report);
    exit(0);
  }

  // ── 通知自检（M0 一次性验证，见 platform/notification_self_check.dart）──────
  if (await shouldRunNotificationSelfCheck(args)) {
    final report = await runNotificationSelfCheck();
    stdout.writeln(report);
    debugPrint(report);
    await clearNotificationSelfCheckMarker();
    if (args.contains('--notification-selfcheck')) {
      exit(0); // 命令行模式：出结果就退，不弹窗口
    }
  }

  const clock = SystemClock();
  // `--db=<路径>`：用别的数据库文件启动（开发/验证用；见 database_open.dart）
  final dbOverride = args
      .where((a) => a.startsWith('--db='))
      .map((a) => a.substring('--db='.length))
      .firstOrNull;
  if (dbOverride != null) {
    stdout.writeln('使用指定数据库：$dbOverride');
  }

  final database = GuiBiaoDatabase(openAppDatabase(overridePath: dbOverride));
  final writeClock = WriteClock(clock);

  // 让写入时间戳在跨重启后仍然严格单调（见 startup.dart 的说明）。
  await seedWriteClockFromDatabase(database, writeClock);

  final tasks = DriftTaskRepository(database, writeClock);
  final events = DriftEventRepository(database, writeClock);
  final areas = DriftAreaRepository(database, writeClock);

  // 同步：非敏感配置进本地库，AK/SK 进本机安全存储（Windows DPAPI）。
  final syncConfigs = SyncConfigRepository(SecureSecretStore(), db: database,
    writeClock: writeClock,
  );
  final sync = SyncCoordinator(database, syncConfigs,
    clock: clock,
  );

  // 窗口控制：托盘与界面里的「退出」都走它（实现见 platform/window_control.dart）。
  final windowControl = MethodChannelWindowControl();

  // ── 窗口控制自检：setCloseToTray → hide → show → quit，最后自己退出 ──────
  // 用来证明"真的退得掉"这条通路在工作（避免再出现"只能任务管理器杀进程"）。
  if (args.contains('--selfcheck-window')) {
    stdout.writeln('窗口控制自检：setCloseToTray(true) → hide(1s) → show(1s) → quit');
    try {
      await windowControl.setCloseToTray(true);
      stdout.writeln('  setCloseToTray ok');
      await windowControl.hide();
      stdout.writeln('  hide ok');
      await Future<void>.delayed(const Duration(seconds: 1));
      await windowControl.show();
      stdout.writeln('  show ok');
      await Future<void>.delayed(const Duration(seconds: 1));
      await windowControl.quit();
      stdout.writeln('  quit 已发出');
    } catch (e) {
      stdout.writeln('❌ 通道调用失败：$e');
      exit(4);
    }
    await Future<void>.delayed(const Duration(seconds: 2));
    stdout.writeln('❌ quit() 之后进程还在（消息循环没结束）');
    exit(3);
  }

  // 设置：非敏感偏好（主题模式等）落本地库；同步的 AK/SK 另有安全存储。
  final settings = SettingsStore(database, writeClock);
  final themeController = ThemeModeController(settings);
  await themeController.load(); // 读回上次的亮/暗选择

  runApp(
    GuiBiaoApp(
      feed: TodayFeed(tasks: tasks, events: events, areas: areas),
      tasks: tasks,
      events: events,
      areas: areas,
      clock: clock,
      sync: sync,
      windowControl: windowControl,
      themeController: themeController,
      workspaceStore: WorkspaceStore(settings),
    ),
  );

  // ── 托盘常驻（M0-6）────────────────────────────────────────────────────
  // 必须在 runApp 之后：托盘与窗口控制都依赖已启动的引擎。
  final tray = TrayPresence(windowControl);
  final trayReady = await tray.start();
  if (!trayReady) {
    // 托盘起不来时**不**接管关窗行为：宁可按普通窗口退出，
    // 也不要留下"关不掉、又找不回来"的进程（见 tray.dart 顶部说明）。
    stdout.writeln('托盘未就绪：关窗仍按普通方式退出。');
  }
}
