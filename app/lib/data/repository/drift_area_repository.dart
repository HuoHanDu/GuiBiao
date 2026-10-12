/// 领域仓储的 drift 实现（D-2 语义的落地点）。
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

class DriftAreaRepository implements AreaRepository {
  DriftAreaRepository(
    this._db,
    this._writeClock, {
    IdGenerator? idGenerator,
  })  : _idGenerator = idGenerator ?? newId,
        _syncState = SyncStateStore(_db);

  final GuiBiaoDatabase _db;
  final WriteClock _writeClock;
  final IdGenerator _idGenerator;
  final SyncStateStore _syncState;

  /// 排序是**全序**：sortKey → createdAt → id。少了最后的 id，两个 sortKey 相同的领域
  /// 之间的顺序就由 SQLite 自己决定，界面上的顺序会随机跳动。
  List<OrderingTerm Function($AreasTable)> get _order => [
        (t) => OrderingTerm.asc(t.sortKey),
        (t) => OrderingTerm.asc(t.createdAtUs),
        (t) => OrderingTerm.asc(t.id),
      ];

  @override
  Stream<List<Area>> watchAll() {
    final query = _db.select(_db.areas)
      ..where((t) => t.deletedAtUs.isNull())
      ..orderBy(_order);
    return query.watch().map(
          (rows) => rows.map(areaFromRow).toList(growable: false),
        );
  }

  @override
  Future<List<Area>> listAll() async {
    final query = _db.select(_db.areas)
      ..where((t) => t.deletedAtUs.isNull())
      ..orderBy(_order);
    final rows = await query.get();
    return rows.map(areaFromRow).toList(growable: false);
  }

  @override
  Future<Area> create({required String name, int? colorArgb}) async {
    final trimmed = name.trim();
    if (trimmed.isEmpty) {
      throw ArgumentError.value(name, 'name', '领域名称不能为空');
    }
    final now = _writeClock.now();
    final area = Area(
      id: _idGenerator(),
      createdAt: now,
      updatedAt: now,
      name: trimmed,
      colorArgb: colorArgb,
    );
    await _db.into(_db.areas).insert(areaToCompanion(area));
    await _syncState.markDirty(now);
    return area;
  }

  @override
  Future<void> update(Area area) async {
    final now = _writeClock.now();
    await (_db.update(_db.areas)..where((t) => t.id.equals(area.id)))
        .write(areaToCompanion(area.copyWith(updatedAt: now)));
    await _syncState.markDirty(now);
  }

  @override
  Future<void> softDelete(String areaId) async {
    final now = _writeClock.now();
    final stamp = toUsRequired(now);
    await _db.transaction(() async {
      // 1) 领域本身打墓碑。
      await (_db.update(_db.areas)..where((t) => t.id.equals(areaId)))
          .write(AreasCompanion(
        deletedAtUs: Value(stamp),
        updatedAtUs: Value(stamp),
      ));

      // 2) D-2⑤：条目**不级联删除**，只回到"未归类"（area_id = null）。
      await (_db.update(_db.tasks)..where((t) => t.areaId.equals(areaId)))
          .write(TasksCompanion(
        areaId: const Value<String?>(null),
        updatedAtUs: Value(stamp),
      ));
      await (_db.update(_db.events)..where((t) => t.areaId.equals(areaId)))
          .write(EventsCompanion(
        areaId: const Value<String?>(null),
        updatedAtUs: Value(stamp),
      ));
    });
    await _syncState.markDirty(now);
  }
}
