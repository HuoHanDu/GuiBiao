/// **迁移机制的测试**（规格 §9.3 的落地证据）。
///
/// 光有 `onUpgrade` 方法不算有迁移机制。真正的机制是这三件事一起成立：
/// 1. `drift_schemas/drift_schema_v1.json` 是**已发布结构**的快照（`dart run drift_dev schema dump` 产出）；
/// 2. 每个版本都能从旧快照**重建**（`dart run drift_dev schema generate` 产出的 `generated_migrations/`）；
/// 3. 有一组会跑的测试，把"当前代码的 schema"和"历史快照"对齐校验。
///
/// 因此：**以后改表结构，必须 schemaVersion +1、补 onUpgrade 步骤、重新 dump 快照**，
/// 否则这个测试会红——这就是它存在的意义。
library;

// 新路径：drift_dev 已弃用 `api/migrations.dart`，原生平台用 migrations_native。
import 'package:drift_dev/api/migrations_native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';

import '../generated_migrations/schema.dart';

void main() {
  late SchemaVerifier verifier;

  setUpAll(() {
    verifier = SchemaVerifier(GeneratedHelper());
  });

  test('当前 schema 与 v1 快照一致（未升版本却偷偷改表 → 此测试失败）', () async {
    final connection = await verifier.startAt(1);
    final db = GuiBiaoDatabase(connection, seedDefaultAreas: false);
    addTearDown(db.close);

    // 从 v1 快照建库并校验到 expectedVersion：结构不一致会直接抛错。
    await verifier.migrateAndValidate(db, 1);
  });

  test('v1 快照包含五张表与统一软删除字段', () async {
    final connection = await verifier.startAt(1);
    final db = GuiBiaoDatabase(connection, seedDefaultAreas: false);
    addTearDown(db.close);

    final tables = await db
        .customSelect("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .get();
    final names = tables.map((r) => r.read<String>('name')).toList();
    expect(names, containsAll(['areas', 'events', 'settings', 'sync_states', 'tasks']));

    final cols = await db.customSelect('PRAGMA table_info(tasks)').get();
    final colNames = cols.map((r) => r.read<String>('name')).toSet();
    expect(
      colNames,
      containsAll([
        'id',
        'created_at_us',
        'updated_at_us',
        'deleted_at_us',
        'title',
        'area_id',
        'due_at_us',
        'estimate_min',
        'is_hard',
      ]),
    );
  });

  test('代码的 schemaVersion 必须已存在于快照里（升版本却没 dump 快照 → 失败）', () async {
    final connection = await verifier.startAt(1);
    final db = GuiBiaoDatabase(connection, seedDefaultAreas: false);
    addTearDown(db.close);

    expect(
      GeneratedHelper.versions,
      contains(db.schemaVersion),
      reason: '升了 schemaVersion 但没跑 `dart run drift_dev schema dump`，'
          '旧版本就无法重建，迁移测试形同虚设',
    );
  });
}
