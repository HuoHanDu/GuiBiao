/// 「今天」视图：**时间网格 + 待办列表 两栏**（规格 §15 M0 第 6 项、§18.3 V-3 信息密度优先）。
///
/// 本文件只做"组装与事件转发"：数据来自领域的 [TodayFeed] / [buildTodayBoard]，
/// 持久化交给仓储接口。**不 import drift**（由 architecture_test 机械检查）。
library;

import 'package:flutter/material.dart';

import '../../data/sync/sync_coordinator.dart';
import '../../domain/calendar_entry.dart';
import '../../domain/clock.dart';
import '../../domain/day_boundary.dart';
import '../../domain/entities.dart';
import '../../domain/repositories.dart';
import '../../domain/today_board.dart';
import '../../domain/today_feed.dart';
import '../../platform/window_control.dart';
import '../../styles/tokens.dart';
import '../settings/sync_settings_dialog.dart';
import '../theme_mode_controller.dart';
import 'task_list.dart';
import 'time_grid.dart';

class TodayView extends StatefulWidget {
  const TodayView({
    super.key,
    required this.feed,
    required this.tasks,
    required this.events,
    required this.areas,
    required this.clock,
    this.sync,
    this.windowControl,
    this.themeController,
  });

  final TodayFeed feed;
  final TaskRepository tasks;
  final EventRepository events;
  final AreaRepository areas;
  final Clock clock;

  /// 同步协调器。为空则不显示同步入口（测试里就常为空）。
  final SyncCoordinator? sync;

  /// 窗口控制。为空则不显示「退出圭表」。
  /// 存在的意义：**提供一条不依赖托盘的退出路径**——托盘菜单万一失效，
  /// 也不能让用户只能去任务管理器杀进程（2026-10-13 的真实教训）。
  final WindowControl? windowControl;

  /// 主题模式控制器。为空则不显示亮/暗切换按钮。
  final ThemeModeController? themeController;

  @override
  State<TodayView> createState() => _TodayViewState();
}

class _TodayViewState extends State<TodayView> {
  late final DayKey _day = DayKey.of(widget.clock.nowUtc());
  late final Stream<TodayBoard> _board = widget.feed.watch(_day);

  final TextEditingController _quickAdd = TextEditingController();
  final FocusNode _quickAddFocus = FocusNode();
  String? _quickAddAreaId;

  @override
  void dispose() {
    _quickAdd.dispose();
    _quickAddFocus.dispose();
    super.dispose();
  }

  Future<void> _createInboxTask(String rawTitle) async {
    final title = rawTitle.trim();
    if (title.isEmpty) {
      return;
    }
    await widget.tasks.create(title: title, areaId: _quickAddAreaId);
    _quickAdd.clear();
    _quickAddFocus.requestFocus();
  }

  Future<void> _newEvent() async {
    final draft = await showDialog<EventDraft>(
      context: context,
      builder: (context) => _NewEventDialog(
        areas: widget.areas,
        day: _day,
        defaultHour: widget.clock.nowUtc().add(chinaOffset).hour,
      ),
    );
    if (draft == null) {
      return;
    }
    await widget.events.create(
      title: draft.title,
      startAt: draft.startAt,
      endAt: draft.endAt,
      areaId: draft.areaId,
      isHard: draft.isHard,
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        titleSpacing: AppSpacing.lg,
        title: Row(
          crossAxisAlignment: CrossAxisAlignment.baseline,
          textBaseline: TextBaseline.alphabetic,
          children: [
            Text('圭表', style: theme.textTheme.titleLarge),
            const SizedBox(width: AppSpacing.md),
            Text(_dayLabel(_day), style: theme.textTheme.bodySmall),
          ],
        ),
        actions: [
          // 亮/暗切换（手动，且会被记住）——用户 2026-10-13 明确要求
          if (widget.themeController != null)
            IconButton(
              key: const Key('theme-toggle'),
              tooltip: widget.themeController!.label,
              icon: Icon(widget.themeController!.icon, size: AppType.title),
              onPressed: () => widget.themeController!.cycle(),
            ),
          if (widget.sync != null)
            IconButton(
              key: const Key('open-sync-settings'),
              tooltip: '同步设置',
              icon: const Icon(Icons.cloud_outlined, size: AppType.title),
              onPressed: () =>
                  SyncSettingsDialog.show(context, widget.sync!),
            ),
          Padding(
            padding: const EdgeInsets.only(right: AppSpacing.sm),
            child: TextButton.icon(
              onPressed: _newEvent,
              icon: const Icon(Icons.add, size: AppType.title),
              label: const Text('新建日程'),
            ),
          ),
          // 不依赖托盘的退出路径（托盘右键菜单失效时也不至于只能杀进程）
          if (widget.windowControl != null)
            Padding(
              padding: const EdgeInsets.only(right: AppSpacing.sm),
              child: PopupMenuButton<String>(
                key: const Key('app-overflow-menu'),
                tooltip: '更多',
                icon: const Icon(Icons.more_vert, size: AppType.title),
                onSelected: (value) {
                  if (value == 'quit') {
                    widget.windowControl!.quit();
                  }
                },
                itemBuilder: (context) => const [
                  PopupMenuItem<String>(
                    value: 'quit',
                    child: Text('退出圭表'),
                  ),
                ],
              ),
            ),
        ],
      ),
      body: StreamBuilder<TodayBoard>(
        stream: _board,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            // 错误态要说清发生了什么（设计参考资料没覆盖错误态，这里自己定）。
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.xl),
                child: Text(
                  '读取今天的数据失败：${snapshot.error}',
                  style: theme.textTheme.bodyMedium
                      ?.copyWith(color: AppTokens.of(context).overdue),
                ),
              ),
            );
          }
          final board = snapshot.data;
          if (board == null) {
            return const Center(child: CircularProgressIndicator());
          }
          return _TwoPaneLayout(
            left: _GridPane(board: board, nowUtc: widget.clock.nowUtc()),
            right: _ListPane(
              board: board,
              quickAdd: _quickAdd,
              quickAddFocus: _quickAddFocus,
              selectedAreaId: _quickAddAreaId,
              onAreaChanged: (value) => setState(() => _quickAddAreaId = value),
              onSubmit: _createInboxTask,
              onToggle: (entry, completed) => widget.tasks
                  .setCompleted(entry.sourceId, completed: completed),
            ),
          );
        },
      ),
    );
  }

  static String _dayLabel(DayKey day) {
    const names = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    return '${day.isoDate} ${names[day.weekday - 1]}';
  }
}

class _TwoPaneLayout extends StatelessWidget {
  const _TwoPaneLayout({required this.left, required this.right});

  final Widget left;
  final Widget right;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // 窄窗口下退化为单栏（V-7 响应式的最简形态；完整响应式在 M2 设计时做）
    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth < AppBreakpoints.twoPaneMinWidth) {
          return Column(
            children: [
              SizedBox(
                  height: constraints.maxHeight *
                      AppLayout.narrowGridHeightRatio,
                  child: left),
              Divider(color: theme.dividerTheme.color),
              Expanded(child: right),
            ],
          );
        }
        return Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(flex: 3, child: left),
            VerticalDivider(
                width: AppLayout.hairlineWidth,
                color: theme.dividerTheme.color),
            Expanded(flex: 2, child: right),
          ],
        );
      },
    );
  }
}

class _GridPane extends StatelessWidget {
  const _GridPane({required this.board, required this.nowUtc});

  final TodayBoard board;
  final DateTime nowUtc;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _PaneHeader(
          title: '时间网格',
          trailing: '${board.timeline.length} 项日程',
        ),
        Expanded(
          child: TimeGrid(
            day: board.day,
            entries: board.timeline,
            nowUtc: nowUtc,
          ),
        ),
      ],
    );
  }
}

class _ListPane extends StatelessWidget {
  const _ListPane({
    required this.board,
    required this.quickAdd,
    required this.quickAddFocus,
    required this.selectedAreaId,
    required this.onAreaChanged,
    required this.onSubmit,
    required this.onToggle,
  });

  final TodayBoard board;
  final TextEditingController quickAdd;
  final FocusNode quickAddFocus;
  final String? selectedAreaId;
  final ValueChanged<String?> onAreaChanged;
  final Future<void> Function(String title) onSubmit;
  final void Function(CalendarEntry entry, bool completed) onToggle;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final areas = board.areaById.values.toList()
      ..sort((a, b) => a.sortKey.compareTo(b.sortKey));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _PaneHeader(
          title: '待办',
          trailing: '${board.openCount} 项未完成',
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.md,
            0,
            AppSpacing.md,
            AppSpacing.sm,
          ),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  key: const Key('quick-add-field'),
                  controller: quickAdd,
                  focusNode: quickAddFocus,
                  autofocus: true,
                  textInputAction: TextInputAction.done,
                  onSubmitted: onSubmit,
                  decoration: const InputDecoration(
                    hintText: '记一件事，回车进收集箱',
                    prefixIcon: Icon(Icons.edit_outlined, size: AppType.title),
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              DropdownButton<String?>(
                key: const Key('quick-add-area'),
                value: selectedAreaId,
                hint: Text('收集箱', style: theme.textTheme.bodySmall),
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
                onChanged: onAreaChanged,
              ),
            ],
          ),
        ),
        Divider(color: theme.dividerTheme.color),
        Expanded(
          child: TaskList(
            groups: [
              TaskListGroup(
                label: '逾期',
                entries: board.overdue,
                tone: TaskGroupTone.urgent,
              ),
              TaskListGroup(label: '今天', entries: board.dueToday),
              TaskListGroup(label: '待安排', entries: board.unscheduled),
              TaskListGroup(label: '收集箱', entries: board.inbox),
              TaskListGroup(
                label: '今天完成',
                entries: board.completedToday,
                tone: TaskGroupTone.done,
              ),
            ],
            onToggle: (entry, completed) => onToggle(entry, completed),
          ),
        ),
      ],
    );
  }
}

class _PaneHeader extends StatelessWidget {
  const _PaneHeader({required this.title, required this.trailing});

  final String title;
  final String trailing;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.md,
        AppSpacing.md,
        AppSpacing.sm,
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(title, style: theme.textTheme.titleMedium),
          Text(trailing, style: theme.textTheme.labelSmall),
        ],
      ),
    );
  }
}

/// 新建日程的草稿（对话框返回值）。
class EventDraft {
  const EventDraft({
    required this.title,
    required this.startAt,
    required this.endAt,
    this.areaId,
    this.isHard = false,
  });

  final String title;
  final DateTime startAt;
  final DateTime endAt;
  final String? areaId;
  final bool isHard;
}

/// 新建日程对话框。**校验与错误态是自己设计的**——设计参考资料明确没有覆盖这部分。
class _NewEventDialog extends StatefulWidget {
  const _NewEventDialog({
    required this.areas,
    required this.day,
    required this.defaultHour,
  });

  final AreaRepository areas;
  final DayKey day;
  final int defaultHour;

  @override
  State<_NewEventDialog> createState() => _NewEventDialogState();
}

class _NewEventDialogState extends State<_NewEventDialog> {
  final _title = TextEditingController();
  late final TextEditingController _start =
      TextEditingController(text: _hhmm(widget.defaultHour, 0));
  late final TextEditingController _end =
      TextEditingController(text: _hhmm(widget.defaultHour + 1, 0));
  String? _areaId;
  bool _isHard = false;
  String? _titleError;
  String? _timeError;
  List<Area> _areas = const [];

  @override
  void initState() {
    super.initState();
    widget.areas.listAll().then((value) {
      if (mounted) {
        setState(() => _areas = value);
      }
    });
  }

  @override
  void dispose() {
    _title.dispose();
    _start.dispose();
    _end.dispose();
    super.dispose();
  }

  static String _hhmm(int hour, int minute) =>
      '${hour.toString().padLeft(2, '0')}:${minute.toString().padLeft(2, '0')}';

  int? _parseMinutes(String text) {
    final match = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(text.trim());
    if (match == null) {
      return null;
    }
    final hour = int.parse(match.group(1)!);
    final minute = int.parse(match.group(2)!);
    if (hour > 23 || minute > 59) {
      return null;
    }
    return hour * 60 + minute;
  }

  void _submit() {
    final title = _title.text.trim();
    final startMinutes = _parseMinutes(_start.text);
    final endMinutes = _parseMinutes(_end.text);

    setState(() {
      _titleError = title.isEmpty ? '日程要有标题' : null;
      _timeError = startMinutes == null || endMinutes == null
          ? '时间要写成 HH:mm，例如 14:00'
          : (endMinutes <= startMinutes ? '结束时间要晚于开始时间' : null);
    });
    if (_titleError != null || _timeError != null) {
      return;
    }

    Navigator.of(context).pop(
      EventDraft(
        title: title,
        startAt: instantAtMinutes(widget.day, startMinutes!.toDouble()),
        endAt: instantAtMinutes(widget.day, endMinutes!.toDouble()),
        areaId: _areaId,
        isHard: _isHard,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('新建日程'),
      content: SizedBox(
        width: AppLayout.formDialogWidth,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              key: const Key('event-title-field'),
              controller: _title,
              autofocus: true,
              onSubmitted: (_) => _submit(),
              decoration: InputDecoration(
                labelText: '标题',
                errorText: _titleError,
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _start,
                    decoration: const InputDecoration(labelText: '开始'),
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: TextField(
                    controller: _end,
                    decoration: InputDecoration(
                      labelText: '结束',
                      errorText: _timeError,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            DropdownButtonFormField<String?>(
              initialValue: _areaId,
              decoration: const InputDecoration(labelText: '领域'),
              items: [
                const DropdownMenuItem<String?>(
                  value: null,
                  child: Text('未归类（收集箱）'),
                ),
                for (final area in _areas)
                  DropdownMenuItem<String?>(
                    value: area.id,
                    child: Text(area.name),
                  ),
              ],
              onChanged: (value) => setState(() => _areaId = value),
            ),
            const SizedBox(height: AppSpacing.sm),
            CheckboxListTile(
              value: _isHard,
              onChanged: (value) => setState(() => _isHard = value ?? false),
              title: const Text('必须做（硬约束）'),
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('取消'),
        ),
        FilledButton(
          key: const Key('event-save'),
          onPressed: _submit,
          child: const Text('保存'),
        ),
      ],
    );
  }
}
