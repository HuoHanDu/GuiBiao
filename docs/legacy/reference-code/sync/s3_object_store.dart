/// S3 兼容对象存储客户端：**只做三件事**（HEAD / GET / PUT with If-Match）。
///
/// 为什么不引现成的 S3 包：我们只需要这三个动作，但必须能设置 `If-Match`
/// （条件写的语义全靠它）。现成的 Dart S3 包要么停更、要么不暴露条件头（ADR-0002）。
/// 签名算法用 AWS 官方测试套件验证过（见 `test/data/sigv4_test.dart`）。
library;

import 'package:http/http.dart' as http;

import 'object_store.dart';
import 'sigv4.dart';

class S3ObjectStore implements ObjectStore {
  S3ObjectStore({
    required this.endpoint,
    required this.bucket,
    required this.objectKey,
    required this.credentials,
    this.region = 'us-east-1',
    DateTime Function()? clockUtc,
  }) : _clockUtc = clockUtc ?? (() => DateTime.now().toUtc()) {
    final isLoopback = endpoint.host == 'localhost' ||
        endpoint.host == '127.0.0.1' ||
        endpoint.host == '::1';
    if (endpoint.scheme != 'https' && !isLoopback) {
      throw ArgumentError(
        '拒绝用明文 HTTP 访问非本机的对象存储（${endpoint.scheme}://${endpoint.host}）：'
        'AK/SK 与数据包都会明文上路。请用 HTTPS。',
      );
    }
  }

  /// 例如 `https://guibiao.example.com`（不带桶名）。
  final Uri endpoint;
  final String bucket;
  final String objectKey;
  final AwsCredentials credentials;

  /// MinIO 不校验 region，但客户端必须前后一致（反代片段里也写了这一条）。
  final String region;

  final DateTime Function() _clockUtc;

  /// 每个请求用一个独立连接。
  ///
  /// 为什么不用连接池：**真实 MinIO 在 412 拒绝时不会读完请求体就关闭连接**，
  /// 而 `package:http` 会把这条连接还回池子复用，导致**下一个请求**报
  /// `Connection closed before full header was received`。
  /// 这个问题只有对真实服务端跑才暴露（本机模拟器不复现）。
  /// 同步一天只发几个请求，放弃复用完全不亏。
  Future<http.Response> _send(
    Future<http.Response> Function(http.Client client) run,
  ) async {
    final client = http.Client();
    try {
      return await run(client);
    } finally {
      client.close();
    }
  }

  String get _path => '/$bucket/$objectKey';

  String get _host =>
      endpoint.hasPort ? '${endpoint.host}:${endpoint.port}' : endpoint.host;

  Uri get _uri => endpoint.replace(path: _path);

  /// 生成要发出去的头（含 SigV4 的 Authorization）。
  Map<String, String> _signedHeaders({
    required String method,
    required List<int> payload,
    Map<String, String> extra = const {},
  }) {
    final payloadHash = hexSha256(payload);
    final signed = signRequest(
      method: method,
      host: _host,
      path: _path,
      credentials: credentials,
      region: region,
      service: 's3',
      nowUtc: _clockUtc(),
      headers: {
        'x-amz-content-sha256': payloadHash,
        ...extra,
      },
      payload: payload,
    );
    return {
      'authorization': signed.authorization,
      'x-amz-date': signed.amzDate,
      'x-amz-content-sha256': payloadHash,
      ...extra,
    };
  }

  @override
  Future<RemoteHead?> head() async {
    final response = await _send(
      (client) => client.head(_uri,
          headers: _signedHeaders(method: 'HEAD', payload: const [])),
    );
    if (response.statusCode == 404) {
      return null;
    }
    _throwIfNotSuccess(response, 'HEAD');
    return RemoteHead(
      etag: _normalizeEtag(response.headers['etag']),
      size: int.tryParse(response.headers['content-length'] ?? '') ?? 0,
    );
  }

  @override
  Future<RemotePayload?> download() async {
    final response = await _send(
      (client) => client.get(_uri,
          headers: _signedHeaders(method: 'GET', payload: const [])),
    );
    if (response.statusCode == 404) {
      return null;
    }
    _throwIfNotSuccess(response, 'GET');
    return RemotePayload(
      bytes: response.bodyBytes,
      etag: _normalizeEtag(response.headers['etag']),
    );
  }

  @override
  Future<UploadResult> upload(List<int> bytes, {String? ifMatch}) async {
    final extra = <String, String>{
      'content-type': 'application/json; charset=utf-8',
      'if-match': ?ifMatch,
    };
    final response = await _send(
      (client) => client.put(
        _uri,
        headers: _signedHeaders(method: 'PUT', payload: bytes, extra: extra),
        body: bytes,
      ),
    );

    switch (response.statusCode) {
      case 200:
      case 201:
      case 204:
        return UploadResult(
          status: UploadStatus.ok,
          etag: _normalizeEtag(response.headers['etag']),
        );
      case 409:
      case 412:
        // 412 是 MinIO/S3 的"先决条件失败"（规格里写 409 是笔误，见 open-questions E-1）
        return const UploadResult(
          status: UploadStatus.conflict,
          message: '远端版本已变化（412/409），本次未覆盖',
        );
      case 404:
        // 个别实现对"对象不存在却带 If-Match"回 404，同样按冲突处理（不能盲写）
        return const UploadResult(
          status: UploadStatus.conflict,
          message: '条件写目标不存在（404）；为避免盲写，按冲突处理',
        );
      default:
        return UploadResult(
          status: UploadStatus.failed,
          message: 'PUT 失败：HTTP ${response.statusCode} ${_brief(response.body)}',
        );
    }
  }

  void _throwIfNotSuccess(http.Response response, String what) {
    if (response.statusCode >= 200 && response.statusCode < 300) {
      return;
    }
    final hint = response.statusCode == 403
        ? '（403：AK/SK 不对、桶名不对，或反代把 Host 改写了——SigV4 签名包含 Host）'
        : '';
    throw ObjectStoreException(
      '$what 失败：HTTP ${response.statusCode} $hint ${_brief(response.body)}',
      statusCode: response.statusCode,
    );
  }

  static String? _normalizeEtag(String? raw) {
    if (raw == null) {
      return null;
    }
    // S3 的 ETag 可能带引号；条件写要原样回传，所以只去掉外层引号
    return raw.replaceAll('"', '');
  }

  static String _brief(String body) =>
      body.length > 200 ? '${body.substring(0, 200)}…' : body;

}
