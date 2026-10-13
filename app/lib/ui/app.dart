/// 应用外壳。
///
/// M0 只有一个视图（「今天」），所以这里不做路由表——**不要提前造导航抽象**
/// （规格 §14.1 的失败模式之一就是"架构看起来完整但产品不动"）。
library;

import 'package:flutter/material.dart';

import '../data/sync/sync_coordinator.dart';
import '../domain/clock.dart';
import '../domain/repositories.dart';
import '../domain/today_feed.dart';
import '../platform/window_control.dart';
import '../styles/theme.dart';
import 'today/today_view.dart';

class GuiBiaoApp extends StatelessWidget {
  const GuiBiaoApp({
    super.key,
    required this.feed,
    required this.tasks,
    required this.events,
    required this.areas,
    required this.clock,
    this.sync,
    this.windowControl,
  });

  final TodayFeed feed;
  final TaskRepository tasks;
  final EventRepository events;
  final AreaRepository areas;
  final Clock clock;

  /// 同步协调器（可选：测试里不传就没有同步入口）。
  final SyncCoordinator? sync;

  /// 窗口控制（可选：不传就没有界面里的「退出」入口）。
  final WindowControl? windowControl;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '圭表',
      debugShowCheckedModeBanner: false,
      // 深色是本项目的主力场景（睡前复盘），但 M0 先跟随系统；M2 做设计时再定默认值。
      theme: buildAppTheme(brightness: Brightness.light),
      darkTheme: buildAppTheme(brightness: Brightness.dark),
      themeMode: ThemeMode.system,
      home: TodayView(
        feed: feed,
        tasks: tasks,
        events: events,
        areas: areas,
        clock: clock,
        sync: sync,
        windowControl: windowControl,
      ),
    );
  }
}
