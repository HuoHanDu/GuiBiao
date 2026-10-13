/// 改一条本地设置（**诊断/救急工具，不是产品代码**）。
///
/// 用途：
/// 1. 界面万一出问题（比如主题切换按钮坏了），可以从命令行把设置改回来；
/// 2. 我截图/验证不同主题时不必去点界面。
///
/// 用法：
/// ```
/// dart run tool/set_setting.dart ui.themeMode dark
/// dart run tool/set_setting.dart --list
/// ```
library;

import 'dart:io';

import 'package:sqlite3/sqlite3.dart';

void main(List<String> args) {
  // --db=<路径> 可以指定别的库（配合 tool/seed_demo.dart 的演示库）
  final override = args
      .where((a) => a.startsWith('--db='))
      .map((a) => a.substring('--db='.length))
      .firstOrNull;
  final rest = args.where((a) => !a.startsWith('--db=')).toList();
  final path = override ?? _defaultPath();
  if (!File(path).existsSync()) {
    stderr.writeln('数据库不存在：$path');
    exit(2);
  }
  final db = sqlite3.open(path);
  try {
    if (rest.contains('--list') || rest.isEmpty) {
      stdout.writeln('设置（$path）：');
      final rows = db.select('SELECT key, value FROM settings ORDER BY key');
      if (rows.isEmpty) {
        stdout.writeln('  （空）');
      }
      for (final row in rows) {
        stdout.writeln('  ${row['key']} = ${row['value']}');
      }
      return;
    }

    if (rest.length < 2) {
      stderr.writeln('用法: dart run tool/set_setting.dart <key> <value>');
      stderr.writeln('      dart run tool/set_setting.dart --list');
      exit(2);
    }

    final key = rest[0];
    final value = rest[1];
    final nowUs = DateTime.now().toUtc().microsecondsSinceEpoch;
    db.execute(
      'INSERT INTO settings (key, value, updated_at_us) VALUES (?, ?, ?) '
      'ON CONFLICT(key) DO UPDATE SET value = ?, updated_at_us = ?',
      [key, value, nowUs, value, nowUs],
    );
    stdout.writeln('已设置 $key = $value');
  } finally {
    db.close();
  }
}

String _defaultPath() {
  final appData = Platform.environment['APPDATA'];
  if (appData == null || appData.isEmpty) {
    return 'guibiao.sqlite';
  }
  return '$appData${Platform.pathSeparator}cn.guibiao'
      '${Platform.pathSeparator}guibiao${Platform.pathSeparator}guibiao.sqlite';
}
