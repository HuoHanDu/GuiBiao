/// 日历投影（**纯 Dart**，规格 §9.2 + ADR-0001）。
///
/// 日历**只渲染 [CalendarEntry]**，不直接认 [Task] / [Event] / `CourseSession`。
/// 将来加"考试倒计时""习惯打卡"这类新东西时，只需新增一个投影函数，日历一行都不用改。
///
/// **边界（D-9）**：这是**代码内部的可维护性约定**，**不是插件 API 的雏形**，
/// 因此不预留插件注册表、权限模型或沙箱。
library;

import 'entities.dart';

/// 投影来源的类型。渲染层据此决定图标/勾选行为，而不是去判断具体实体类。
enum CalendarEntryKind {
  /// 日程（有起止时间的时间块）。
  event,

  /// 任务（可能只有截止时间）。
  task,
}

/// 日历与列表共用的渲染投影。
class CalendarEntry {
  const CalendarEntry({
    required this.sourceId,
    required this.kind,
    required this.title,
    this.startAt,
    this.endAt,
    this.anchorAt,
    this.areaId,
    this.areaColorArgb,
    this.isHard = false,
    this.isCompleted = false,
    this.isCheckable = false,
    this.location,
  });

  /// 投影来源的 id（任务 id 或日程 id）。
  final String sourceId;
  final CalendarEntryKind kind;
  final String title;

  /// 时间块起点（UTC）。**为空 = 不上时间网格**（见 [isTimedBlock]）。
  final DateTime? startAt;

  /// 时间块终点（UTC）。
  final DateTime? endAt;

  /// 排序/分组用的锚点：时间块取 [startAt]，只有截止时间的任务取 `dueAt`。
  final DateTime? anchorAt;

  /// 领域 id。允许为空 = 未归类（D-2③）。渲染层用 [areaColorArgb] 着色。
  final String? areaId;

  /// 解引用后的领域色（`0xAARRGGBB`）。颜色是语义不是装饰（§18.3 V-2）。
  final int? areaColorArgb;

  /// `true` = 硬约束（实色），`false` = 软目标（描边/低饱和）。规格 §3 需求 1 补充点 1。
  final bool isHard;

  final bool isCompleted;

  /// 是否可在日历上直接勾选。
  final bool isCheckable;

  final String? location;

  /// 是否画在时间网格上。**只有日程有时间块**：只有 `due_at` 的任务进待办列表，
  /// 不上网格（决策见 `docs/open-questions.md` OQ-9）。
  bool get isTimedBlock => startAt != null && endAt != null;

  Duration? get duration =>
      (startAt != null && endAt != null) ? endAt!.difference(startAt!) : null;
}

extension EventCalendarProjection on Event {
  /// 日程 → 日历投影。日程天然有时间块。
  CalendarEntry toCalendarEntry({int? areaColorArgb}) => CalendarEntry(
        sourceId: id,
        kind: CalendarEntryKind.event,
        title: title,
        startAt: startAt,
        endAt: endAt,
        anchorAt: startAt,
        areaId: areaId,
        areaColorArgb: areaColorArgb,
        isHard: isHard,
        isCheckable: false,
        location: location,
      );
}

extension TaskCalendarProjection on Task {
  /// 任务 → 日历投影。
  ///
  /// 任务**不产生时间块**（`startAt`/`endAt` 恒为空）：它只有截止时刻或什么都没有。
  /// 因此 `isTimedBlock == false`，时间网格会自然忽略它，待办列表按 [anchorAt] 排序。
  CalendarEntry toCalendarEntry({int? areaColorArgb}) => CalendarEntry(
        sourceId: id,
        kind: CalendarEntryKind.task,
        title: title,
        anchorAt: dueAt,
        areaId: areaId,
        areaColorArgb: areaColorArgb,
        isHard: isHard,
        isCompleted: isCompleted,
        isCheckable: true,
      );
}
