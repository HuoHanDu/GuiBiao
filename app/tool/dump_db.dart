/// 数据库只读诊断工具（**不是产品代码**，是验收时用的量尺）。
///
/// 用途：
/// 1. 看每张表有多少行 —— 验收"换一台电脑数据能回来"时要对比**恢复前后**的行数；
/// 2. 看领域是否还在 —— 空的领域表 = 数据真的没回来。
///
/// 用法（默认路径是 Windows 上应用私有目录）：
/// ```
/// dart run tool/dump_db.dart
/// dart run tool/dump_db.dart "C:\some\other\guibiao.sqlite"
/// ```
library;

import 'dart:io';

import 'package:sqlite3/sqlite3.dart';

void main(List<String> args) {
  final path = args.isNotEmpty ? args.first : _defaultPath();
  final file = File(path);
  if (!file.existsSync()) {
    stdout.writeln('数据库不存在：$path');
    stdout.writeln('（还没运行过应用？或者路径给错了。）');
    exit(2);
  }

  stdout.writeln('数据库: $path');
  stdout.writeln('大小:   ${file.lengthSync()} 字节');
  stdout.writeln('改动:   ${file.lastModifiedSync()}');
  stdout.writeln('');

  // 只读打开：这个工具绝不写用户的库。
  final db = sqlite3.open(path, mode: OpenMode.readOnly);
  try {
    for (final table in const [
      'areas',
      'tasks',
      'events',
      'settings',
      'sync_states',
    ]) {
      final count = db.select('SELECT COUNT(*) AS c FROM $table').first['c'];
      final live = _liveColumnExists(db, table)
          ? db
              .select('SELECT COUNT(*) AS c FROM $table WHERE deleted_at_us IS NULL')
              .first['c']
          : count;
      stdout.writeln('$table: 共 $count 行（未删除 $live 行）');
    }

    stdout.writeln('');
    stdout.writeln('── 任务（最多 20 条）──');
    final tasks = db.select(
      'SELECT title, due_at_us, is_hard, area_id, completed_at_us '
      'FROM tasks WHERE deleted_at_us IS NULL ORDER BY created_at_us LIMIT 20',
    );
    if (tasks.isEmpty) {
      stdout.writeln('（空）');
    }
    for (final row in tasks) {
      stdout.writeln('- ${row['title']}  '
          'due=${row['due_at_us']}  '
          'hard=${row['is_hard']}  '
          'area=${row['area_id'] ?? '收集箱'}  '
          'done=${row['completed_at_us'] != null}');
    }

    stdout.writeln('');
    stdout.writeln('── 领域 ──');
    for (final row in db.select(
      'SELECT name FROM areas WHERE deleted_at_us IS NULL ORDER BY sort_key',
    )) {
      stdout.writeln('- ${row['name']}');
    }
  } finally {
    db.close();
  }
}

/// `deleted_at_us` 列是否存在（M0 之前建的库可能没有；防御性检查）。
bool _liveColumnExists(Database db, String table) {
  final columns = db.select('PRAGMA table_info($table)');
  return columns.any((row) => row['name'] == 'deleted_at_us');
}

String _defaultPath() {
  final appData = Platform.environment['APPDATA'];
  if (appData == null || appData.isEmpty) {
    return 'guibiao.sqlite';
  }
  return '$appData${Platform.pathSeparator}cn.guibiao'
      '${Platform.pathSeparator}guibiao${Platform.pathSeparator}guibiao.sqlite';
}
