/// 同步配置：**非敏感部分进本地库，凭据进安全存储**（AGENTS.md §2.3）。
library;

import '../db/database.dart';
import '../db/write_clock.dart';
import 'secret_store.dart';
import 'settings_store.dart';

const String kDefaultSyncBucket = 'guibiao';
const String kDefaultSyncObjectKey = 'guibiao-blob';

/// MinIO 不校验 region，但客户端必须前后一致；反代片段里也写了这条。
const String kDefaultSyncRegion = 'us-east-1';

class SyncConfig {
  const SyncConfig({
    this.endpoint,
    this.bucket = kDefaultSyncBucket,
    this.objectKey = kDefaultSyncObjectKey,
    this.region = kDefaultSyncRegion,
    this.accessKeyId,
    this.secretAccessKey,
  });

  /// 形如 `https://guibiao.example.com`（不带桶名）。
  final String? endpoint;
  final String bucket;
  final String objectKey;
  final String region;
  final String? accessKeyId;
  final String? secretAccessKey;

  bool get hasCredentials =>
      (accessKeyId?.isNotEmpty ?? false) && (secretAccessKey?.isNotEmpty ?? false);

  /// 能不能真的发起同步：端点 + 桶 + 凭据都得有。
  bool get isComplete => endpointUri != null && bucket.isNotEmpty && hasCredentials;

  Uri? get endpointUri {
    final raw = endpoint?.trim();
    if (raw == null || raw.isEmpty) {
      return null;
    }
    final uri = Uri.tryParse(raw);
    if (uri == null || uri.host.isEmpty) {
      return null;
    }
    return uri;
  }

  /// 端点校验：**必须 HTTPS**（AK/SK 不能明文上路），只有本机回环允许 http。
  String? validateEndpoint() {
    final raw = endpoint?.trim() ?? '';
    if (raw.isEmpty) {
      return '请填端点，例如 https://guibiao.example.com';
    }
    final uri = Uri.tryParse(raw);
    if (uri == null || uri.host.isEmpty) {
      return '端点不是合法网址';
    }
    final isLoopback = uri.host == 'localhost' ||
        uri.host == '127.0.0.1' ||
        uri.host == '::1';
    if (uri.scheme != 'https' && !isLoopback) {
      return '必须用 https（只有本机回环允许 http）';
    }
    if (bucket.trim().isEmpty) {
      return '请填桶名';
    }
    if (objectKey.trim().isEmpty) {
      return '请填对象键';
    }
    return null;
  }

  /// 供界面显示的掩码（**不显示完整凭据**）。
  String get maskedAccessKey {
    final key = accessKeyId ?? '';
    if (key.isEmpty) {
      return '（未设置）';
    }
    if (key.length <= 4) {
      return '••••';
    }
    return '${key.substring(0, 4)}••••${key.substring(key.length - 2)}';
  }

  SyncConfig copyWith({
    Object? endpoint = _sentinel,
    String? bucket,
    String? objectKey,
    String? region,
    Object? accessKeyId = _sentinel,
    Object? secretAccessKey = _sentinel,
  }) {
    return SyncConfig(
      endpoint: endpoint == _sentinel ? this.endpoint : endpoint as String?,
      bucket: bucket ?? this.bucket,
      objectKey: objectKey ?? this.objectKey,
      region: region ?? this.region,
      accessKeyId:
          accessKeyId == _sentinel ? this.accessKeyId : accessKeyId as String?,
      secretAccessKey: secretAccessKey == _sentinel
          ? this.secretAccessKey
          : secretAccessKey as String?,
    );
  }

  /// 去掉凭据（用于日志、错误信息、界面展示）。
  SyncConfig withoutSecrets() =>
      copyWith(accessKeyId: null, secretAccessKey: null);

  @override
  String toString() =>
      'SyncConfig(endpoint=$endpoint, bucket=$bucket, objectKey=$objectKey, region=$region, ak=$maskedAccessKey)';
}

const Object _sentinel = Object();

class SyncConfigRepository {
  SyncConfigRepository(
    this._secrets, {
    required GuiBiaoDatabase db,
    required WriteClock writeClock,
    SettingsStore? settings,
  }) : _settings = settings ?? SettingsStore(db, writeClock);

  final SecretStore _secrets;
  final SettingsStore _settings;

  /// 读取配置：非敏感值来自本地库，凭据来自安全存储。
  Future<SyncConfig> load() async {
    final endpoint = await _settings.get(SettingKeys.syncEndpoint);
    final bucket = await _settings.get(SettingKeys.syncBucket);
    final objectKey = await _settings.get(SettingKeys.syncObjectKey);
    final region = await _settings.get(SettingKeys.syncRegion);
    final ak = await _secrets.read(SecretKeys.accessKeyId);
    final sk = await _secrets.read(SecretKeys.secretAccessKey);

    return SyncConfig(
      endpoint: endpoint,
      bucket: bucket ?? kDefaultSyncBucket,
      objectKey: objectKey ?? kDefaultSyncObjectKey,
      region: region ?? kDefaultSyncRegion,
      accessKeyId: ak,
      secretAccessKey: sk,
    );
  }

  /// 保存配置。凭据为空字符串时表示"清除"。
  Future<void> save(SyncConfig config) async {
    Future<void> putOrRemove(String key, String? value) async {
      if (value == null || value.isEmpty) {
        await _settings.remove(key);
      } else {
        await _settings.set(key, value);
      }
    }

    await putOrRemove(SettingKeys.syncEndpoint, config.endpoint?.trim());
    await putOrRemove(SettingKeys.syncBucket, config.bucket.trim());
    await putOrRemove(SettingKeys.syncObjectKey, config.objectKey.trim());
    await putOrRemove(SettingKeys.syncRegion, config.region.trim());

    Future<void> putOrRemoveSecret(String key, String? value) async {
      if (value == null || value.isEmpty) {
        await _secrets.delete(key);
      } else {
        await _secrets.write(key, value);
      }
    }

    await putOrRemoveSecret(SecretKeys.accessKeyId, config.accessKeyId);
    await putOrRemoveSecret(SecretKeys.secretAccessKey, config.secretAccessKey);
  }

  /// 只清凭据（换设备/怀疑泄露时用）。
  Future<void> clearCredentials() async {
    await _secrets.delete(SecretKeys.accessKeyId);
    await _secrets.delete(SecretKeys.secretAccessKey);
  }
}
