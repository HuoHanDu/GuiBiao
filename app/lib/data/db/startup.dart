/// 启动期的一次性工作（数据侧）。
library;

import 'database.dart';
import 'write_clock.dart';

/// 把库里已有的最大时间戳喂给 [WriteClock]，让"严格单调递增"跨重启也成立。
///
/// 为什么需要：`MonotonicStamp` 只记住**本次进程**发过的时间戳。如果系统时钟被回拨
/// （手动改时间、NTP 跳变、时区迁移），重启后的第一个 `updated_at` 可能小于库里已有值，
/// 于是 M1 用 `updated_at` 决胜的 LWW 会判错"谁是最后一次写入"。
/// 启动时读一次最大值播种，就堵住了这个洞。
Future<void> seedWriteClockFromDatabase(
  GuiBiaoDatabase db,
  WriteClock writeClock,
) async {
  final row = await db.customSelect('''
    SELECT MAX(candidate) AS latest FROM (
      SELECT MAX(updated_at_us) AS candidate FROM tasks
      UNION ALL SELECT MAX(updated_at_us) FROM events
      UNION ALL SELECT MAX(updated_at_us) FROM areas
      UNION ALL SELECT MAX(last_synced_at_us) FROM sync_states
      UNION ALL SELECT MAX(updated_at_us) FROM settings
    )
  ''').getSingle();

  final latest = row.data['latest'] as int?;
  if (latest != null) {
    writeClock.observe(DateTime.fromMicrosecondsSinceEpoch(latest, isUtc: true));
  }
}
