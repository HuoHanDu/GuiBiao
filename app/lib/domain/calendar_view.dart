/// 日历视图的类型与日期范围计算（**纯 Dart，可单测**）。
///
/// 为什么把它放进 domain：月视图的 6×7 网格、"三日"的窗口、"周"的起止，
/// 都是**纯日期数学**，与渲染无关。放这里就能在没有 Flutter 的情况下测边界
/// （跨月、跨年、周一起始、闰月）。
///
/// 课程表（course）需要 `Course` / `CourseSession` 两张表，属 M1（规格 §17 D-4
/// "先手录"、§15 M1）。这里只把它列为一种视图，内容由 M1 提供。
library;

import 'day_boundary.dart';

/// 中上那块日历的视图类型。顺序就是切换栏里的顺序。
enum CalendarView {
  year('年'),
  month('月'),
  week('周'),
  threeDay('三日'),
  day('日'),
  course('课程表');

  const CalendarView(this.label);

  /// 切换栏上显示的中文名。
  final String label;

  /// 这个视图需要一个"锚点日"来决定显示哪一段。
  /// 只有"年"和"课程表"不是按日窗口取的。
  bool get isDayWindow => this == week || this == threeDay || this == day;
}

/// 一个月的网格：**周一起始**、固定 6 行 × 7 列 = 42 天，
/// 前后用邻月的日子补满（格子里会标出"不是本月"用于淡化显示）。
///
/// 为什么固定 6 行而不是 4~6 行动态：日历高度固定，切换月份时**布局不会跳**
/// （"大小适中时总能显示整个日历"这条要求，靠的就是尺寸可预测）。
class MonthGrid {
  const MonthGrid({
    required this.year,
    required this.month,
    required this.days,
  });

  final int year;
  final int month;

  /// 42 天，从网格左上角开始。
  final List<DayKey> days;

  static const int rows = 6;
  static const int columns = 7;

  /// 构造某年某月的网格。
  factory MonthGrid.of(int year, int month) {
    final first = DayKey(year, month, 1);
    // DayKey.weekday：1=周一 … 7=周日（与 Dart 的 DateTime.weekday 一致）
    final leading = first.weekday - 1;
    final start = first.addDays(-leading);
    return MonthGrid(
      year: year,
      month: month,
      days: [for (var i = 0; i < rows * columns; i++) start.addDays(i)],
    );
  }

  /// 围绕某一天所在月份构造。
  factory MonthGrid.around(DayKey day) => MonthGrid.of(day.year, day.month);

  bool contains(DayKey day) => days.contains(day);

  bool isInMonth(DayKey day) => day.year == year && day.month == month;

  /// 把 42 天切成 6 行（每行 7 天），渲染层直接按行铺。
  List<List<DayKey>> get weeks => [
        for (var r = 0; r < rows; r++)
          [for (var c = 0; c < columns; c++) days[r * columns + c]],
      ];

  /// 上一个月 / 下一个月（跨年正确）。
  MonthGrid get previousMonth => month == 1
      ? MonthGrid.of(year - 1, 12)
      : MonthGrid.of(year, month - 1);

  MonthGrid get nextMonth =>
      month == 12 ? MonthGrid.of(year + 1, 1) : MonthGrid.of(year, month + 1);

  /// 标题：`2026 年 10 月`。
  String get title => '$year 年 $month 月';
}

/// 周一的 `DayKey`（把任意一天对齐到它所在周的周一）。
DayKey mondayOf(DayKey day) => day.addDays(-(day.weekday - 1));

/// 某个视图在给定锚点日下要显示的日期列表。
///
/// - `day` → 1 天；`threeDay` → 锚点起 3 天；`week` → 本周一…周日；
/// - `month` → 该月的 42 格；`year` → 该年 12 个月的首日（渲染层再展开）；
/// - `course` → 空（M1 提供数据）。
List<DayKey> daysForView(CalendarView view, DayKey anchor) {
  switch (view) {
    case CalendarView.day:
      return [anchor];
    case CalendarView.threeDay:
      return [for (var i = 0; i < 3; i++) anchor.addDays(i)];
    case CalendarView.week:
      final monday = mondayOf(anchor);
      return [for (var i = 0; i < 7; i++) monday.addDays(i)];
    case CalendarView.month:
      return MonthGrid.around(anchor).days;
    case CalendarView.year:
      return [for (var m = 1; m <= 12; m++) DayKey(anchor.year, m, 1)];
    case CalendarView.course:
      return const [];
  }
}

/// 视图的标题文案（顶栏显示"当前在看哪一段"）。
String viewTitle(CalendarView view, DayKey anchor) {
  switch (view) {
    case CalendarView.day:
      return '${anchor.isoDate} ${weekdayLabel(anchor)}';
    case CalendarView.threeDay:
      final last = anchor.addDays(2);
      return '${anchor.month}月${anchor.day}日 – ${last.month}月${last.day}日';
    case CalendarView.week:
      final monday = mondayOf(anchor);
      final sunday = monday.addDays(6);
      return '${monday.month}月${monday.day}日 – ${sunday.month}月${sunday.day}日';
    case CalendarView.month:
      return '${anchor.year} 年 ${anchor.month} 月';
    case CalendarView.year:
      return '${anchor.year} 年';
    case CalendarView.course:
      return '课程表';
  }
}

/// 中文星期。
String weekdayLabel(DayKey day) {
  const names = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  return names[day.weekday - 1];
}

/// 星期表头（周一起始），月/周视图共用。
List<String> weekdayHeaders() => const ['一', '二', '三', '四', '五', '六', '日'];
