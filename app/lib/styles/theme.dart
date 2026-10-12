/// 主题：把 [tokens.dart] 的 token 装进 Flutter 的 ThemeData。
///
/// 组件**不要**自己拼颜色/字号，一律走 `Theme.of(context)` 或直接引用 token。
/// M0 只做"朴素能用"的两套主题；M2 做完整设计时替换这里即可，组件不用改。
library;

import 'package:flutter/material.dart';

import 'tokens.dart';

/// 从 token 构造主题。
ThemeData buildAppTheme({required Brightness brightness}) {
  final isDark = brightness == Brightness.dark;

  final surface = isDark ? AppPalette.darkSurface : AppPalette.lightSurface;
  final surfaceMuted =
      isDark ? AppPalette.darkSurfaceMuted : AppPalette.lightSurfaceMuted;
  final ink = isDark ? AppPalette.darkInk : AppPalette.lightInk;
  final inkMuted = isDark ? AppPalette.darkInkMuted : AppPalette.lightInkMuted;
  final hairline = isDark ? AppPalette.darkHairline : AppPalette.lightHairline;
  final accent = isDark ? AppPalette.darkAccent : AppPalette.lightAccent;

  final base = ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: ColorScheme.fromSeed(
      seedColor: accent,
      brightness: brightness,
    ).copyWith(
      surface: surface,
      onSurface: ink,
      surfaceContainerHighest: surfaceMuted,
      outlineVariant: hairline,
      primary: accent,
    ),
    scaffoldBackgroundColor: surface,
    visualDensity: VisualDensity.compact, // 信息密度优先（V-3）
  );

  return base.copyWith(
    textTheme: base.textTheme.copyWith(
      titleLarge: TextStyle(
        fontSize: AppType.display,
        height: AppType.lineHeightTight,
        fontWeight: FontWeight.w600,
        color: ink,
      ),
      titleMedium: TextStyle(
        fontSize: AppType.title,
        height: AppType.lineHeightTight,
        fontWeight: FontWeight.w600,
        color: ink,
      ),
      bodyMedium: TextStyle(
        fontSize: AppType.body,
        height: AppType.lineHeightBody,
        color: ink,
      ),
      bodySmall: TextStyle(
        fontSize: AppType.caption,
        height: AppType.lineHeightBody,
        color: inkMuted,
      ),
      labelSmall: TextStyle(fontSize: AppType.caption, color: inkMuted),
    ),
    dividerTheme: DividerThemeData(
      color: hairline,
      space: 1,
      thickness: 1,
    ),
    inputDecorationTheme: InputDecorationTheme(
      isDense: true,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      // 焦点必须可见（V-4）
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.sm),
        borderSide: BorderSide(color: accent, width: 2),
      ),
    ),
    checkboxTheme: CheckboxThemeData(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppSpacing.xs),
      ),
    ),
  );
}
