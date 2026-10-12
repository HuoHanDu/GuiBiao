/// 「今天」的数据流（**纯 Dart**：只用 `dart:async` + 领域接口）。
///
/// 把三个仓储的数据流合成一个 [TodayBoard] 流：任务、当天日程、领域表任意一个变化，
/// 界面都会重新收到一份已经分好组的「今天」。
///
/// 为什么不用 rxdart：只为合成三条流引入一个额外依赖不划算（规格 §13：依赖少）。
library;

import 'dart:async';

import 'day_boundary.dart';
import 'entities.dart';
import 'repositories.dart';
import 'today_board.dart';

class TodayFeed {
  TodayFeed({
    required this.tasks,
    required this.events,
    required this.areas,
  });

  final TaskRepository tasks;
  final EventRepository events;
  final AreaRepository areas;

  /// 订阅某一天的看板。返回的是**单订阅**流；界面应只订阅一次。
  Stream<TodayBoard> watch(DayKey day) {
    final subs = <StreamSubscription<Object?>>[];
    List<Task>? taskList;
    List<Event>? eventList;
    List<Area>? areaList;
    late final StreamController<TodayBoard> controller;

    void emit() {
      final t = taskList;
      final e = eventList;
      final a = areaList;
      if (t == null || e == null || a == null || controller.isClosed) {
        return;
      }
      controller.add(buildTodayBoard(day: day, tasks: t, events: e, areas: a));
    }

    controller = StreamController<TodayBoard>(
      onListen: () {
        subs.add(tasks.watchAll().listen((value) {
          taskList = value;
          emit();
        }));
        subs.add(events.watchIntersecting(day).listen((value) {
          eventList = value;
          emit();
        }));
        subs.add(areas.watchAll().listen((value) {
          areaList = value;
          emit();
        }));
      },
      onCancel: () async {
        // 只取消上游三个订阅，**不要在这里 `await controller.close()`**：
        // 取消订阅时 close() 的 Future 要等 done 事件投递，而订阅正在取消、没有接收者，
        // 于是 cancel() 永远不完成（`.first` 会直接卡死 30 秒超时）。controller 交给 GC。
        for (final s in subs) {
          await s.cancel();
        }
        subs.clear();
      },
    );
    return controller.stream;
  }
}
