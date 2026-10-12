/// 日历投影测试（规格 §9.2 + OQ-9 决策）。
///
/// 这一组测试锁住一个关键内部约定：**只有日程产生时间块；只有截止时间的任务不上网格。**
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/domain/calendar_entry.dart';
import 'package:guibiao/domain/entities.dart';

Task _task({
  String id = 't1',
  String title = '数据库作业',
  String? areaId,
  DateTime? dueAt,
  bool isHard = false,
  DateTime? completedAt,
}) =>
    Task(
      id: id,
      createdAt: DateTime.utc(2026, 10, 12),
      updatedAt: DateTime.utc(2026, 10, 12),
      title: title,
      areaId: areaId,
      dueAt: dueAt,
      isHard: isHard,
      completedAt: completedAt,
    );

Event _event({String id = 'e1', String? areaId, bool isHard = false}) => Event(
      id: id,
      createdAt: DateTime.utc(2026, 10, 12),
      updatedAt: DateTime.utc(2026, 10, 12),
      title: '组会',
      startAt: DateTime.utc(2026, 10, 13, 6),
      endAt: DateTime.utc(2026, 10, 13, 8),
      areaId: areaId,
      location: '线上',
      isHard: isHard,
    );

void main() {
  test('任务投影没有时间块，因此不会画到时间网格上（OQ-9）', () {
    final due = DateTime.utc(2026, 10, 13, 10);
    final entry = _task(dueAt: due).toCalendarEntry(areaColorArgb: 0xFF4C6EF5);

    expect(entry.isTimedBlock, isFalse, reason: '任务不该有时间块');
    expect(entry.startAt, isNull);
    expect(entry.endAt, isNull);
    expect(entry.anchorAt, due, reason: '排序锚点是截止时刻');
    expect(entry.kind, CalendarEntryKind.task);
    expect(entry.isCheckable, isTrue, reason: '任务可在列表里勾选');
  });

  test('日程投影有时间块，锚点是开始时间', () {
    final entry = _event().toCalendarEntry();

    expect(entry.isTimedBlock, isTrue);
    expect(entry.anchorAt, entry.startAt);
    expect(entry.duration, const Duration(hours: 2));
    expect(entry.kind, CalendarEntryKind.event);
    expect(entry.isCheckable, isFalse, reason: '日程不是勾选项');
  });

  test('领域色与硬约束标记被带到投影里（颜色即语义，§18.3 V-2）', () {
    final entry = _task(areaId: 'a1', isHard: true)
        .toCalendarEntry(areaColorArgb: 0xFFE8590C);

    expect(entry.areaId, 'a1');
    expect(entry.areaColorArgb, 0xFFE8590C);
    expect(entry.isHard, isTrue);
  });

  test('未归类条目（area_id 为空）的投影 areaId 为空 —— 收集箱（D-2③）', () {
    final entry = _task(areaId: null).toCalendarEntry();
    expect(entry.areaId, isNull);
    expect(entry.areaColorArgb, isNull);
  });

  test('已完成任务在投影里带完成标记', () {
    final entry = _task(completedAt: DateTime.utc(2026, 10, 13, 9))
        .toCalendarEntry();
    expect(entry.isCompleted, isTrue);
  });
}
