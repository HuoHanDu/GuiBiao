/// 造一份**演示数据**到指定数据库文件，用来在真实数据下检查界面
/// （月视图格子够不够放、周视图列宽合不合适、年视图的点看不看得出密度）。
///
/// **诊断/验证工具，不是产品代码。** 它刻意要求显式传 `--db=`，
/// 并且拒绝写进应用默认数据库，避免污染你的真实数据。
///
/// 用法：
/// ```
/// dart run tool/seed_demo.dart --db=C:\Temp\guibiao-demo.sqlite
/// ```
/// 然后：
/// ```
/// build\windows\x64\runner\Release\guibiao.exe --db=C:\Temp\guibiao-demo.sqlite
/// ```
library;

import 'dart:io';

import 'package:drift/native.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/db/startup.dart';
import 'package:guibiao/data/db/write_clock.dart';
import 'package:guibiao/data/repository/drift_area_repository.dart';
import 'package:guibiao/data/repository/drift_event_repository.dart';
import 'package:guibiao/data/repository/drift_task_repository.dart';
import 'package:guibiao/domain/clock.dart';
import 'package:guibiao/domain/day_boundary.dart';

/// 演示数据围绕的那一天（北京）。写成固定值，截图才可复现。
const _anchor = DayKey(2026, 10, 13); // 周二

/// 北京 = UTC+8。
DateTime _bj(int year, int month, int day, [int hour = 0, int minute = 0]) =>
    DateTime.utc(year, month, day, hour, minute).subtract(chinaOffset);

Future<void> main(List<String> args) async {
  final dbArg = args
      .where((a) => a.startsWith('--db='))
      .map((a) => a.substring('--db='.length))
      .firstOrNull;
  if (dbArg == null || dbArg.isEmpty) {
    stderr.writeln('必须显式指定数据库：dart run tool/seed_demo.dart --db=<路径>');
    exit(2);
  }
  final path = File(dbArg).absolute.path;
  final appData = Platform.environment['APPDATA'] ?? '';
  if (appData.isNotEmpty && path.startsWith(appData)) {
    stderr.writeln('拒绝写入应用默认数据目录（$appData）——演示数据不该污染真实库。');
    exit(2);
  }

  final file = File(path);
  if (file.existsSync()) {
    file.deleteSync(); // 每次从干净状态开始，结果可复现
  }
  file.parent.createSync(recursive: true);

  final db = GuiBiaoDatabase(NativeDatabase(file));
  final clock = SystemClock();
  final writeClock = WriteClock(clock);
  await seedWriteClockFromDatabase(db, writeClock);

  final areas = DriftAreaRepository(db, writeClock);
  final tasks = DriftTaskRepository(db, writeClock);
  final events = DriftEventRepository(db, writeClock);

  // ── 领域（D-2：用户自定义表；空 area_id = 收集箱）──────────────────────
  final study = await areas.create(name: '学业', colorArgb: 0xFF2E5090);
  final startup = await areas.create(name: '初创公司', colorArgb: 0xFFD97706);
  final growth = await areas.create(name: '自我提升', colorArgb: 0xFF2D7A3E);
  final project = await areas.create(name: '个人项目', colorArgb: 0xFF7BA3E8);

  // ── 日程（课程表 + 会议 + 跨夜）────────────────────────────────────────
  // 本周的三门课：周一/周三 08:00–09:40，周二 10:00–11:40（都在锚点那一周）
  final monday = _anchor.addDays(-1);
  for (final weekOffset in [0, 7, 14, -7]) {
    await events.create(
      title: '高等数学',
      startAt: _bj(monday.year, monday.month, monday.day + weekOffset, 8, 0),
      endAt: _bj(monday.year, monday.month, monday.day + weekOffset, 9, 40),
      areaId: study.id,
      location: '三教 201',
    );
    await events.create(
      title: '数据库原理',
      startAt: _bj(monday.year, monday.month, monday.day + 1 + weekOffset, 10, 0),
      endAt: _bj(monday.year, monday.month, monday.day + 1 + weekOffset, 11, 40),
      areaId: study.id,
      location: '实验楼 B305',
    );
    await events.create(
      title: '英语精读',
      startAt: _bj(monday.year, monday.month, monday.day + 2 + weekOffset, 14, 0),
      endAt: _bj(monday.year, monday.month, monday.day + 2 + weekOffset, 15, 40),
      areaId: growth.id,
    );
  }

  // 锚点当天的几件事：含一个硬约束、一个重叠（看分列算法）、一个跨夜
  await events.create(
    title: '组会（必须到）',
    startAt: _bj(_anchor.year, _anchor.month, _anchor.day, 15, 0),
    endAt: _bj(_anchor.year, _anchor.month, _anchor.day, 16, 30),
    areaId: startup.id,
    isHard: true,
  );
  await events.create(
    title: '和导师讨论选题',
    startAt: _bj(_anchor.year, _anchor.month, _anchor.day, 16, 0),
    endAt: _bj(_anchor.year, _anchor.month, _anchor.day, 17, 0),
    areaId: study.id,
  );
  await events.create(
    title: '深夜部署窗口',
    startAt: _bj(_anchor.year, _anchor.month, _anchor.day, 23, 30),
    endAt: _bj(_anchor.year, _anchor.month, _anchor.day + 1, 1, 30),
    areaId: project.id,
  );
  await events.create(
    title: '跑一次流量实验',
    startAt: _bj(_anchor.year, _anchor.month, _anchor.day + 2, 19, 0),
    endAt: _bj(_anchor.year, _anchor.month, _anchor.day + 2, 21, 30),
    areaId: startup.id,
  );

  // ── 待办（截止日铺满本周与本月，含逾期与已完成）────────────────────────
  Future<void> task(
    String title, {
    DateTime? due,
    String? areaId,
    int? estimateMin,
    bool hard = false,
    bool completed = false,
  }) async {
    final created = await tasks.create(
      title: title,
      areaId: areaId,
      dueAt: due,
      estimateMin: estimateMin,
      isHard: hard,
    );
    if (completed) {
      await tasks.setCompleted(created.id, completed: true);
    }
  }

  await task('数据库第 3 次作业',
      due: _bj(_anchor.year, _anchor.month, _anchor.day, 23, 59),
      areaId: study.id,
      estimateMin: 120,
      hard: true);
  await task('读完《操作系统导论》第 5 章',
      due: _bj(_anchor.year, _anchor.month, _anchor.day, 22, 0),
      areaId: study.id,
      estimateMin: 90);
  await task('给投资人回邮件',
      due: _bj(_anchor.year, _anchor.month, _anchor.day, 18, 0),
      areaId: startup.id,
      estimateMin: 30,
      hard: true);
  await task('健身 · 推日', due: _bj(_anchor.year, _anchor.month, _anchor.day, 20, 0), areaId: growth.id);
  // 逾期（截止在锚点之前）
  await task('交实验报告',
      due: _bj(_anchor.year, _anchor.month, _anchor.day - 2, 23, 59),
      areaId: study.id,
      estimateMin: 60,
      hard: true);
  await task('整理上周复盘',
      due: _bj(_anchor.year, _anchor.month, _anchor.day - 1, 22, 0),
      areaId: growth.id);
  // 已经做完的
  await task('把服务器迁到新域名',
      due: _bj(_anchor.year, _anchor.month, _anchor.day - 1, 12, 0),
      areaId: project.id,
      completed: true);
  // 没截止时刻的（收集箱 / 各领域）
  await task('想一个能跑通的最小闭环', areaId: startup.id);
  await task('研究一下对象存储的计费', areaId: project.id, estimateMin: 45);
  await task('背 50 个单词', areaId: growth.id, estimateMin: 25);
  await task('还没想好放哪件事', estimateMin: 15);

  // 本月其他几天各撒一点，看月视图格子的信息密度
  await task('周报', due: _bj(2026, 10, 16, 18, 0), areaId: startup.id, estimateMin: 40);
  await task('小组作业分工', due: _bj(2026, 10, 16, 21, 0), areaId: study.id);
  await task('看完一节网课', due: _bj(2026, 10, 15, 21, 0), areaId: growth.id, estimateMin: 50);
  await task('周会材料', due: _bj(2026, 10, 19, 9, 30), areaId: startup.id, estimateMin: 30);
  await task('月复盘', due: _bj(2026, 10, 31, 21, 0), areaId: growth.id, estimateMin: 60);
  await task('期中复习计划', due: _bj(2026, 10, 26, 20, 0), areaId: study.id, estimateMin: 90);
  await task('交房租', due: _bj(2026, 10, 20, 12, 0), estimateMin: 10);

  await db.close();

  stdout.writeln('演示数据已写入：$path');
  stdout.writeln('启动：build\\windows\\x64\\runner\\Release\\guibiao.exe --db=$path');
}
