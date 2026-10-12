/// 时间网格的重叠排布（**纯几何，纯 Dart**，可单测）。
///
/// 时间网格上最容易被忽略、却最影响可用性的一件事：**同一时段有两件事时必须都看得见**
/// （规格 §3 需求 1：一屏里要能判断冲突）。这里只算"谁在第几列、这一簇共几列"，
/// 像素换算留给渲染层。
library;

import 'calendar_entry.dart';
import 'day_boundary.dart';

/// 一个时间块在网格上的落位。
class TimelineSlot {
  const TimelineSlot({
    required this.entry,
    required this.laneIndex,
    required this.laneCount,
    required this.startMinutes,
    required this.endMinutes,
  });

  final CalendarEntry entry;

  /// 第几列（0 起）。
  final int laneIndex;

  /// 与它相交的这一簇总共几列。
  final int laneCount;

  /// 距当日 00:00 的分钟数，已裁剪到 `[0, 1440]`（跨天块只画落在当天的部分）。
  final double startMinutes;
  final double endMinutes;

  bool get isClampedAtStart => entry.startAt != null &&
      minutesFromDayStart(entry.startAt!, DayKey.of(entry.startAt!)) < 0;
}

/// 把一天的时间块排成列。
///
/// 规则：
/// 1. 只处理 [CalendarEntry.isTimedBlock] 为真的条目（即日程；任务不上网格，见 OQ-9）；
/// 2. 与当天相交才保留，并把跨出当天的部分**裁剪**到 `[0, 1440]`；
/// 3. 互相重叠的条目组成一"簇"，簇内按开始时间贪心分配列；
/// 4. [laneCount] 取该簇实际用到的列数，渲染层用它算每列宽度。
List<TimelineSlot> layoutTimeline(List<CalendarEntry> entries, DayKey day) {
  final timed = <({CalendarEntry e, double start, double end})>[];
  for (final e in entries) {
    if (!e.isTimedBlock) {
      continue;
    }
    final rawStart = minutesFromDayStart(e.startAt!, day);
    final rawEnd = minutesFromDayStart(e.endAt!, day);
    final start = rawStart < 0 ? 0.0 : rawStart;
    final end = rawEnd > 24 * 60 ? 24 * 60.0 : rawEnd;
    if (end <= start) {
      continue; // 完全在当天之外
    }
    timed.add((e: e, start: start, end: end));
  }

  timed.sort((a, b) {
    final byStart = a.start.compareTo(b.start);
    if (byStart != 0) return byStart;
    final byEnd = a.end.compareTo(b.end);
    if (byEnd != 0) return byEnd;
    return a.e.sourceId.compareTo(b.e.sourceId);
  });

  final slots = <TimelineSlot>[];
  var cluster = <({CalendarEntry e, double start, double end})>[];
  var clusterEnd = double.negativeInfinity;

  void flush() {
    if (cluster.isEmpty) return;
    final laneEnds = <double>[];
    final assigned = <({CalendarEntry e, double start, double end, int lane})>[];
    for (final item in cluster) {
      var lane = -1;
      for (var i = 0; i < laneEnds.length; i++) {
        if (laneEnds[i] <= item.start) {
          lane = i;
          break;
        }
      }
      if (lane == -1) {
        laneEnds.add(item.end);
        lane = laneEnds.length - 1;
      } else {
        laneEnds[lane] = item.end;
      }
      assigned.add((e: item.e, start: item.start, end: item.end, lane: lane));
    }
    final laneCount = laneEnds.length;
    for (final a in assigned) {
      slots.add(TimelineSlot(
        entry: a.e,
        laneIndex: a.lane,
        laneCount: laneCount,
        startMinutes: a.start,
        endMinutes: a.end,
      ));
    }
    cluster = [];
    clusterEnd = double.negativeInfinity;
  }

  for (final item in timed) {
    if (cluster.isNotEmpty && item.start >= clusterEnd) {
      flush();
    }
    cluster.add(item);
    if (item.end > clusterEnd) {
      clusterEnd = item.end;
    }
  }
  flush();

  slots.sort((a, b) {
    final byStart = a.startMinutes.compareTo(b.startMinutes);
    if (byStart != 0) return byStart;
    final byLane = a.laneIndex.compareTo(b.laneIndex);
    if (byLane != 0) return byLane;
    return a.entry.sourceId.compareTo(b.entry.sourceId);
  });
  return slots;
}
