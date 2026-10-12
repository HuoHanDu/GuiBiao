/// 任务仓储的 drift 实现。
library;

import 'package:drift/drift.dart';

import '../../domain/entities.dart';
import '../../domain/repositories.dart';
import '../db/database.dart';
import '../db/mappers.dart';
import '../db/time_codec.dart';
import '../db/write_clock.dart';
import '../ids.dart';
import '../sync/sync_state_store.dart';

class DriftTaskRepository implements TaskRepository {
  DriftTaskRepository(
    this._db,
    this._writeClock, {
    IdGenerator? idGenerator,
  })  : _idGenerator = idGenerator ?? newId,
        _syncState = SyncStateStore(_db);

  final GuiBiaoDatabase _db;
  final WriteClock _writeClock;
  final IdGenerator _idGenerator;
  final SyncStateStore _syncState;

  /// 全序排序：截止 → sortKey → id（避免同刻条目顺序随机跳动）。
  List<OrderingTerm Function($TasksTable)> get _order => [
        (t) => OrderingTerm.asc(t.dueAtUs),
        (t) => OrderingTerm.asc(t.sortKey),
        (t) => OrderingTerm.asc(t.id),
      ];

  @override
  Stream<List<Task>> watchAll() {
    final query = _db.select(_db.tasks)
      ..where((t) => t.deletedAtUs.isNull())
      ..orderBy(_order);
    return query.watch().map(
          (rows) => rows.map(taskFromRow).toList(growable: false),
        );
  }

  @override
  Future<List<Task>> listAll() async {
    final query = _db.select(_db.tasks)
      ..where((t) => t.deletedAtUs.isNull())
      ..orderBy(_order);
    final rows = await query.get();
    return rows.map(taskFromRow).toList(growable: false);
  }

  @override
  Future<Task?> findById(String id) async {
    final row = await (_db.select(_db.tasks)
          ..where((t) => t.id.equals(id) & t.deletedAtUs.isNull()))
        .getSingleOrNull();
    return row == null ? null : taskFromRow(row);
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
    final trimmed = title.trim();
    if (trimmed.isEmpty) {
      throw ArgumentError.value(title, 'title', '任务标题不能为空');
    }
    if (estimateMin != null && estimateMin <= 0) {
      throw ArgumentError.value(estimateMin, 'estimateMin', '预估工时必须为正数分钟');
    }
    final now = _writeClock.now();
    final task = Task(
      id: _idGenerator(),
      createdAt: now,
      updatedAt: now,
      title: trimmed,
      areaId: areaId,
      dueAt: dueAt?.toUtc(),
      estimateMin: estimateMin,
      isHard: isHard,
      priority: priority,
      note: note,
    );
    await _db.into(_db.tasks).insert(taskToCompanion(task));
    await _syncState.markDirty(now);
    return task;
  }

  @override
  Future<void> update(Task task) async {
    final now = _writeClock.now();
    await (_db.update(_db.tasks)..where((t) => t.id.equals(task.id)))
        .write(taskToCompanion(task.copyWith(updatedAt: now)));
    await _syncState.markDirty(now);
  }

  @override
  Future<void> setCompleted(String taskId, {required bool completed}) async {
    final now = _writeClock.now();
    await (_db.update(_db.tasks)..where((t) => t.id.equals(taskId))).write(
      TasksCompanion(
        completedAtUs: Value(completed ? toUsRequired(now) : null),
        updatedAtUs: Value(toUsRequired(now)),
      ),
    );
    await _syncState.markDirty(now);
  }

  @override
  Future<void> softDelete(String taskId) async {
    final now = _writeClock.now();
    final stamp = toUsRequired(now);
    await (_db.update(_db.tasks)..where((t) => t.id.equals(taskId))).write(
      TasksCompanion(
        deletedAtUs: Value(stamp),
        updatedAtUs: Value(stamp),
      ),
    );
    await _syncState.markDirty(now);
  }
}
