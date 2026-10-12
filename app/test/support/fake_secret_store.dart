/// 内存版密钥存储：测试里替代 Windows DPAPI。
library;

import 'package:guibiao/data/sync/secret_store.dart';

class FakeSecretStore implements SecretStore {
  final Map<String, String> values = <String, String>{};

  /// 记录删除次数，便于断言"清凭据"真的删了。
  int deleteCalls = 0;

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async {
    values[key] = value;
  }

  @override
  Future<void> delete(String key) async {
    deleteCalls++;
    values.remove(key);
  }
}
