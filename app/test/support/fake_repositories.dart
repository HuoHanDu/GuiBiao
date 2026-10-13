/// 内存假仓储：让界面与领域流能在**不碰数据库**的情况下被驱动。
///
/// 它们实现的是 `lib/domain/repositories.dart` 里的**接口**——这正是分层带来的好处：
/// 界面测试不需要 drift、不需要真实文件、不需要平台插件。
///
/// ⚠️ 实现上的一个坑（踩过，留在这里当路标）：**不要用 `async*` + `await for` 写 watch 流**。
/// 生成器挂在 `await for` 上时，`subscription.cancel()` 不会被及时打断，`cancel()` 的 Future
/// 永不完成——表现为测试**静默卡到 30 秒超时**。下面用 StreamController 转发，取消是干净的。
library;

import 'dart:async';

import 'package:guibiao/domain/day_boundary.dart';
import 'package:guibiao/domain/entities.dart';
import 'package:guibiao/domain/repositories.dart';

DateTime _stamp = DateTime.utc(2026, 10, 13);

DateTime _nextStamp() => _stamp = _stamp.add(const Duration(microseconds: 1));

/// 一张可订阅的内存表：订阅时先推当前快照，之后每次 [changes] 有事件就再推一次。
///
/// [snapshot] 每次重新求值，所以"按天过滤"这类视图也能用同一套机制。
Stream<List<T>> _watchTable<T>({
  required List<T> Function() snapshot,
  required Stream<void> changes,
}) {
  late StreamController<List<T>> controller;
  StreamSubscription<void>? inner;
  controller = StreamController<List<T>>(
    onListen: () {
      controller.add(snapshot());
      inner = changes.listen((_) => controller.add(snapshot()));
    },
    onCancel: () async {
      await inner?.cancel();
      inner = null;
    },
  );
  return controller.stream;
}

class FakeTaskRepository implements TaskRepository {
  final List<Task> rows = <Task>[];
  final StreamController<void> _changes = StreamController<void>.broadcast();
  var _seq = 0;

  List<Task> get _live =>
      rows.where((t) => !t.isDeleted).toList(growable: false);

  @override
  Stream<List<Task>> watchAll() =>
      _watchTable(snapshot: () => _live, changes: _changes.stream);

  @override
  Future<List<Task>> listAll() async => _live;

  @override
  Future<Task?> findById(String id) async {
    for (final row in rows) {
      if (row.id == id && !row.isDeleted) {
        return row;
      }
    }
    return null;
  }

  @override
  Future<Task> create({
    required String title,
    String? areaId,
    DateTime? dueAt,
    int? estimateMin,
    bool isHard = false,
    int priority = 0,
    String? note,
  }) async {
    final now = _nextStamp();
    final task = Task(
      id: 'task-${++_seq}',
      createdAt: now,
      updatedAt: now,
      title: title.trim(),
      areaId: areaId,
      dueAt: dueAt?.toUtc(),
      estimateMin: estimateMin,
      isHard: isHard,
      priority: priority,
      note: note,
    );
    rows.add(task);
    _changes.add(null);
    return task;
  }

  @override
  Future<void> update(Task task) async {
    final index = rows.indexWhere((t) => t.id == task.id);
    if (index >= 0) {
      rows[index] = task.copyWith(updatedAt: _nextStamp());
      _changes.add(null);
    }
  }

  @override
  Future<void> setCompleted(String taskId, {required bool completed}) async {
    final index = rows.indexWhere((t) => t.id == taskId);
    if (index >= 0) {
      rows[index] = rows[index].copyWith(
        completedAt: completed ? _nextStamp() : null,
        updatedAt: _nextStamp(),
      );
      _changes.add(null);
    }
  }

  @override
  Future<void> softDelete(String taskId) async {
    final index = rows.indexWhere((t) => t.id == taskId);
    if (index >= 0) {
      rows[index] = rows[index].copyWith(deletedAt: _nextStamp());
      _changes.add(null);
    }
  }
}

class FakeEventRepository implements EventRepository {
  final List<Event> rows = <Event>[];
  final StreamController<void> _changes = StreamController<void>.broadcast();
  var _seq = 0;

  List<Event> _intersecting(DayKey day) => rows
      .where((e) =>
          !e.isDeleted &&
          e.startAt.isBefore(day.endUtc) &&
          e.endAt.isAfter(day.startUtc))
      .toList(growable: false);

  @override
  Stream<List<Event>> watchIntersecting(DayKey day) => _watchTable(
        snapshot: () => _intersecting(day),
        changes: _changes.stream,
      );

  @override
  Stream<List<Event>> watchAll() => _watchTable(
        snapshot: () => rows.where((e) => !e.isDeleted).toList(growable: false),
        changes: _changes.stream,
      );

  @override
  Future<List<Event>> listIntersecting(DayKey day) async => _intersecting(day);

  @override
  Future<Event> create({
    required String title,
    required DateTime startAt,
    required DateTime endAt,
    String? areaId,
    String? location,
    bool isHard = false,
    String? note,
  }) async {
    final now = _nextStamp();
    final event = Event(
      id: 'event-${++_seq}',
      createdAt: now,
      updatedAt: now,
      title: title.trim(),
      startAt: startAt.toUtc(),
      endAt: endAt.toUtc(),
      areaId: areaId,
      location: location,
      isHard: isHard,
      note: note,
    );
    rows.add(event);
    _changes.add(null);
    return event;
  }

  @override
  Future<void> update(Event event) async {
    final index = rows.indexWhere((e) => e.id == event.id);
    if (index >= 0) {
      rows[index] = event.copyWith(updatedAt: _nextStamp());
      _changes.add(null);
    }
  }

  @override
  Future<void> softDelete(String eventId) async {
    final index = rows.indexWhere((e) => e.id == eventId);
    if (index >= 0) {
      rows[index] = rows[index].copyWith(deletedAt: _nextStamp());
      _changes.add(null);
    }
  }
}

class FakeAreaRepository implements AreaRepository {
  final List<Area> rows = <Area>[];
  final StreamController<void> _changes = StreamController<void>.broadcast();
  var _seq = 0;

  List<Area> get _live =>
      rows.where((a) => !a.isDeleted).toList(growable: false);

  @override
  Stream<List<Area>> watchAll() =>
      _watchTable(snapshot: () => _live, changes: _changes.stream);

  @override
  Future<List<Area>> listAll() async => _live;

  @override
  Future<Area> create({required String name, int? colorArgb}) async {
    final now = _nextStamp();
    final area = Area(
      id: 'area-${++_seq}',
      createdAt: now,
      updatedAt: now,
      name: name.trim(),
      colorArgb: colorArgb,
      sortKey: rows.length,
    );
    rows.add(area);
    _changes.add(null);
    return area;
  }

  @override
  Future<void> update(Area area) async {
    final index = rows.indexWhere((a) => a.id == area.id);
    if (index >= 0) {
      rows[index] = area.copyWith(updatedAt: _nextStamp());
      _changes.add(null);
    }
  }

  @override
  Future<void> softDelete(String areaId) async {
    final index = rows.indexWhere((a) => a.id == areaId);
    if (index >= 0) {
      rows[index] = rows[index].copyWith(deletedAt: _nextStamp());
      _changes.add(null);
    }
  }
}
