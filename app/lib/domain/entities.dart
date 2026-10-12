/// 圭表领域实体（**纯 Dart**）。
///
/// 分层纪律（AGENTS.md §5、ADR-0001）：本目录不得 import Flutter、drift 或任何平台 API；
/// `test/architecture_test.dart` 会机械检查这一点。
///
/// 时间约定（规格 §9.3）：领域内所有时刻**一律是 UTC**，展示时才转本地；
/// "一天"的边界由 [DayKey] 按 `Asia/Shanghai` 的本地日切，不能用 UTC 00:00。
library;

import 'day_boundary.dart';

/// 每张表都有的四个字段：`id` / `created_at` / `updated_at` / `deleted_at`（规格 §9.3）。
///
/// [deletedAt] 即"墓碑"（tombstone）：删除永远是打标记，不做物理删除，
/// 否则同步时已删记录会"复活"（规格 §11.2）。
abstract class Entity {
  const Entity({
    required this.id,
    required this.createdAt,
    required this.updatedAt,
    this.deletedAt,
  });

  final String id;
  final DateTime createdAt;
  final DateTime updatedAt;
  final DateTime? deletedAt;

  bool get isDeleted => deletedAt != null;
}

/// 领域（Area）——**用户自定义的表**，不是枚举常量（规格 §17 D-2①）。
///
/// 删除领域时其条目回到"未归类"，**不级联删除**（D-2⑤）。
class Area extends Entity {
  const Area({
    required super.id,
    required super.createdAt,
    required super.updatedAt,
    super.deletedAt,
    required this.name,
    this.colorArgb,
    this.sortKey = 0,
    this.isDefault = false,
  });

  final String name;

  /// 领域色，`0xAARRGGBB`。领域色是**语义色**（规格 §18.3 V-2），不是装饰。
  final int? colorArgb;

  final int sortKey;

  /// 是否是出厂默认建议项（学业 / 考研 / 个人提升 / 创业公司 / 个人项目 / 生活）。
  final bool isDefault;

  Area copyWith({
    String? name,
    Object? colorArgb = _sentinel,
    int? sortKey,
    bool? isDefault,
    DateTime? updatedAt,
    Object? deletedAt = _sentinel,
  }) {
    return Area(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      deletedAt: deletedAt == _sentinel ? this.deletedAt : deletedAt as DateTime?,
      name: name ?? this.name,
      colorArgb: colorArgb == _sentinel ? this.colorArgb : colorArgb as int?,
      sortKey: sortKey ?? this.sortKey,
      isDefault: isDefault ?? this.isDefault,
    );
  }
}

/// 任务（Task）：可勾选、有截止与预估工时的工作单元（规格 §9.3）。
class Task extends Entity {
  const Task({
    required super.id,
    required super.createdAt,
    required super.updatedAt,
    super.deletedAt,
    required this.title,
    this.areaId,
    this.dueAt,
    this.estimateMin,
    this.isHard = false,
    this.priority = 0,
    this.completedAt,
    this.note,
    this.sortKey = 0,
  });

  final String title;

  /// 所属领域。**允许为空**：空 = 未归类（收集箱），不强迫分类（D-2③）。
  final String? areaId;

  /// 截止时刻（UTC）。为空表示这件事没有截止时间。
  final DateTime? dueAt;

  /// 预估工时（分钟）。热力图的"计划投入"将来取它（规格 §10.2）。
  final int? estimateMin;

  /// `true` = "必须做"（课程/作业截止/考试这类硬约束）；`false` = "想做"。
  /// 两者必须在视图里一眼可分（规格 §3 需求 1 补充点 1）。
  final bool isHard;

  final int priority;

  /// 完成时刻（UTC）。为空 = 未完成。注意"完成"与"删除"是两回事。
  final DateTime? completedAt;

  final String? note;
  final int sortKey;

  bool get isCompleted => completedAt != null;

  /// 任务是否已经过了它的截止日（按 China 日界判断），且未完成。
  /// 逾期条目不该自动滚进今日计划——那是 M1 的"待安排"（规格 §3 需求 1 补充点 2）。
  bool isOverdueOn(DayKey today) {
    final due = dueAt;
    if (due == null || isCompleted || isDeleted) {
      return false;
    }
    return DayKey.of(due).compareTo(today) < 0;
  }

  Task copyWith({
    String? title,
    Object? areaId = _sentinel,
    Object? dueAt = _sentinel,
    Object? estimateMin = _sentinel,
    bool? isHard,
    int? priority,
    Object? completedAt = _sentinel,
    Object? note = _sentinel,
    int? sortKey,
    DateTime? updatedAt,
    Object? deletedAt = _sentinel,
  }) {
    return Task(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      deletedAt: deletedAt == _sentinel ? this.deletedAt : deletedAt as DateTime?,
      title: title ?? this.title,
      areaId: areaId == _sentinel ? this.areaId : areaId as String?,
      dueAt: dueAt == _sentinel ? this.dueAt : dueAt as DateTime?,
      estimateMin:
          estimateMin == _sentinel ? this.estimateMin : estimateMin as int?,
      isHard: isHard ?? this.isHard,
      priority: priority ?? this.priority,
      completedAt:
          completedAt == _sentinel ? this.completedAt : completedAt as DateTime?,
      note: note == _sentinel ? this.note : note as String?,
      sortKey: sortKey ?? this.sortKey,
    );
  }
}

/// 日程（Event）：**有起止时间的时间块**（会议/考试/约）。规格 §9.1。
class Event extends Entity {
  const Event({
    required super.id,
    required super.createdAt,
    required super.updatedAt,
    super.deletedAt,
    required this.title,
    required this.startAt,
    required this.endAt,
    this.areaId,
    this.location,
    this.isHard = false,
    this.note,
  });

  final String title;

  /// 起止时刻（UTC）。日程上时间网格的前提就是这两个字段。
  final DateTime startAt;
  final DateTime endAt;

  /// 允许为空（未归类），语义同 [Task.areaId]。
  final String? areaId;
  final String? location;
  final bool isHard;
  final String? note;

  Duration get duration => endAt.difference(startAt);

  Event copyWith({
    String? title,
    DateTime? startAt,
    DateTime? endAt,
    Object? areaId = _sentinel,
    Object? location = _sentinel,
    bool? isHard,
    Object? note = _sentinel,
    DateTime? updatedAt,
    Object? deletedAt = _sentinel,
  }) {
    return Event(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      deletedAt: deletedAt == _sentinel ? this.deletedAt : deletedAt as DateTime?,
      title: title ?? this.title,
      startAt: startAt ?? this.startAt,
      endAt: endAt ?? this.endAt,
      areaId: areaId == _sentinel ? this.areaId : areaId as String?,
      location: location == _sentinel ? this.location : location as String?,
      isHard: isHard ?? this.isHard,
      note: note == _sentinel ? this.note : note as String?,
    );
  }
}

/// `copyWith` 用来区分"参数没传"与"显式传 null"的哨兵值。
const Object _sentinel = Object();
