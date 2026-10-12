/// 领域（Area）仓储测试。
///
/// **重点锁住 D-2⑤：删除领域时其条目回到"未归类"，不级联删除。**
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/repository/drift_area_repository.dart';
import 'package:guibiao/data/repository/drift_event_repository.dart';
import 'package:guibiao/data/repository/drift_task_repository.dart';
import 'package:guibiao/domain/day_boundary.dart';

import '../support/test_env.dart';

const _today = DayKey(2026, 10, 13);

void main() {
  test('新建领域后可读回；名称为空被拒绝', () async {
    final db = newTestDb();
    addTearDown(db.close);
    final areas = DriftAreaRepository(db, newTestWriteClock(), idGenerator: sequentialIds('a'));

    final created = await areas.create(name: '  学业  ', colorArgb: 0xFF4C6EF5);
    expect(created.name, '学业', reason: '名称应去掉首尾空白');

    final all = await areas.listAll();
    expect(all.map((a) => a.id), [created.id]);

    expect(() => areas.create(name: '   '), throwsA(isA<ArgumentError>()));
  });

  test('D-2⑤：删除领域 → 条目回"未归类"，但**条目本身还在**（不级联删除）', () async {
    final db = newTestDb();
    addTearDown(db.close);
    final clock = newTestWriteClock();
    final areas = DriftAreaRepository(db, clock, idGenerator: sequentialIds('a'));
    final tasks = DriftTaskRepository(db, clock, idGenerator: sequentialIds('t'));
    final events = DriftEventRepository(db, clock, idGenerator: sequentialIds('e'));

    final area = await areas.create(name: '学业');
    final task = await tasks.create(
      title: '数据库作业',
      areaId: area.id,
      dueAt: DateTime.parse('2026-10-13T23:59:00+08:00'),
    );
    final event = await events.create(
      title: '组会',
      areaId: area.id,
      startAt: DateTime.parse('2026-10-13T14:00:00+08:00'),
      endAt: DateTime.parse('2026-10-13T16:00:00+08:00'),
    );

    await areas.softDelete(area.id);

    // 领域消失
    expect(await areas.listAll(), isEmpty);

    // 条目还在，只是回到未归类（收集箱）
    final taskAfter = await tasks.findById(task.id);
    expect(taskAfter, isNotNull, reason: '领域删除不得级联删除任务');
    expect(taskAfter!.areaId, isNull);
    expect(taskAfter.isDeleted, isFalse);

    final eventsAfter = await events.listIntersecting(_today);
    expect(eventsAfter.map((e) => e.id), [event.id]);
    expect(eventsAfter.single.areaId, isNull, reason: '领域删除不得级联删除日程');
  });

  test('watchAll 不含墓碑，且按 sortKey 排序', () async {
    final db = newTestDb();
    addTearDown(db.close);
    final areas = DriftAreaRepository(db, newTestWriteClock(), idGenerator: sequentialIds('a'));

    await areas.create(name: 'B');
    await areas.create(name: 'A');
    final removed = await areas.create(name: 'C');
    await areas.softDelete(removed.id);

    final watched = await areas.watchAll().first;
    expect(watched.map((a) => a.name), ['B', 'A']);
  });
}
