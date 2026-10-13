/// 面板（Pane）：工作区里每一格的内容。
///
/// **这不是插件系统**（D-9）：[buildPaneRegistry] 是一张**编译期写死的表**，
/// 不加载外部代码、没有权限模型、没有沙箱。它的价值只是"工作区布局只认 paneId"，
/// 于是加一个新面板不用改布局代码。
library;

import 'package:flutter/material.dart';

import '../../domain/calendar_entry.dart';
import '../../domain/calendar_feed.dart';
import '../../domain/calendar_view.dart';
import '../../domain/clock.dart';
import '../../domain/day_boundary.dart';
import '../../domain/entities.dart';
import '../../domain/repositories.dart';
import '../../domain/today_board.dart';
import '../../styles/tokens.dart';
import '../calendar/calendar_pane.dart';
import '../today/task_list.dart';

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
    required this.calendar,
    required this.calendarView,
    required this.calendarAnchor,
    required this.selectedDay,
    required this.onCalendarViewChanged,
    required this.onCalendarAnchorChanged,
    required this.onSelectDay,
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

  // ── 中上日历与中下列表的联动状态（P2）────────────────────────────────
  /// 全部任务 + 全部日程，按天索引好（月/年视图要跨天取数）。
  final CalendarEntries calendar;

  /// 中上当前是哪个视图（日/三日/周/月/年/课程表）。
  final CalendarView calendarView;

  /// 中上围绕哪一天（翻页 / 切换视图时保持视线）。
  final DayKey calendarAnchor;

  /// 中下跟着哪一天（点月视图格子就换）。
  final DayKey selectedDay;

  final ValueChanged<CalendarView> onCalendarViewChanged;
  final ValueChanged<DayKey> onCalendarAnchorChanged;
  final ValueChanged<DayKey> onSelectDay;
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
        title: '日历',
        icon: Icons.calendar_month_outlined,
        builder: (context, deps) => CalendarPane(
          view: deps.calendarView,
          anchor: deps.calendarAnchor,
          selectedDay: deps.selectedDay,
          entriesOf: deps.calendar.of,
          onViewChanged: deps.onCalendarViewChanged,
          onAnchorChanged: deps.onCalendarAnchorChanged,
          onSelectDay: deps.onSelectDay,
          nowUtc: deps.clock.nowUtc(),
        ),
      ),
      PaneSpec(
        id: 'today.tasks',
        title: '待办',
        icon: Icons.format_list_bulleted_outlined,
        builder: (context, deps) => _DayTasksPane(deps: deps),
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

/// 中下：**跟着中上选中那天**的待办列表（P2 的联动）。
///
/// 分组规则：
/// - 逾期：截止早于选中日、且未完成；
/// - {月/日} 到期：截止就是选中那天的任务；
/// - 未安排：没有截止时刻（收集箱里的东西总得有地方看见）。
class _DayTasksPane extends StatelessWidget {
  const _DayTasksPane({required this.deps});

  final PaneDeps deps;

  @override
  Widget build(BuildContext context) {
    final day = deps.selectedDay;
    final calendar = deps.calendar;
    final dueThatDay = calendar
        .of(day)
        .where((e) => e.kind == CalendarEntryKind.task)
        .toList(growable: false);

    final groups = <TaskListGroup>[
      if (calendar.overdueBefore(day).isNotEmpty)
        TaskListGroup(
          label: '逾期',
          entries: calendar.overdueBefore(day),
          tone: TaskGroupTone.urgent,
        ),
      TaskListGroup(label: '${day.month}/${day.day} 到期', entries: dueThatDay),
      TaskListGroup(label: '未安排', entries: calendar.unscheduledTasks),
    ];

    return TaskList(
      groups: groups,
      onToggle: (entry, completed) =>
          deps.tasks.setCompleted(entry.sourceId, completed: completed),
    );
  }
}

/// 左栏：全部待办（按领域分组；未归类落"收集箱"）。
///
/// ⚠️ 必须是 StatefulWidget：流只能**订阅一次**。
/// 在 `build` 里调 `tasks.watchAll()` 每次都会得到**新流对象**，`StreamBuilder`
/// 于是取消订阅再订阅，而仓储在订阅时会立刻推一份快照 →
/// setState → rebuild → 再订阅 → 再推送……**pumpWidget 永不返回**。
/// （2026-10-13 实测：`flutter test` 卡在 pumpWidget 直到 10 分钟超时。）
class _LeftTodosPane extends StatefulWidget {
  const _LeftTodosPane({required this.deps});

  final PaneDeps deps;

  @override
  State<_LeftTodosPane> createState() => _LeftTodosPaneState();
}

class _LeftTodosPaneState extends State<_LeftTodosPane> {
  late final Stream<List<Task>> _tasks = widget.deps.tasks.watchAll();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final deps = widget.deps;
    return StreamBuilder<List<Task>>(
      stream: _tasks,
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

