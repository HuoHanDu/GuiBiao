/// 数据包（blob）编解码测试：信封结构、版本守门、以及"恢复是替换不是合并"。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/repository/drift_task_repository.dart';
import 'package:guibiao/data/sync/snapshot.dart';

import '../support/test_env.dart';

void main() {
  test('导出：信封字段齐全，且 cipher.alg 恒为 none（先留接口不加密，OQ-7）', () async {
    final db = newTestDb(seedDefaultAreas: true);
    addTearDown(db.close);
    final tasks = DriftTaskRepository(db, newTestWriteClock(), idGenerator: sequentialIds('t'));
    await tasks.create(title: '一件事');

    final snapshot = await const SnapshotCodec().export(
      db,
      deviceId: 'device-test',
      createdAtUtc: kTestNowUtc,
    );

    expect(snapshot['format'], kSnapshotFormat);
    expect(snapshot['formatVersion'], kSnapshotFormatVersion);
    expect(snapshot['appSchemaVersion'], 1);
    expect(snapshot['deviceId'], 'device-test');
    expect(snapshot['createdAt'], kTestNowUtc.toIso8601String());
    expect(snapshot['cipher'], {'alg': 'none'});

    final tables = snapshot['tables'] as Map<String, dynamic>;
    expect(tables.keys.toSet(), kSyncedTables.toSet());
    expect((tables['tasks'] as List).length, 1);
    expect((tables['areas'] as List).length, kDefaultAreas.length);
    // 数据包里**不含** sync_state（那是每台设备自己的同步进度）
    expect(tables.containsKey('sync_states'), isFalse);
  });

  test('UTF-8 往返：中文标题与微秒时间戳都不丢', () async {
    final db = newTestDb();
    addTearDown(db.close);
    final tasks = DriftTaskRepository(db, newTestWriteClock(), idGenerator: sequentialIds('t'));
    await tasks.create(
      title: '数据库第 3 次作业',
      dueAt: DateTime.utc(2026, 10, 21, 15, 59, 0, 123456),
    );

    final exported = await const SnapshotCodec()
        .export(db, deviceId: 'd', createdAtUtc: kTestNowUtc);
    final bytes = encodeSnapshot(exported);
    final decoded = decodeSnapshotBytes(bytes);
    final restored = newTestDb();
    addTearDown(restored.close);
    await const SnapshotCodec().restore(restored, decoded);

    final back = (await DriftTaskRepository(restored, newTestWriteClock()).listAll()).single;
    expect(back.title, '数据库第 3 次作业');
    expect(back.dueAt, DateTime.utc(2026, 10, 21, 15, 59, 0, 123456),
        reason: '微秒精度必须原样保留');
  });

  group('版本守门（拒绝读不懂的数据包，而不是猜着读）', () {
    Future<void> expectRejected(Map<String, dynamic> snapshot, String hint) async {
      final db = newTestDb();
      addTearDown(db.close);
      await expectLater(
        () => const SnapshotCodec().restore(db, snapshot),
        throwsA(
          isA<SnapshotException>().having((e) => e.message, 'message', contains(hint)),
        ),
      );
    }

    test('不是圭表的数据包 → 拒绝', () async {
      await expectRejected(
        {'format': 'something.else', 'formatVersion': 1, 'appSchemaVersion': 1},
        '不是圭表数据包',
      );
    });

    test('信封版本比本地新 → 拒绝', () async {
      await expectRejected(
        {'format': kSnapshotFormat, 'formatVersion': 99, 'appSchemaVersion': 1},
        '信封版本不认识',
      );
    });

    test('表结构版本比本地新 → 拒绝（不支持降级读）', () async {
      await expectRejected(
        {'format': kSnapshotFormat, 'formatVersion': 1, 'appSchemaVersion': 999},
        '更新的客户端',
      );
    });

    test('缺少 tables → 拒绝', () async {
      await expectRejected(
        {'format': kSnapshotFormat, 'formatVersion': 1, 'appSchemaVersion': 1},
        '缺少 tables',
      );
    });

    test('非法 JSON → 给出人话的错误，而不是 FormatException', () {
      expect(
        () => decodeSnapshotBytes([0x7B, 0x6F, 0x6F, 0x70]), // "{oop"
        throwsA(isA<SnapshotException>().having(
          (e) => e.message,
          'message',
          contains('不是合法 JSON'),
        )),
      );
    });

    test('根节点不是对象 → 拒绝', () {
      expect(
        () => decodeSnapshotBytes([0x5B, 0x5D]), // "[]"
        throwsA(isA<SnapshotException>()),
      );
    });
  });
}
