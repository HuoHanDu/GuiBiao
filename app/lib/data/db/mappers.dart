/// 行对象 ↔ 领域实体的映射（数据层）。
///
/// 领域实体与 drift 生成的行对象是**两套类型**（`Task` vs `TaskRow`），这是刻意的：
/// 领域层不该认识 drift 的 `Value`/`Companion`（ADR-0001）。
///
/// 时间在这里完成唯一一次转换：库里整数微秒 ↔ 领域里的 UTC `DateTime`（见 time_codec.dart）。
library;

import 'package:drift/drift.dart';

import '../../domain/entities.dart';
import 'database.dart';
import 'time_codec.dart';

// ── 领域 ────────────────────────────────────────────────────────────────
Area areaFromRow(AreaRow row) => Area(
      id: row.id,
      createdAt: fromUs(row.createdAtUs),
      updatedAt: fromUs(row.updatedAtUs),
      deletedAt: fromUsOrNull(row.deletedAtUs),
      name: row.name,
      colorArgb: row.colorArgb,
      sortKey: row.sortKey,
      isDefault: row.isDefault,
    );

AreasCompanion areaToCompanion(Area area) => AreasCompanion(
      id: Value(area.id),
      createdAtUs: Value(toUsRequired(area.createdAt)),
      updatedAtUs: Value(toUsRequired(area.updatedAt)),
      deletedAtUs: Value(toUs(area.deletedAt)),
      name: Value(area.name),
      colorArgb: Value(area.colorArgb),
      sortKey: Value(area.sortKey),
      isDefault: Value(area.isDefault),
    );

// ── 任务 ────────────────────────────────────────────────────────────────
Task taskFromRow(TaskRow row) => Task(
      id: row.id,
      createdAt: fromUs(row.createdAtUs),
      updatedAt: fromUs(row.updatedAtUs),
      deletedAt: fromUsOrNull(row.deletedAtUs),
      title: row.title,
      areaId: row.areaId,
      dueAt: fromUsOrNull(row.dueAtUs),
      estimateMin: row.estimateMin,
      isHard: row.isHard,
      priority: row.priority,
      completedAt: fromUsOrNull(row.completedAtUs),
      note: row.note,
      sortKey: row.sortKey,
    );

TasksCompanion taskToCompanion(Task task) => TasksCompanion(
      id: Value(task.id),
      createdAtUs: Value(toUsRequired(task.createdAt)),
      updatedAtUs: Value(toUsRequired(task.updatedAt)),
      deletedAtUs: Value(toUs(task.deletedAt)),
      title: Value(task.title),
      areaId: Value(task.areaId),
      dueAtUs: Value(toUs(task.dueAt)),
      estimateMin: Value(task.estimateMin),
      isHard: Value(task.isHard),
      priority: Value(task.priority),
      completedAtUs: Value(toUs(task.completedAt)),
      note: Value(task.note),
      sortKey: Value(task.sortKey),
    );

// ── 日程 ────────────────────────────────────────────────────────────────
Event eventFromRow(EventRow row) => Event(
      id: row.id,
      createdAt: fromUs(row.createdAtUs),
      updatedAt: fromUs(row.updatedAtUs),
      deletedAt: fromUsOrNull(row.deletedAtUs),
      title: row.title,
      startAt: fromUs(row.startAtUs),
      endAt: fromUs(row.endAtUs),
      areaId: row.areaId,
      location: row.location,
      isHard: row.isHard,
      note: row.note,
    );

EventsCompanion eventToCompanion(Event event) => EventsCompanion(
      id: Value(event.id),
      createdAtUs: Value(toUsRequired(event.createdAt)),
      updatedAtUs: Value(toUsRequired(event.updatedAt)),
      deletedAtUs: Value(toUs(event.deletedAt)),
      title: Value(event.title),
      startAtUs: Value(toUsRequired(event.startAt)),
      endAtUs: Value(toUsRequired(event.endAt)),
      areaId: Value(event.areaId),
      location: Value(event.location),
      isHard: Value(event.isHard),
      note: Value(event.note),
    );
