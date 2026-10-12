/// 密钥存储抽象（**接口在这里，实现在本文件**）。
///
/// 铁律（AGENTS.md §2.3）：**AK/SK 绝不进仓库、绝不进本地库的明文表**。
/// Windows 上 `flutter_secure_storage` 走 DPAPI（用户态加密），
/// 所以凭据只存在"安全存储"里，同步设置界面读出来的也只是掩码后的值。
///
/// 抽成接口的原因：测试里不能依赖平台插件（widget/单元测试里没有 DPAPI）。
library;

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

abstract class SecretStore {
  Future<String?> read(String key);

  Future<void> write(String key, String value);

  Future<void> delete(String key);
}

/// 同步相关的密钥键名（集中在这里，避免各处拼字符串）。
abstract final class SecretKeys {
  static const String accessKeyId = 'sync.accessKeyId';
  static const String secretAccessKey = 'sync.secretAccessKey';
}

/// 真机实现：Windows DPAPI / iOS Keychain / Android Keystore。
class SecureSecretStore implements SecretStore {
  SecureSecretStore([FlutterSecureStorage? storage])
      : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}
