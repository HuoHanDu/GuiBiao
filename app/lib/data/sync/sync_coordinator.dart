/// 同步协调器：把"配置 + 对象存储 + 同步服务"三件事接到界面能用的三个动作上。
///
/// 界面只调用 [upload] / [pull] / [restoreFromRemote]，不关心 S3 怎么签、ETag 怎么比。
library;

import '../../domain/clock.dart';
import '../db/database.dart';
import 'object_store.dart';
import 's3_object_store.dart';
import 'sigv4.dart';
import 'sync_config.dart';
import 'sync_service.dart';

/// 造对象存储的工厂（测试里换成内存实现）。
typedef ObjectStoreFactory = ObjectStore Function(SyncConfig config);

class SyncCoordinator {
  SyncCoordinator(
    this._db,
    this._configs, {
    Clock? clock,
    ObjectStoreFactory? storeFactory,
  })  : _clock = clock ?? const SystemClock(),
        _storeFactory = storeFactory ?? _defaultStoreFactory;

  final GuiBiaoDatabase _db;
  final SyncConfigRepository _configs;
  final Clock _clock;
  final ObjectStoreFactory _storeFactory;

  static ObjectStore _defaultStoreFactory(SyncConfig config) {
    final endpoint = config.endpointUri;
    if (endpoint == null) {
      throw ArgumentError('端点无效：${config.endpoint}');
    }
    return S3ObjectStore(
      endpoint: endpoint,
      bucket: config.bucket,
      objectKey: config.objectKey,
      region: config.region,
      credentials: AwsCredentials(
        accessKeyId: config.accessKeyId ?? '',
        secretAccessKey: config.secretAccessKey ?? '',
      ),
    );
  }

  Future<SyncConfig> loadConfig() => _configs.load();

  Future<void> saveConfig(SyncConfig config) => _configs.save(config);

  Future<SyncOutcome> upload() => _run('上传', (service) => service.uploadSnapshot());

  /// 只在本地没有未同步改动、且远端变了时才下载（安全方向）。
  Future<SyncOutcome> pull() => _run('拉取', (service) => service.pullIfRemoteChanged());

  /// **危险**：用远端数据包替换本地全部数据。界面必须二次确认后再调。
  Future<SyncOutcome> restoreFromRemote() =>
      _run('恢复', (service) => service.downloadSnapshot());

  Future<Map<String, Object?>> describeState() async {
    final service = await _buildService();
    return service.describeState();
  }

  /// 配置是否足以发起同步；不足时给出人话的原因。
  String? describeConfigProblem(SyncConfig config) {
    final endpointError = config.validateEndpoint();
    if (endpointError != null) {
      return endpointError;
    }
    if (!config.hasCredentials) {
      return '还没有填 Access Key / Secret Key（它们只存本机安全存储）';
    }
    return null;
  }

  Future<SyncOutcome> _run(
    String action,
    Future<SyncOutcome> Function(SyncService service) body,
  ) async {
    final config = await _configs.load();
    final problem = describeConfigProblem(config);
    if (problem != null) {
      return SyncOutcome(
        kind: SyncOutcomeKind.failed,
        message: '同步配置不完整：$problem',
      );
    }
    try {
      final service = await _buildService();
      return await body(service);
    } on ObjectStoreException catch (e) {
      return SyncOutcome(kind: SyncOutcomeKind.failed, message: '$action失败：$e');
    } on ArgumentError catch (e) {
      return SyncOutcome(kind: SyncOutcomeKind.failed, message: '$action失败：${e.message}');
    }
  }

  /// 用当前配置造一个 [SyncService]。
  Future<SyncService> _buildService() async {
    final config = await _configs.load();
    return SyncService(_db, _storeFactory(config), clock: _clock);
  }
}
