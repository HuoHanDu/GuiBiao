/// 文件库持久化测试：**"关掉应用再打开，数据还在"**（规格 P0-1 的验收项之一）。
///
/// 为什么要单独测文件库：其它仓储测试用的是内存库（`NativeDatabase.memory()`），
/// 而真机跑的是 `driftDatabase(name: 'guibiao')` 落盘的文件库——这条路径不测就等于没验证。
/// 这里直接对同一个 sqlite 文件"关闭 → 重新打开"，等价于重启应用。
library;

import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/repository/drift_area_repository.dart';
import 'package:guibiao/data/repository/drift_event_repository.dart';
import 'package:guibiao/data/repository/drift_task_repository.dart';
import 'package:guibiao/domain/day_boundary.dart';

import '../support/test_env.dart';

void main() {
  late Directory dir;
  late File dbFile;

  setUp(() {
    dir = Directory.systemTemp.createTempSync('guibiao_persist');
    dbFile = File('${dir.path}${Platform.pathSeparator}guibiao.sqlite');
  });

  tearDown(() {
    if (dir.existsSync()) {
      dir.deleteSync(recursive: true);
    }
  });

  test('写入 → 关闭 → 重新打开：任务、日程、领域都还在', () async {
    // ── 第一次打开（"首启"）：种默认领域 + 记一件事 ─────────────────────
    var db = GuiBiaoDatabase(NativeDatabase(dbFile), seedDefaultAreas: true);
    final writeClock = newTestWriteClock();
    final tasks = DriftTaskRepository(db, writeClock, idGenerator: sequentialIds('t'));
    final events = DriftEventRepository(db, writeClock, idGenerator: sequentialIds('e'));

    final area = (await DriftAreaRepository(db, writeClock).listAll()).first;
    await tasks.create(
      title: '重启前写的事',
      areaId: area.id,
      dueAt: DateTime.parse('2026-10-13T21:00:00+08:00').toUtc(),
      estimateMin: 30,
      isHard: true,
    );
    await events.create(
      title: '重启前的会',
      startAt: DateTime.parse('2026-10-13T14:00:00+08:00').toUtc(),
      endAt: DateTime.parse('2026-10-13T15:00:00+08:00').toUtc(),
    );
    await db.close();

    expect(dbFile.existsSync(), isTrue, reason: '库里应该真的落了一个 sqlite 文件');

    // ── 第二次打开（"重启应用"）：不该再种一次默认领域，且数据都在 ───────
    db = GuiBiaoDatabase(NativeDatabase(dbFile), seedDefaultAreas: true);
    addTearDown(db.close);

    final tasksAfter = await DriftTaskRepository(db, newTestWriteClock()).listAll();
    expect(tasksAfter.map((t) => t.title), ['重启前写的事']);
    expect(tasksAfter.single.estimateMin, 30);
    expect(tasksAfter.single.isHard, isTrue);
    expect(tasksAfter.single.dueAt, DateTime.parse('2026-10-13T21:00:00+08:00').toUtc());

    final areasAfter = await DriftAreaRepository(db, newTestWriteClock()).listAll();
    expect(areasAfter.length, kDefaultAreas.length,
        reason: '种子只在首次建库时种一次，重开不该翻倍');

    final eventsAfter = await DriftEventRepository(db, newTestWriteClock())
        .listIntersecting(const DayKey(2026, 10, 13));
    expect(eventsAfter.map((e) => e.title), ['重启前的会']);
  });

  test('软删除也落盘：重启后被删的条目依然不可见，墓碑还在', () async {
    var db = GuiBiaoDatabase(NativeDatabase(dbFile));
    final tasks = DriftTaskRepository(db, newTestWriteClock(), idGenerator: sequentialIds('t'));
    final task = await tasks.create(title: '会被删的');
    await tasks.create(title: '留着的');
    await tasks.softDelete(task.id);
    await db.close();

    db = GuiBiaoDatabase(NativeDatabase(dbFile));
    addTearDown(db.close);

    final after = await DriftTaskRepository(db, newTestWriteClock()).listAll();
    expect(after.map((t) => t.title), ['留着的']);

    final raw = await db.customSelect('SELECT COUNT(*) AS c FROM tasks').getSingle();
    expect(raw.data['c'], 2, reason: '被删的那行要留墓碑，不能真删（§11.2）');
  });
}
