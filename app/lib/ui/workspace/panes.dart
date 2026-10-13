/// 面板（Pane）：工作区里每一格的内容。
///
/// **这不是插件系统**（D-9）：[buildPaneRegistry] 是一张**编译期写死的表**，
/// 不加载外部代码、没有权限模型、没有沙箱。它的价值只是"工作区布局只认 paneId"，
/// 于是加一个新面板不用改布局代码。
library;

import 'package:flutter/material.dart';

import '../../domain/clock.dart';
import '../../domain/day_boundary.dart';
import '../../domain/entities.dart';
import '../../domain/repositories.dart';
import '../../domain/today_board.dart';
import '../../styles/tokens.dart';
import '../settings/sync_settings_dialog.dart';
import '../today/task_list.dart';
import '../today/time_grid.dart';

/// 面板需要的一切（由工作区外壳统一注入）。
class PaneDeps {
  const PaneDeps({
    required this.board,
    required this.tasks,
    required this.events,
    required this.areas,
    required this.clock,
    required this.quickAddController,
    required this.quickAddFocus,
    required this.selectedAreaId,
    required this.onAreaChanged,
    required this.onQuickAdd,
    required this.onNewEvent,
  });

  final TodayBoard board;
  final TaskRepository tasks;
  final EventRepository events;
  final AreaRepository areas;
  final Clock clock;

  // 右下角的"快速添加"面板要用同一套输入状态（避免出现两个互相打架的输入框）
  final TextEditingController quickAddController;
  final FocusNode quickAddFocus;
  final String? selectedAreaId;
  final ValueChanged<String?> onAreaChanged;
  final Future<void> Function(String title) onQuickAdd;
  final Future<void> Function() onNewEvent;
}

/// 一个面板的定义。
class PaneSpec {
  const PaneSpec({
    required this.id,
    required this.title,
    required this.icon,
    required this.builder,
  });

  final String id;
  final String title;
  final IconData icon;
  final Widget Function(BuildContext context, PaneDeps deps) builder;
}

/// 左侧图标功能栏里会出现的面板（按顺序）。
const List<String> kLeftRailPaneIds = ['left.todos'];

/// 面板注册表（编译期常量表）。
List<PaneSpec> buildPaneRegistry() => [
      PaneSpec(
        id: 'left.todos',
        title: '全部待办',
        icon: Icons.checklist_outlined,
        builder: (context, deps) => _LeftTodosPane(deps: deps),
      ),
      PaneSpec(
        id: 'today.timeline',
        title: '时间网格',
        icon: Icons.schedule_outlined,
        builder: (context, deps) => _TimelinePane(deps: deps),
      ),
      PaneSpec(
        id: 'today.tasks',
        title: '待办',
        icon: Icons.format_list_bulleted_outlined,
        builder: (context, deps) => _TodayTasksPane(deps: deps),
      ),
      PaneSpec(
        id: 'right.quickadd',
        title: '快速添加',
        icon: Icons.add_circle_outline,
        builder: (context, deps) => _QuickAddPane(deps: deps),
      ),
      PaneSpec(
        id: 'right.ai',
        title: 'AI 助手',
        icon: Icons.auto_awesome_outlined,
        builder: (context, deps) => const _AiPlaceholderPane(),
      ),
    ];

/// 注册表的已知面板 id 集合（布局解析时用来剔除已下线的面板）。
Set<String> knownPaneIds() => {for (final s in buildPaneRegistry()) s.id};

// ───────────────────────────── 具体面板 ─────────────────────────────

/// 中上：时间网格（日视图）。周/三日/月/年/课程表属于 P2。
class _TimelinePane extends StatelessWidget {
  const _TimelinePane({required this.deps});

  final PaneDeps deps;

  @override
  Widget build(BuildContext context) {
    final board = deps.board;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _PaneSubHeader(
          trailing: '${board.timeline.length} 项日程 · ${board.day.isoDate}',
        ),
        Expanded(
          child: TimeGrid(
            day: board.day,
            entries: board.timeline,
            nowUtc: deps.clock.nowUtc(),
          ),
        ),
      ],
    );
  }
}

/// 中下：与上面视图联动的待办列表（M0 的「今天」分组规则原样保留）。
class _TodayTasksPane extends StatelessWidget {
  const _TodayTasksPane({required this.deps});

  final PaneDeps deps;

  @override
  Widget build(BuildContext context) {
    final board = deps.board;
    return TaskList(
      groups: [
        TaskListGroup(label: '逾期', entries: board.overdue, tone: TaskGroupTone.urgent),
        TaskListGroup(label: '今天', entries: board.dueToday),
        TaskListGroup(label: '待安排', entries: board.unscheduled),
        TaskListGroup(label: '收集箱', entries: board.inbox),
        TaskListGroup(
          label: '今天完成',
          entries: board.completedToday,
          tone: TaskGroupTone.done,
        ),
      ],
      onToggle: (entry, completed) =>
          deps.tasks.setCompleted(entry.sourceId, completed: completed),
    );
  }
}

/// 左栏：全部待办（按领域分组；未归类落"收集箱"）。
class _LeftTodosPane extends StatelessWidget {
  const _LeftTodosPane({required this.deps});

  final PaneDeps deps;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return StreamBuilder<List<Task>>(
      stream: deps.tasks.watchAll(),
      builder: (context, snapshot) {
        final tasks = snapshot.data ?? const <Task>[];
        final open = tasks.where((t) => !t.isCompleted).toList();
        final areas = deps.board.areaById;

        // 按领域分组，未归类放最后（D-2③：空 area_id = 收集箱）
        final byArea = <String?, List<Task>>{};
        for (final t in open) {
          byArea.putIfAbsent(t.areaId, () => []).add(t);
        }
        final orderedKeys = <String?>[
          ...byArea.keys.where((k) => k != null),
          if (byArea.containsKey(null)) null,
        ];

        if (open.isEmpty) {
          return Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Text(
              '还没有待办。\n在右边「快速添加」里敲一件事，回车即可。',
              style: theme.textTheme.bodySmall,
            ),
          );
        }

        return ListView(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
          children: [
            for (final key in orderedKeys) ...[
              _LeftGroupHeader(
                label: key == null ? '收集箱' : (areas[key]?.name ?? '未知领域'),
                count: byArea[key]!.length,
                colorArgb: key == null ? null : areas[key]?.colorArgb,
              ),
              for (final task in byArea[key]!)
                _LeftTaskRow(
                  task: task,
                  colorArgb: key == null ? null : areas[key]?.colorArgb,
                  onToggle: () =>
                      deps.tasks.setCompleted(task.id, completed: true),
                ),
            ],
          ],
        );
      },
    );
  }
}

class _LeftGroupHeader extends StatelessWidget {
  const _LeftGroupHeader({
    required this.label,
    required this.count,
    this.colorArgb,
  });

  final String label;
  final int count;
  final int? colorArgb;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.md,
        AppSpacing.md,
        AppSpacing.xs,
      ),
      child: Row(
        children: [
          if (colorArgb != null) ...[
            Container(
              width: AppLayout.areaBarWidth,
              height: AppLayout.areaBarHeight,
              decoration: BoxDecoration(
                color: Color(colorArgb!),
                borderRadius: BorderRadius.circular(AppRadius.sm),
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
          ],
          Expanded(
            child: Text(label, style: theme.textTheme.labelSmall),
          ),
          Text('$count', style: theme.textTheme.labelSmall?.copyWith(color: t.inkTertiary)),
        ],
      ),
    );
  }
}

class _LeftTaskRow extends StatelessWidget {
  const _LeftTaskRow({
    required this.task,
    required this.onToggle,
    this.colorArgb,
  });

  final Task task;
  final VoidCallback onToggle;
  final int? colorArgb;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    return InkWell(
      onTap: onToggle,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: AppSpacing.minTouchTarget),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  task.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodyMedium,
                ),
              ),
              if (task.dueAt != null)
                Text(
                  _shortDate(task.dueAt!),
                  style: theme.textTheme.labelMedium?.copyWith(color: t.inkTertiary),
                ),
            ],
          ),
        ),
      ),
    );
  }

  static String _shortDate(DateTime utc) {
    final local = utc.toUtc().add(chinaOffset);
    return '${local.month}/${local.day}';
  }
}

/// 右栏：快速添加（输入框 + 任务/日程）。
class _QuickAddPane extends StatelessWidget {
  const _QuickAddPane({required this.deps});

  final PaneDeps deps;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final areas = deps.board.areaById.values.toList()
      ..sort((a, b) => a.sortKey.compareTo(b.sortKey));

    return SingleChildScrollView(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('敲一件事，回车落进收集箱', style: theme.textTheme.bodySmall),
          const SizedBox(height: AppSpacing.sm),
          TextField(
            key: const Key('quick-add-field'),
            controller: deps.quickAddController,
            focusNode: deps.quickAddFocus,
            textInputAction: TextInputAction.done,
            onSubmitted: deps.onQuickAdd,
            decoration: const InputDecoration(hintText: '任务或日程…'),
          ),
          const SizedBox(height: AppSpacing.sm),
          DropdownButtonFormField<String?>(
            key: const Key('quick-add-area'),
            initialValue: deps.selectedAreaId,
            decoration: const InputDecoration(labelText: '领域'),
            items: [
              const DropdownMenuItem<String?>(
                value: null,
                child: Text('收集箱'),
              ),
              for (final area in areas)
                DropdownMenuItem<String?>(
                  value: area.id,
                  child: Text(area.name),
                ),
            ],
            onChanged: deps.onAreaChanged,
          ),
          const SizedBox(height: AppSpacing.md),
          OutlinedButton.icon(
            onPressed: deps.onNewEvent,
            icon: const Icon(Icons.event_outlined),
            label: const Text('新建日程…'),
          ),
        ],
      ),
    );
  }
}

/// 右栏：AI 占位。
///
/// **刻意写明"未实现"**：放一个假聊天框比什么都不放更伤——
/// 会让你以为它已经能用了。AI 是 M4 的事（规格 §15）。
class _AiPlaceholderPane extends StatelessWidget {
  const _AiPlaceholderPane();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('AI 助手', style: theme.textTheme.titleMedium),
          const SizedBox(height: AppSpacing.sm),
          Text(
            '这个面板还没实现（M4 才做）。\n\n'
            '到时它会：读当天的日程与待办、生成今日计划草案、'
            '把"把组会挪到 4 点"这类话变成待确认的变更卡片。',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: AppSpacing.md),
          Container(
            padding: const EdgeInsets.all(AppSpacing.sm),
            decoration: BoxDecoration(
              color: t.surfaceSunken,
              borderRadius: BorderRadius.circular(AppRadius.sm),
            ),
            child: Text(
              '未实现 · 排在 M4',
              style: theme.textTheme.labelSmall?.copyWith(color: t.warning),
            ),
          ),
        ],
      ),
    );
  }
}

/// 面板内的小标题行（网格右上角的计数/日期）。
class _PaneSubHeader extends StatelessWidget {
  const _PaneSubHeader({required this.trailing});

  final String trailing;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.sm,
        AppSpacing.md,
        AppSpacing.xs,
      ),
      child: Align(
        alignment: Alignment.centerRight,
        child: Text(trailing, style: theme.textTheme.labelSmall),
      ),
    );
  }
}

/// 供外壳调用：同步设置对话框（右栏将来放"同步"入口时会用到）。
Future<void> openSyncSettings(BuildContext context, dynamic coordinator) =>
    SyncSettingsDialog.show(context, coordinator);
