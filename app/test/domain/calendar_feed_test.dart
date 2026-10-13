/// 日历数据流（domain/calendar_feed.dart）的测试。
///
/// 这里锁住的是"中上日历能不能拿到数据"这类会直接影响界面的事：
/// 按天归位、跨天铺开、逾期收集、以及**取消订阅要真的把上游一起取消**
/// （M0 踩过的坑：假仓储的流不响应取消会让 `await for` 永久挂住）。
library;

import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/domain/calendar_feed.dart';
import 'package:guibiao/domain/day_boundary.dart';
import 'package:guibiao/domain/entities.dart';

import '../support/fake_repositories.dart';

void main() {
  late FakeTaskRepository tasks;
  late FakeEventRepository events;
  late FakeAreaRepository areas;

  setUp(() {
    tasks = FakeTaskRepository();
    events = FakeEventRepository();
    areas = FakeAreaRepository();
  });

  Future<CalendarEntries> first() => watchCalendarEntries(
        tasks: tasks,
        events: events,
        areas: areas,
      ).first;

  test('任务按截止时刻（北京日）归位；没有截止时刻的进"未安排"', () async {
    tasks.rows.addAll([
      _task(id: 't1', title: '有截止', dueAt: DateTime.utc(2026, 10, 13, 7)),
      _task(id: 't2', title: '没截止'),
    ]);

    final entries = await first();

    expect(entries.of(const DayKey(2026, 10, 13)).map((e) => e.title), ['有截止']);
    expect(entries.unscheduledTasks.map((e) => e.title), ['没截止']);
    expect(entries.of(const DayKey(2026, 10, 14)), isEmpty);
  });

  test('日程按开始时刻归位；跨天日程在它覆盖的每一天都出现', () async {
    events.rows.addAll([
      _event(
        id: 'e1',
        title: '组会',
        startAt: DateTime.utc(2026, 10, 13, 7), // 北京 15:00
        endAt: DateTime.utc(2026, 10, 13, 8),
      ),
      _event(
        id: 'e2',
        title: '跨夜',
        startAt: DateTime.utc(2026, 10, 13, 15), // 北京 23:00
        endAt: DateTime.utc(2026, 10, 13, 18), // 北京次日 02:00
      ),
    ]);

    final entries = await first();

    expect(entries.of(const DayKey(2026, 10, 13)).map((e) => e.title).toSet(),
        {'组会', '跨夜'});
    expect(entries.of(const DayKey(2026, 10, 14)).map((e) => e.title), ['跨夜']);
  });

  test('同一天里日程排在任务前（有时间块的先看到）', () async {
    events.rows.add(
      _event(
        id: 'e1',
        title: '日程',
        startAt: DateTime.utc(2026, 10, 13, 7),
        endAt: DateTime.utc(2026, 10, 13, 8),
      ),
    );
    tasks.rows.add(_task(id: 't1', title: '任务', dueAt: DateTime.utc(2026, 10, 13, 9)));

    final entries = await first();

    expect(entries.of(const DayKey(2026, 10, 13)).map((e) => e.title),
        ['日程', '任务']);
  });

  test('逾期 = 截止早于所选日且未完成', () async {
    tasks.rows.addAll([
      _task(id: 't1', title: '昨天没做', dueAt: DateTime.utc(2026, 10, 12, 7)),
      _task(
        id: 't2',
        title: '昨天做完了',
        dueAt: DateTime.utc(2026, 10, 12, 8),
        completedAt: DateTime.utc(2026, 10, 12, 9),
      ),
      _task(id: 't3', title: '今天到期', dueAt: DateTime.utc(2026, 10, 13, 7)),
    ]);

    final entries = await first();

    expect(entries.overdueBefore(const DayKey(2026, 10, 13)).map((e) => e.title),
        ['昨天没做']);
    expect(entries.overdueBefore(const DayKey(2026, 10, 12)), isEmpty);
  });

  test('取消订阅会把三条上游流一起取消', () async {
    var cancelled = 0;
    final subscription = watchCalendarEntries(
      tasks: _CountingTaskRepository(() => cancelled++),
      events: _CountingEventRepository(() => cancelled++),
      areas: _CountingAreaRepository(() => cancelled++),
    ).listen((_) {});

    await Future<void>.delayed(Duration.zero);
    await subscription.cancel();

    expect(cancelled, 3, reason: '三条上游都要被取消，否则会泄漏');
  });
}

Task _task({
  required String id,
  required String title,
  DateTime? dueAt,
  DateTime? completedAt,
}) =>
    Task(
      id: id,
      createdAt: DateTime.utc(2026, 10, 1),
      updatedAt: DateTime.utc(2026, 10, 1),
      title: title,
      dueAt: dueAt,
      completedAt: completedAt,
    );

Event _event({
  required String id,
  required String title,
  required DateTime startAt,
  required DateTime endAt,
}) =>
    Event(
      id: id,
      createdAt: DateTime.utc(2026, 10, 1),
      updatedAt: DateTime.utc(2026, 10, 1),
      title: title,
      startAt: startAt,
      endAt: endAt,
    );

/// 只推一个空快照、并在取消时回调的假仓储（用于验证"取消订阅要连带取消上游"）。
///
/// 继承现成的假仓储而不是重新实现接口：只为一条断言写十几个空方法没有价值。
class _CountingTaskRepository extends FakeTaskRepository {
  _CountingTaskRepository(this.onCancel);

  final void Function() onCancel;

  @override
  Stream<List<Task>> watchAll() => _emptyStream<Task>(onCancel);
}

class _CountingEventRepository extends FakeEventRepository {
  _CountingEventRepository(this.onCancel);

  final void Function() onCancel;

  @override
  Stream<List<Event>> watchAll() => _emptyStream<Event>(onCancel);
}

class _CountingAreaRepository extends FakeAreaRepository {
  _CountingAreaRepository(this.onCancel);

  final void Function() onCancel;

  @override
  Stream<List<Area>> watchAll() => _emptyStream<Area>(onCancel);
}

Stream<List<T>> _emptyStream<T>(void Function() onCancel) {
  late StreamController<List<T>> controller;
  controller = StreamController<List<T>>(
    onListen: () => controller.add(const []),
    onCancel: () async => onCancel(),
  );
  return controller.stream;
}