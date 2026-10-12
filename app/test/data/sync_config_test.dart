/// 同步配置测试：**凭据绝不落在本地库的明文表里**，以及端点校验规则。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/sync/secret_store.dart';
import 'package:guibiao/data/sync/sync_config.dart';

import '../support/fake_secret_store.dart';
import '../support/test_env.dart';

const _sample = SyncConfig(
  endpoint: 'https://guibiao.example.com',
  bucket: 'guibiao',
  objectKey: 'guibiao-blob',
  region: 'us-east-1',
  accessKeyId: 'AKIA-SAMPLE-KEY',
  secretAccessKey: 'SK-SAMPLE-SECRET',
);

void main() {
  late GuiBiaoDatabase db;
  late FakeSecretStore secrets;
  late SyncConfigRepository configs;

  setUp(() {
    db = newTestDb();
    secrets = FakeSecretStore();
    configs = SyncConfigRepository(secrets, db: db,
      writeClock: newTestWriteClock(),
    );
  });

  tearDown(() async => db.close());

  test('保存后能读回（非敏感值走本地库，凭据走安全存储）', () async {
    await configs.save(_sample);
    final loaded = await configs.load();

    expect(loaded.endpoint, 'https://guibiao.example.com');
    expect(loaded.bucket, 'guibiao');
    expect(loaded.objectKey, 'guibiao-blob');
    expect(loaded.region, 'us-east-1');
    expect(loaded.accessKeyId, 'AKIA-SAMPLE-KEY');
    expect(loaded.secretAccessKey, 'SK-SAMPLE-SECRET');
    expect(loaded.isComplete, isTrue);
  });

  test('**凭据没有进本地库的明文表**（AGENTS.md §2.3 的铁律）', () async {
    await configs.save(_sample);

    final rows = await db.customSelect('SELECT key, value FROM settings').get();
    final dumped = rows.map((r) => '${r.data['key']}=${r.data['value']}').join('|');

    expect(dumped, isNot(contains('AKIA-SAMPLE-KEY')));
    expect(dumped, isNot(contains('SK-SAMPLE-SECRET')));
    // 非敏感值确实在库里（这样换设备时输一次凭据就能用）
    expect(dumped, contains('https://guibiao.example.com'));

    // 凭据只在安全存储里
    expect(secrets.values[SecretKeys.accessKeyId], 'AKIA-SAMPLE-KEY');
    expect(secrets.values[SecretKeys.secretAccessKey], 'SK-SAMPLE-SECRET');
  });

  test('凭据留空保存 = 清除（换设备或怀疑泄露时用）', () async {
    await configs.save(_sample);
    await configs.save(_sample.copyWith(accessKeyId: '', secretAccessKey: ''));

    final loaded = await configs.load();
    expect(loaded.hasCredentials, isFalse);
    expect(secrets.deleteCalls, greaterThanOrEqualTo(2));
    expect(secrets.values, isEmpty);
  });

  test('clearCredentials 只清凭据，不动端点', () async {
    await configs.save(_sample);
    await configs.clearCredentials();

    final loaded = await configs.load();
    expect(loaded.hasCredentials, isFalse);
    expect(loaded.endpoint, 'https://guibiao.example.com');
  });

  test('没有配置时 isComplete 为 false（界面据此提示"还没配置完"）', () async {
    final loaded = await configs.load();
    expect(loaded.isComplete, isFalse);
    expect(loaded.bucket, kDefaultSyncBucket, reason: '桶名有默认值');
    expect(loaded.region, kDefaultSyncRegion);
  });

  group('端点校验：AK/SK 不能明文上路', () {
    test('空 → 提示怎么填', () {
      expect(const SyncConfig(endpoint: '').validateEndpoint(), contains('请填端点'));
      expect(const SyncConfig().validateEndpoint(), contains('请填端点'));
    });

    test('非 https 且非本机 → 拒绝', () {
      expect(
        const SyncConfig(endpoint: 'http://guibiao.example.com').validateEndpoint(),
        contains('必须用 https'),
      );
    });

    test('本机回环允许 http（本地开发用）', () {
      expect(
        const SyncConfig(endpoint: 'http://127.0.0.1:9000').validateEndpoint(),
        isNull,
      );
      expect(
        const SyncConfig(endpoint: 'http://localhost:9000').validateEndpoint(),
        isNull,
      );
    });

    test('https 通过，但桶名/对象键不能为空', () {
      expect(const SyncConfig(endpoint: 'https://a.example.com').validateEndpoint(), isNull);
      expect(
        const SyncConfig(endpoint: 'https://a.example.com', bucket: ' ').validateEndpoint(),
        contains('桶名'),
      );
      expect(
        const SyncConfig(endpoint: 'https://a.example.com', objectKey: ' ')
            .validateEndpoint(),
        contains('对象键'),
      );
    });
  });

  test('掩码只露头尾，不把凭据整条显示出来', () {
    expect(_sample.maskedAccessKey, startsWith('AKIA'));
    expect(_sample.maskedAccessKey, isNot(contains('SAMPLE-KEY')));
    expect(const SyncConfig().maskedAccessKey, '（未设置）');
  });

  test('withoutSecrets 用于日志/错误信息（不会把凭据带出去）', () {
    final safe = _sample.withoutSecrets();
    expect(safe.accessKeyId, isNull);
    expect(safe.secretAccessKey, isNull);
    expect(safe.endpoint, _sample.endpoint);
  });
}
