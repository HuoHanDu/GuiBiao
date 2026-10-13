/// 日历面板：中上那一块（视图切换 + 内容）。P2 的主体。
///
/// 视图与几何的关系：
/// - **日**：单日时间网格（沿用 M0 的 `TimeGrid`，"和当前一样"）；
/// - **三日 / 周**：多列时间网格（同源几何，见 multi_day_grid.dart）；
/// - **月**：格子里直接列事、点了切到那天（用户选定的"滴答清单前者"）；
/// - **年**：12 个小月历，一屏 3×4 铺满；
/// - **课程表**：M1 才有数据（规格 D-4），这里如实说明而不是画个假的。
library;

import 'package:flutter/material.dart';

import '../../domain/calendar_entry.dart';
import '../../domain/calendar_view.dart';
import '../../domain/day_boundary.dart';
import '../../styles/tokens.dart';
import '../today/time_grid.dart';
import 'calendar_views.dart';
import 'multi_day_grid.dart';

class CalendarPane extends StatelessWidget {
  const CalendarPane({
    super.key,
    required this.view,
    required this.anchor,
    required this.selectedDay,
    required this.entriesOf,
    required this.onViewChanged,
    required this.onAnchorChanged,
    required this.onSelectDay,
    this.nowUtc,
  });

  final CalendarView view;

  /// 当前视图围绕哪一天（上下切换视图时保持它，视线不丢）。
  final DayKey anchor;

  /// 当前选中的那一天（中下列表跟着它）。
  final DayKey selectedDay;

  final List<CalendarEntry> Function(DayKey day) entriesOf;
  final ValueChanged<CalendarView> onViewChanged;
  final ValueChanged<DayKey> onAnchorChanged;
  final ValueChanged<DayKey> onSelectDay;

  /// 传入则画"现在"线；为空不画（测试里就不传）。
  final DateTime? nowUtc;

  DayKey? get _today => nowUtc == null ? null : DayKey.of(nowUtc!);

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _CalendarHeader(
          view: view,
          anchor: anchor,
          today: _today,
          onViewChanged: onViewChanged,
          onAnchorChanged: onAnchorChanged,
          onToday: () {
            final today = _today;
            if (today != null) {
              onAnchorChanged(today);
              onSelectDay(today);
            }
          },
        ),
        Expanded(child: _body(context)),
      ],
    );
  }

  Widget _body(BuildContext context) {
    switch (view) {
      case CalendarView.day:
        return TimeGrid(
          day: anchor,
          entries: entriesOf(anchor),
          nowUtc: nowUtc ?? DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
        );
      case CalendarView.threeDay:
      case CalendarView.week:
        return MultiDayGrid(
          days: daysForView(view, anchor),
          entriesOf: entriesOf,
          selected: selectedDay,
          onSelectDay: (day) {
            onSelectDay(day);
            onAnchorChanged(day);
          },
          nowUtc: nowUtc,
        );
      case CalendarView.month:
        return MonthView(
          grid: MonthGrid.around(anchor),
          selected: selectedDay,
          entriesOf: entriesOf,
          onSelectDay: (day) {
            onSelectDay(day);
            // 点到邻月的补白格子时，把锚点也挪过去（否则视图会"跳回来"）
            if (day.month != anchor.month || day.year != anchor.year) {
              onAnchorChanged(day);
            }
          },
          today: _today,
        );
      case CalendarView.year:
        return YearView(
          year: anchor.year,
          selected: selectedDay,
          countOf: (day) => entriesOf(day).length,
          onSelectDay: (day) {
            onSelectDay(day);
            onAnchorChanged(day);
          },
          today: _today,
        );
      case CalendarView.course:
        return const _CourseNotYet();
    }
  }
}

/// 视图切换 + 标题 + 前后翻页。
class _CalendarHeader extends StatelessWidget {
  const _CalendarHeader({
    required this.view,
    required this.anchor,
    required this.today,
    required this.onViewChanged,
    required this.onAnchorChanged,
    required this.onToday,
  });

  final CalendarView view;
  final DayKey anchor;
  final DayKey? today;
  final ValueChanged<CalendarView> onViewChanged;
  final ValueChanged<DayKey> onAnchorChanged;
  final VoidCallback onToday;

  /// 前后翻页的步长：日视图一天、周视图一周、月视图一月、年视图一年。
  DayKey _shift(int direction) {
    switch (view) {
      case CalendarView.day:
        return anchor.addDays(direction);
      case CalendarView.threeDay:
        return anchor.addDays(direction * 3);
      case CalendarView.week:
        return anchor.addDays(direction * 7);
      case CalendarView.month:
        return direction > 0
            ? MonthGrid.around(anchor).nextMonth.days.first
            : MonthGrid.around(anchor).previousMonth.days.first;
      case CalendarView.year:
        return DayKey(anchor.year + direction, anchor.month, anchor.day);
      case CalendarView.course:
        return anchor;
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);

    return Container(
      height: AppLayout.panelHeaderHeight + AppSpacing.sm,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
      decoration: BoxDecoration(
        border: Border(bottom: BorderSide(color: t.border)),
      ),
      child: Row(
        children: [
          // 视图切换：当前视图用强调色，其余安静
          for (final option in CalendarView.values)
            _ViewTab(
              label: option.label,
              selected: option == view,
              onTap: () => onViewChanged(option),
            ),
          const Spacer(),
          Text(
            viewTitle(view, anchor),
            style: theme.textTheme.labelSmall?.copyWith(
              color: t.inkSecondary,
              fontFeatures: AppType.tabularFigures,
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          _NavButton(
            icon: Icons.chevron_left,
            tooltip: '上一段',
            onTap: () => onAnchorChanged(_shift(-1)),
          ),
          _NavButton(
            icon: Icons.chevron_right,
            tooltip: '下一段',
            onTap: () => onAnchorChanged(_shift(1)),
          ),
          if (today != null)
            Padding(
              padding: const EdgeInsets.only(left: AppSpacing.xxs),
              child: TextButton(
                key: const Key('calendar-today-button'),
                onPressed: onToday,
                style: TextButton.styleFrom(
                  minimumSize: const Size(AppSpacing.minTouchTarget, AppSpacing.xxl),
                  padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
                ),
                child: const Text('今天'),
              ),
            ),
        ],
      ),
    );
  }
}

class _ViewTab extends StatelessWidget {
  const _ViewTab({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppRadius.sm),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.sm,
          vertical: AppSpacing.xs,
        ),
        child: Text(
          label,
          style: theme.textTheme.labelSmall?.copyWith(
            color: selected ? t.primary : t.inkSecondary,
            fontWeight: selected ? FontWeight.w700 : null,
            decoration: selected ? TextDecoration.underline : null,
            decorationColor: t.primary,
            decorationThickness: AppLayout.tabIndicatorWidth.toDouble(),
          ),
        ),
      ),
    );
  }
}

class _NavButton extends StatelessWidget {
  const _NavButton({
    required this.icon,
    required this.tooltip,
    required this.onTap,
  });

  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      onPressed: onTap,
      icon: Icon(icon, size: AppType.title),
      tooltip: tooltip,
      constraints: const BoxConstraints(
        minWidth: AppSpacing.xxl,
        minHeight: AppSpacing.xxl,
      ),
      padding: EdgeInsets.zero,
    );
  }
}

/// 课程表：需要 `Course` / `CourseSession` 两张表（M1，规格 D-4）。
/// 如实说明缺什么，而不是画一个假课表。
class _CourseNotYet extends StatelessWidget {
  const _CourseNotYet();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('课程表还没有数据', style: theme.textTheme.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            Text(
              '它需要课程与会话两张表，以及手录课程的界面——排在 M1（规格 §17 D-4"课程表先手录"）。\n'
              '现在先把视图位置留出来，避免 M1 时又要改布局。',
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
                '未实现 · 排在 M1',
                style: theme.textTheme.labelSmall?.copyWith(color: t.warning),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
