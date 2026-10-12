/// 日程仓储测试：时间块 CRUD、**相交查询**（跨天块）、软删除过滤。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/repository/drift_event_repository.dart';
import 'package:guibiao/domain/day_boundary.dart';

import '../support/test_env.dart';

const _today = DayKey(2026, 10, 13);
const _tomorrow = DayKey(2026, 10, 14);

void main() {
  late GuiBiaoDatabase db;
  late DriftEventRepository events;

  setUp(() {
    db = newTestDb();
    events = DriftEventRepository(db, newTestWriteClock(), idGenerator: sequentialIds('e'));
  });

  tearDown(() async => db.close());

  test('新建日程后可按天查回，时刻存 UTC', () async {
    final event = await events.create(
      title: '  组会  ',
      startAt: DateTime.parse('2026-10-13T14:00:00+08:00'),
      endAt: DateTime.parse('2026-10-13T16:00:00+08:00'),
      location: '线上',
      isHard: true,
    );

    expect(event.title, '组会');
    expect(event.startAt.isUtc, isTrue);
    expect(event.startAt, DateTime.utc(2026, 10, 13, 6));
    expect(event.duration, const Duration(hours: 2));

    final today = await events.listIntersecting(_today);
    expect(today.map((e) => e.id), [event.id]);
    expect(today.single.location, '线上');
    expect(today.single.isHard, isTrue);
  });

  test('结束时间必须晚于开始时间，否则拒绝', () async {
    expect(
      () => events.create(
        title: '错的',
        startAt: DateTime.utc(2026, 10, 13, 6),
        endAt: DateTime.utc(2026, 10, 13, 6),
      ),
      throwsA(isA<ArgumentError>()),
    );
  });

  test('跨天块在两天都能查回（相交判定，不是起点判定）', () async {
    // 北京 10-13 23:30 → 10-14 01:00
    final event = await events.create(
      title: '跨天',
      startAt: DateTime.parse('2026-10-13T23:30:00+08:00'),
      endAt: DateTime.parse('2026-10-14T01:00:00+08:00'),
    );

    expect((await events.listIntersecting(_today)).map((e) => e.id), [event.id]);
    expect((await events.listIntersecting(_tomorrow)).map((e) => e.id), [event.id]);
  });

  test('相邻日但不重叠的日程互不串天', () async {
    // 10-14 00:00 → 01:00 只属于 14 日，不属于 13 日
    final event = await events.create(
      title: '次日凌晨',
      startAt: DateTime.parse('2026-10-14T00:00:00+08:00'),
      endAt: DateTime.parse('2026-10-14T01:00:00+08:00'),
    );

    expect(await events.listIntersecting(_today), isEmpty);
    expect((await events.listIntersecting(_tomorrow)).map((e) => e.id), [event.id]);
  });

  test('软删除后不再出现在任何一天，且留下墓碑', () async {
    final event = await events.create(
      title: '要删的会',
      startAt: DateTime.utc(2026, 10, 13, 6),
      endAt: DateTime.utc(2026, 10, 13, 7),
    );
    await events.softDelete(event.id);

    expect(await events.listIntersecting(_today), isEmpty);
    final raw = await db.select(db.events).getSingle();
    expect(raw.deletedAtUs, isNotNull, reason: '必须留墓碑，不能真删（§11.2）');
  });

  test('修改日程会推进 updated_at 并落库', () async {
    final event = await events.create(
      title: '组会',
      startAt: DateTime.utc(2026, 10, 13, 6),
      endAt: DateTime.utc(2026, 10, 13, 8),
    );

    // 模拟"把组会挪到 16:00"（§3 需求 3 的例子）
    await events.update(event.copyWith(
      startAt: DateTime.utc(2026, 10, 13, 8),
      endAt: DateTime.utc(2026, 10, 13, 10),
    ));

    final readBack = (await events.listIntersecting(_today)).single;
    expect(readBack.startAt, DateTime.utc(2026, 10, 13, 8));
    expect(readBack.updatedAt.isAfter(event.updatedAt), isTrue);
  });

  test('按开始时间排序', () async {
    await events.create(
      title: '晚',
      startAt: DateTime.utc(2026, 10, 13, 9),
      endAt: DateTime.utc(2026, 10, 13, 10),
    );
    await events.create(
      title: '早',
      startAt: DateTime.utc(2026, 10, 13, 1),
      endAt: DateTime.utc(2026, 10, 13, 2),
    );

    final all = await events.listIntersecting(_today);
    expect(all.map((e) => e.title), ['早', '晚']);
  });
}
