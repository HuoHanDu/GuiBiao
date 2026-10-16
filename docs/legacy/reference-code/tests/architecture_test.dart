/// 分层纪律的**机械检查**（ADR-0001 §4）。
///
/// AGENTS.md §5 要求：`domain/` 不得依赖 Flutter UI、drift 或平台 API。
/// 这条纪律如果只写在文档里，迟早会被违反；写成测试后，违反时 `flutter test` 会红。
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// 领域层禁止出现的 import 前缀。
const List<String> _domainForbidden = <String>[
  'package:flutter',
  'dart:ui',
  'package:drift',
  'package:path_provider',
  'package:win32',
  'package:desktop_tray',
  'package:flutter_local_notifications',
  'package:flutter_secure_storage',
  'package:http',
  'package:uuid',
];

/// UI 层不得直接碰持久化与环境（数据必须经 domain 接口）。
const List<String> _uiForbidden = <String>[
  'package:drift',
  'package:sqlite3',
  'dart:io',
];

/// 收集一个目录下所有 dart 文件里的 import/export/part 行。
List<String> _directivesIn(Directory dir) {
  if (!dir.existsSync()) {
    return const <String>[];
  }
  final out = <String>[];
  for (final entity in dir.listSync(recursive: true)) {
    if (entity is! File || !entity.path.endsWith('.dart')) {
      continue;
    }
    final lines = entity.readAsLinesSync();
    for (var i = 0; i < lines.length; i++) {
      final line = lines[i].trim();
      if (line.startsWith('import ') ||
          line.startsWith('export ') ||
          line.startsWith('part ')) {
        out.add('${entity.path}:${i + 1}: $line');
      }
    }
  }
  return out;
}

void main() {
  test('domain/ 不得依赖 Flutter、drift 或平台 API（AGENTS.md §5）', () {
    final directives = _directivesIn(Directory('lib/domain'));
    expect(directives, isNotEmpty,
        reason: 'lib/domain 下应当有 .dart 文件；目录为空说明路径写错了');

    final offenders = <String>[];
    for (final d in directives) {
      for (final bad in _domainForbidden) {
        if (d.contains(bad)) {
          offenders.add('$d  ← 命中「$bad」');
        }
      }
    }
    expect(
      offenders,
      isEmpty,
      reason: '领域层必须是纯 Dart（可纯单测）。违规项：\n${offenders.join('\n')}',
    );
  });

  test('ui/ 不得直接依赖 drift / sqlite3 / dart:io（ADR-0001）', () {
    final directives = _directivesIn(Directory('lib/ui'));
    if (!Directory('lib/ui').existsSync()) {
      return; // M0 早期 UI 目录还没建，跳过（不假装通过检查）
    }
    final offenders = <String>[];
    for (final d in directives) {
      for (final bad in _uiForbidden) {
        if (d.contains(bad)) {
          offenders.add('$d  ← 命中「$bad」');
        }
      }
    }
    expect(offenders, isEmpty,
        reason: '组件只展示与发事件，持久化只发生在 data/。违规项：\n${offenders.join('\n')}');
  });

  test('领域层文件确实存在（避免测试因目录改名而静默失效）', () {
    for (final path in <String>[
      'lib/domain/entities.dart',
      'lib/domain/day_boundary.dart',
      'lib/domain/calendar_entry.dart',
      'lib/domain/repositories.dart',
      'lib/domain/today_board.dart',
      'lib/domain/clock.dart',
    ]) {
      expect(File(path).existsSync(), isTrue, reason: '缺少 $path');
    }
  });
}
