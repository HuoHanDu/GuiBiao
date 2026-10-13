/// 月视图与年视图（**按可用空间自适应，永远不滚动**）。
///
/// 用户 2026-10-13 的选择："月视图对标滴答清单"的**前者**——
/// **每天的格子里直接列事、点了就切到那天**（而不是只放彩色圆点）。
///
/// 尺寸策略（"大小适中时总能显示整个日历"）：
/// 行列数固定（月=6×7、年=3×4），格子尺寸由 `LayoutBuilder` 的可用空间算出来，
/// 不写死高度——窗口多大都刚好铺满，不会出现半行被裁掉。
library;

import 'package:flutter/material.dart';

import '../../domain/calendar_entry.dart';
import '../../domain/calendar_view.dart';
import '../../domain/day_boundary.dart';
import '../../styles/tokens.dart';

/// 月视图：6×7 网格，格子里直接列出当天的事。
class MonthView extends StatelessWidget {
  const MonthView({
    super.key,
    required this.grid,
    required this.selected,
    required this.entriesOf,
    required this.onSelectDay,
    this.today,
  });

  final MonthGrid grid;

  /// 当前选中的那一天（点了格子就换）。
  final DayKey selected;

  /// 取某一天要显示的事（顺序即显示顺序）。
  final List<CalendarEntry> Function(DayKey day) entriesOf;

  final ValueChanged<DayKey> onSelectDay;

  /// 今天（用于高亮；为空则不画今天的圈）。
  final DayKey? today;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);

    return LayoutBuilder(
      builder: (context, constraints) {
        // 表头一行 + 6 行日期格，高度等分
        final headerHeight = AppType.title + AppSpacing.sm * 2;
        final cellHeight =
            ((constraints.maxHeight - headerHeight) / MonthGrid.rows)
                .clamp(AppSpacing.xxl, double.infinity);
        final cellWidth = constraints.maxWidth / MonthGrid.columns;

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // 星期表头（周一起始）
            SizedBox(
              height: headerHeight,
              child: Row(
                children: [
                  for (final label in weekdayHeaders())
                    Expanded(
                      child: Center(
                        child: Text(
                          label,
                          style: theme.textTheme.labelSmall,
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Divider(height: AppLayout.hairlineWidth, color: t.border),
            for (final week in grid.weeks)
              SizedBox(
                height: cellHeight,
                child: Row(
                  children: [
                    for (final day in week)
                      SizedBox(
                        width: cellWidth,
                        child: _MonthCell(
                          day: day,
                          inMonth: grid.isInMonth(day),
                          isSelected: day == selected,
                          isToday: today != null && day == today,
                          entries: entriesOf(day),
                          onTap: () => onSelectDay(day),
                        ),
                      ),
                  ],
                ),
              ),
          ],
        );
      },
    );
  }
}

class _MonthCell extends StatelessWidget {
  const _MonthCell({
    required this.day,
    required this.inMonth,
    required this.isSelected,
    required this.isToday,
    required this.entries,
    required this.onTap,
  });

  final DayKey day;
  final bool inMonth;
  final bool isSelected;
  final bool isToday;
  final List<CalendarEntry> entries;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);

    // 用墨色深浅区分"本月 / 邻月"，而不是整格换底色——保持安静
    final dayColor = !inMonth
        ? t.inkTertiary.withValues(alpha: 0.6)
        : (isSelected ? t.primary : t.ink);

    return InkWell(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          color: isSelected ? t.primary.withValues(alpha: 0.06) : null,
          border: Border(
            top: BorderSide(color: t.border),
            right: BorderSide(color: t.border),
          ),
        ),
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.xs,
          vertical: AppSpacing.xxs,
        ),
        // 事件列表用 ClipRect 兜底：宁可裁掉一点，也不让它溢出报错
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                _DayNumber(
                  day: day.day,
                  color: dayColor,
                  isToday: isToday,
                  todayColor: t.onPrimary,
                  badgeColor: t.primary,
                ),
                const Spacer(),
                if (entries.isNotEmpty)
                  Text(
                    '${entries.length}',
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: isSelected ? t.primary : t.inkTertiary,
                      fontFeatures: AppType.tabularFigures,
                    ),
                  ),
              ],
            ),
            Expanded(
              child: ClipRect(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final entry in entries.take(4))
                      _EntryLine(entry: entry, muted: !inMonth),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DayNumber extends StatelessWidget {
  const _DayNumber({
    required this.day,
    required this.color,
    required this.isToday,
    required this.todayColor,
    required this.badgeColor,
  });

  final int day;
  final Color color;
  final bool isToday;
  final Color todayColor;
  final Color badgeColor;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final text = Text(
      '$day',
      style: theme.textTheme.labelMedium?.copyWith(
        color: isToday ? todayColor : color,
        fontWeight: isToday ? FontWeight.w700 : FontWeight.w500,
      ),
    );
    if (!isToday) {
      return Padding(
        padding: const EdgeInsets.only(left: AppSpacing.xxs),
        child: text,
      );
    }
    // 今天：实心圆底，一眼能找到
    return Container(
      width: AppType.title + AppSpacing.xs,
      height: AppType.title + AppSpacing.xs,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: badgeColor, shape: BoxShape.circle),
      child: text,
    );
  }
}

/// 格子里的一行事：领域色点 + 时间（有则显示）+ 标题。
class _EntryLine extends StatelessWidget {
  const _EntryLine({required this.entry, required this.muted});

  final CalendarEntry entry;
  final bool muted;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    final color = entry.areaColorArgb == null
        ? t.inkTertiary
        : Color(entry.areaColorArgb!);
    final time = entry.anchorAt == null ? null : _hhmm(entry.anchorAt!);

    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.xxs),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            margin: const EdgeInsets.only(top: AppSpacing.xxs, right: AppSpacing.xs),
            width: AppLayout.tickLength / 2,
            height: AppLayout.tickLength / 2,
            decoration: BoxDecoration(color: color, shape: BoxShape.circle),
          ),
          if (time != null) ...[
            Text(
              time,
              style: theme.textTheme.labelSmall?.copyWith(
                color: t.inkTertiary,
                fontFeatures: AppType.tabularFigures,
              ),
            ),
            const SizedBox(width: AppSpacing.xs),
          ],
          Expanded(
            child: Text(
              entry.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.labelSmall?.copyWith(
                color: muted ? t.inkTertiary : t.ink,
                decoration: entry.isCompleted ? TextDecoration.lineThrough : null,
              ),
            ),
          ),
        ],
      ),
    );
  }

  static String _hhmm(DateTime utc) {
    final local = utc.toUtc().add(chinaOffset);
    return '${local.hour.toString().padLeft(2, '0')}:'
        '${local.minute.toString().padLeft(2, '0')}';
  }
}

/// 年视图：12 个小月历，4 列 × 3 行铺满（不滚动）。
class YearView extends StatelessWidget {
  const YearView({
    super.key,
    required this.year,
    required this.selected,
    required this.countOf,
    required this.onSelectDay,
    this.today,
  });

  final int year;
  final DayKey selected;

  /// 取某一天有多少条（小月历里只画"有事的点"）。
  final int Function(DayKey day) countOf;

  final ValueChanged<DayKey> onSelectDay;
  final DayKey? today;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        const columns = 4;
        const rows = 3;
        final cellW = constraints.maxWidth / columns;
        final cellH = constraints.maxHeight / rows;
        return Column(
          children: [
            for (var r = 0; r < rows; r++)
              SizedBox(
                height: cellH,
                child: Row(
                  children: [
                    for (var c = 0; c < columns; c++)
                      SizedBox(
                        width: cellW,
                        child: _MiniMonth(
                          month: r * columns + c + 1,
                          year: year,
                          selected: selected,
                          countOf: countOf,
                          onSelectDay: onSelectDay,
                          today: today,
                        ),
                      ),
                  ],
                ),
              ),
          ],
        );
      },
    );
  }
}

class _MiniMonth extends StatelessWidget {
  const _MiniMonth({
    required this.month,
    required this.year,
    required this.selected,
    required this.countOf,
    required this.onSelectDay,
    this.today,
  });

  final int month;
  final int year;
  final DayKey selected;
  final int Function(DayKey) countOf;
  final ValueChanged<DayKey> onSelectDay;
  final DayKey? today;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    final grid = MonthGrid.of(year, month);
    final selectedInThisMonth = selected.year == year && selected.month == month;

    return Padding(
      padding: const EdgeInsets.all(AppSpacing.xs),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            '$month 月',
            style: theme.textTheme.labelSmall?.copyWith(
              color: selectedInThisMonth ? t.primary : t.inkSecondary,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: AppSpacing.xxs),
          Expanded(
            child: LayoutBuilder(
              builder: (context, c) {
                final cellH = c.maxHeight / MonthGrid.rows;
                return Column(
                  children: [
                    for (final week in grid.weeks)
                      SizedBox(
                        height: cellH,
                        child: Row(
                          children: [
                            for (final day in week)
                              Expanded(
                                child: _MiniDay(
                                  day: day,
                                  inMonth: grid.isInMonth(day),
                                  isSelected: day == selected,
                                  isToday: today != null && day == today,
                                  hasEntries: countOf(day) > 0,
                                  onTap: () => onSelectDay(day),
                                ),
                              ),
                          ],
                        ),
                      ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _MiniDay extends StatelessWidget {
  const _MiniDay({
    required this.day,
    required this.inMonth,
    required this.isSelected,
    required this.isToday,
    required this.hasEntries,
    required this.onTap,
  });

  final DayKey day;
  final bool inMonth;
  final bool isSelected;
  final bool isToday;
  final bool hasEntries;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    final color = !inMonth
        ? t.inkTertiary.withValues(alpha: 0.5)
        : (isSelected ? t.primary : t.inkSecondary);

    return InkWell(
      onTap: onTap,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            '${day.day}',
            style: theme.textTheme.labelSmall?.copyWith(
              fontSize: AppType.micro,
              color: isToday ? t.primary : color,
              fontWeight: (isToday || isSelected) ? FontWeight.w700 : null,
            ),
          ),
          // 有事的点（不写数量：年视图看的是"密度分布"）
          SizedBox(
            height: AppSpacing.xs,
            child: hasEntries
                ? Container(
                    width: AppSpacing.xs,
                    height: AppSpacing.xs,
                    decoration: BoxDecoration(
                      color: isSelected ? t.primary : t.inkTertiary,
                      shape: BoxShape.circle,
                    ),
                  )
                : null,
          ),
        ],
      ),
    );
  }
}
