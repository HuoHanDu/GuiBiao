/// 「今天」视图的组件测试。
///
/// 用内存假仓储驱动：**不需要数据库、不需要平台插件**（这正是 domain/ 接口化的回报）。
library;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/domain/clock.dart';
import 'package:guibiao/domain/today_feed.dart';
import 'package:guibiao/platform/window_control.dart';
import 'package:guibiao/ui/today/today_view.dart';

import '../support/fake_repositories.dart';

final _testClock = FixedClock(DateTime.utc(2026, 10, 13, 0, 46)); // 北京 08:46

/// 记录调用的假窗口控制：验证「界面里的退出入口」真的把 quit 发出去了。
class _FakeWindowControl implements WindowControl {
  int quitCalls = 0;
  int hideCalls = 0;
  int showCalls = 0;
  bool closeToTray = false;
  final List<bool> darkTitleBarCalls = <bool>[];

  @override
  Future<void> setCloseToTray(bool enabled) async => closeToTray = enabled;

  @override
  Future<void> hide() async => hideCalls++;

  @override
  Future<void> show() async => showCalls++;

  @override
  Future<void> quit() async => quitCalls++;

  @override
  Future<void> setDarkTitleBar(bool dark) async => darkTitleBarCalls.add(dark);
}

class _Harness {
  _Harness()
      : tasks = FakeTaskRepository(),
        events = FakeEventRepository(),
        areas = FakeAreaRepository() {
    feed = TodayFeed(tasks: tasks, events: events, areas: areas);
  }

  final FakeTaskRepository tasks;
  final FakeEventRepository events;
  final FakeAreaRepository areas;
  late final TodayFeed feed;
}

Future<_Harness> _pumpToday(
  WidgetTester tester, {
  Size size = const Size(1280, 800),
  WindowControl? windowControl,
}) async {
  await tester.binding.setSurfaceSize(size);
  addTearDown(() => tester.binding.setSurfaceSize(null));

  final harness = _Harness();
  await tester.pumpWidget(
    MaterialApp(
      home: TodayView(
        feed: harness.feed,
        tasks: harness.tasks,
        events: harness.events,
        areas: harness.areas,
        clock: _testClock,
        windowControl: windowControl,
      ),
    ),
  );
  // 三条流是异步推送的，多推几帧等它们到齐（不要用 pumpAndSettle：
  // 加载态里的进度指示器会一直动，settle 会超时）。
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
  return harness;
}

void main() {
  testWidgets('宽窗口：时间网格与待办两栏同时存在（V-3 信息密度优先）', (tester) async {
    await _pumpToday(tester, size: const Size(1280, 800));

    expect(find.text('日历'), findsOneWidget);
    expect(find.text('待办'), findsOneWidget);
    expect(find.byType(VerticalDivider), findsWidgets,
        reason: '宽窗口应当是左右两栏');
  });

  testWidgets('界面里有不依赖托盘的退出入口（托盘菜单失效时也不至于去杀进程）', (tester) async {
    final windowControl = _FakeWindowControl();
    await _pumpToday(tester, windowControl: windowControl);

    await tester.tap(find.byKey(const Key('app-overflow-menu')));
    await tester.pumpAndSettle();

    expect(find.text('退出圭表'), findsOneWidget);
    await tester.tap(find.text('退出圭表'));
    await tester.pumpAndSettle();

    expect(windowControl.quitCalls, 1, reason: '点退出必须真的发出 quit');
  });

  testWidgets('不传 windowControl 时不显示退出入口（测试与嵌入场景不受影响）', (tester) async {
    await _pumpToday(tester);
    expect(find.byKey(const Key('app-overflow-menu')), findsNothing);
  });

  testWidgets('窄窗口退化为上下单栏（V-7 响应式）', (tester) async {
    await _pumpToday(tester, size: const Size(700, 800));

    expect(find.text('日历'), findsOneWidget);
    expect(find.text('待办'), findsOneWidget);
    expect(find.byType(VerticalDivider), findsNothing,
        reason: '窄窗口不该还是左右分栏');
  });

  testWidgets('键盘记一件事：输入后回车 → 落进收集箱', (tester) async {
    final harness = await _pumpToday(tester);

    await tester.enterText(find.byKey(const Key('quick-add-field')), '买教材');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }

    expect(harness.tasks.rows, hasLength(1));
    expect(harness.tasks.rows.single.title, '买教材');
    expect(harness.tasks.rows.single.areaId, isNull, reason: '默认落收集箱（D-2③）');
    // 现在任务会同时出现在"全部待办"（左栏）与"待办"（中下）两个面板里——这是设计
    expect(find.text('买教材'), findsWidgets);
    expect(find.text('收集箱'), findsWidgets);
  });

  testWidgets('空标题不创建；勾选完成会写回仓储', (tester) async {
    final harness = await _pumpToday(tester);

    await tester.enterText(find.byKey(const Key('quick-add-field')), '   ');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pump(const Duration(milliseconds: 20));
    expect(harness.tasks.rows, isEmpty, reason: '空白标题不该建出条目');

    await tester.enterText(find.byKey(const Key('quick-add-field')), '背单词');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }
    expect(harness.tasks.rows.single.completedAt, isNull);

    await tester.tap(find.byType(Checkbox).first);
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }

    expect(harness.tasks.rows.single.completedAt, isNotNull);
    // 中下列表现在按"选中那天"分组（逾期 / M/D 到期 / 未安排），
    // 不再有 M0 的"今天完成"分组；完成状态由勾选框与划线体现。
    expect(find.text('未安排'), findsWidgets);
  });

  testWidgets('新建日程：校验错误可见，修好后能落库并出现在时间网格上', (tester) async {
    final harness = await _pumpToday(tester);

    await tester.tap(find.text('新建日程'));
    await tester.pump(const Duration(milliseconds: 50));

    // 先故意填错：结束早于开始
    await tester.enterText(find.byKey(const Key('event-title-field')), '组会');
    await tester.enterText(find.widgetWithText(TextField, '开始'), '15:00');
    await tester.enterText(find.widgetWithText(TextField, '结束'), '14:00');
    await tester.tap(find.byKey(const Key('event-save')));
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('结束时间要晚于开始时间'), findsOneWidget,
        reason: '错误态必须说清哪里错了（设计参考资料没覆盖错误态，这是自己设计的）');
    expect(harness.events.rows, isEmpty);

    // 修好
    await tester.enterText(find.widgetWithText(TextField, '结束'), '16:00');
    await tester.tap(find.byKey(const Key('event-save')));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }

    expect(harness.events.rows, hasLength(1));
    expect(harness.events.rows.single.title, '组会');
    // 日历面板不再显示"X 项日程"计数；事件本身在时间网格上。
    // 注意：时间块的文本是"标题 + 时间"（组会 15:00–16:00），所以要用 contains。
    expect(find.textContaining('组会'), findsWidgets);
  });
}
