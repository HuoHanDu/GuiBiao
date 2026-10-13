/// 「今天」视图：**时间网格 + 待办列表 两栏**（规格 §15 M0 第 6 项、§18.3 V-3 信息密度优先）。
///
/// 本文件只做"组装与事件转发"：数据来自领域的 [TodayFeed] / [buildTodayBoard]，
/// 持久化交给仓储接口。**不 import drift**（由 architecture_test 机械检查）。
library;

import 'package:flutter/material.dart';

import 'dart:async';

import '../../data/sync/sync_coordinator.dart';
import '../../data/workspace_store.dart';
import '../../domain/calendar_feed.dart';
import '../../domain/calendar_view.dart';
import '../../domain/workspace.dart';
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
import '../workspace/panes.dart';
import '../workspace/workspace_shell.dart';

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
    this.workspaceStore,
    this.initialWorkspace,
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

  /// 工作区布局的持久化（为空则只在内存里，不保存）。
  final WorkspaceStore? workspaceStore;

  /// 初始布局（为空用默认布局；测试里可直接注入）。
  final Workspace? initialWorkspace;

  @override
  State<TodayView> createState() => _TodayViewState();
}

class _TodayViewState extends State<TodayView> {
  late final DayKey _day = DayKey.of(widget.clock.nowUtc());
  late final Stream<TodayBoard> _board = widget.feed.watch(_day);

  final TextEditingController _quickAdd = TextEditingController();
  final FocusNode _quickAddFocus = FocusNode();
  String? _quickAddAreaId;

  /// 当前工作区布局。启动后从设置里读回；读不懂就回退默认（见 workspace_store.dart）。
  late Workspace _workspace = widget.initialWorkspace ?? Workspace.defaultLayout();

  // ── 中上日历与中下联动的状态（P2）────────────────────────────────────
  /// 中上显示哪种视图（日/三日/周/月/年/课程表），默认"日"= M0 的样子。
  CalendarView _calendarView = CalendarView.day;

  /// 中上围绕哪一天。
  late DayKey _calendarAnchor = _day;

  /// 中下跟着哪一天（点月视图的格子就换）。
  late DayKey _selectedDay = _day;

  /// 全部任务 + 全部日程，按天索引（月/年视图需要跨天取数）。
  late final Stream<CalendarEntries> _calendarEntries = watchCalendarEntries(
    tasks: widget.tasks,
    events: widget.events,
    areas: widget.areas,
  );

  /// 拖分隔条会连续触发保存，所以写入做防抖。
  Timer? _workspaceSaveDebounce;

  @override
  void initState() {
    super.initState();
    final store = widget.workspaceStore;
    if (store != null) {
      store.load(knownPanes: knownPaneIds()).then((loaded) {
        if (mounted) {
          setState(() => _workspace = loaded);
        }
      });
      // 上次用的日历视图也记住（月视图是高频用法，每次重切很烦）
      store.loadCalendarView().then((view) {
        if (mounted && view != null) {
          setState(() => _calendarView = view);
        }
      });
    }
  }

  /// 切换日历视图并记住它。
  void _onCalendarViewChanged(CalendarView view) {
    setState(() => _calendarView = view);
    widget.workspaceStore?.saveCalendarView(view);
  }

  void _onWorkspaceChanged(Workspace next) {
    setState(() => _workspace = next);
    final store = widget.workspaceStore;
    if (store == null) {
      return;
    }
    _workspaceSaveDebounce?.cancel();
    _workspaceSaveDebounce = Timer(AppMotion.saveDebounce, () {
      store.save(next);
    });
  }

  @override
  void dispose() {
    _workspaceSaveDebounce?.cancel();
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
          // 日历要跨天取数（月/年视图），所以这里再订阅一条"全部任务+全部日程"的流
          return StreamBuilder<CalendarEntries>(
            stream: _calendarEntries,
            builder: (context, calendarSnapshot) {
              final calendar =
                  calendarSnapshot.data ?? CalendarEntries.empty;
              return WorkspaceShell(
                workspace: _workspace,
                registry: buildPaneRegistry(),
                railPaneIds: kLeftRailPaneIds,
                onChanged: _onWorkspaceChanged,
                deps: PaneDeps(
                  board: board,
                  tasks: widget.tasks,
                  events: widget.events,
                  areas: widget.areas,
                  clock: widget.clock,
                  quickAddController: _quickAdd,
                  quickAddFocus: _quickAddFocus,
                  selectedAreaId: _quickAddAreaId,
                  onAreaChanged: (value) =>
                      setState(() => _quickAddAreaId = value),
                  onQuickAdd: _createInboxTask,
                  onNewEvent: _newEvent,
                  calendar: calendar,
                  calendarView: _calendarView,
                  calendarAnchor: _calendarAnchor,
                  selectedDay: _selectedDay,
                  onCalendarViewChanged: _onCalendarViewChanged,
                  onCalendarAnchorChanged: (day) =>
                      setState(() => _calendarAnchor = day),
                  onSelectDay: (day) => setState(() => _selectedDay = day),
                ),
              );
            },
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
