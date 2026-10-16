/// S3 兼容端点的冒烟测试（**不是产品代码，是量尺**）。
///
/// 为什么需要它：`test/data/sigv4_test.dart` 只证明了**签名算法**与 AWS 官方向量一致，
/// 没有证明**真实服务端会接受**我这个手写客户端发出去的完整请求。
/// 这个工具对任何 S3 兼容端点跑五步，把"服务端收不收"这件事变成可观测的输出。
///
/// 用法：
/// ```
/// dart run tool/s3_smoke.dart --endpoint http://127.0.0.1:5001 --bucket guibiao-smoke \
///     --ak test --sk test --region us-east-1
/// ```
///
/// 五步：
///   1. HEAD（对象还不存在 → 期望 null）
///   2. PUT 首次上传（不带 If-Match）→ 期望 ok + 拿到 ETag
///   3. HEAD → 期望拿到同一个 ETag
///   4. PUT 带**正确** If-Match → 期望 ok（条件写生效）
///   5. PUT 带**过期** If-Match → 期望 conflict（412/409），且内容不被覆盖
///   6. GET → 期望字节与最后一次成功写入一致
library;

import 'dart:convert';
import 'dart:io';

import 'package:guibiao/data/sync/object_store.dart';
import 'package:guibiao/data/sync/s3_object_store.dart';
import 'package:guibiao/data/sync/sigv4.dart';

Future<void> main(List<String> args) async {
  final options = _parseArgs(args);
  final endpoint = Uri.parse(options['endpoint']!);
  final store = S3ObjectStore(
    endpoint: endpoint,
    bucket: options['bucket']!,
    objectKey: options['object-key'] ?? _uniqueKey(),
    region: options['region'] ?? 'us-east-1',
    credentials: AwsCredentials(
      accessKeyId: options['ak']!,
      secretAccessKey: options['sk']!,
    ),
  );

  var failures = 0;
  void check(String label, bool ok, String detail) {
    stdout.writeln('${ok ? '✅' : '❌'} $label —— $detail');
    if (!ok) {
      failures++;
    }
  }

  stdout.writeln('端点: ${endpoint.toString()}  桶: ${options['bucket']}  '
      '对象: ${options['object-key'] ?? '(自动唯一键)'}');

  // 1. 对象不存在
  final before = await store.head();
  check('1. HEAD（首次，应为空）', before == null, 'head=${before?.etag ?? 'null'}');

  // 2. 首次上传（不带 If-Match）
  final first = utf8.encode('{"format":"guibiao.snapshot","n":1}');
  final put1 = await store.upload(first);
  check('2. PUT 首次上传', put1.isOk, 'status=${put1.status.name} etag=${put1.etag}');
  if (!put1.isOk) {
    stdout.writeln('   服务端拒绝：${put1.message}');
    stderr.writeln('冒烟中止：第 2 步都没过，后面的条件写没有意义。');
    exit(1);
  }

  // 3. HEAD 拿 ETag
  final head1 = await store.head();
  check('3. HEAD 拿到 ETag', head1 != null && head1.etag != null,
      'etag=${head1?.etag} size=${head1?.size}');

  // 4. 带正确 If-Match 的条件写
  final second = utf8.encode('{"format":"guibiao.snapshot","n":2}');
  final put2 = await store.upload(second, ifMatch: head1?.etag);
  check('4. PUT 带正确 If-Match', put2.isOk,
      'status=${put2.status.name} etag=${put2.etag}');

  // 5. 带过期 If-Match → 必须冲突，且内容不变
  final stale = await store.upload(utf8.encode('{"n":3}'),
      ifMatch: head1?.etag ?? 'stale');
  final expectsConflict = put2.isOk; // 第 4 步成功过，才有"过期"一说
  if (expectsConflict) {
    check('5. PUT 带过期 If-Match → 冲突', stale.status == UploadStatus.conflict,
        'status=${stale.status.name}（期望 conflict，即服务端返回 412/409）');
    if (stale.status != UploadStatus.conflict) {
      stdout.writeln('   ⚠️ 这一步不能证明客户端有问题：**服务端可能没实现 If-Match**'
          '（moto 之类的模拟器常见）。要判定条件写，请用真实 MinIO。');
    }
  } else {
    stdout.writeln('（跳过第 5 步：第 4 步的条件写没成功）');
  }

  // 6. GET 校验内容
  final payload = await store.download();
  final expected = put2.isOk ? second : first;
  final same = payload != null &&
      payload.bytes.length == expected.length &&
      List.generate(expected.length, (i) => payload.bytes[i] == expected[i])
          .every((x) => x);
  check('6. GET 内容一致', same,
      'len=${payload?.bytes.length} etag=${payload?.etag}');

  stdout.writeln('');
  if (failures == 0) {
    stdout.writeln('结果：全部通过（SigV4 被服务端接受，对象读写与条件写符合预期）。');
  } else {
    stdout.writeln('结果：$failures 项未通过。');
  }
  exit(failures == 0 ? 0 : 1);
}

/// 默认对象键每次运行都不同，否则第二次跑就会在第 1 步"对象应为空"上误报失败。
String _uniqueKey() {
  final now = DateTime.now().toUtc();
  return 'guibiao-smoke-${now.millisecondsSinceEpoch}';
}

Map<String, String> _parseArgs(List<String> args) {
  final out = <String, String>{};
  for (var i = 0; i < args.length; i++) {
    final arg = args[i];
    if (arg.startsWith('--') && i + 1 < args.length) {
      out[arg.substring(2)] = args[++i];
    }
  }
  for (final required in ['endpoint', 'bucket', 'ak', 'sk']) {
    if (out[required] == null || out[required]!.isEmpty) {
      stderr.writeln('缺少参数 --$required');
      stderr.writeln('用法：dart run tool/s3_smoke.dart --endpoint <url> --bucket <name> '
          '--ak <key> --sk <secret> [--object-key <key>] [--region <region>]');
      exit(2);
    }
  }
  return out;
}
