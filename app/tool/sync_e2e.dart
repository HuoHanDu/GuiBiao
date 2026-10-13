/// 同步端到端（对**真实 S3 兼容端点**）：这就是 M0 验收门
///
/// ⚠️ 每次运行用**唯一对象键**：第 12 步会故意把远端写成"第三方垃圾包"，
/// 而客户端账号刻意没有 DeleteObject 权限（见 deploy/docker-compose.yml），
/// 没法清理——若固定键，第二次跑就会撞上残留垃圾（第一次实测如此）。
/// 「换一台电脑，输入凭据后全部数据能回来」的自动化版本。
///
/// 做法：造两台"设备"（两个独立的库文件），A 上传整库 → B 从空库下载 → 比对行数与字段；
/// 再验证"远端被别的设备改过时，本地上传必须停手、不覆盖"。
///
/// 用法（MinIO / moto / 任何 S3 兼容端点都行）：
/// ```
/// dart run tool/sync_e2e.dart --endpoint http://127.0.0.1:5001 --bucket guibiao-smoke \
///     --ak test --sk test
/// ```
library;

import 'dart:convert';
import 'dart:io';

import 'package:drift/native.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/db/write_clock.dart';
import 'package:guibiao/data/repository/drift_area_repository.dart';
import 'package:guibiao/data/repository/drift_event_repository.dart';
import 'package:guibiao/data/repository/drift_task_repository.dart';
import 'package:guibiao/data/sync/s3_object_store.dart';
import 'package:guibiao/data/sync/sigv4.dart';
import 'package:guibiao/data/sync/sync_service.dart';
import 'package:guibiao/domain/clock.dart';
import 'package:guibiao/domain/day_boundary.dart';

var _stamp = DateTime.utc(2026, 10, 13);

DateTime _nextStamp() => _stamp = _stamp.add(const Duration(microseconds: 1));

/// 确定性时钟：每次读都往后挪 1 微秒，保证 updated_at 严格单调。
class _TickClock implements Clock {
  @override
  DateTime nowUtc() => _nextStamp();
}

String Function() _ids(String prefix) {
  var n = 0;
  return () => '$prefix-${++n}';
}

Future<void> main(List<String> args) async {
  final o = _parseArgs(args);
  final endpoint = Uri.parse(o['endpoint']!);
  final objectKey = o['object-key'] ??
      'guibiao-e2e-${DateTime.now().toUtc().millisecondsSinceEpoch}';

  final workDir = Directory.systemTemp.createTempSync('guibiao_e2e');
  final clock = FixedClock(DateTime.utc(2026, 10, 13, 0, 46));

  S3ObjectStore store() => S3ObjectStore(
        endpoint: endpoint,
        bucket: o['bucket']!,
        objectKey: objectKey,
        region: o['region'] ?? 'us-east-1',
        credentials: AwsCredentials(
          accessKeyId: o['ak']!,
          secretAccessKey: o['sk']!,
        ),
      );

  var failures = 0;
  void check(String label, bool ok, String detail) {
    stdout.writeln('${ok ? '✅' : '❌'} $label —— $detail');
    if (!ok) {
      failures++;
    }
  }

  stdout.writeln('端点: ${endpoint.toString()}  桶: ${o['bucket']}  对象: $objectKey');
  stdout.writeln('临时目录: ${workDir.path}\n');

  File dbFile(String name) =>
      File('${workDir.path}${Platform.pathSeparator}$name');

  // ── 设备 A：造数据并上传 ──────────────────────────────────────────────
  final dbA = GuiBiaoDatabase(NativeDatabase(dbFile('a.sqlite')),
      seedDefaultAreas: true);
  final clockA = WriteClock(_TickClock());
  final tasksA = DriftTaskRepository(dbA, clockA, idGenerator: _ids('t'));
  final eventsA = DriftEventRepository(dbA, clockA, idGenerator: _ids('e'));
  final areasA = DriftAreaRepository(dbA, clockA, idGenerator: _ids('a'));

  final area = (await areasA.listAll()).first;
  await tasksA.create(
    title: '数据库第 3 次作业',
    areaId: area.id,
    dueAt: DateTime.parse('2026-10-21T23:59:00+08:00').toUtc(),
    estimateMin: 120,
    isHard: true,
  );
  await tasksA.create(title: '没归类的事');
  await eventsA.create(
    title: '组会',
    areaId: area.id,
    startAt: DateTime.parse('2026-10-13T14:00:00+08:00').toUtc(),
    endAt: DateTime.parse('2026-10-13T16:00:00+08:00').toUtc(),
    isHard: true,
  );

  final syncA = SyncService(dbA, store(), clock: clock);
  final upload = await syncA.uploadSnapshot();
  check('1. 设备 A 上传整库', upload.kind == SyncOutcomeKind.uploaded,
      '${upload.kind.name}${upload.message == null ? '' : ' ${upload.message}'}');

  final headA = await store().head();
  check('2. 远端拿到 ETag', headA?.etag != null && headA!.size > 0,
      'etag=${headA?.etag} size=${headA?.size}');

  // 与远端一致时再传一次：应当成功（这不是分叉）
  final uploadAgain = await syncA.uploadSnapshot();
  check('3. 与远端一致时二次上传成功',
      uploadAgain.kind == SyncOutcomeKind.uploaded, uploadAgain.kind.name);

  // ── 设备 B：空库下载（"换一台电脑"）──────────────────────────────────
  final dbB = GuiBiaoDatabase(NativeDatabase(dbFile('b.sqlite')),
      seedDefaultAreas: false);
  final clockB = WriteClock(_TickClock());
  final tasksBRepo = DriftTaskRepository(dbB, clockB);
  check('4. 设备 B 初始为空库', (await tasksBRepo.listAll()).isEmpty,
      'tasks=${(await tasksBRepo.listAll()).length}');

  final syncB = SyncService(dbB, store(), clock: clock);
  final download = await syncB.downloadSnapshot();
  check('5. 设备 B 从远端恢复', download.kind == SyncOutcomeKind.downloaded,
      '${download.kind.name}${download.message == null ? '' : ' ${download.message}'}');

  final listA = await tasksA.listAll();
  final listB = await tasksBRepo.listAll();
  check('6. 任务行数一致', listB.length == listA.length,
      'A=${listA.length} B=${listB.length}');
  check(
    '7. 任务标题与顺序一致',
    listA.map((t) => t.title).join('|') == listB.map((t) => t.title).join('|'),
    'B=[${listB.map((t) => t.title).join(', ')}]',
  );
  check(
    '8. 截止时刻（UTC 微秒）逐字节一致',
    listA.map((t) => t.dueAt?.toIso8601String()).join('|') ==
        listB.map((t) => t.dueAt?.toIso8601String()).join('|'),
    'B=[${listB.map((t) => t.dueAt?.toIso8601String()).join(', ')}]',
  );
  check('9. 预估工时与 is_hard 一致',
      listA.map((t) => '${t.estimateMin}/${t.isHard}').join('|') ==
          listB.map((t) => '${t.estimateMin}/${t.isHard}').join('|'),
      'B=[${listB.map((t) => '${t.estimateMin}/${t.isHard}').join(', ')}]');
  check('10. 领域一致',
      (await areasA.listAll()).length ==
          (await DriftAreaRepository(dbB, clockB).listAll()).length,
      'A=${(await areasA.listAll()).length} '
          'B=${(await DriftAreaRepository(dbB, clockB).listAll()).length}');
  check(
      '11. 日程一致',
      (await DriftEventRepository(dbB, clockB)
              .listIntersecting(const DayKey(2026, 10, 13)))
          .length ==
          1,
      'events=${(await DriftEventRepository(dbB, clockB).listIntersecting(const DayKey(2026, 10, 13))).length}');

  // ── 分叉：第三方改过远端后，设备 A 不许覆盖 ───────────────────────────
  await tasksA.create(title: '设备 A 新加的事');
  final thirdPartyBody = utf8.encode('{"format":"guibiao.snapshot","by":"other"}');
  await store().upload(thirdPartyBody);
  final etagByThirdParty = (await store().head())?.etag;

  final diverged = await syncA.uploadSnapshot();
  check('12. 远端被第三方改过后，设备 A 上传 → 判为分叉',
      diverged.kind == SyncOutcomeKind.diverged, diverged.kind.name);

  final headAfter = await store().head();
  check('13. 远端内容没有被覆盖（ETag 仍是第三方的）',
      headAfter?.etag == etagByThirdParty, 'etag=${headAfter?.etag}');

  final remoteBytes = await store().download();
  check(
    '14. 远端字节仍是第三方写的那份',
    remoteBytes != null &&
        remoteBytes.bytes.length == thirdPartyBody.length &&
        List.generate(thirdPartyBody.length,
            (i) => remoteBytes.bytes[i] == thirdPartyBody[i]).every((x) => x),
    'len=${remoteBytes?.bytes.length}（期望 ${thirdPartyBody.length}）',
  );

  await dbA.close();
  await dbB.close();
  workDir.deleteSync(recursive: true);

  stdout.writeln('');
  stdout.writeln(failures == 0
      ? '结果：全部通过 —— M0 的「换机恢复」在真实 S3 端点上跑通了，'
          '"分叉不覆盖"也成立。'
      : '结果：$failures 项未通过。');
  exit(failures == 0 ? 0 : 1);
}

Map<String, String> _parseArgs(List<String> args) {
  final out = <String, String>{};
  for (var i = 0; i < args.length; i++) {
    if (args[i].startsWith('--') && i + 1 < args.length) {
      out[args[i].substring(2)] = args[++i];
    }
  }
  for (final required in ['endpoint', 'bucket', 'ak', 'sk']) {
    if (out[required] == null || out[required]!.isEmpty) {
      stderr.writeln('缺少参数 --$required');
      exit(2);
    }
  }
  return out;
}
