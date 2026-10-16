/// AWS Signature Version 4 —— S3 条件写所需的最小实现（**纯 Dart**，可纯单测）。
///
/// 为什么自己写而不是引包：我们只需要三个动作（HEAD / GET / PUT）与一个必须能设置的头
/// （`If-Match`）。现成的 Dart S3 包要么停更、要么不暴露条件头（见 ADR-0002 的评估）。
/// 核心算法只有 40 行，且**正确性可以用 AWS 官方测试套件验证**——
/// 测试向量取自 `github.com/awslabs/aws-c-auth/tests/aws-signing-test-suite/v4`
/// （`get-vanilla` / `get-unreserved` / `get-vanilla-query-order-key-case`），
/// 期望签名是官方文件里的原值，不是我编的。
library;

import 'dart:convert';

import 'package:crypto/crypto.dart';

/// 算法标识（SigV4 固定值）。
const String kSigV4Algorithm = 'AWS4-HMAC-SHA256';

class AwsCredentials {
  const AwsCredentials({
    required this.accessKeyId,
    required this.secretAccessKey,
  });

  final String accessKeyId;
  final String secretAccessKey;
}

/// 签名结果：要写进 HTTP 头的东西。
class SigV4Result {
  const SigV4Result({
    required this.authorization,
    required this.amzDate,
    required this.payloadHash,
    required this.signedHeaders,
  });

  /// 完整 `Authorization` 头。
  final String authorization;

  /// `yyyyMMdd'T'HHmmss'Z'`（UTC）。
  final String amzDate;

  /// 请求体的 SHA256 十六进制（S3 要求放进 `x-amz-content-sha256`）。
  final String payloadHash;

  /// 被签名的头名（小写、`;` 连接、已排序）。
  final String signedHeaders;
}

/// 空请求体的 SHA256（HEAD/GET 恒定值）。
final String kEmptyPayloadHash = hexSha256(const <int>[]);

/// 十六进制 SHA256。
String hexSha256(List<int> bytes) => sha256.convert(bytes).toString();

/// AWS 的 URI 编码：仅 unreserved（`A-Za-z0-9-_.~`）不编码，其余 `%XX` 大写；空格是 `%20`（不是 `+`）。
String awsUriEncode(String value) {
  final out = StringBuffer();
  for (final byte in utf8.encode(value)) {
    final isUnreserved = (byte >= 0x41 && byte <= 0x5A) ||
        (byte >= 0x61 && byte <= 0x7A) ||
        (byte >= 0x30 && byte <= 0x39) ||
        byte == 0x2D || // -
        byte == 0x5F || // _
        byte == 0x2E || // .
        byte == 0x7E; // ~
    if (isUnreserved) {
      out.writeCharCode(byte);
    } else {
      out.write('%${byte.toRadixString(16).toUpperCase().padLeft(2, '0')}');
    }
  }
  return out.toString();
}

/// 规范化路径：**逐段**编码后拼回（`/` 保留为分隔符，S3 不做二次编码）。
String canonicalUriPath(String path) {
  if (path.isEmpty) {
    return '/';
  }
  final segments = path.split('/');
  return segments.map(awsUriEncode).join('/');
}

/// 规范化查询串：按 key 排序（同名再按 value），并编码。
String canonicalQueryString(Map<String, String> query) {
  if (query.isEmpty) {
    return '';
  }
  final keys = query.keys.toList()..sort();
  return keys.map((k) => '${awsUriEncode(k)}=${awsUriEncode(query[k]!)}').join('&');
}

/// 头值规范化：去首尾空白，连续空白压成一个空格。
String _normalizeHeaderValue(String value) =>
    value.trim().replaceAll(RegExp(r'\s+'), ' ');

/// 时间戳格式：`20150830T123600Z`。
String amzDateFormat(DateTime utc) {
  final t = utc.toUtc();
  String p(int v, [int w = 2]) => v.toString().padLeft(w, '0');
  return '${p(t.year, 4)}${p(t.month)}${p(t.day)}T'
      '${p(t.hour)}${p(t.minute)}${p(t.second)}Z';
}

/// 拼规范化请求（CanonicalRequest）。
String buildCanonicalRequest({
  required String method,
  required String canonicalUri,
  required String canonicalQuery,
  required Map<String, String> headers,
  required String payloadHash,
}) {
  final names = headers.keys.map((k) => k.toLowerCase()).toList()..sort();
  final canonicalHeaders = StringBuffer();
  for (final name in names) {
    final value = headers.entries
        .firstWhere((e) => e.key.toLowerCase() == name)
        .value;
    canonicalHeaders.writeln('$name:${_normalizeHeaderValue(value)}');
  }
  return '$method\n'
      '$canonicalUri\n'
      '$canonicalQuery\n'
      '$canonicalHeaders\n'
      '${names.join(';')}\n'
      '$payloadHash';
}

/// 派生签名密钥：`HMAC(HMAC(HMAC(HMAC("AWS4"+SK, date), region), service), "aws4_request")`。
List<int> deriveSigningKey({
  required String secretAccessKey,
  required String dateStamp,
  required String region,
  required String service,
}) {
  List<int> hmac(List<int> key, String data) =>
      Hmac(sha256, key).convert(utf8.encode(data)).bytes;

  final kDate = hmac(utf8.encode('AWS4$secretAccessKey'), dateStamp);
  final kRegion = hmac(kDate, region);
  final kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

/// 对一个请求签名。**不擅自增减头**：签的就是 [headers] 里给的那些
/// （`S3ObjectStore` 会显式把 `x-amz-content-sha256` 传进来）。
SigV4Result signRequest({
  required String method,
  required String host,
  required String path,
  required AwsCredentials credentials,
  required String region,
  required String service,
  required DateTime nowUtc,
  Map<String, String> query = const {},
  Map<String, String> headers = const {},
  List<int> payload = const [],
}) {
  final amzDate = amzDateFormat(nowUtc);
  final dateStamp = amzDate.substring(0, 8);
  final payloadHash = hexSha256(payload);

  final toSign = <String, String>{
    'host': host,
    'x-amz-date': amzDate,
    ...headers,
  };
  final names = toSign.keys.map((k) => k.toLowerCase()).toList()..sort();
  final signedHeaders = names.join(';');

  final canonicalRequest = buildCanonicalRequest(
    method: method,
    canonicalUri: canonicalUriPath(path),
    canonicalQuery: canonicalQueryString(query),
    headers: toSign,
    payloadHash: payloadHash,
  );

  final scope = '$dateStamp/$region/$service/aws4_request';
  final stringToSign = '$kSigV4Algorithm\n'
      '$amzDate\n'
      '$scope\n'
      '${hexSha256(utf8.encode(canonicalRequest))}';

  final signature = Hmac(
    sha256,
    deriveSigningKey(
      secretAccessKey: credentials.secretAccessKey,
      dateStamp: dateStamp,
      region: region,
      service: service,
    ),
  ).convert(utf8.encode(stringToSign)).toString();

  return SigV4Result(
    authorization: '$kSigV4Algorithm '
        'Credential=${credentials.accessKeyId}/$scope, '
        'SignedHeaders=$signedHeaders, '
        'Signature=$signature',
    amzDate: amzDate,
    payloadHash: payloadHash,
    signedHeaders: signedHeaders,
  );
}
