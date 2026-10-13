/// 把"全部任务 + 全部日程"合成一条流，并按天建立索引。
///
/// 为什么需要它：日视图只要一天的数据，而**月/年视图一次要 42 天 / 12 个月**——
/// 若按天各查一次就是几十次查询，而且每次重绘都要重来。
/// 这里统一订阅两条流、在内存里按天索引，渲染时按天 O(1) 取。
///
/// 放 domain 的原因：它只做数据整形（dart:async + 领域实体），不碰 Flutter 与 drift。
library;

import 'dart:async';

import 'calendar_entry.dart';
import 'day_boundary.dart';
import 'entities.dart';
import 'repositories.dart';

/// 按天索引好的日历条目。
class CalendarEntries {
  const CalendarEntries(this._byDay, this.unscheduledTasks);

  final Map<DayKey, List<CalendarEntry>> _byDay;

  /// 没有截止时刻的任务（不出现在任何一天，但界面上要能列出来）。
  final List<CalendarEntry> unscheduledTasks;

  static const CalendarEntries empty = CalendarEntries({}, []);

  /// 某一天要显示的条目（日程在前、任务在后；同日同刻按标题稳定排序）。
  List<CalendarEntry> of(DayKey day) => _byDay[day] ?? const [];

  bool hasAny(DayKey day) => (_byDay[day] ?? const []).isNotEmpty;

  /// 早于 [day] 且未完成的任务（"逾期"分组用）。
  ///
  /// 任务的归属日是它的 `dueAt`，所以逾期就是"dueAt 在 day 之前"。
  List<CalendarEntry> overdueBefore(DayKey day) {
    final out = <CalendarEntry>[];
    for (final entry in _byDay.entries) {
      if (entry.key.isoDate.compareTo(day.isoDate) >= 0) {
        continue;
      }
      for (final item in entry.value) {
        if (item.kind == CalendarEntryKind.task && !item.isCompleted) {
          out.add(item);
        }
      }
    }
    out.sort((a, b) {
      final at = a.anchorAt;
      final bt = b.anchorAt;
      if (at == null || bt == null) {
        return a.title.compareTo(b.title);
      }
      return at.compareTo(bt);
    });
    return out;
  }

  /// 全部有事的日期（年视图/热力图会用到）。
  Iterable<DayKey> get daysWithEntries => _byDay.keys;

  /// 从实体列表构造。任务按其 `dueAt`（本地日）归日；日程按 `startAt` 归日。
  static CalendarEntries build({
    required List<Task> tasks,
    required List<Event> events,
    required Map<String, Area> areas,
  }) {
    final byDay = <DayKey, List<CalendarEntry>>{};
    final unscheduled = <CalendarEntry>[];
    int? colorOf(String? areaId) =>
        areaId == null ? null : areas[areaId]?.colorArgb;

    for (final event in events) {
      final entry = event.toCalendarEntry(areaColorArgb: colorOf(event.areaId));
      // 跨天块（如 23:30–01:00）要同时落在它覆盖的每一天里，
      // 与日视图用 watchIntersecting 的语义保持一致。
      final lastDay = DayKey.of(
        event.endAt.subtract(const Duration(microseconds: 1)),
      );
      var day = DayKey.of(event.startAt);
      var guard = 0;
      while (guard++ < 62) {
        byDay.putIfAbsent(day, () => []).add(entry);
        // 用 isoDate 比较（DayKey 有序，比较字符串即可）
        if (day.isoDate.compareTo(lastDay.isoDate) >= 0) {
          break;
        }
        day = day.addDays(1);
      }
    }

    for (final task in tasks) {
      final entry = task.toCalendarEntry(areaColorArgb: colorOf(task.areaId));
      final due = task.dueAt;
      if (due == null) {
        unscheduled.add(entry);
        continue;
      }
      byDay.putIfAbsent(DayKey.of(due), () => []).add(entry);
    }

    // 同一天内：先日程（有时间块的排队），再任务；各自按时刻/标题稳定排序
    for (final entry in byDay.entries) {
      entry.value.sort((a, b) {
        if (a.isTimedBlock != b.isTimedBlock) {
          return a.isTimedBlock ? -1 : 1;
        }
        final at = a.anchorAt;
        final bt = b.anchorAt;
        if (at != null && bt != null && at != bt) {
          return at.compareTo(bt);
        }
        return a.title.compareTo(b.title);
      });
    }

    return CalendarEntries(byDay, unscheduled);
  }
}

/// 订阅三个仓库，任一变化就重算并推送一份新的 [CalendarEntries]。
///
/// 注意：每个订阅都持有上游流；调用方取消返回的流时会把它们一起取消
/// （这是 M0 踩过的坑：假仓储的 `async*` 不响应取消，会让 `await for` 永久挂住）。
Stream<CalendarEntries> watchCalendarEntries({
  required TaskRepository tasks,
  required EventRepository events,
  required AreaRepository areas,
}) {
  late StreamController<CalendarEntries> controller;
  final subscriptions = <StreamSubscription<Object?>>[];
  List<Task>? latestTasks;
  List<Event>? latestEvents;
  Map<String, Area>? latestAreas;

  void emit() {
    if (latestTasks == null || latestEvents == null || latestAreas == null) {
      return;
    }
    if (!controller.isClosed) {
      controller.add(CalendarEntries.build(
        tasks: latestTasks!,
        events: latestEvents!,
        areas: latestAreas!,
      ));
    }
  }

  controller = StreamController<CalendarEntries>(
    onListen: () {
      subscriptions.add(tasks.watchAll().listen((value) {
        latestTasks = value;
        emit();
      }));
      subscriptions.add(events.watchAll().listen((value) {
        latestEvents = value;
        emit();
      }));
      subscriptions.add(areas.watchAll().listen((value) {
        latestAreas = {for (final a in value) a.id: a};
        emit();
      }));
    },
    onCancel: () async {
      for (final s in subscriptions) {
        await s.cancel();
      }
      subscriptions.clear();
    },
  );
  return controller.stream;
}
