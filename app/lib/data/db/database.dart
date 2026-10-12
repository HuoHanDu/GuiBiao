/// 应用数据库与**迁移机制**（规格 §9.3）。
///
/// 迁移纪律（写进代码，避免以后凭感觉改表）：
/// 1. 改表结构 → `schemaVersion` +1；
/// 2. 在 [GuiBiaoDatabase.migration] 的 `onUpgrade` 里**按版本逐级**加步骤，不许跳级；
/// 3. 跑 `dart run drift_dev schema dump lib/data/db/database.dart drift_schemas/`
///    更新结构快照，并跑 `drift_dev schema generate` + 迁移测试留证据。
///    （快照与迁移测试是"迁移机制真的存在"的证据，不是可选项。）
library;

import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';
import 'package:path_provider/path_provider.dart';
import 'package:uuid/uuid.dart';

import 'tables.dart';
import 'time_codec.dart';

part 'database.g.dart';

/// 出厂默认领域建议（D-2②）。用户可全部改掉；这里的颜色是 M0 占位色，
/// 真正的色板在 M2 做视觉设计时统一确定（规格 §18.5）。
const List<({String name, int colorArgb})> kDefaultAreas = [
  (name: '学业', colorArgb: 0xFF4C6EF5),
  (name: '考研', colorArgb: 0xFF7048E8),
  (name: '个人提升', colorArgb: 0xFF12B886),
  (name: '创业公司', colorArgb: 0xFFE8590C),
  (name: '个人项目', colorArgb: 0xFF1C7ED6),
  (name: '生活', colorArgb: 0xFF868E96),
];

@DriftDatabase(tables: [Areas, Tasks, Events, SyncStates, Settings])
class GuiBiaoDatabase extends _$GuiBiaoDatabase {
  GuiBiaoDatabase(super.e, {this.seedDefaultAreas = true});

  /// 首次建库时是否种入 6 个默认领域建议（D-2②）。
  /// 测试里通常传 `false`：否则每个测试库都凭空多出 6 行，断言会变得难读。
  final bool seedDefaultAreas;

  /// 打开真实的应用数据库。
  ///
  /// 放在 `getApplicationSupportDirectory()`（不是 Documents）：这是应用私有数据，
  /// 不该出现在用户的文档目录里。
  factory GuiBiaoDatabase.open() => GuiBiaoDatabase(_openConnection());

  static QueryExecutor _openConnection() => driftDatabase(
        name: 'guibiao',
        native: const DriftNativeOptions(
          databaseDirectory: getApplicationSupportDirectory,
        ),
      );

  @override
  int get schemaVersion => 1;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (m) async {
          await m.createAll();
          // 显式建索引：所有查询都带 `deleted_at_us is null`，按截止时间排序也很频繁。
          await customStatement(
              'CREATE INDEX IF NOT EXISTS idx_areas_deleted ON areas(deleted_at_us)');
          await customStatement(
              'CREATE INDEX IF NOT EXISTS idx_tasks_deleted ON tasks(deleted_at_us)');
          await customStatement(
              'CREATE INDEX IF NOT EXISTS idx_tasks_due_at ON tasks(due_at_us)');
          await customStatement(
              'CREATE INDEX IF NOT EXISTS idx_events_range ON events(start_at_us, end_at_us)');
          await customStatement(
              'CREATE INDEX IF NOT EXISTS idx_events_deleted ON events(deleted_at_us)');
        },
        onUpgrade: (m, from, to) async {
          // v1 是初始版本，还没有历史包袱。从 v2 起，每个版本在这里加一级步骤。
          throw StateError(
            '缺少 v$from → v$to 的迁移步骤。改表结构时必须：'
            'schemaVersion +1、在此处逐级补步骤、更新 drift_schemas 快照。',
          );
        },
        beforeOpen: (details) async {
          await customStatement('PRAGMA foreign_keys = ON');
          if (details.wasCreated && seedDefaultAreas) {
            await _seedDefaultAreas();
          }
        },
      );

  /// 首次建库时种入 6 个默认领域建议（用户可改名/改色/删除，D-2②）。
  Future<void> _seedDefaultAreas() async {
    final now = toUsRequired(DateTime.now().toUtc());
    const uuid = Uuid();
    await batch((b) {
      for (var i = 0; i < kDefaultAreas.length; i++) {
        final area = kDefaultAreas[i];
        b.insert(
          areas,
          AreasCompanion.insert(
            id: uuid.v4(),
            name: area.name,
            colorArgb: Value(area.colorArgb),
            sortKey: Value(i),
            isDefault: const Value(true),
            createdAtUs: now,
            updatedAtUs: now,
          ),
        );
      }
    });
  }
}
