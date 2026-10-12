/// **视觉底线 V-1 的机械检查**：组件里不许写死颜色 / 字号 / 间距。
///
/// 规格 §18.3 把这条列为**验收项**（不是设计偏好）：视觉值只能来自
/// `lib/styles/tokens.dart`。写在文档里靠自觉是不行的，做成测试才会在违规时变红。
///
/// 豁免范围：`lib/styles/`（token 的定义处）与 `lib/platform/`（无视觉）。
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// 会被判违规的字面量模式（命中即报，除非同一行引用了 token）。
///
/// [uiOnly] 为真时只检查 `lib/ui`：`lib/platform` 里的 `Duration(seconds: 5)`
/// 是诊断超时，不是动效时长，不该按 V-5 处理。
final List<({String label, RegExp pattern, bool uiOnly})> _forbidden = [
  (label: '写死的颜色 Color(0x…)', pattern: RegExp(r'Color\(0x'), uiOnly: false),
  (label: 'Material 内置色 Colors.…', pattern: RegExp(r'\bColors\.'), uiOnly: false),
  (label: '写死的字号 fontSize:', pattern: RegExp(r'fontSize:\s*[0-9]'), uiOnly: false),
  (
    label: '写死的圆角 BorderRadius.circular(数字)',
    pattern: RegExp(r'BorderRadius\.circular\(\s*[0-9]'),
    uiOnly: false
  ),
  (
    label: '写死的间距 EdgeInsets(…数字…)',
    pattern: RegExp(r'EdgeInsets[.\w]*(\([^)]*[0-9])'),
    uiOnly: false
  ),
  (
    label: '写死的尺寸 SizedBox(width/height: 数字)',
    pattern: RegExp(r'SizedBox\((width|height):\s*[0-9]'),
    uiOnly: false
  ),
  (
    label: '写死的尺寸 width:/height: 数字（容器、装饰等）',
    pattern: RegExp(r'\b(width|height):\s*[0-9]+(\.[0-9]+)?\s*[,)]'),
    uiOnly: false
  ),
  (label: '写死的图标尺寸 size: 数字', pattern: RegExp(r'\bsize:\s*[0-9]'), uiOnly: false),
  (
    label: '写死的响应式断点（maxWidth/minWidth 与数字比较）',
    pattern: RegExp(r'(max|min)(Width|Height)\s*[<>]=?\s*[0-9]'),
    uiOnly: false
  ),
  (
    label: '写死的动效时长 Duration(…数字…)',
    pattern: RegExp(r'Duration\([^)]*[0-9]'),
    uiOnly: true
  ),
];

/// 允许出现在同一行里的 token 引用（出现即认为该行是 token 化的）。
const List<String> _tokenNames = [
  'AppSpacing.',
  'AppRadius.',
  'AppType.',
  'AppPalette.',
  'SemanticColors.',
  'TimeGridMetrics.',
  'AppBreakpoints.',
  'AppLayout.',
  'AppMotion.',
];

/// 该行是否是注释（整行注释不检查）。
bool _isCommentLine(String line) {
  final t = line.trim();
  return t.startsWith('//') || t.startsWith('///') || t.startsWith('*');
}

List<String> _violationsIn(String path) {
  final file = File(path);
  if (!file.existsSync()) {
    return const [];
  }
  final isUi = path.replaceAll(r'\', '/').contains('lib/ui');
  final out = <String>[];
  final lines = file.readAsLinesSync();
  for (var i = 0; i < lines.length; i++) {
    final line = lines[i];
    if (_isCommentLine(line)) {
      continue;
    }
    // 行尾注释去掉再判定，避免注释里的例子被误报
    final code = line.contains('//') ? line.substring(0, line.indexOf('//')) : line;
    if (_tokenNames.any(code.contains)) {
      continue; // 已引用 token
    }
    for (final rule in _forbidden) {
      if (rule.uiOnly && !isUi) {
        continue;
      }
      if (rule.pattern.hasMatch(code)) {
        out.add('$path:${i + 1}: ${rule.label}\n    ${line.trim()}');
        break; // 一行只报一条
      }
    }
  }
  return out;
}

void main() {
  test('lib/ui 与 lib/platform 里不得写死视觉值（规格 §18.3 V-1）', () {
    final files = <String>[
      for (final dir in ['lib/ui', 'lib/platform'])
        if (Directory(dir).existsSync())
          for (final f in Directory(dir).listSync(recursive: true))
            if (f is File && f.path.endsWith('.dart')) f.path,
    ];

    expect(files, isNotEmpty, reason: '没扫到任何文件，说明路径写错了');

    final violations = <String>[
      for (final f in files) ..._violationsIn(f),
    ];

    expect(
      violations,
      isEmpty,
      reason: '这些地方写死了视觉值，请改成引用 tokens.dart 里的 token：\n'
          '${violations.join('\n')}',
    );
  });

  test('tokens.dart 自己不许引用 Material 的内置色（色板要完整可控）', () {
    final violations = _violationsIn('lib/styles/tokens.dart')
        .where((v) => v.contains('Colors.'))
        .toList();
    expect(violations, isEmpty, reason: violations.join('\n'));
  });
}
