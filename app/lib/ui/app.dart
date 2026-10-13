/// 应用外壳。
///
/// M0 只有一个视图（「今天」），所以这里不做路由表——**不要提前造导航抽象**
/// （规格 §14.1 的失败模式之一就是"架构看起来完整但产品不动"）。
library;

import 'package:flutter/material.dart';

import '../data/sync/sync_coordinator.dart';
import '../data/workspace_store.dart';
import '../domain/clock.dart';
import '../domain/repositories.dart';
import '../domain/today_feed.dart';
import '../platform/window_control.dart';
import '../styles/theme.dart';
import 'theme_mode_controller.dart';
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
    this.themeController,
    this.workspaceStore,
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

  /// 主题模式控制器（可选：不传就跟随系统、且不显示切换按钮）。
  final ThemeModeController? themeController;

  /// 工作区布局持久化（可选：不传则布局只在内存里）。
  final WorkspaceStore? workspaceStore;

  @override
  Widget build(BuildContext context) {
    final controller = themeController;
    if (controller == null) {
      return _buildApp(ThemeMode.system, null);
    }
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: controller,
      builder: (context, mode, _) => _buildApp(mode, controller),
    );
  }

  Widget _buildApp(ThemeMode mode, ThemeModeController? controller) {
    return MaterialApp(
      title: '圭表',
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(brightness: Brightness.light),
      darkTheme: buildAppTheme(brightness: Brightness.dark),
      // 手动切换优先；默认（未选择时）跟随系统：深色是本项目的主力场景（睡前复盘），
      // 但不该替用户决定——他自己切一次就会被记住。
      themeMode: mode,
      // 让 Windows 标题栏跟随应用主题（否则亮色模式下标题栏还是黑的）
      builder: (context, child) => TitleBarThemeSync(
        isDark: Theme.of(context).brightness == Brightness.dark,
        windowControl: windowControl,
        child: child ?? const SizedBox.shrink(),
      ),
      home: TodayView(
        feed: feed,
        tasks: tasks,
        events: events,
        areas: areas,
        clock: clock,
        sync: sync,
        windowControl: windowControl,
        themeController: controller,
        workspaceStore: workspaceStore,
      ),
    );
  }
}

/// 把"当前是亮还是暗"同步给操作系统标题栏。
///
/// 只在**变化时**发一次通道调用（每次 build 都发是浪费，而且会让标题栏闪烁）。
class TitleBarThemeSync extends StatefulWidget {
  const TitleBarThemeSync({
    super.key,
    required this.isDark,
    required this.windowControl,
    required this.child,
  });

  final bool isDark;
  final WindowControl? windowControl;
  final Widget child;

  @override
  State<TitleBarThemeSync> createState() => _TitleBarThemeSyncState();
}

class _TitleBarThemeSyncState extends State<TitleBarThemeSync> {
  bool? _applied;

  @override
  void initState() {
    super.initState();
    // 首帧之后再发：此时原生侧一定已经把 guibiao/window 的处理器注册好了。
    WidgetsBinding.instance.addPostFrameCallback((_) => _apply());
  }

  @override
  void didUpdateWidget(TitleBarThemeSync oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isDark != widget.isDark) {
      _apply();
    }
  }

  void _apply() {
    final control = widget.windowControl;
    if (control == null || _applied == widget.isDark) {
      return;
    }
    _applied = widget.isDark;
    // 失败不该影响界面（非 Windows 平台就没有这个通道）
    control.setDarkTitleBar(widget.isDark).catchError((Object _) {});
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
