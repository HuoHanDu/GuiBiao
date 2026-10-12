/// 「今天」分组测试（纯逻辑，无数据库、无 Flutter）。
///
/// 锁住的规则来自规格：
/// - §3 需求 1 补充点 2：**逾期条目绝不自动滚进今日计划**，只进"待安排/逾期"；
/// - §17 D-2③：`area_id` 为空即收集箱；
/// - §9.3：所有查询过滤 `deleted_at is null`（墓碑不出现）。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/domain/day_boundary.dart';
import 'package:guibiao/domain/entities.dart';
import 'package:guibiao/domain/today_board.dart';

const _today = DayKey(2026, 10, 13);

Area _area(String id, String name, int color) => Area(
      id: id,
      createdAt: DateTime.utc(2026, 10, 1),
      updatedAt: DateTime.utc(2026, 10, 1),
      name: name,
      colorArgb: color,
    );

Task _task(
  String id, {
  required String title,
  DateTime? dueAt,
  String? areaId,
  DateTime? completedAt,
  DateTime? deletedAt,
  int sortKey = 0,
}) =>
    Task(
      id: id,
      createdAt: DateTime.utc(2026, 10, 1),
      updatedAt: DateTime.utc(2026, 10, 1),
      deletedAt: deletedAt,
      title: title,
      dueAt: dueAt,
      areaId: areaId,
      completedAt: completedAt,
      sortKey: sortKey,
    );

Event _event(String id, {required DateTime start, required DateTime end, String? areaId, DateTime? deletedAt}) =>
    Event(
      id: id,
      createdAt: DateTime.utc(2026, 10, 1),
      updatedAt: DateTime.utc(2026, 10, 1),
      deletedAt: deletedAt,
      title: '事件 $id',
      startAt: start,
      endAt: end,
      areaId: areaId,
    );

void main() {
  test('今天到期的任务进 dueToday；未来日期不出现', () {
    final board = buildTodayBoard(
      day: _today,
      tasks: [
        _task('t1', title: '今天', dueAt: DateTime.parse('2026-10-13T23:00:00+08:00')),
        _task('t2', title: '明天', dueAt: DateTime.parse('2026-10-14T09:00:00+08:00')),
      ],
      events: const [],
      areas: const [],
    );

    expect(board.dueToday.map((e) => e.title), ['今天']);
    expect(board.overdue, isEmpty);
    expect(board.inbox, isEmpty);
  });

  test('逾期未完成单独成组，绝不自动进今日计划（§3 需求 1 补充点 2）', () {
    final board = buildTodayBoard(
      day: _today,
      tasks: [
        _task('t1', title: '昨天没做完', dueAt: DateTime.parse('2026-10-12T20:00:00+08:00')),
      ],
      events: const [],
      areas: const [],
    );

    expect(board.overdue.map((e) => e.title), ['昨天没做完']);
    expect(board.dueToday, isEmpty, reason: '逾期不得自动滚进今天的计划');
  });

  test('没有日期：未归类进收集箱，已归类进待安排（D-2③）', () {
    final board = buildTodayBoard(
      day: _today,
      tasks: [
        _task('t1', title: '随手记的事'),
        _task('t2', title: '归了领域但没定日子', areaId: 'a1'),
      ],
      events: const [],
      areas: [_area('a1', '学业', 0xFF4C6EF5)],
    );

    expect(board.inbox.map((e) => e.title), ['随手记的事']);
    expect(board.unscheduled.map((e) => e.title), ['归了领域但没定日子']);
    expect(board.inbox.single.areaColorArgb, isNull);
    expect(board.unscheduled.single.areaColorArgb, 0xFF4C6EF5);
  });

  test('墓碑条目一律不出现（§9.3 统一软删除）', () {
    final board = buildTodayBoard(
      day: _today,
      tasks: [
        _task(
          't1',
          title: '已删除',
          dueAt: DateTime.parse('2026-10-13T10:00:00+08:00'),
          deletedAt: DateTime.utc(2026, 10, 13),
        ),
      ],
      events: [
        _event('e1',
            start: DateTime.utc(2026, 10, 13, 2),
            end: DateTime.utc(2026, 10, 13, 4),
            deletedAt: DateTime.utc(2026, 10, 13)),
      ],
      areas: const [],
    );

    expect(board.isEmpty, isTrue, reason: '墓碑既不算计划也不算完成');
  });

  test('跨天日程在两天的时间网格上都出现（相交判定，不是起点判定）', () {
    // 北京时间 10-13 23:30 → 10-14 01:00
    final crossMidnight = _event(
      'e1',
      start: DateTime.parse('2026-10-13T23:30:00+08:00'),
      end: DateTime.parse('2026-10-14T01:00:00+08:00'),
    );

    final onThirteen = buildTodayBoard(
        day: _today, tasks: const [], events: [crossMidnight], areas: const []);
    final onFourteen = buildTodayBoard(
      day: const DayKey(2026, 10, 14),
      tasks: const [],
      events: [crossMidnight],
      areas: const [],
    );

    expect(onThirteen.timeline.map((e) => e.sourceId), ['e1']);
    expect(onFourteen.timeline.map((e) => e.sourceId), ['e1']);
  });

  test('时间网格按开始时间排序', () {
    final board = buildTodayBoard(
      day: _today,
      tasks: const [],
      events: [
        _event('晚', start: DateTime.parse('2026-10-13T16:00:00+08:00'), end: DateTime.parse('2026-10-13T17:00:00+08:00')),
        _event('早', start: DateTime.parse('2026-10-13T08:00:00+08:00'), end: DateTime.parse('2026-10-13T09:30:00+08:00')),
      ],
      areas: const [],
    );

    expect(board.timeline.map((e) => e.sourceId), ['早', '晚']);
  });

  test('今天完成的任务进 completedToday，且不再占用待办', () {
    final board = buildTodayBoard(
      day: _today,
      tasks: [
        _task(
          't1',
          title: '做完了',
          dueAt: DateTime.parse('2026-10-13T10:00:00+08:00'),
          completedAt: DateTime.parse('2026-10-13T09:00:00+08:00'),
        ),
      ],
      events: const [],
      areas: const [],
    );

    expect(board.completedToday.map((e) => e.title), ['做完了']);
    expect(board.dueToday, isEmpty);
    expect(board.openCount, 0);
  });

  test('dueToday 按截止时刻排序，同刻按 sortKey', () {
    final board = buildTodayBoard(
      day: _today,
      tasks: [
        _task('t1', title: '晚', dueAt: DateTime.parse('2026-10-13T18:00:00+08:00')),
        _task('t2', title: '早', dueAt: DateTime.parse('2026-10-13T09:00:00+08:00')),
        _task('t3', title: '早但 sortKey 大', dueAt: DateTime.parse('2026-10-13T09:00:00+08:00'), sortKey: 5),
      ],
      events: const [],
      areas: const [],
    );

    expect(board.dueToday.map((e) => e.title), ['早', '早但 sortKey 大', '晚']);
  });
}
