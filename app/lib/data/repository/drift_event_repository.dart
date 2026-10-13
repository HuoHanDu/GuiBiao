/// 日程仓储的 drift 实现。
library;

import 'package:drift/drift.dart';

import '../../domain/day_boundary.dart';
import '../../domain/entities.dart';
import '../../domain/repositories.dart';
import '../db/database.dart';
import '../db/mappers.dart';
import '../db/time_codec.dart';
import '../db/write_clock.dart';
import '../ids.dart';
import '../sync/sync_state_store.dart';

class DriftEventRepository implements EventRepository {
  DriftEventRepository(
    this._db,
    this._writeClock, {
    IdGenerator? idGenerator,
  })  : _idGenerator = idGenerator ?? newId,
        _syncState = SyncStateStore(_db);

  final GuiBiaoDatabase _db;
  final WriteClock _writeClock;
  final IdGenerator _idGenerator;
  final SyncStateStore _syncState;

  @override
  Stream<List<Event>> watchIntersecting(DayKey day) {
    return _intersectingQuery(day).watch().map(
          (rows) => rows.map(eventFromRow).toList(growable: false),
        );
  }

  @override
  Stream<List<Event>> watchAll() {
    // 月/年视图要一次拿到整段范围（见 domain/calendar_feed.dart），
    // 按天各查一次会有几十次查询。
    final query = _db.select(_db.events)
      ..where((t) => t.deletedAtUs.isNull())
      ..orderBy([
        (t) => OrderingTerm.asc(t.startAtUs),
        (t) => OrderingTerm.asc(t.id),
      ]);
    return query.watch().map(
          (rows) => rows.map(eventFromRow).toList(growable: false),
        );
  }

  @override
  Future<List<Event>> listIntersecting(DayKey day) async {
    final rows = await _intersectingQuery(day).get();
    return rows.map(eventFromRow).toList(growable: false);
  }

  /// 与 `[day.startUtc, day.endUtc)` **相交**的日程。
  ///
  /// 相交而不是"起点在当天"：一个 23:30–01:00 的跨天块必须同时出现在两天里。
  /// 时间列是整数微秒，整数比较就是时间比较（见 time_codec.dart）。
  SimpleSelectStatement<$EventsTable, EventRow> _intersectingQuery(DayKey day) {
    final dayStart = toUsRequired(day.startUtc);
    final dayEnd = toUsRequired(day.endUtc);
    return _db.select(_db.events)
      ..where((t) =>
          t.deletedAtUs.isNull() &
          t.startAtUs.isSmallerThanValue(dayEnd) &
          t.endAtUs.isBiggerThanValue(dayStart))
      ..orderBy([
        (t) => OrderingTerm.asc(t.startAtUs),
        (t) => OrderingTerm.asc(t.id),
      ]);
  }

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
    final trimmed = title.trim();
    if (trimmed.isEmpty) {
      throw ArgumentError.value(title, 'title', '日程标题不能为空');
    }
    final start = startAt.toUtc();
    final end = endAt.toUtc();
    if (!end.isAfter(start)) {
      throw ArgumentError.value(endAt, 'endAt', '日程结束时间必须晚于开始时间');
    }
    final now = _writeClock.now();
    final event = Event(
      id: _idGenerator(),
      createdAt: now,
      updatedAt: now,
      title: trimmed,
      startAt: start,
      endAt: end,
      areaId: areaId,
      location: location,
      isHard: isHard,
      note: note,
    );
    await _db.into(_db.events).insert(eventToCompanion(event));
    await _syncState.markDirty(now);
    return event;
  }

  @override
  Future<void> update(Event event) async {
    if (!event.endAt.isAfter(event.startAt)) {
      throw ArgumentError.value(event.endAt, 'endAt', '日程结束时间必须晚于开始时间');
    }
    final now = _writeClock.now();
    await (_db.update(_db.events)..where((t) => t.id.equals(event.id)))
        .write(eventToCompanion(event.copyWith(updatedAt: now)));
    await _syncState.markDirty(now);
  }

  @override
  Future<void> softDelete(String eventId) async {
    final now = _writeClock.now();
    final stamp = toUsRequired(now);
    await (_db.update(_db.events)..where((t) => t.id.equals(eventId))).write(
      EventsCompanion(
        deletedAtUs: Value(stamp),
        updatedAtUs: Value(stamp),
      ),
    );
    await _syncState.markDirty(now);
  }
}
