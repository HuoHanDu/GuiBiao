/// 待办列表（「今天」视图右栏）。
///
/// 只消费 [CalendarEntry] 投影；分组规则在领域的 [buildTodayBoard] 里，本文件只负责画。
library;

import 'package:flutter/material.dart';

import '../../domain/calendar_entry.dart';
import '../../domain/day_boundary.dart';
import '../../styles/tokens.dart';

/// 分组语气：影响颜色而非布局（颜色即语义，V-2）。
enum TaskGroupTone { normal, urgent, done }

class TaskListGroup {
  const TaskListGroup({
    required this.label,
    required this.entries,
    this.tone = TaskGroupTone.normal,
  });

  final String label;
  final List<CalendarEntry> entries;
  final TaskGroupTone tone;
}

class TaskList extends StatelessWidget {
  const TaskList({
    super.key,
    required this.groups,
    required this.onToggle,
    this.onTap,
  });

  final List<TaskListGroup> groups;
  final void Function(CalendarEntry entry, bool completed) onToggle;
  final void Function(CalendarEntry entry)? onTap;

  @override
  Widget build(BuildContext context) {
    final visible = groups.where((g) => g.entries.isNotEmpty).toList();
    if (visible.isEmpty) {
      // 空状态是"邀请行动"，不是一片空白（设计参考资料没覆盖空状态，这里自己定）。
      return Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Text(
          '今天还没有任何事。\n在上面输入框里敲一件事，回车就记进收集箱。',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.sm,
      ),
      children: [
        for (final group in visible) ...[
          _GroupHeader(group: group),
          for (final entry in group.entries)
            _TaskRow(
              entry: entry,
              tone: group.tone,
              onToggle: onToggle,
              onTap: onTap,
            ),
        ],
      ],
    );
  }
}

class _GroupHeader extends StatelessWidget {
  const _GroupHeader({required this.group});

  final TaskListGroup group;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = switch (group.tone) {
      TaskGroupTone.urgent => AppTokens.of(context).overdue,
      TaskGroupTone.done => AppTokens.of(context).inkTertiary,
      TaskGroupTone.normal => theme.textTheme.bodySmall?.color,
    };
    return Padding(
      padding: const EdgeInsets.only(
        left: AppSpacing.sm,
        right: AppSpacing.sm,
        top: AppSpacing.md,
        bottom: AppSpacing.xs,
      ),
      child: Row(
        children: [
          Text(
            group.label,
            style: theme.textTheme.labelSmall?.copyWith(
              color: color,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(width: AppSpacing.xs),
          Text('${group.entries.length}', style: theme.textTheme.labelSmall),
        ],
      ),
    );
  }
}

class _TaskRow extends StatelessWidget {
  const _TaskRow({
    required this.entry,
    required this.tone,
    required this.onToggle,
    this.onTap,
  });

  final CalendarEntry entry;
  final TaskGroupTone tone;
  final void Function(CalendarEntry entry, bool completed) onToggle;
  final void Function(CalendarEntry entry)? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final done = entry.isCompleted || tone == TaskGroupTone.done;
    final areaColor = entry.areaColorArgb == null
        ? AppTokens.of(context).inkTertiary
        : Color(entry.areaColorArgb!);

    final meta = <String>[
      if (entry.isHard) '必须做',
      if (entry.anchorAt != null) _localHhmm(entry.anchorAt!),
      if (entry.location != null && entry.location!.isNotEmpty)
        entry.location!,
    ];

    return ConstrainedBox(
      // 触达 ≥ 44px（V-6）
      constraints: const BoxConstraints(minHeight: AppSpacing.minTouchTarget),
      child: InkWell(
        onTap: onTap == null ? null : () => onTap!(entry),
        child: Padding(
          padding: const EdgeInsets.only(left: AppSpacing.xxs),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              SizedBox(
                width: AppSpacing.minTouchTarget,
                height: AppSpacing.minTouchTarget,
                child: Checkbox(
                  value: entry.isCompleted,
                  onChanged: entry.isCheckable
                      ? (value) => onToggle(entry, value ?? false)
                      : null,
                ),
              ),
              Container(
                width: AppLayout.areaBarWidth,
                height: AppLayout.areaBarHeight,
                decoration: BoxDecoration(
                  color: areaColor,
                  borderRadius: BorderRadius.circular(AppRadius.sm),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      entry.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        decoration: done ? TextDecoration.lineThrough : null,
                        color: done
                            ? AppTokens.of(context).inkTertiary
                            : theme.textTheme.bodyMedium?.color,
                      ),
                    ),
                    if (meta.isNotEmpty)
                      Text(
                        meta.join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: tone == TaskGroupTone.urgent
                              ? AppTokens.of(context).overdue
                              : null,
                        ),
                      ),
                  ],
                ),
              ),
              if (entry.kind == CalendarEntryKind.event)
                Padding(
                  padding: const EdgeInsets.only(right: AppSpacing.sm),
                  child: Icon(
                    Icons.schedule,
                    size: AppType.body,
                    color: theme.textTheme.bodySmall?.color,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  static String _localHhmm(DateTime utc) {
    final local = utc.toUtc().add(chinaOffset);
    return '${local.hour.toString().padLeft(2, '0')}:'
        '${local.minute.toString().padLeft(2, '0')}';
  }
}
