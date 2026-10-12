/// 时间网格排布测试（纯几何）。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/domain/calendar_entry.dart';
import 'package:guibiao/domain/day_boundary.dart';
import 'package:guibiao/domain/entities.dart';
import 'package:guibiao/domain/timeline_layout.dart';

const _today = DayKey(2026, 10, 13);

CalendarEntry _event(String id, String start, String end) {
  final s = DateTime.parse('${_today.isoDate}T$start:00+08:00').toUtc();
  final e = DateTime.parse('${_today.isoDate}T$end:00+08:00').toUtc();
  return Event(
    id: id,
    createdAt: DateTime.utc(2026, 10, 1),
    updatedAt: DateTime.utc(2026, 10, 1),
    title: '事件 $id',
    startAt: s,
    endAt: e,
  ).toCalendarEntry();
}

void main() {
  test('两件重叠 → 同一簇两列，横向并排而不是互相盖住', () {
    final slots = layoutTimeline(
      [_event('a', '14:00', '16:00'), _event('b', '15:00', '17:00')],
      _today,
    );

    expect(slots.length, 2);
    expect(slots.every((s) => s.laneCount == 2), isTrue);
    expect(slots.map((s) => s.laneIndex).toSet(), {0, 1});
  });

  test('不重叠 → 各自独占整宽（laneCount = 1）', () {
    final slots = layoutTimeline(
      [_event('a', '08:00', '09:00'), _event('b', '10:00', '11:00')],
      _today,
    );

    expect(slots.map((s) => s.laneCount).toSet(), {1});
    expect(slots.map((s) => s.laneIndex).toSet(), {0});
  });

  test('三件交叠时复用空出来的列', () {
    // A 08-09、B 08:30-12、C 09:30-10：A 结束后 C 可以复用第 0 列
    final slots = layoutTimeline(
      [
        _event('a', '08:00', '09:00'),
        _event('b', '08:30', '12:00'),
        _event('c', '09:30', '10:00'),
      ],
      _today,
    );

    expect(slots.every((s) => s.laneCount == 2), isTrue,
        reason: '这一簇最多只需要 2 列');
    final byId = {for (final s in slots) s.entry.sourceId: s.laneIndex};
    expect(byId['a'], 0);
    expect(byId['b'], 1);
    expect(byId['c'], 0, reason: 'A 已结束，C 应复用第 0 列');
  });

  test('只有截止时间的任务不上网格（OQ-9）', () {
    final task = Task(
      id: 't1',
      createdAt: DateTime.utc(2026, 10, 1),
      updatedAt: DateTime.utc(2026, 10, 1),
      title: '数据库作业',
      dueAt: DateTime.parse('2026-10-13T23:59:00+08:00').toUtc(),
    ).toCalendarEntry();

    expect(layoutTimeline([task], _today), isEmpty);
  });

  test('跨天块裁剪到当天的 [00:00, 24:00]', () {
    // 10-13 23:00 → 10-14 02:00
    final crossMidnight = Event(
      id: 'e1',
      createdAt: DateTime.utc(2026, 10, 1),
      updatedAt: DateTime.utc(2026, 10, 1),
      title: '跨天',
      startAt: DateTime.parse('2026-10-13T23:00:00+08:00').toUtc(),
      endAt: DateTime.parse('2026-10-14T02:00:00+08:00').toUtc(),
    ).toCalendarEntry();

    final slots = layoutTimeline([crossMidnight], _today);
    expect(slots.single.startMinutes, 23 * 60);
    expect(slots.single.endMinutes, 24 * 60, reason: '超出当天的部分要裁掉');
  });

  test('完全不在当天的条目被忽略，且结果按开始时间排序', () {
    final tomorrow = Event(
      id: 'e2',
      createdAt: DateTime.utc(2026, 10, 1),
      updatedAt: DateTime.utc(2026, 10, 1),
      title: '明天的会',
      startAt: DateTime.parse('2026-10-14T09:00:00+08:00').toUtc(),
      endAt: DateTime.parse('2026-10-14T10:00:00+08:00').toUtc(),
    ).toCalendarEntry();

    final slots = layoutTimeline(
      [_event('late', '16:00', '17:00'), _event('early', '09:00', '10:00'), tomorrow],
      _today,
    );

    expect(slots.map((s) => s.entry.sourceId), ['early', 'late']);
  });
}
