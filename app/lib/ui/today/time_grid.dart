/// 时间网格（自绘组件，M0 的 signature 候选之一）。
///
/// 只认 [CalendarEntry] 投影（规格 §9.2 / ADR-0001），不认 Task/Event 实体。
/// 布局算法在 [layoutTimeline]（纯函数，已被单测覆盖）；本文件只做像素换算与绘制。
library;

import 'package:flutter/material.dart';

import '../../domain/calendar_entry.dart';
import '../../domain/day_boundary.dart';
import '../../domain/timeline_layout.dart';
import '../../styles/tokens.dart';

class TimeGrid extends StatefulWidget {
  const TimeGrid({
    super.key,
    required this.day,
    required this.entries,
    this.nowUtc,
    this.onTapEntry,
  });

  final DayKey day;

  /// 当天的日历投影（含日程与任务；只有 [CalendarEntry.isTimedBlock] 的会画出来）。
  final List<CalendarEntry> entries;

  /// 当前时刻（UTC），用于画"现在"线。为空则不画。
  final DateTime? nowUtc;

  final void Function(CalendarEntry entry)? onTapEntry;

  @override
  State<TimeGrid> createState() => _TimeGridState();
}

class _TimeGridState extends State<TimeGrid> {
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
    final theme = Theme.of(context);
    final slots = layoutTimeline(widget.entries, widget.day);
    final totalHeight =
        TimeGridMetrics.hoursPerDay * TimeGridMetrics.hourHeight;

    return Scrollbar(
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

              return Stack(
                children: [
                  // 小时刻度与横线
                  for (var hour = 0; hour < TimeGridMetrics.hoursPerDay; hour++)
                    Positioned(
                      top: hour * TimeGridMetrics.hourHeight,
                      left: 0,
                      right: 0,
                      height: TimeGridMetrics.hourHeight,
                      child: _HourRow(hour: hour, theme: theme),
                    ),

                  // 时间块
                  for (final slot in slots)
                    Positioned(
                      top: slot.startMinutes / 60 * TimeGridMetrics.hourHeight,
                      height: ((slot.endMinutes - slot.startMinutes) / 60 *
                              TimeGridMetrics.hourHeight)
                          .clamp(TimeGridMetrics.minEntryHeight, totalHeight),
                      left: TimeGridMetrics.gutterWidth +
                          (gridWidth / slot.laneCount) * slot.laneIndex +
                          AppSpacing.xs,
                      width: (gridWidth / slot.laneCount) - AppSpacing.sm,
                      child: _EntryBlock(
                        slot: slot,
                        onTap: widget.onTapEntry == null
                            ? null
                            : () => widget.onTapEntry!(slot.entry),
                      ),
                    ),

                  // "现在"线
                  if (widget.nowUtc != null &&
                      widget.nowUtc!.toUtc().isAfter(widget.day.startUtc) &&
                      widget.nowUtc!.toUtc().isBefore(widget.day.endUtc))
                    Positioned(
                      top: minutesFromDayStart(widget.nowUtc!, widget.day) /
                          60 *
                          TimeGridMetrics.hourHeight,
                      left: TimeGridMetrics.gutterWidth,
                      right: 0,
                      child: Container(
                        height: TimeGridMetrics.nowLineHeight,
                        color: AppTokens.of(context).nowLine,
                      ),
                    ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _HourRow extends StatelessWidget {
  const _HourRow({required this.hour, required this.theme});

  final int hour;
  final ThemeData theme;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: TimeGridMetrics.gutterWidth,
          child: Padding(
            padding: const EdgeInsets.only(right: AppSpacing.sm),
            child: Text(
              '${hour.toString().padLeft(2, '0')}:00',
              textAlign: TextAlign.right,
              style: theme.textTheme.bodySmall,
            ),
          ),
        ),
        Expanded(
          child: Container(
            decoration: BoxDecoration(
              border: Border(
                top: BorderSide(
                  color: theme.colorScheme.outlineVariant,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// 单个时间块。硬约束用实色（必须做），软目标用描边（想做）——一眼可分（§3 需求 1 补充点 1）。
class _EntryBlock extends StatelessWidget {
  const _EntryBlock({required this.slot, this.onTap});

  final TimelineSlot slot;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final entry = slot.entry;
    final accent = entry.areaColorArgb == null
        ? AppTokens.of(context).inkTertiary
        : Color(entry.areaColorArgb!);
    final isHard = entry.isHard;

    final label = StringBuffer(entry.title);
    final start = entry.startAt;
    final end = entry.endAt;
    if (start != null && end != null) {
      final localStart = start.toUtc().add(chinaOffset);
      final localEnd = end.toUtc().add(chinaOffset);
      label.write(
          '  ${_hhmm(localStart)}–${_hhmm(localEnd)}');
    }

    return Semantics(
      button: onTap != null,
      label: '日程 ${entry.title}',
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppRadius.sm),
        child: Container(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.sm,
            vertical: AppSpacing.xs,
          ),
          decoration: BoxDecoration(
            color: isHard
                ? accent.withValues(alpha: 0.18)
                : theme.colorScheme.surface,
            border: Border(
              left: BorderSide(color: accent, width: AppLayout.accentBarWidth),
              top: BorderSide(
                color: isHard ? accent : (theme.dividerTheme.color ?? accent),
              ),
              right: BorderSide(
                color: isHard ? accent : (theme.dividerTheme.color ?? accent),
              ),
              bottom: BorderSide(
                color: isHard ? accent : (theme.dividerTheme.color ?? accent),
              ),
            ),
            borderRadius: BorderRadius.circular(AppRadius.sm),
          ),
          child: Text(
            label.toString(),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.textTheme.bodyMedium?.color,
            ),
          ),
        ),
      ),
    );
  }

  static String _hhmm(DateTime local) =>
      '${local.hour.toString().padLeft(2, '0')}:'
      '${local.minute.toString().padLeft(2, '0')}';
}
