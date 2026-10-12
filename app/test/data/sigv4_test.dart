/// SigV4 签名的正确性测试。
///
/// **测试向量来自 AWS 官方测试套件**（`github.com/awslabs/aws-c-auth` 的
/// `tests/aws-signing-test-suite/v4/`），期望签名是官方文件里的原值。
/// 我不自己编造期望值——那种测试只能证明"代码和我的记忆一致"。
///
/// 套件公共参数（取自 `get-vanilla/context.json`）：
///   access_key_id = AKIDEXAMPLE
///   secret_access_key = wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY
///   region = us-east-1, service = service, timestamp = 2015-08-30T12:36:00Z
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/sync/sigv4.dart';

const _credentials = AwsCredentials(
  accessKeyId: 'AKIDEXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
);

final _timestamp = DateTime.utc(2015, 8, 30, 12, 36, 0);

SigV4Result _sign(String method, String path, {Map<String, String> query = const {}}) =>
    signRequest(
      method: method,
      host: 'example.amazonaws.com',
      path: path,
      query: query,
      credentials: _credentials,
      region: 'us-east-1',
      service: 'service',
      nowUtc: _timestamp,
    );

void main() {
  test('get-vanilla：官方期望签名', () {
    final result = _sign('GET', '/');

    expect(
      result.authorization,
      'AWS4-HMAC-SHA256 '
      'Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, '
      'SignedHeaders=host;x-amz-date, '
      'Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
    );
    expect(result.amzDate, '20150830T123600Z');
  });

  test('get-unreserved：unreserved 字符不得被编码（路径里含 -._~ 与全部字母数字）', () {
    final result = _sign(
      'GET',
      '/-._~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
    );

    expect(
      result.authorization.endsWith(
        'Signature=07ef7494c76fa4850883e2b006601f940f8a34d404d0cfa977f52a65bbf5f24f',
      ),
      isTrue,
      reason: '实际：${result.authorization}',
    );
  });

  test('get-vanilla-query-order-key-case：查询参数按 key 排序后参与签名', () {
    // 请求里的顺序是 Param2 在前，规范化后必须变成 Param1&Param2
    final result = _sign('GET', '/', query: {
      'Param2': 'value2',
      'Param1': 'value1',
    });

    expect(
      result.authorization.endsWith(
        'Signature=b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500',
      ),
      isTrue,
      reason: '实际：${result.authorization}',
    );
  });

  group('规范化细节（官方 creq 文件逐字对齐）', () {
    test('空 body 的 SHA256 是官方那个恒定值', () {
      expect(
        kEmptyPayloadHash,
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      );
    });

    test('get-vanilla 的 CanonicalRequest 与官方文件逐字一致', () {
      final canonical = buildCanonicalRequest(
        method: 'GET',
        canonicalUri: canonicalUriPath('/'),
        canonicalQuery: canonicalQueryString(const {}),
        headers: {
          'host': 'example.amazonaws.com',
          'x-amz-date': '20150830T123600Z',
        },
        payloadHash: kEmptyPayloadHash,
      );

      expect(canonical, 'GET\n'
          '/\n'
          '\n'
          'host:example.amazonaws.com\n'
          'x-amz-date:20150830T123600Z\n'
          '\n'
          'host;x-amz-date\n'
          '$kEmptyPayloadHash');
    });

    test('URI 编码：空格用 %20 而不是 +，斜杠逐段保留', () {
      expect(awsUriEncode('a b'), 'a%20b');
      expect(awsUriEncode('a+b'), 'a%2Bb');
      expect(awsUriEncode('中文'), '%E4%B8%AD%E6%96%87');
      expect(canonicalUriPath('/guibiao/guibiao-blob'), '/guibiao/guibiao-blob');
      expect(canonicalUriPath('/a b/c'), '/a%20b/c');
    });

    test('头值空白被压缩、名字统一小写后排序', () {
      final result = signRequest(
        method: 'PUT',
        host: 'h',
        path: '/k',
        headers: {'If-Match': '  abc   def  ', 'x-amz-content-sha256': kEmptyPayloadHash},
        credentials: _credentials,
        region: 'r',
        service: 's',
        nowUtc: _timestamp,
      );

      expect(
        result.signedHeaders,
        'host;if-match;x-amz-content-sha256;x-amz-date',
        reason: '签名要覆盖 If-Match —— 条件写的语义就建立在它被签名上',
      );
    });
  });
}
