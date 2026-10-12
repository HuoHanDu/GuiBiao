/// 同步协调器测试：配置不全时给人话，配置齐了能真跑（用内存对象存储）。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/repository/drift_task_repository.dart';
import 'package:guibiao/data/sync/sync_config.dart';
import 'package:guibiao/data/sync/sync_coordinator.dart';
import 'package:guibiao/data/sync/sync_service.dart';
import 'package:guibiao/domain/clock.dart';

import '../support/fake_object_store.dart';
import '../support/fake_secret_store.dart';
import '../support/test_env.dart';

void main() {
  late GuiBiaoDatabase db;
  late FakeSecretStore secrets;
  late SyncConfigRepository configs;
  late FakeObjectStore store;
  late SyncCoordinator coordinator;

  setUp(() {
    db = newTestDb();
    secrets = FakeSecretStore();
    store = FakeObjectStore();
    configs = SyncConfigRepository(secrets, db: db,
      writeClock: newTestWriteClock(),
    );
    coordinator = SyncCoordinator(db, configs,
      clock: FixedClock(kTestNowUtc),
      storeFactory: (_) => store,
    );
  });

  tearDown(() async => db.close());

  test('什么都没配时：返回 failed 与人话原因，而不是抛异常', () async {
    final out = await coordinator.upload();

    expect(out.kind, SyncOutcomeKind.failed);
    expect(out.message, contains('同步配置不完整'));
    expect(store.uploadCalls, 0, reason: '配置不全就不该发起任何网络请求');
  });

  test('只缺凭据时：明确告诉用户缺的是 Access Key（而不是笼统"配置错误"）', () async {
    await configs.save(const SyncConfig(endpoint: 'https://guibiao.example.com'));

    final out = await coordinator.upload();
    expect(out.kind, SyncOutcomeKind.failed);
    expect(out.message, contains('Access Key'));
  });

  test('端点写错（http 非本机）时也会被挡在发请求之前', () async {
    await configs.save(const SyncConfig(
      endpoint: 'http://guibiao.example.com',
      accessKeyId: 'ak',
      secretAccessKey: 'sk',
    ));

    final out = await coordinator.upload();
    expect(out.kind, SyncOutcomeKind.failed);
    expect(out.message, contains('https'));
    expect(store.uploadCalls, 0);
  });

  test('配置齐了：真的走完上传流程，并记住远端 ETag', () async {
    await configs.save(const SyncConfig(
      endpoint: 'https://guibiao.example.com',
      accessKeyId: 'ak',
      secretAccessKey: 'sk',
    ));
    final tasks = DriftTaskRepository(db, newTestWriteClock(), idGenerator: sequentialIds('t'));
    await tasks.create(title: '要被同步的事');

    final out = await coordinator.upload();

    expect(out.kind, SyncOutcomeKind.uploaded);
    expect(store.rawBytes, isNotNull);
    final state = await coordinator.describeState();
    expect(state['remoteEtag'], store.currentEtag);
    expect(state['dirty'], isFalse);
  });

  test('describeState 不含任何凭据字段（它可以被显示/记录）', () async {
    await configs.save(const SyncConfig(
      endpoint: 'https://guibiao.example.com',
      accessKeyId: 'AK-SECRET',
      secretAccessKey: 'SK-SECRET',
    ));

    final state = await coordinator.describeState();
    final dumped = state.entries.map((e) => '${e.key}=${e.value}').join('|');
    expect(dumped, isNot(contains('AK-SECRET')));
    expect(dumped, isNot(contains('SK-SECRET')));
  });
}
