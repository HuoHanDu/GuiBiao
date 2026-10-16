/// 同步编排（规格 §11.1 + ADR-0002 的 M0 边界）。
///
/// M0 的规矩只有一条，但它是硬性的：**任何方向都不静默覆盖**。
/// - 远端变了而本地也脏 → 判为"分叉"，**什么都不做**，等人决定（合并是 M1 的事，ADR-0002）；
/// - 上传用 `If-Match`，不匹配就放弃，绝不用本地内容盖掉远端；
/// - "换一台电脑恢复"是**显式动作**（[restoreFromRemote]），因为它会清空本地库。
///
/// M0 不做字段级 LWW 合并——这条技术债在 ADR-0002 里写成 M1 必做项，不是"以后再说"。
library;

import '../../domain/clock.dart';
import '../db/database.dart';
import '../db/time_codec.dart';
import 'object_store.dart';
import 'snapshot.dart';
import 'sync_state_store.dart';

enum SyncOutcomeKind {
  /// 本地与远端一致，什么都没做。
  upToDate,

  /// 上传成功。
  uploaded,

  /// 从远端下载并落库（恢复/拉取）。
  downloaded,

  /// 两边都有变化 → 分叉。**不做任何写入**，交给人处理。
  diverged,

  /// 只读检查时远端还没有对象。
  noRemoteObject,

  /// 出错（网络/鉴权等）。
  failed,
}

class SyncOutcome {
  const SyncOutcome({
    required this.kind,
    this.message,
    this.remoteEtag,
    this.counts,
  });

  final SyncOutcomeKind kind;
  final String? message;
  final String? remoteEtag;

  /// 恢复/下载时各表写入的行数。
  final Map<String, int>? counts;

  bool get isOk =>
      kind == SyncOutcomeKind.upToDate ||
      kind == SyncOutcomeKind.uploaded ||
      kind == SyncOutcomeKind.downloaded ||
      kind == SyncOutcomeKind.noRemoteObject;

  @override
  String toString() => 'SyncOutcome(${kind.name}${message == null ? '' : ': $message'})';
}

class SyncService {
  SyncService(
    this._db,
    this._store, {
    Clock? clock,
    SnapshotCodec? codec,
    SyncStateStore? stateStore,
  })  : _clock = clock ?? const SystemClock(),
        _codec = codec ?? const SnapshotCodec(),
        _state = stateStore ?? SyncStateStore(_db);

  final GuiBiaoDatabase _db;
  final ObjectStore _store;
  final Clock _clock;
  final SnapshotCodec _codec;
  final SyncStateStore _state;

  /// 上传本地数据包（条件写）。
  ///
  /// [force] 只在用户明确说"以本地为准、覆盖远端"时用（M0 界面上不提供按钮，
  /// 留给 M1 的冲突处理界面）。
  Future<SyncOutcome> uploadSnapshot({bool force = false}) async {
    try {
      final current = await _state.read();

      // 先看一眼远端：如果远端有对象、而我们的 ETag 记录不是它，说明另一台设备改过，
      // 这时**不能**上传（否则就是用本地盖掉远端）——除非用户明确要求。
      final head = await _store.head();
      if (!force && head != null && head.etag != current.remoteEtag) {
        return SyncOutcome(
          kind: SyncOutcomeKind.diverged,
          message: '远端已更新（远端 ETag=${head.etag ?? '未知'}，本地记录=${current.remoteEtag ?? '无'}）；'
              '为避免覆盖，本次没有上传。',
          remoteEtag: head.etag,
        );
      }

      final deviceId = await _state.ensureDeviceId();
      final now = _clock.nowUtc();
      final snapshot = await _codec.export(
        _db,
        deviceId: deviceId,
        createdAtUtc: now,
      );
      final bytes = encodeSnapshot(snapshot);

      final result = await _store.upload(
        bytes,
        ifMatch: force ? null : current.remoteEtag,
      );

      switch (result.status) {
        case UploadStatus.ok:
          await _state.recordUploaded(
            remoteVersion: (current.remoteVersion ?? 0) + 1,
            etag: result.etag,
            atUtc: now,
          );
          return SyncOutcome(
            kind: SyncOutcomeKind.uploaded,
            remoteEtag: result.etag,
            message: '已上传 ${bytes.length} 字节',
          );
        case UploadStatus.conflict:
          // 条件写被拒：不改 sync_state、不重试覆盖 —— 这就是"不静默覆盖"。
          return SyncOutcome(
            kind: SyncOutcomeKind.diverged,
            message: '条件写被服务端拒绝（版本不匹配）；本次没有上传任何内容。',
          );
        case UploadStatus.failed:
          return SyncOutcome(
            kind: SyncOutcomeKind.failed,
            message: result.message ?? '上传失败',
          );
      }
    } on ObjectStoreException catch (e) {
      return SyncOutcome(kind: SyncOutcomeKind.failed, message: e.toString());
    } on SnapshotException catch (e) {
      return SyncOutcome(kind: SyncOutcomeKind.failed, message: e.toString());
    }
  }

  /// 只在远端变了、而本地**没有**未同步改动时下载（安全的方向）。
  Future<SyncOutcome> pullIfRemoteChanged() async {
    try {
      final head = await _store.head();
      if (head == null) {
        return const SyncOutcome(kind: SyncOutcomeKind.noRemoteObject);
      }
      final current = await _state.read();
      if (current.remoteEtag != null && current.remoteEtag == head.etag) {
        return SyncOutcome(kind: SyncOutcomeKind.upToDate, remoteEtag: head.etag);
      }
      if (current.dirty) {
        // 本地有没上传的改动，远端也变了 → 分叉，M0 不自动合并。
        return SyncOutcome(
          kind: SyncOutcomeKind.diverged,
          message: '本地有未上传的改动，远端也变了；M0 不做自动合并，请人工决定以哪边为准。',
          remoteEtag: head.etag,
        );
      }
      return await downloadSnapshot();
    } on ObjectStoreException catch (e) {
      return SyncOutcome(kind: SyncOutcomeKind.failed, message: e.toString());
    }
  }

  /// 下载并**替换**本地内容。这是"换一台电脑恢复数据"的路径（M0 验收门之一）。
  Future<SyncOutcome> downloadSnapshot() async {
    try {
      final payload = await _store.download();
      if (payload == null) {
        return const SyncOutcome(kind: SyncOutcomeKind.noRemoteObject);
      }
      final snapshot = decodeSnapshotBytes(payload.bytes);
      final counts = await _codec.restore(_db, snapshot);

      final current = await _state.read();
      await _state.recordDownloaded(
        remoteVersion: (current.remoteVersion ?? 0) + 1,
        etag: payload.etag,
        atUtc: _clock.nowUtc(),
      );
      return SyncOutcome(
        kind: SyncOutcomeKind.downloaded,
        remoteEtag: payload.etag,
        counts: counts,
        message: '已恢复：${counts.entries.map((e) => '${e.key}=${e.value}').join('，')}',
      );
    } on ObjectStoreException catch (e) {
      return SyncOutcome(kind: SyncOutcomeKind.failed, message: e.toString());
    } on SnapshotException catch (e) {
      return SyncOutcome(kind: SyncOutcomeKind.failed, message: e.toString());
    }
  }

  /// 备份/恢复时给外部看的状态快照（不含任何凭据——凭据在安全存储里）。
  Future<Map<String, Object?>> describeState() async {
    final state = await _state.read();
    return {
      'deviceId': state.deviceId,
      'localVersion': state.localVersion,
      'remoteVersion': state.remoteVersion,
      'remoteEtag': state.remoteEtag,
      'dirty': state.dirty,
      'lastSyncedAt': fromUsOrNull(state.lastSyncedAtUs)?.toIso8601String(),
    };
  }
}
