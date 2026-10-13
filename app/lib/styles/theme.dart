/// 主题：把 [tokens.dart] 的 token 装进 Flutter 的 ThemeData（**亮/暗两套，同一套 token**）。
///
/// 组件**不要**自己拼颜色/字号：走 `Theme.of(context)` 或 `AppTokens.of(context)`。
/// 这样"支持手动切换亮/暗"只需要换 ThemeData，组件一行都不用改。
library;

import 'package:flutter/material.dart';

import 'tokens.dart';

/// 从 token 构造主题。
ThemeData buildAppTheme({required Brightness brightness}) {
  final t = brightness == Brightness.dark ? AppTokens.dark : AppTokens.light;

  final base = ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: ColorScheme.fromSeed(
      seedColor: t.primary,
      brightness: brightness,
    ).copyWith(
      primary: t.primary,
      onPrimary: t.onPrimary,
      surface: t.surface,
      onSurface: t.ink,
      surfaceContainerHighest: t.surfaceSunken,
      outlineVariant: t.border,
      outline: t.borderStrong,
    ),
    scaffoldBackgroundColor: t.surface,
    visualDensity: VisualDensity.compact, // 信息密度优先（V-3）
    extensions: <ThemeExtension<dynamic>>[t],
  );

  final display = TextStyle(
    fontFamily: AppType.fontDisplay,
    fontFamilyFallback: AppType.fontFallback,
    fontSize: AppType.display,
    height: AppType.lineHeightTight,
    fontWeight: FontWeight.w700,
    letterSpacing: AppType.trackingDisplay,
    color: t.ink,
  );
  final title = TextStyle(
    fontFamily: AppType.fontDisplay,
    fontFamilyFallback: AppType.fontFallback,
    fontSize: AppType.title,
    height: AppType.lineHeightTight,
    fontWeight: FontWeight.w600,
    color: t.ink,
  );
  final body = TextStyle(
    fontFamily: AppType.fontBody,
    fontFamilyFallback: AppType.fontFallback,
    fontSize: AppType.body,
    height: AppType.lineHeightBody,
    letterSpacing: AppType.trackingBody,
    color: t.ink,
  );
  final caption = TextStyle(
    fontFamily: AppType.fontBody,
    fontFamilyFallback: AppType.fontFallback,
    fontSize: AppType.caption,
    height: 1.4,
    color: t.inkSecondary,
  );
  // 小节标签（参考稿 .nav-section-title：11/600/字距）
  final micro = TextStyle(
    fontFamily: AppType.fontBody,
    fontFamilyFallback: AppType.fontFallback,
    fontSize: AppType.micro,
    fontWeight: FontWeight.w600,
    letterSpacing: AppType.trackingMicro,
    color: t.inkTertiary,
  );
  // 数字角色：等宽数字，时间与统计要对齐
  final numeric = TextStyle(
    fontFamily: AppType.fontBody,
    fontFamilyFallback: AppType.fontFallback,
    fontSize: AppType.numeric,
    fontWeight: FontWeight.w500,
    fontFeatures: AppType.tabularFigures,
    color: t.inkSecondary,
  );

  return base.copyWith(
    textTheme: base.textTheme.copyWith(
      titleLarge: display,
      titleMedium: title,
      titleSmall: title.copyWith(fontSize: AppType.body),
      bodyLarge: body,
      bodyMedium: body,
      bodySmall: caption,
      labelLarge: body.copyWith(fontWeight: FontWeight.w600),
      labelMedium: numeric,
      labelSmall: micro,
    ),
    iconTheme: IconThemeData(color: t.inkSecondary, size: AppType.title),
    // 顶栏做成"白色面板 + 一条 hairline"，而不是 Material 默认的染色面（那正是"安卓味"的来源）
    appBarTheme: AppBarTheme(
      backgroundColor: t.surfaceRaised,
      surfaceTintColor: Colors.transparent,
      foregroundColor: t.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      shape: Border(bottom: BorderSide(color: t.border)),
      titleTextStyle: title,
    ),
    dividerTheme: DividerThemeData(
      color: t.border,
      space: AppLayout.hairlineWidth,
      thickness: AppLayout.hairlineWidth,
    ),
    // 面板/对话框：面板底 + 大圆角；**不给阴影**（Apple 语汇里阴影只留给真正浮起的东西）
    dialogTheme: DialogThemeData(
      backgroundColor: t.surfaceRaised,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        side: BorderSide(color: t.border),
      ),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: t.surfaceRaised,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        side: BorderSide(color: t.border),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      isDense: true,
      filled: true,
      fillColor: t.surfaceRaised,
      hintStyle: caption.copyWith(color: t.inkTertiary),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.sm),
        borderSide: BorderSide(color: t.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.sm),
        borderSide: BorderSide(color: t.border),
      ),
      // 焦点必须可见（V-4）：强调色描边
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.sm),
        borderSide: BorderSide(color: t.primary, width: 1.5),
      ),
      errorStyle: caption.copyWith(color: t.overdue),
    ),
    checkboxTheme: CheckboxThemeData(
      side: BorderSide(color: t.borderStrong, width: 1.5),
      fillColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected)
            ? t.taskDone
            : Colors.transparent,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.sm / 2),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: t.primary,
        textStyle: body.copyWith(fontWeight: FontWeight.w600),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.sm),
        ),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: t.primary,
        foregroundColor: t.onPrimary,
        textStyle: body.copyWith(fontWeight: FontWeight.w600),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.sm),
        ),
      ),
    ),
    tooltipTheme: TooltipThemeData(
      decoration: BoxDecoration(
        color: t.ink,
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      textStyle: caption.copyWith(color: t.surfaceRaised),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: t.primary),
  );
}
