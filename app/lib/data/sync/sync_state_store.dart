/// 同步状态存储（规格 §9.3 / §11）。
///
/// 单用户单行（`id = 'local'`）。**这里绝不存凭据**：端点 / bucket / AK / SK / 口令
/// 一律走本机安全存储（AGENTS.md §2.3），只有 ETag、版本号、设备标识这类非敏感值落库。
library;

import 'package:drift/drift.dart';

import '../db/database.dart';
import '../db/time_codec.dart';
import '../ids.dart';

/// 本机同步状态行的固定主键。
const String kLocalSyncStateId = 'local';

class SyncStateStore {
  SyncStateStore(this._db);

  final GuiBiaoDatabase _db;

  /// 读取状态行；不存在则创建。
  Future<SyncStateRow> read() async {
    await _ensureRow();
    return (_db.select(_db.syncStates)
          ..where((t) => t.id.equals(kLocalSyncStateId)))
        .getSingle();
  }

  /// 标记"本地有改动，待上传"。
  Future<void> markDirty(DateTime atUtc) async {
    final current = await read();
    await (_db.update(_db.syncStates)
          ..where((t) => t.id.equals(kLocalSyncStateId)))
        .write(SyncStatesCompanion(
      dirty: const Value(true),
      localVersion: Value(current.localVersion + 1),
    ));
  }

  /// 上传成功后：清除脏标记并记下远端版本与 ETag。
  Future<void> recordUploaded({
    required int remoteVersion,
    required String? etag,
    required DateTime atUtc,
  }) async {
    final current = await read();
    await (_db.update(_db.syncStates)
          ..where((t) => t.id.equals(kLocalSyncStateId)))
        .write(SyncStatesCompanion(
      dirty: const Value(false),
      remoteVersion: Value(remoteVersion),
      remoteEtag: Value(etag),
      lastSyncedAtUs: Value(toUsRequired(atUtc)),
      localVersion: Value(current.localVersion + 1),
    ));
  }

  /// 下载并落库后：本地内容与远端一致，所以不脏，只记版本与 ETag。
  Future<void> recordDownloaded({
    required int remoteVersion,
    required String? etag,
    required DateTime atUtc,
  }) =>
      recordUploaded(remoteVersion: remoteVersion, etag: etag, atUtc: atUtc);

  /// 本机设备标识（数据包里带，便于将来区分来源）。首次调用时生成并持久化。
  Future<String> ensureDeviceId({IdGenerator idGenerator = newId}) async {
    final row = await read();
    final existing = row.deviceId;
    if (existing != null && existing.isNotEmpty) {
      return existing;
    }
    final id = idGenerator();
    await (_db.update(_db.syncStates)
          ..where((t) => t.id.equals(kLocalSyncStateId)))
        .write(SyncStatesCompanion(deviceId: Value(id)));
    return id;
  }

  Future<void> _ensureRow() async {
    await _db.into(_db.syncStates).insertOnConflictUpdate(
          SyncStatesCompanion.insert(id: kLocalSyncStateId),
        );
  }
}
