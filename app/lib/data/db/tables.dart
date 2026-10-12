/// drift 表定义（数据层，**唯一允许依赖 drift 的地方之一**）。
///
/// 约定与理由：
/// - 每张表都有 `id / created_at_us / updated_at_us / deleted_at_us`（规格 §9.3 统一软删除）；
/// - **所有时间列都是 `IntColumn`，存 UTC 微秒**（`*_us` 后缀即"unit = microseconds"）——
///   理由见 `time_codec.dart` 顶部与 `docs/adr/0003-时间列存整数微秒.md`：
///   drift 的文本时间非定宽，字典序会和时间序不一致，导致区间查询静默出错；
/// - 生成的 row 类统一重命名为 `XxxRow`（`@DataClassName`），避免与 `lib/domain/entities.dart`
///   里的领域实体（`Area` / `Task` / `Event`）重名——分层纪律要求两者是不同类型；
/// - **不声明任何外键约束**：本项目一律软删除 + 墓碑，`ON DELETE SET NULL` 这类规则既不会被
///   触发（行还在，只是 `deleted_at` 非空），又会在同步合并时和"上游顺序"打架。
///   "领域删除 → 条目回未归类"由仓储层在一个事务里显式完成（D-2⑤）。
library;

import 'package:drift/drift.dart';

/// 统一软删除四件套（规格 §9.3）。时间列一律 UTC 微秒整数。
mixin SoftDeleteColumns on Table {
  TextColumn get id => text()();
  IntColumn get createdAtUs => integer()();
  IntColumn get updatedAtUs => integer()();
  IntColumn get deletedAtUs => integer().nullable()();

  @override
  Set<Column> get primaryKey => {id};
}

/// 领域（用户自定义表，D-2）。
@DataClassName('AreaRow')
class Areas extends Table with SoftDeleteColumns {
  TextColumn get name => text().withLength(min: 1, max: 64)();

  /// 领域色 `0xAARRGGBB`。**颜色是语义不是装饰**（规格 §18.3 V-2）。
  IntColumn get colorArgb => integer().nullable()();

  IntColumn get sortKey => integer().withDefault(const Constant(0))();

  /// 是否出厂默认建议项（用户可全部改掉，D-2②）。
  BoolColumn get isDefault => boolean().withDefault(const Constant(false))();
}

/// 任务（规格 §9.3）。
@DataClassName('TaskRow')
class Tasks extends Table with SoftDeleteColumns {
  TextColumn get title => text().withLength(min: 1, max: 512)();

  /// **允许为空**：空 = 未归类（收集箱），不强迫分类（D-2③）。
  TextColumn get areaId => text().nullable()();

  /// 截止时刻（UTC 微秒）。为空 = 没有截止时间。
  IntColumn get dueAtUs => integer().nullable()();

  /// 预估工时（分钟）。
  IntColumn get estimateMin => integer().nullable()();

  /// `true` = 必须做（硬约束）；`false` = 想做（软目标）。
  BoolColumn get isHard => boolean().withDefault(const Constant(false))();

  IntColumn get priority => integer().withDefault(const Constant(0))();

  /// 完成时刻（UTC 微秒）。为空 = 未完成。
  IntColumn get completedAtUs => integer().nullable()();

  TextColumn get note => text().nullable()();

  IntColumn get sortKey => integer().withDefault(const Constant(0))();
}

/// 日程：有起止时间的时间块。
@DataClassName('EventRow')
class Events extends Table with SoftDeleteColumns {
  TextColumn get title => text().withLength(min: 1, max: 512)();

  IntColumn get startAtUs => integer()();
  IntColumn get endAtUs => integer()();

  TextColumn get areaId => text().nullable()();
  TextColumn get location => text().nullable()();
  BoolColumn get isHard => boolean().withDefault(const Constant(false))();
  TextColumn get note => text().nullable()();
}

/// 同步状态（哑管道同步用，规格 §9.3 / §11）。
///
/// 单用户单行，`id` 固定为 `'local'`。**这里绝不存凭据**：
/// 端点/bucket/AK/SK 走本机安全存储（AGENTS.md §2.3），只有非敏感的 ETag 与版本号落库。
@DataClassName('SyncStateRow')
class SyncStates extends Table {
  TextColumn get id => text()();

  IntColumn get localVersion => integer().withDefault(const Constant(0))();

  IntColumn get remoteVersion => integer().nullable()();

  /// 上次拿到的远端 ETag，用于 `If-Match` 条件写（D-6）。
  TextColumn get remoteEtag => text().nullable()();

  BoolColumn get dirty => boolean().withDefault(const Constant(false))();

  IntColumn get lastSyncedAtUs => integer().nullable()();

  /// 本机设备标识（数据包里带，便于将来合并时区分来源）。
  TextColumn get deviceId => text().nullable()();

  @override
  Set<Column> get primaryKey => {id};
}

/// 设置项（键值对）。
///
/// 存在的理由在规格里有据：D-3 要求晨报/晚报时刻是**配置项存在设置里**（默认 07:00 / 22:30，
/// 可改可关），M0 还需要存非敏感的同步端点/bucket 名称。**敏感值不进这张表。**
@DataClassName('SettingRow')
class Settings extends Table {
  TextColumn get key => text()();
  TextColumn get value => text()();

  IntColumn get updatedAtUs => integer()();

  @override
  Set<Column> get primaryKey => {key};
}
