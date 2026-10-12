/// 同步编排测试 —— 这里锁住的是 M0 的一条硬规矩与一道验收门：
/// **任何方向都不静默覆盖**（规格 §11.2）＋**换一台电脑能把全部数据拿回来**（规格 §15 M0）。
library;

import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/repository/drift_area_repository.dart';
import 'package:guibiao/data/repository/drift_event_repository.dart';
import 'package:guibiao/data/repository/drift_task_repository.dart';
import 'package:guibiao/data/sync/object_store.dart';
import 'package:guibiao/data/sync/sync_service.dart';
import 'package:guibiao/domain/clock.dart';
import 'package:guibiao/domain/day_boundary.dart';

import '../support/fake_object_store.dart';
import '../support/test_env.dart';

({GuiBiaoDatabase db, DriftTaskRepository tasks, DriftEventRepository events, DriftAreaRepository areas})
    _device({bool seed = false}) {
  final db = newTestDb(seedDefaultAreas: seed);
  final clock = newTestWriteClock();
  return (
    db: db,
    tasks: DriftTaskRepository(db, clock, idGenerator: sequentialIds('t')),
    events: DriftEventRepository(db, clock, idGenerator: sequentialIds('e')),
    areas: DriftAreaRepository(db, clock, idGenerator: sequentialIds('a')),
  );
}

void main() {
  test('首次上传：不带 If-Match（远端还没有对象），成功后清脏并记住 ETag', () async {
    final a = _device();
    addTearDown(a.db.close);
    final store = FakeObjectStore();
    final sync = SyncService(a.db, store, clock: FixedClock(kTestNowUtc));

    await a.tasks.create(title: '买教材');
    final out = await sync.uploadSnapshot();

    expect(out.kind, SyncOutcomeKind.uploaded);
    expect(store.rawBytes, isNotNull);
    expect(store.seenIfMatch.single, isNull, reason: '首次上传不该带 If-Match');

    final state = await sync.describeState();
    expect(state['dirty'], isFalse, reason: '上传成功后要清掉脏标记');
    expect(state['remoteEtag'], store.currentEtag);
  });

  test('不静默覆盖（HEAD 发现远端被别的设备改过）：直接放弃上传，远端字节原封不动', () async {
    final a = _device();
    addTearDown(a.db.close);
    final store = FakeObjectStore();
    final sync = SyncService(a.db, store, clock: FixedClock(kTestNowUtc));

    await a.tasks.create(title: '设备 A 的事');
    await sync.uploadSnapshot();

    // 另一台设备写了远端
    final otherBytes = utf8.encode('{"format":"guibiao.snapshot","by":"other"}');
    store.writeByOtherDevice(otherBytes);
    final etagByOther = store.currentEtag;

    // 本地又改了，再上传
    await a.tasks.create(title: '设备 A 新加的事');
    final out = await sync.uploadSnapshot();

    expect(out.kind, SyncOutcomeKind.diverged);
    expect(store.rawBytes, equals(otherBytes), reason: '远端必须原封不动');
    expect(store.currentEtag, etagByOther);
  });

  test('不静默覆盖（条件写被服务端拒）：按冲突处理，不重试覆盖', () async {
    final a = _device();
    addTearDown(a.db.close);
    final store = FakeObjectStore();
    final sync = SyncService(a.db, store, clock: FixedClock(kTestNowUtc));

    await a.tasks.create(title: '第一件事');
    await sync.uploadSnapshot();
    final bytesAfterFirst = List<int>.from(store.rawBytes!);

    // 制造竞态：HEAD 时一致，PUT 时已经变了
    store.conflictNextUpload = true;
    await a.tasks.create(title: '第二件事');
    final out = await sync.uploadSnapshot();

    expect(out.kind, SyncOutcomeKind.diverged);
    expect(store.rawBytes, equals(bytesAfterFirst), reason: '被拒的写入不能留下任何痕迹');

    final state = await sync.describeState();
    expect(state['dirty'], isTrue, reason: '没传成功，脏标记必须保留（否则改动会被悄悄丢掉）');
  });

  test('换一台电脑：下载落库后数据完全回来（M0 验收门的核心逻辑）', () async {
    // ── 旧电脑：造数据并上传 ───────────────────────────────────────────
    final old = _device();
    addTearDown(old.db.close);
    final store = FakeObjectStore();
    final syncOld = SyncService(old.db, store, clock: FixedClock(kTestNowUtc));

    final area = await old.areas.create(name: '考研', colorArgb: 0xFF7048E8);
    await old.tasks.create(
      title: '背单词',
      areaId: area.id,
      dueAt: DateTime.parse('2026-10-13T21:00:00+08:00').toUtc(),
      estimateMin: 45,
      isHard: true,
    );
    await old.tasks.create(title: '没归类的事');
    await old.events.create(
      title: '组会',
      areaId: area.id,
      startAt: DateTime.parse('2026-10-13T14:00:00+08:00').toUtc(),
      endAt: DateTime.parse('2026-10-13T16:00:00+08:00').toUtc(),
      isHard: true,
    );
    await syncOld.uploadSnapshot();

    // ── 新电脑：空库，直接下载 ────────────────────────────────────────
    final fresh = _device();
    addTearDown(fresh.db.close);
    final syncFresh = SyncService(fresh.db, store, clock: FixedClock(kTestNowUtc));

    expect(await fresh.tasks.listAll(), isEmpty, reason: '新电脑的库必须是空的');

    final out = await syncFresh.downloadSnapshot();
    expect(out.kind, SyncOutcomeKind.downloaded);

    // ── 比对：行数与字段都要一致 ──────────────────────────────────────
    final tasksOld = await old.tasks.listAll();
    final tasksNew = await fresh.tasks.listAll();
    expect(tasksNew.length, tasksOld.length);
    expect(tasksNew.map((t) => t.title).toList(), tasksOld.map((t) => t.title).toList());
    expect(tasksNew.map((t) => t.dueAt).toList(), tasksOld.map((t) => t.dueAt).toList(),
        reason: 'UTC 微秒要原样回来，不能被时区改写');
    expect(tasksNew.map((t) => t.estimateMin).toList(),
        tasksOld.map((t) => t.estimateMin).toList());
    expect(tasksNew.map((t) => t.isHard).toList(),
        tasksOld.map((t) => t.isHard).toList());
    expect(tasksNew.map((t) => t.areaId).toList(),
        tasksOld.map((t) => t.areaId).toList(),
        reason: '领域归属与"未归类"都要保持');
    expect(tasksNew.map((t) => t.estimateMin).toSet(), {45, null},
        reason: '预估工时的具体值也要在');

    final eventsNew = await fresh.events.listIntersecting(const DayKey(2026, 10, 13));
    expect(eventsNew.map((e) => e.title), ['组会']);
    expect(eventsNew.single.isHard, isTrue);

    final areasNew = await fresh.areas.listAll();
    expect(areasNew.map((an) => an.name), ['考研']);
    expect(areasNew.single.colorArgb, 0xFF7048E8);

    // 恢复后同步状态也要正确（不脏、记住远端版本）
    final state = await syncFresh.describeState();
    expect(state['dirty'], isFalse);
    expect(state['remoteEtag'], store.currentEtag);
  });

  test('恢复是"替换"：本地多出来的行会被清掉（这是恢复语义，不是用户删除）', () async {
    final a = _device();
    addTearDown(a.db.close);
    final store = FakeObjectStore();
    final sync = SyncService(a.db, store, clock: FixedClock(kTestNowUtc));

    await a.tasks.create(title: '远端有的');
    await sync.uploadSnapshot();

    // 本地又加了东西，但这次用"恢复"把它覆盖掉
    await a.tasks.create(title: '本地多出来的');
    expect((await a.tasks.listAll()).length, 2);

    await sync.downloadSnapshot();
    expect((await a.tasks.listAll()).map((t) => t.title), ['远端有的']);
  });

  test('pullIfRemoteChanged：ETag 一致就什么都不做（省流量）', () async {
    final a = _device();
    addTearDown(a.db.close);
    final store = FakeObjectStore();
    final sync = SyncService(a.db, store, clock: FixedClock(kTestNowUtc));

    await a.tasks.create(title: '一件事');
    await sync.uploadSnapshot();
    final downloadsBefore = store.downloadCalls;

    final out = await sync.pullIfRemoteChanged();
    expect(out.kind, SyncOutcomeKind.upToDate);
    expect(store.downloadCalls, downloadsBefore, reason: '版本一致时不该下载');
  });

  test('pullIfRemoteChanged：本地脏且远端也变了 → 分叉，不下载也不覆盖', () async {
    final a = _device();
    addTearDown(a.db.close);
    final store = FakeObjectStore();
    final sync = SyncService(a.db, store, clock: FixedClock(kTestNowUtc));

    await a.tasks.create(title: '设备 A 的事');
    await sync.uploadSnapshot();

    store.writeByOtherDevice(utf8.encode('{"format":"guibiao.snapshot"}'));
    await a.tasks.create(title: '设备 A 又加的事'); // 置脏

    final out = await sync.pullIfRemoteChanged();
    expect(out.kind, SyncOutcomeKind.diverged);
    expect((await a.tasks.listAll()).length, 2, reason: '分叉时不能动本地数据');
  });

  test('远端还没有对象时：下载/拉取都返回 noRemoteObject，不是错误', () async {
    final a = _device();
    addTearDown(a.db.close);
    final store = FakeObjectStore();
    final sync = SyncService(a.db, store, clock: FixedClock(kTestNowUtc));

    expect((await sync.downloadSnapshot()).kind, SyncOutcomeKind.noRemoteObject);
    expect((await sync.pullIfRemoteChanged()).kind, SyncOutcomeKind.noRemoteObject);
  });

  test('网络/鉴权失败会变成 failed 结果，而不是抛异常打断界面', () async {
    final a = _device();
    addTearDown(a.db.close);
    final sync = SyncService(
      a.db,
      _AlwaysFailingStore(),
      clock: FixedClock(kTestNowUtc),
    );

    final out = await sync.uploadSnapshot();
    expect(out.kind, SyncOutcomeKind.failed);
    expect(out.message, contains('403'));
  });
}

/// 一个总是失败的对象存储：验证错误被转成 failed 结果而不是抛出去。
class _AlwaysFailingStore implements ObjectStore {
  @override
  Future<RemoteHead?> head() async =>
      throw ObjectStoreException('HEAD 失败：HTTP 403', statusCode: 403);

  @override
  Future<RemotePayload?> download() async =>
      throw ObjectStoreException('GET 失败：HTTP 403', statusCode: 403);

  @override
  Future<UploadResult> upload(List<int> bytes, {String? ifMatch}) async =>
      throw ObjectStoreException('PUT 失败：HTTP 403', statusCode: 403);
}
