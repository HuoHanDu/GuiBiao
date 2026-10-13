/// 日历视图数学的测试（纯逻辑）：网格、跨月跨年、周一起始、范围。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/domain/calendar_view.dart';
import 'package:guibiao/domain/day_boundary.dart';

void main() {
  test('月网格固定 6×7=42 天，周一起始', () {
    final grid = MonthGrid.of(2026, 10);

    expect(grid.days.length, 42);
    expect(grid.weeks.length, 6);
    expect(grid.weeks.every((w) => w.length == 7), isTrue);

    // 每行第一列必须是周一
    for (final week in grid.weeks) {
      expect(week.first.weekday, DateTime.monday,
          reason: '第一列是周一：${week.first.isoDate}');
    }
    // 10 月 1 日是周四（2026-10-01）→ 网格应从 9 月 28 日（周一）开始
    expect(grid.days.first.isoDate, '2026-09-28');
    expect(grid.isInMonth(const DayKey(2026, 9, 28)), isFalse);
    expect(grid.isInMonth(const DayKey(2026, 10, 1)), isTrue);
  });

  test('网格覆盖整月每一天，且不重不漏', () {
    for (final month in [1, 2, 4, 10, 12]) {
      final grid = MonthGrid.of(2026, month);
      final inMonth = grid.days.where(grid.isInMonth).toList();
      expect(inMonth.first.day, 1, reason: '$month 月：应包含 1 号');
      final daysInMonth = DateTime.utc(2026, month + 1, 0).day;
      expect(inMonth.length, daysInMonth, reason: '$month 月天数');
      expect(grid.days.toSet().length, 42, reason: '42 天不能重复');
    }
  });

  test('跨年：1 月的上一个月是去年 12 月，12 月的下一个月是明年 1 月', () {
    expect(MonthGrid.of(2026, 1).previousMonth.title, '2025 年 12 月');
    expect(MonthGrid.of(2026, 12).nextMonth.title, '2027 年 1 月');
  });

  test('闰年二月：2028-02 有 29 天', () {
    final grid = MonthGrid.of(2028, 2);
    expect(grid.days.where(grid.isInMonth).length, 29);
  });

  test('mondayOf：任意一天都对齐到本周一', () {
    // 2026-10-13 是周二 → 本周一是 10-12
    expect(mondayOf(const DayKey(2026, 10, 13)).isoDate, '2026-10-12');
    // 周一自己
    expect(mondayOf(const DayKey(2026, 10, 12)).isoDate, '2026-10-12');
    // 周日属于"本周"（周一起始），不是下一周
    expect(mondayOf(const DayKey(2026, 10, 18)).isoDate, '2026-10-12');
    // 跨月
    expect(mondayOf(const DayKey(2026, 11, 1)).isoDate, '2026-10-26');
  });

  test('各视图的日期范围', () {
    const anchor = DayKey(2026, 10, 13); // 周二

    expect(daysForView(CalendarView.day, anchor).map((d) => d.isoDate),
        ['2026-10-13']);

    expect(daysForView(CalendarView.threeDay, anchor).map((d) => d.isoDate),
        ['2026-10-13', '2026-10-14', '2026-10-15']);

    final week = daysForView(CalendarView.week, anchor);
    expect(week.length, 7);
    expect(week.first.isoDate, '2026-10-12'); // 周一
    expect(week.last.isoDate, '2026-10-18'); // 周日

    expect(daysForView(CalendarView.month, anchor).length, 42);
    expect(daysForView(CalendarView.year, anchor).length, 12);
    expect(daysForView(CalendarView.course, anchor), isEmpty);
  });

  test('视图标题是"人话"，且周跨月时两端月份各自正确', () {
    expect(viewTitle(CalendarView.month, const DayKey(2026, 10, 13)), '2026 年 10 月');
    expect(viewTitle(CalendarView.year, const DayKey(2026, 3, 1)), '2026 年');
    expect(viewTitle(CalendarView.day, const DayKey(2026, 10, 13)), '2026-10-13 周二');
    // 2026-07-30（周四）所在周跨月
    expect(viewTitle(CalendarView.week, const DayKey(2026, 7, 30)), '7月27日 – 8月2日');
    expect(viewTitle(CalendarView.threeDay, const DayKey(2026, 10, 31)), '10月31日 – 11月2日');
  });

  test('星期表头是周一起始的七个字', () {
    expect(weekdayHeaders(), ['一', '二', '三', '四', '五', '六', '日']);
    expect(weekdayLabel(const DayKey(2026, 10, 12)), '周一');
    expect(weekdayLabel(const DayKey(2026, 10, 18)), '周日');
  });
}
