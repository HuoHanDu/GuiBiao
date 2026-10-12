/// 数据包（blob）的编解码 —— **同步格式的唯一实现**（ADR-0002）。
///
/// 设计要点：
/// - 表内容**按列原样序列化**（不经过 drift 生成类的 `toJson`）：这样同步格式不受生成代码
///   变化影响，也不会把持久化细节泄漏进数据包；将来加列时老数据包仍能读。
/// - 信封里有 `formatVersion`（信封结构）与 `appSchemaVersion`（表结构）两个版本号，各自演进。
/// - `cipher.alg` 恒为 `"none"`：M0 按"先留接口不加密"实现（OQ-7），
///   将来加密只改"序列化之后 → 上传之前"这一层。
/// - **`sync_state` 不进数据包**：它是每台设备自己的同步进度（ETag/脏标记），
///   跟着数据包走会让另一台设备的进度被覆盖。
library;

import 'dart:convert';

import 'package:drift/drift.dart';

import '../db/database.dart';

/// 数据包格式标识。
const String kSnapshotFormat = 'guibiao.snapshot';

/// 信封结构版本。
const int kSnapshotFormatVersion = 1;

/// 会被打包同步的表（顺序无关，没有外键）。
const List<String> kSyncedTables = ['areas', 'tasks', 'events', 'settings'];

class SnapshotException implements Exception {
  SnapshotException(this.message);

  final String message;

  @override
  String toString() => 'SnapshotException: $message';
}

class SnapshotCodec {
  const SnapshotCodec();

  /// 导出整库为数据包（纯 JSON 结构）。
  Future<Map<String, dynamic>> export(
    GuiBiaoDatabase db, {
    required String deviceId,
    required DateTime createdAtUtc,
  }) async {
    final tables = <String, dynamic>{};
    for (final table in kSyncedTables) {
      final rows = await db.customSelect('SELECT * FROM $table').get();
      tables[table] = rows.map((r) => r.data).toList(growable: false);
    }
    return {
      'format': kSnapshotFormat,
      'formatVersion': kSnapshotFormatVersion,
      'appSchemaVersion': db.schemaVersion,
      'deviceId': deviceId,
      'createdAt': createdAtUtc.toUtc().toIso8601String(),
      'cipher': {'alg': 'none'},
      'tables': tables,
    };
  }

  /// 用数据包**替换**本地内容（恢复，不是用户删除）。
  ///
  /// 这里是全项目**唯一**做物理删除的地方，而且理由充分：恢复的语义就是"我的库应该长成
  /// 远端那样"。用户删除永远走墓碑（规格 §11.2）。
  ///
  /// 返回写入的行数统计。
  Future<Map<String, int>> restore(
    GuiBiaoDatabase db,
    Map<String, dynamic> snapshot,
  ) async {
    final format = snapshot['format'];
    if (format != kSnapshotFormat) {
      throw SnapshotException('不是圭表数据包：format=$format');
    }
    final formatVersion = snapshot['formatVersion'];
    if (formatVersion is! int || formatVersion > kSnapshotFormatVersion) {
      throw SnapshotException(
        '数据包信封版本不认识（$formatVersion > $kSnapshotFormatVersion），'
        '请先升级客户端',
      );
    }
    final appSchemaVersion = snapshot['appSchemaVersion'];
    if (appSchemaVersion is! int) {
      throw SnapshotException('数据包缺少 appSchemaVersion');
    }
    if (appSchemaVersion > db.schemaVersion) {
      throw SnapshotException(
        '数据包来自更新的客户端（表结构 v$appSchemaVersion > 本地 v${db.schemaVersion}）；'
        '不支持降级读取，请先升级客户端',
      );
    }

    final rawTables = snapshot['tables'];
    if (rawTables is! Map) {
      throw SnapshotException('数据包缺少 tables');
    }

    final counts = <String, int>{};
    await db.transaction(() async {
      // 先清空被同步的表（物理删除：这是恢复语义）
      for (final table in kSyncedTables) {
        await db.customStatement('DELETE FROM $table');
      }
      // 再按数据包写入；只写数据包里出现的列，缺的列交给默认值/NULL
      for (final table in kSyncedTables) {
        final rows = rawTables[table];
        if (rows is! List) {
          counts[table] = 0;
          continue;
        }
        var written = 0;
        for (final raw in rows) {
          if (raw is! Map) {
            continue;
          }
          final columns = raw.keys.map((k) => k.toString()).toList();
          if (columns.isEmpty) {
            continue;
          }
          final placeholders = List.filled(columns.length, '?').join(', ');
          await db.customStatement(
            'INSERT INTO $table (${columns.join(', ')}) VALUES ($placeholders)',
            columns.map((c) => raw[c]).toList(),
          );
          written++;
        }
        counts[table] = written;
      }
    });
    return counts;
  }

  /// 解析 JSON 文本为数据包结构（错误信息要说人话）。
  Map<String, dynamic> decode(String jsonText) {
    final Object? decoded;
    try {
      decoded = json.decode(jsonText);
    } on FormatException catch (e) {
      throw SnapshotException('数据包不是合法 JSON：${e.message}');
    }
    if (decoded is! Map<String, dynamic>) {
      throw SnapshotException('数据包根节点不是对象');
    }
    return decoded;
  }
}

/// 把数据包编码为 UTF-8 字节（上传用）。
List<int> encodeSnapshot(Map<String, dynamic> snapshot) =>
    utf8.encode(json.encode(snapshot));

/// 从 UTF-8 字节解码数据包（下载用）。
Map<String, dynamic> decodeSnapshotBytes(List<int> bytes) {
  final Object? decoded;
  try {
    decoded = json.decode(utf8.decode(bytes));
  } on FormatException catch (e) {
    throw SnapshotException('数据包不是合法 JSON：${e.message}');
  }
  if (decoded is! Map<String, dynamic>) {
    throw SnapshotException('数据包根节点不是对象');
  }
  return decoded;
}

/// `QueryRow.data` 的类型别名，方便测试构造。
typedef SnapshotTableRows = List<Map<String, Object?>>;

/// 便于断言：把 [QueryRow] 列表转成普通 Map 列表。
List<Map<String, Object?>> rowsToMaps(List<QueryRow> rows) =>
    rows.map((r) => r.data).toList(growable: false);
