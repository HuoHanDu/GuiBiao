/// 仓储接口（**纯 Dart**，ADR-0001 §2）。
///
/// 领域层只声明"我需要什么"，实现放在 `lib/data/repository/`。
/// 好处：领域的单元测试**不需要数据库、不需要 widget 环境**，纯内存假实现即可。
///
/// 所有实现都必须遵守（规格 §9.3 / §11.2 / §17 D-2）：
/// - 查询一律过滤 `deleted_at is null`；
/// - 删除一律**打墓碑**，不做物理删除（否则同步会复活已删记录，§11.2）；
/// - 写入时 `updated_at` 必须**严格单调递增**（§11.2）；
/// - 领域删除时其条目回到"未归类"，**不级联删除**（D-2⑤）。
///
/// 注意：接口里没有 `Clock`、没有 `atUtc` 参数——时间与 id 由数据层负责，
/// 领域调用方只说"我要建一件事"。
library;

import 'day_boundary.dart';
import 'entities.dart';

/// 领域（Area）仓储。
abstract class AreaRepository {
  /// 按 `sortKey` 排序的全部领域（不含已删除）。
  Stream<List<Area>> watchAll();

  Future<List<Area>> listAll();

  /// 新建领域。名称不能为空。
  Future<Area> create({required String name, int? colorArgb});

  Future<void> update(Area area);

  /// 删除领域：其下条目的 `area_id` 置空（回"未归类"），**不级联删除**（D-2⑤）。
  Future<void> softDelete(String areaId);
}

/// 任务（Task）仓储。
abstract class TaskRepository {
  /// 所有未删除的任务（含已完成）。M0 数据量小，先全量订阅。
  Stream<List<Task>> watchAll();

  Future<List<Task>> listAll();

  Future<Task?> findById(String id);

  /// 新建任务。[areaId] 允许为空 = 未归类（收集箱，D-2③）。
  Future<Task> create({
    required String title,
    String? areaId,
    DateTime? dueAt,
    int? estimateMin,
    bool isHard = false,
    int priority = 0,
    String? note,
  });

  Future<void> update(Task task);

  Future<void> setCompleted(String taskId, {required bool completed});

  /// 打墓碑（30 天内可撤销的语义见规格 §8.3；撤销入口在 M4 的 undo）。
  Future<void> softDelete(String taskId);
}

/// 日程（Event）仓储。
abstract class EventRepository {
  /// 与这一天**相交**的日程（跨天块也要取到，不能只看起点）。
  Stream<List<Event>> watchIntersecting(DayKey day);

  /// 全部日程（未删除）。月/年视图需要跨天取数，不能按天查几十次。
  Stream<List<Event>> watchAll();

  Future<List<Event>> listIntersecting(DayKey day);

  /// 新建日程。`endAt` 必须晚于 `startAt`。
  Future<Event> create({
    required String title,
    required DateTime startAt,
    required DateTime endAt,
    String? areaId,
    String? location,
    bool isHard = false,
    String? note,
  });

  Future<void> update(Event event);

  Future<void> softDelete(String eventId);
}
