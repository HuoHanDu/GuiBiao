/// schema 与"迁移机制真的存在"的测试。
///
/// 这里刻意用**原始 SQL** 验证存储形态：光看 Dart 代码看不出 `dateTime()` 到底存成
/// 整数还是文本，而那正是 `build.yaml` 里 `store_date_time_values_as_text: true` 的作用。
library;

import 'package:drift/drift.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/repository/drift_task_repository.dart';

import '../support/test_env.dart';

void main() {
  late GuiBiaoDatabase db;
  late DriftTaskRepository tasks;

  setUp(() {
    db = newTestDb();
    tasks = DriftTaskRepository(db, newTestWriteClock(), idGenerator: sequentialIds('t'));
  });

  tearDown(() async => db.close());

  test('schemaVersion 是 1，五张表都在', () async {
    expect(db.schemaVersion, 1);

    final rows = await db
        .customSelect("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .get();
    final names = rows.map((r) => r.read<String>('name')).toList();
    for (final table in ['areas', 'tasks', 'events', 'settings', 'sync_states']) {
      expect(names, contains(table));
    }
  });

  test('时间列按整数微秒存储（避免 drift 文本时间非定宽导致的排序错误）', () async {
    final due = DateTime.utc(2026, 10, 13, 0, 0, 0);
    await tasks.create(title: 'A', dueAt: due);

    final row = await db
        .customSelect(
            'SELECT typeof(due_at_us) AS t, due_at_us AS v, typeof(updated_at_us) AS ut FROM tasks')
        .getSingle();

    expect(row.read<String>('t'), 'integer');
    expect(row.read<String>('ut'), 'integer');
    expect(row.read<int>('v'), due.microsecondsSinceEpoch);
  });

  test('整数微秒下，排序与时间序一致（含"整秒 vs 带微秒"这个曾出错的用例）', () async {
    // 这三条正是当初用文本存储时被排错的数据：整秒、+1 微秒、+500 毫秒。
    await tasks.create(title: '整秒', dueAt: DateTime.utc(2026, 10, 13, 0, 0, 0));
    await tasks.create(title: '带微秒', dueAt: DateTime.utc(2026, 10, 13, 0, 0, 0, 1));
    await tasks.create(title: '带毫秒', dueAt: DateTime.utc(2026, 10, 13, 0, 0, 0, 500));

    final rows = await db
        .customSelect(
            'SELECT title FROM tasks WHERE deleted_at_us IS NULL ORDER BY due_at_us')
        .get();

    expect(
      rows.map((r) => r.read<String>('title')).toList(),
      ['整秒', '带微秒', '带毫秒'],
      reason: '整数比较必须与时间序一致，否则区间查询会静默漏数据',
    );
  });

  test('updated_at 严格单调递增（§11.2）', () async {
    // 固定时钟下连续创建：若没有 MonotonicStamp，两条的 updated_at 会完全相同。
    final a = await tasks.create(title: 'A');
    final b = await tasks.create(title: 'B');

    expect(b.updatedAt.isAfter(a.updatedAt), isTrue,
        reason: '同一瞬间的两次写入也必须可排序');
  });

  test('索引已建立（软删除过滤与截止排序是查询热点）', () async {
    final rows = await db
        .customSelect(
            "SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%' ORDER BY name")
        .get();
    final names = rows.map((r) => r.read<String>('name')).toList();

    expect(names, contains('idx_tasks_due_at'));
    expect(names, contains('idx_tasks_deleted'));
    expect(names, contains('idx_events_range'));
  });

  test('首次建库种入 6 个默认领域建议，用户可全部改掉（D-2②）', () async {
    final seeded = newTestDb(seedDefaultAreas: true);
    addTearDown(seeded.close);

    final rows = await seeded.select(seeded.areas).get();
    expect(rows.length, kDefaultAreas.length);
    expect(rows.every((r) => r.isDefault), isTrue);
    expect(rows.every((r) => r.deletedAtUs == null), isTrue);
    expect(rows.map((r) => r.name), containsAll(['学业', '考研', '生活']));

    final sorted = rows.map((r) => r.sortKey).toList();
    expect(sorted, orderedEquals(List.generate(rows.length, (i) => i)));
  });

  test('关掉种子时库里就是空的（测试用）', () async {
    final rows = await db.select(db.areas).get();
    expect(rows, isEmpty);
  });

  test('软删除四件套在每张业务表上都存在', () async {
    for (final table in ['areas', 'tasks', 'events']) {
      final cols = await db.customSelect('PRAGMA table_info($table)').get();
      final names = cols.map((r) => r.read<String>('name')).toSet();
      expect(
        names,
        containsAll(['id', 'created_at_us', 'updated_at_us', 'deleted_at_us']),
        reason: '$table 缺少统一软删除字段',
      );
    }
  });

  test('未知版本的升级会显式报错，而不是静默丢数据', () async {
    // v1 是初始版本；未来加表时必须补迁移步骤。这里锁住"不许静默通过"。
    expect(db.schemaVersion, 1);
    expect(
      () => db.migration.onUpgrade(Migrator(db), 1, 2),
      throwsA(isA<StateError>()),
    );
  });
}
