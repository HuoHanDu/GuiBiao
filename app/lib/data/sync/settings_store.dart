/// 设置存取（`settings` 表的键值对）。
///
/// **只放非敏感值**：端点、桶名、对象键、区域、将来的晨报/晚报时刻（D-3）。
/// 凭据一律走 [SecretStore]（AGENTS.md §2.3）。
library;

import 'package:drift/drift.dart';

import '../db/database.dart';
import '../db/time_codec.dart';
import '../db/write_clock.dart';

/// 已知的设置键（集中定义，避免拼错字符串导致的"设置了但读不到"）。
abstract final class SettingKeys {
  static const String syncEndpoint = 'sync.endpoint';
  static const String syncBucket = 'sync.bucket';
  static const String syncObjectKey = 'sync.objectKey';
  static const String syncRegion = 'sync.region';
}

class SettingsStore {
  SettingsStore(this._db, this._writeClock);

  final GuiBiaoDatabase _db;
  final WriteClock _writeClock;

  Future<String?> get(String key) async {
    final row = await (_db.select(_db.settings)
          ..where((t) => t.key.equals(key)))
        .getSingleOrNull();
    return row?.value;
  }

  Future<void> set(String key, String value) async {
    await _db.into(_db.settings).insertOnConflictUpdate(
          SettingsCompanion(
            key: Value(key),
            value: Value(value),
            updatedAtUs: Value(toUsRequired(_writeClock.now())),
          ),
        );
  }

  Future<void> remove(String key) async {
    await (_db.delete(_db.settings)..where((t) => t.key.equals(key))).go();
  }

  Future<Map<String, String>> all() async {
    final rows = await _db.select(_db.settings).get();
    return {for (final row in rows) row.key: row.value};
  }
}
