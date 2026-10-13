/// 打开应用真实数据库文件（**唯一依赖 Flutter/平台插件的地方**）。
///
/// 为什么单独一个文件：`database.dart` 里的表定义、迁移、种子都**不需要 Flutter**——
/// 只有"数据库文件放在哪"这件事需要 `path_provider`。分开之后：
/// - `database.dart` 保持纯净，纯 Dart 工具（`tool/` 下的诊断脚本）也能 import 它；
/// - 平台相关的接线只有这一处，将来换目录/加加密也只改这里。
library;

import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';
import 'package:path_provider/path_provider.dart';

/// 打开应用数据库：文件放在 `getApplicationSupportDirectory()`
/// （**不是** Documents——这是应用私有数据，不该出现在用户的文档目录里）。
///
/// [overridePath] 用于开发/验证：指定另一个数据库文件（例如用
/// `tool/seed_demo.dart` 造的演示库），这样"看真实数据下的界面"不会碰到真库。
QueryExecutor openAppDatabase({String? overridePath}) {
  if (overridePath != null && overridePath.isNotEmpty) {
    return driftDatabase(
      name: 'guibiao',
      native: DriftNativeOptions(databasePath: () async => overridePath),
    );
  }
  return driftDatabase(
    name: 'guibiao',
    native: const DriftNativeOptions(
      databaseDirectory: getApplicationSupportDirectory,
    ),
  );
}
