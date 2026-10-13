/// 多列时间网格（周视图 / 三日视图用）。
///
/// 与单日网格（`TimeGrid`）同源：共用 [TimeGridMetrics] 的行高与 [layoutTimeline]
/// 的重叠分列算法，只是把"一天一列"换成"多天一列并排"。
/// 用户要求「日/周视图就和当前一样」——所以这里刻意沿用同一套视觉与几何。
library;

import 'package:flutter/material.dart';

import '../../domain/calendar_entry.dart';
import '../../domain/calendar_view.dart';
import '../../domain/day_boundary.dart';
import '../../domain/timeline_layout.dart';
import '../../styles/tokens.dart';

class MultiDayGrid extends StatefulWidget {
  const MultiDayGrid({
    super.key,
    required this.days,
    required this.entriesOf,
    this.selected,
    this.onSelectDay,
    this.nowUtc,
  });

  final List<DayKey> days;
  final List<CalendarEntry> Function(DayKey day) entriesOf;
  final DayKey? selected;
  final ValueChanged<DayKey>? onSelectDay;
  final DateTime? nowUtc;

  @override
  State<MultiDayGrid> createState() => _MultiDayGridState();
}

class _MultiDayGridState extends State<MultiDayGrid> {
  late final ScrollController _scrollController = ScrollController(
    initialScrollOffset:
        TimeGridMetrics.defaultScrollHour * TimeGridMetrics.hourHeight,
  );

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = AppTokens.of(context);
    final theme = Theme.of(context);
    final headerHeight = AppType.title + AppSpacing.sm;
    final totalHeight = TimeGridMetrics.hoursPerDay * TimeGridMetrics.hourHeight;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 日期表头：点一下把"锚点日"切过去（中下列表随之联动）
        SizedBox(
          height: headerHeight,
          child: Row(
            children: [
              SizedBox(width: TimeGridMetrics.gutterWidth),
              for (final day in widget.days)
                Expanded(
                  child: _DayHeader(
                    day: day,
                    isSelected: day == widget.selected,
                    isToday: widget.nowUtc != null &&
                        DayKey.of(widget.nowUtc!) == day,
                    onTap: widget.onSelectDay == null
                        ? null
                        : () => widget.onSelectDay!(day),
                  ),
                ),
            ],
          ),
        ),
        Divider(height: AppLayout.hairlineWidth, color: t.border),
        Expanded(
          child: Scrollbar(
            controller: _scrollController,
            child: SingleChildScrollView(
              controller: _scrollController,
              child: SizedBox(
                height: totalHeight,
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final gridWidth =
                        (constraints.maxWidth - TimeGridMetrics.gutterWidth)
                            .clamp(0.0, double.infinity);
                    final dayWidth = gridWidth / widget.days.length;

                    return Stack(
                      children: [
                        // 小时刻度 + 横线
                        for (var hour = 0;
                            hour < TimeGridMetrics.hoursPerDay;
                            hour++)
                          Positioned(
                            top: hour * TimeGridMetrics.hourHeight,
                            left: 0,
                            right: 0,
                            height: TimeGridMetrics.hourHeight,
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                SizedBox(
                                  width: TimeGridMetrics.gutterWidth,
                                  child: Padding(
                                    padding: const EdgeInsets.only(
                                        right: AppSpacing.sm),
                                    child: Text(
                                      '${hour.toString().padLeft(2, '0')}:00',
                                      textAlign: TextAlign.right,
                                      style: theme.textTheme.labelSmall,
                                    ),
                                  ),
                                ),
                                Expanded(
                                  child: DecoratedBox(
                                    decoration: BoxDecoration(
                                      border: Border(
                                        top: BorderSide(color: t.border),
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        // 每天一列：列分割线 + 该天的时间块
                        for (var d = 0; d < widget.days.length; d++) ...[
                          Positioned(
                            top: 0,
                            bottom: 0,
                            left: TimeGridMetrics.gutterWidth + dayWidth * d,
                            width: AppLayout.hairlineWidth,
                            child: ColoredBox(color: t.border),
                          ),
                          for (final slot
                              in layoutTimeline(widget.entriesOf(widget.days[d]), widget.days[d]))
                            Positioned(
                              top: slot.startMinutes /
                                  60 *
                                  TimeGridMetrics.hourHeight,
                              height: ((slot.endMinutes - slot.startMinutes) /
                                      60 *
                                      TimeGridMetrics.hourHeight)
                                  .clamp(TimeGridMetrics.minEntryHeight,
                                      totalHeight),
                              left: TimeGridMetrics.gutterWidth +
                                  dayWidth * d +
                                  (dayWidth / slot.laneCount) *
                                      slot.laneIndex +
                                  AppSpacing.xxs,
                              width: (dayWidth / slot.laneCount) - AppSpacing.xs,
                              child: _MiniBlock(slot: slot),
                            ),
                        ],
                        // "现在"线（今天在这段范围内时才画）
                        if (widget.nowUtc != null)
                          ..._nowLine(context, gridWidth),
                      ],
                    );
                  },
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  List<Widget> _nowLine(BuildContext context, double gridWidth) {
    final now = widget.nowUtc!;
    final todayKey = DayKey.of(now);
    final index = widget.days.indexOf(todayKey);
    if (index < 0) {
      return const [];
    }
    final dayWidth = gridWidth / widget.days.length;
    return [
      Positioned(
        top: minutesFromDayStart(now, todayKey) /
            60 *
            TimeGridMetrics.hourHeight,
        left: TimeGridMetrics.gutterWidth + dayWidth * index,
        width: dayWidth,
        child: Container(
          height: TimeGridMetrics.nowLineHeight,
          color: AppTokens.of(context).nowLine,
        ),
      ),
    ];
  }
}

class _DayHeader extends StatelessWidget {
  const _DayHeader({
    required this.day,
    required this.isSelected,
    required this.isToday,
    this.onTap,
  });

  final DayKey day;
  final bool isSelected;
  final bool isToday;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    final color = isSelected
        ? t.primary
        : (isToday ? t.ink : t.inkSecondary);
    return InkWell(
      onTap: onTap,
      child: Center(
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              weekdayLabel(day),
              style: theme.textTheme.labelSmall?.copyWith(
                color: color,
                fontWeight: (isSelected || isToday) ? FontWeight.w600 : null,
              ),
            ),
            const SizedBox(width: AppSpacing.xxs),
            Text(
              '${day.month}/${day.day}',
              style: theme.textTheme.labelSmall?.copyWith(
                color: isSelected ? t.primary : t.inkTertiary,
                fontFeatures: AppType.tabularFigures,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 时间块（比单日视图更紧凑：只显示标题）。
class _MiniBlock extends StatelessWidget {
  const _MiniBlock({required this.slot});

  final TimelineSlot slot;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = AppTokens.of(context);
    final entry = slot.entry;
    final accent =
        entry.areaColorArgb == null ? t.inkTertiary : Color(entry.areaColorArgb!);
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.xs,
        vertical: AppSpacing.xxs,
      ),
      decoration: BoxDecoration(
        color: entry.isHard
            ? accent.withValues(alpha: 0.18)
            : t.surfaceRaised,
        border: Border(left: BorderSide(color: accent, width: AppLayout.accentBarWidth)),
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(
        entry.title,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: theme.textTheme.labelSmall?.copyWith(color: t.ink),
      ),
    );
  }
}
