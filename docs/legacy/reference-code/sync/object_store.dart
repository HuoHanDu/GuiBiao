/// 对象存储的最小接口（**哑管道只有三个动作**，规格 §5.3 / D-6）。
///
/// 把接口抽出来的原因：同步的业务规则（什么时候上传、冲突怎么办）可以用内存假实现
/// 完整单测，不必真的起一个 MinIO。
library;

/// 对象的存在性与版本号（HEAD 的结果）。
class RemoteHead {
  const RemoteHead({required this.etag, required this.size});

  /// 版本号。**条件写就靠它**：上传时带 `If-Match: <etag>`。
  final String? etag;
  final int size;
}

/// 下载到的对象。
class RemotePayload {
  const RemotePayload({required this.bytes, required this.etag});

  final List<int> bytes;
  final String? etag;
}

/// 上传结果。**冲突不是异常**，是一个要处理的正常状态（不许静默覆盖）。
enum UploadStatus {
  ok,

  /// 版本冲突：远端已被别人改过（MinIO 返回 412，有的实现返回 409）。
  conflict,

  /// 服务端明确给出其他错误（鉴权、网络、5xx 等）。
  failed,
}

class UploadResult {
  const UploadResult({required this.status, this.etag, this.message});

  final UploadStatus status;
  final String? etag;
  final String? message;

  bool get isOk => status == UploadStatus.ok;
}

/// 对象存储异常（网络不可达、鉴权失败等）。
class ObjectStoreException implements Exception {
  ObjectStoreException(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  @override
  String toString() => 'ObjectStoreException($statusCode): $message';
}

/// 哑管道抽象。
abstract class ObjectStore {
  /// 只取版本号与大小，省流量（规格 §5.3 的 `GET /version`）。
  /// 对象不存在时返回 `null`。
  Future<RemoteHead?> head();

  /// 下载整个数据包。对象不存在时返回 `null`。
  Future<RemotePayload?> download();

  /// 上传数据包。传入 [ifMatch] 时是条件写：
  /// 远端 ETag 不匹配 → 返回 [UploadStatus.conflict]，**不会覆盖**。
  Future<UploadResult> upload(List<int> bytes, {String? ifMatch});
}
