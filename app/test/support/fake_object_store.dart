/// 内存版对象存储：模拟 S3/MinIO 的**条件写语义**，让同步规则能纯单测。
///
/// 语义刻意与真实服务对齐：
/// - `If-Match` 存在 → 必须与当前 ETag 相等，否则冲突（**不写入**）；
/// - `If-Match` 缺失 → 无条件写（这正是"盲写"危险路径，[SyncService] 会用 HEAD 先挡住）。
library;

import 'package:guibiao/data/sync/object_store.dart';

class FakeObjectStore implements ObjectStore {
  List<int>? _bytes;
  String? _etag;
  int _seq = 0;

  /// 记录每次上传的 If-Match，便于断言"条件写真的带上了版本号"。
  final List<String?> seenIfMatch = <String?>[];

  int headCalls = 0;
  int downloadCalls = 0;
  int uploadCalls = 0;

  bool get isEmpty => _bytes == null;
  List<int>? get rawBytes => _bytes;
  String? get currentEtag => _etag;

  /// 制造"HEAD 时还是旧 ETag、PUT 时已经变了"的竞态：下一次上传返回冲突且**不写入**。
  bool conflictNextUpload = false;

  /// 模拟"另一台设备写了远端"：只改远端，本地记录不动。
  void writeByOtherDevice(List<int> bytes) {
    _bytes = List.of(bytes);
    _etag = 'etag-other-${++_seq}';
  }

  @override
  Future<RemoteHead?> head() async {
    headCalls++;
    final bytes = _bytes;
    if (bytes == null) {
      return null;
    }
    return RemoteHead(etag: _etag, size: bytes.length);
  }

  @override
  Future<RemotePayload?> download() async {
    downloadCalls++;
    final bytes = _bytes;
    if (bytes == null) {
      return null;
    }
    return RemotePayload(bytes: List.of(bytes), etag: _etag);
  }

  @override
  Future<UploadResult> upload(List<int> bytes, {String? ifMatch}) async {
    uploadCalls++;
    seenIfMatch.add(ifMatch);

    if (conflictNextUpload) {
      conflictNextUpload = false;
      return const UploadResult(
        status: UploadStatus.conflict,
        message: '竞态：PUT 时 ETag 已变化',
      );
    }
    if (ifMatch != null && ifMatch != _etag) {
      return const UploadResult(
        status: UploadStatus.conflict,
        message: 'ETag 不匹配',
      );
    }
    _bytes = List.of(bytes);
    _etag = 'etag-${++_seq}';
    return UploadResult(status: UploadStatus.ok, etag: _etag);
  }
}
