/// 「今天」视图的数据组装（**纯函数，纯 Dart**）。
///
/// 把任务与日程按领域规则分好组，界面只负责画。这样"今天该看到什么"
/// 可以在没有 Flutter、没有数据库的情况下单测。
library;

import 'calendar_entry.dart';
import 'day_boundary.dart';
import 'entities.dart';

/// 「今天」需要的一切，已分组、已按规则排序。
class TodayBoard {
  const TodayBoard({
    required this.day,
    required this.timeline,
    required this.dueToday,
    required this.overdue,
    required this.unscheduled,
    required this.inbox,
    required this.completedToday,
    required this.areaById,
  });

  final DayKey day;

  /// 画在时间网格上的日程（有时间块），按开始时间排序。
  final List<CalendarEntry> timeline;

  /// 今天到期的未完成任务。
  final List<CalendarEntry> dueToday;

  /// 逾期未完成。**单独成组**：逾期条目绝不自动滚进今日计划，
  /// 只放在这里等你决定（规格 §3 需求 1 补充点 2）。
  final List<CalendarEntry> overdue;

  /// 有领域、但没有日期的任务（待安排）。
  final List<CalendarEntry> unscheduled;

  /// 未归类且没有日期的任务 = 收集箱（D-2③：`area_id` 为空即收集箱）。
  final List<CalendarEntry> inbox;

  /// 今天完成的任务。
  final List<CalendarEntry> completedToday;

  final Map<String, Area> areaById;

  /// 右栏待办总数（不含已完成）。
  int get openCount =>
      dueToday.length + overdue.length + unscheduled.length + inbox.length;

  /// 今天是否"什么都没有"——空状态要给出行动指引，而不是一片空白。
  bool get isEmpty =>
      timeline.isEmpty &&
      dueToday.isEmpty &&
      overdue.isEmpty &&
      unscheduled.isEmpty &&
      inbox.isEmpty;
}

/// 按领域规则组装「今天」。所有输入都被视为**已过滤墓碑**的集合并再次防御性过滤。
TodayBoard buildTodayBoard({
  required DayKey day,
  required Iterable<Task> tasks,
  required Iterable<Event> events,
  required Iterable<Area> areas,
}) {
  final areaById = <String, Area>{
    for (final a in areas)
      if (!a.isDeleted) a.id: a,
  };
  int? colorOf(String? areaId) =>
      areaId == null ? null : areaById[areaId]?.colorArgb;

  final liveTasks = tasks.where((t) => !t.isDeleted).toList(growable: false);
  final liveEvents = events.where((e) => !e.isDeleted).toList(growable: false);

  // ── 时间网格：与今天相交的日程（跨天块也必须在，不能只看起点）────────────
  final timeline = liveEvents
      .where((e) => e.startAt.toUtc().isBefore(day.endUtc) &&
          e.endAt.toUtc().isAfter(day.startUtc))
      .map((e) => e.toCalendarEntry(areaColorArgb: colorOf(e.areaId)))
      .toList()
    ..sort((a, b) => a.startAt!.compareTo(b.startAt!));

  // ── 任务分组 ──────────────────────────────────────────────────────────
  final dueToday = <Task>[];
  final overdue = <Task>[];
  final unscheduled = <Task>[];
  final inbox = <Task>[];
  final completedToday = <Task>[];

  for (final t in liveTasks) {
    final doneAt = t.completedAt;
    if (doneAt != null && DayKey.of(doneAt).isSameAs(day)) {
      completedToday.add(t);
    }
    if (t.isCompleted) {
      continue; // 已完成的任务不再占用"待办"
    }
    final due = t.dueAt;
    if (due == null) {
      // 没有日期：未归类 → 收集箱；已归类 → 待安排。
      (t.areaId == null ? inbox : unscheduled).add(t);
      continue;
    }
    final dueDay = DayKey.of(due);
    if (dueDay.isSameAs(day)) {
      dueToday.add(t);
    } else if (dueDay.compareTo(day) < 0) {
      overdue.add(t);
    }
    // 未来日期：属于"今明/本周"视图，M0 的今天视图不显示。
  }

  int byAnchor(Task a, Task b) {
    final x = a.dueAt, y = b.dueAt;
    if (x != null && y != null && x != y) return x.compareTo(y);
    if (a.sortKey != b.sortKey) return a.sortKey - b.sortKey;
    return a.createdAt.compareTo(b.createdAt);
  }

  dueToday.sort(byAnchor);
  overdue.sort(byAnchor);
  unscheduled.sort(byAnchor);
  inbox.sort(byAnchor);
  completedToday.sort((a, b) => a.completedAt!.compareTo(b.completedAt!));

  return TodayBoard(
    day: day,
    timeline: timeline,
    dueToday: dueToday
        .map((t) => t.toCalendarEntry(areaColorArgb: colorOf(t.areaId)))
        .toList(growable: false),
    overdue: overdue
        .map((t) => t.toCalendarEntry(areaColorArgb: colorOf(t.areaId)))
        .toList(growable: false),
    unscheduled: unscheduled
        .map((t) => t.toCalendarEntry(areaColorArgb: colorOf(t.areaId)))
        .toList(growable: false),
    inbox: inbox
        .map((t) => t.toCalendarEntry(areaColorArgb: colorOf(t.areaId)))
        .toList(growable: false),
    completedToday: completedToday
        .map((t) => t.toCalendarEntry(areaColorArgb: colorOf(t.areaId)))
        .toList(growable: false),
    areaById: areaById,
  );
}
