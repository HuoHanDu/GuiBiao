/// "一天"的边界与日期键（**纯 Dart**）。
///
/// 规格 §9.3：本地统一存 UTC，展示时转本地；所有"日"的边界按 `Asia/Shanghai` 的**本地日**切，
/// **不能让 UTC 的 00:00 把凌晨 1 点的记录算到昨天**。
///
/// 为什么用固定 +08:00 而不是 `timezone` 包：中国大陆自 1991 年起不实行夏令时，
/// 固定偏移是准确且稳定的（规格 §7.2 要求通知调度用 `zonedSchedule` + `timezone`，
/// 那是**调度**层的事，不改变这里"日界"的定义）。
library;

/// 中国标准时间相对 UTC 的固定偏移。
const Duration chinaOffset = Duration(hours: 8);

/// 中国本地日的一天（年-月-日），不含时刻。
///
/// 这是"属于哪一天"的唯一判据：`DayKey.of(instant)`。
class DayKey implements Comparable<DayKey> {
  const DayKey(this.year, this.month, this.day);

  final int year;
  final int month;
  final int day;

  /// 把一个**时刻**（任意时区，内部先转 UTC）落到它所属的中国本地日。
  factory DayKey.of(DateTime instant) {
    final shifted = instant.toUtc().add(chinaOffset);
    return DayKey(shifted.year, shifted.month, shifted.day);
  }

  /// 从"本地日历意义上的年月日"构造（例如用户输入的 2026-10-13）。
  factory DayKey.fromLocalDate(DateTime localDate) =>
      DayKey(localDate.year, localDate.month, localDate.day);

  /// 数据库与数据包里存这一天的标识，形如 `2026-10-13`。
  String get isoDate =>
      '${year.toString().padLeft(4, '0')}-'
      '${month.toString().padLeft(2, '0')}-'
      '${day.toString().padLeft(2, '0')}';

  /// 这一天在中国的 00:00 对应的 **UTC** 时刻。
  DateTime get startUtc => DateTime.utc(year, month, day).subtract(chinaOffset);

  /// 这一天的 24:00（= 次日 00:00）对应的 **UTC** 时刻，**不含**。
  DateTime get endUtc => DateTime.utc(year, month, day, 23, 59, 59, 999)
      .add(const Duration(milliseconds: 1))
      .subtract(chinaOffset);

  /// 半开区间 `[startUtc, endUtc)`——查询某天数据时用它，避免边界重复计数。
  bool contains(DateTime instant) {
    final utc = instant.toUtc();
    return !utc.isBefore(startUtc) && utc.isBefore(endUtc);
  }

  /// 只有截止时间的任务是否"落在今天"（而不是"今天以前"）。逾期用 `compareTo < 0`。
  bool isSameAs(DayKey other) => compareTo(other) == 0;

  DayKey addDays(int days) {
    final shifted = startUtc.add(chinaOffset).add(Duration(days: days));
    return DayKey(shifted.year, shifted.month, shifted.day);
  }

  int get weekday => startUtc.add(chinaOffset).weekday; // 1=周一 … 7=周日

  @override
  int compareTo(DayKey other) {
    if (year != other.year) return year - other.year;
    if (month != other.month) return month - other.month;
    return day - other.day;
  }

  @override
  bool operator ==(Object other) =>
      other is DayKey &&
      other.year == year &&
      other.month == month &&
      other.day == day;

  @override
  int get hashCode => Object.hash(year, month, day);

  @override
  String toString() => isoDate;
}

/// 一个时刻在一张 24 小时网格上的位置：距当日 00:00 的分钟数（可能 < 0 或 > 1440，
/// 用于跨天块的裁剪；裁剪是渲染层的事，这里只给事实）。
double minutesFromDayStart(DateTime instant, DayKey day) =>
    instant.toUtc().difference(day.startUtc).inMinutes.toDouble();

/// 把网格上的分钟数换算回 UTC 时刻（拖拽改时间时用）。
DateTime instantAtMinutes(DayKey day, double minutes) =>
    day.startUtc.add(Duration(seconds: (minutes * 60).round()));
