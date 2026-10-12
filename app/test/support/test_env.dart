/// 测试用的共享装配（内存数据库、固定时钟、确定性 id）。
library;

import 'package:drift/drift.dart' show driftRuntimeOptions;
import 'package:drift/native.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/db/write_clock.dart';
import 'package:guibiao/data/ids.dart';
import 'package:guibiao/domain/clock.dart';

/// 内存数据库。默认**不**种入默认领域，避免断言里混进 6 行无关数据。
GuiBiaoDatabase newTestDb({bool seedDefaultAreas = false}) {
  // 每个用例都会开一个独立的内存库，drift 的"同一数据库类被创建多次"警告在这里是误报
  // （executor 各不相同），关掉以免刷屏掩盖真正的告警。
  driftRuntimeOptions.dontWarnAboutMultipleDatabases = true;
  return GuiBiaoDatabase(NativeDatabase.memory(),
      seedDefaultAreas: seedDefaultAreas);
}

/// 固定时钟：让"今天"在测试里是确定的（2026-10-13 00:46 UTC，即北京时间 08:46）。
final DateTime kTestNowUtc = DateTime.utc(2026, 10, 13, 0, 46);

WriteClock newTestWriteClock([DateTime? now]) =>
    WriteClock(FixedClock(now ?? kTestNowUtc));

/// 确定性 id 生成器：`prefix-1`, `prefix-2`, …
IdGenerator sequentialIds([String prefix = 'id']) {
  var n = 0;
  return () => '$prefix-${++n}';
}
