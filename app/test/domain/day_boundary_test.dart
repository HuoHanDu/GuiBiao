/// 日界测试（规格 §9.3）：全部按 `Asia/Shanghai` 的本地日切，不能用 UTC 00:00。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/domain/day_boundary.dart';

void main() {
  group('DayKey.of —— 归属哪一天', () {
    test('北京时间凌晨 1 点属于当天，不能被 UTC 00:00 切到昨天', () {
      // 2026-10-13 01:00 +08:00 == 2026-10-12 17:00 UTC
      final instant = DateTime.parse('2026-10-13T01:00:00+08:00');
      expect(DayKey.of(instant), const DayKey(2026, 10, 13));
    });

    test('UTC 12 日 17:00 是中国 13 日 01:00；UTC 12 日 15:59:59 仍是 12 日', () {
      expect(DayKey.of(DateTime.utc(2026, 10, 12, 17)), const DayKey(2026, 10, 13));
      expect(
        DayKey.of(DateTime.utc(2026, 10, 12, 15, 59, 59)),
        const DayKey(2026, 10, 12),
      );
    });

    test('北京时间当天 23:59 属于当天（不是次日）', () {
      final instant = DateTime.parse('2026-10-13T23:59:00+08:00');
      expect(DayKey.of(instant), const DayKey(2026, 10, 13));
    });
  });

  group('DayKey 区间', () {
    const day = DayKey(2026, 10, 13);

    test('startUtc 是 UTC 前一天 16:00，区间是 24 小时半开区间', () {
      expect(day.startUtc, DateTime.utc(2026, 10, 12, 16));
      expect(day.endUtc, DateTime.utc(2026, 10, 13, 16));
      expect(day.endUtc.difference(day.startUtc), const Duration(hours: 24));
    });

    test('contains 是左闭右开，边界不重复计数', () {
      expect(day.contains(DateTime.utc(2026, 10, 12, 16)), isTrue);
      expect(day.contains(DateTime.utc(2026, 10, 13, 15, 59, 59)), isTrue);
      expect(day.contains(DateTime.utc(2026, 10, 13, 16)), isFalse);
      expect(day.contains(DateTime.utc(2026, 10, 12, 15, 59, 59)), isFalse);
    });

    test('isoDate 补零，addDays 跨月正确', () {
      expect(const DayKey(2026, 1, 5).isoDate, '2026-01-05');
      expect(const DayKey(2026, 10, 31).addDays(1), const DayKey(2026, 11, 1));
      expect(const DayKey(2026, 12, 31).addDays(1), const DayKey(2027, 1, 1));
      expect(const DayKey(2026, 1, 1).addDays(-1), const DayKey(2025, 12, 31));
    });

    test('weekday 取本地日：2026-01-01 是周四', () {
      expect(const DayKey(2026, 1, 1).weekday, DateTime.thursday);
    });

    test('compareTo 可用于"是否逾期"判断', () {
      expect(const DayKey(2026, 10, 12).compareTo(day), lessThan(0));
      expect(day.compareTo(day), 0);
      expect(const DayKey(2026, 10, 14).compareTo(day), greaterThan(0));
    });
  });

  group('网格换算', () {
    test('minutesFromDayStart / instantAtMinutes 互逆', () {
      const day = DayKey(2026, 10, 13);
      expect(minutesFromDayStart(day.startUtc, day), 0);
      expect(minutesFromDayStart(day.startUtc.add(const Duration(hours: 9, minutes: 30)), day), 570);
      expect(
        instantAtMinutes(day, 570),
        day.startUtc.add(const Duration(hours: 9, minutes: 30)),
      );
    });
  });
}
