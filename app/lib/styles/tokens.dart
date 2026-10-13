/// 设计 token —— **视觉值的唯一来源**（规格 §18.3 V-1：禁止在组件里写死颜色/字号/间距）。
///
/// 来源与取舍（写清楚，免得以后有人问"这套色是哪来的"）：
/// - **结构语汇**取自 `docs/design/DESIGN-apple.md`：唯一强调色 + 三级墨色 + 一条 hairline、
///   字重只用 300/400/600、稀有阴影、数据用等宽数字；
/// - **色板**取自用户认可的参考稿 `prototype/styles-v2.css`：暖灰纸面 + 冷静蓝；
/// - **字体**：Apple 的 SF Pro 在 Windows 上不存在且不可随包分发，参考稿用的 Inter/JetBrains Mono
///   也未打包，所以按用户决定**先用系统字体栈**（Segoe UI Variable + 微软雅黑）。
///
/// 纪律：组件只能通过 [AppTokens.of] 取颜色（随亮/暗自动切换），
/// 尺寸/字号/间距只能引用本文件的常量。`test/style_token_test.dart` 会机械检查。
library;

import 'package:flutter/material.dart';

// ─────────────────────────────── 尺寸刻度 ───────────────────────────────

/// 间距刻度（4 的倍数；档位比参考稿更密一点，以适应高密度界面）。
abstract final class AppSpacing {
  static const double xxs = 2;
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 24;
  static const double xxl = 32;

  /// 最小触达边长（V-6：鼠标与将来的触屏都要满足）。
  static const double minTouchTarget = 44;
}

/// 圆角。与参考稿一致的三档：6 / 8 / 12。
abstract final class AppRadius {
  static const double sm = 6;
  static const double md = 8;
  static const double lg = 12;
  static const double pill = 999;
}

// ─────────────────────────────── 排版 ───────────────────────────────

/// 字号阶梯。**只保留必要的档位**——多一档就多一次"这两个差不多大吗"的犹豫。
abstract final class AppType {
  /// 大标题（日历标题、页面标题）：参考稿 `.calendar-title` 是 24/700。
  static const double display = 24;

  /// 面板标题 / 分区标题：16/600。
  static const double title = 16;

  /// 正文与界面文本：14（参考稿 body 基准）。
  static const double body = 14;

  /// 次要信息、时间标签：12。
  static const double caption = 12;

  /// 小节标签（全大写 + 字距）：11。
  static const double micro = 11;

  /// 数字（时间、时长、统计）：13，等宽数字对齐。
  static const double numeric = 13;

  static const double lineHeightTight = 1.25;
  static const double lineHeightBody = 1.5;

  /// Apple 语汇里的负字距（Display 用）。
  static const double trackingDisplay = -0.4;
  static const double trackingBody = -0.15;

  /// 小节标签的字距（参考稿 `.nav-section-title` 0.05em）。
  static const double trackingMicro = 0.55;

  // ── 字体族：系统自带，不打包 ─────────────────────────────────────────
  /// Windows 优先；将来在 iOS 上系统字体即 SF Pro。
  static const String fontDisplay = 'Segoe UI Variable Display';
  static const String fontBody = 'Segoe UI Variable Text';

  /// 中文与兜底（Flutter 按顺序找第一个可用的）。
  static const List<String> fontFallback = [
    'Segoe UI',
    'Microsoft YaHei UI',
    'Microsoft YaHei',
    'PingFang SC',
  ];

  /// 数字等宽：不为它多引一个字体族，直接用 body 的 tabular figures。
  static const List<FontFeature> tabularFigures = [FontFeature.tabularFigures()];
}

// ─────────────────────────────── 动效 ───────────────────────────────

/// 动效时长与曲线（参考稿 150/250ms，cubic-bezier(0.4,0,0.2,1)）。
abstract final class AppMotion {
  static const Duration fast = Duration(milliseconds: 150);
  static const Duration normal = Duration(milliseconds: 250);

  /// 布局改动写盘的防抖窗口（拖分隔条会连续触发保存）。
  static const Duration saveDebounce = Duration(milliseconds: 400);
  static const Curve curve = Cubic(0.4, 0, 0.2, 1);

  /// 尊重系统的"减少动态效果"（V-5）。
  static Duration durationOf(BuildContext context, Duration base) =>
      MediaQuery.maybeDisableAnimationsOf(context) == true
          ? Duration.zero
          : base;
}

// ─────────────────────────────── 布局 ───────────────────────────────

/// 布局常量：窗口分区、面板、刻线等**结构尺寸**。
abstract final class AppLayout {
  /// 细分隔线 / 面板边框宽度。
  static const double hairlineWidth = 1;

  /// 可拖拽分隔条的**视觉**宽度与**命中**宽度（命中区更宽才好抓）。
  static const double dividerWidth = 1;
  static const double dividerHitWidth = 7;

  /// 拖拽调整尺寸时的最小/最大比例（防止把某栏拖没）。
  static const double minSplitRatio = 0.12;
  static const double maxSplitRatio = 0.88;

  /// 左侧图标功能栏宽度（参考稿窄屏时 60px，这里更紧凑）。
  static const double railWidth = 44;

  /// 左右两栏的默认宽度与最小宽度。
  static const double sideColumnWidth = 260;
  static const double sideColumnMinWidth = 200;

  /// 面板标题栏高度。
  static const double panelHeaderHeight = 32;

  /// 表单类对话框宽度（新建日程）。
  static const double formDialogWidth = 380;

  /// 设置类对话框宽度（同步设置）。
  static const double settingsDialogWidth = 520;

  /// 时间块左侧的语义色条宽度。
  static const double accentBarWidth = 3;

  /// 待办行左侧的领域色条。
  static const double areaBarWidth = 3;
  static const double areaBarHeight = 20;

  /// 窄窗口下单栏布局里"上方网格"占的高度比例。
  static const double narrowGridHeightRatio = 0.5;

  // ── 圭表的签名元素：刻线（rulers / ticks）────────────────────────────
  /// 时间刻度尺的宽度与刻度线高度（参考稿 `.timeline-ruler`）。
  static const double rulerWidth = 3;
  static const double rulerMarkHeight = 2;

  /// 日历格边缘的短刻度长度。
  static const double tickLength = 4;

  /// 标签页选中态的底部下划线宽度。
  static const double tabIndicatorWidth = 2;
}

/// 响应式断点（规格 §18.3 V-7）。参考稿用 1200/900，这里按桌面工具收紧。
abstract final class AppBreakpoints {
  /// 窄于此宽度就从"左右两栏"退化成"上下单栏"。
  static const double twoPaneMinWidth = 1000;

  /// 窄于此宽度收起左右栏，只留图标功能栏 + 中间内容。
  static const double collapseSideColumns = 860;
}

/// 时间网格的几何常量（自绘组件用；同样属于"视觉值"，必须集中在这里）。
abstract final class TimeGridMetrics {
  /// 每小时的高度（像素）。信息密度优先：不放大。
  static const double hourHeight = 44;

  /// 左侧小时标签栏宽度。
  static const double gutterWidth = 52;

  /// 一天的刻度数（00:00 → 24:00）。
  static const int hoursPerDay = 24;

  /// 打开视图时默认滚动到的小时（早八，课前就看得到）。
  static const int defaultScrollHour = 6;

  /// "现在"线的粗细。
  static const double nowLineHeight = 2;

  /// 时间块的最小渲染高度（很短的块也要点得到）。
  static const double minEntryHeight = 18;
}

// ─────────────────────────────── 色板 ───────────────────────────────

/// 随亮/暗切换的色板与语义色。
///
/// 为什么用 `ThemeExtension` 而不是一堆 `static const`：
/// 组件必须按当前主题取色，否则深色模式一定是坏的。
/// 通过 `AppTokens.of(context)` 取，编译器与 `style_token_test` 都能守住这条。
@immutable
class AppTokens extends ThemeExtension<AppTokens> {
  const AppTokens({
    required this.primary,
    required this.primaryFocus,
    required this.onPrimary,
    required this.surface,
    required this.surfaceRaised,
    required this.surfaceSunken,
    required this.sidebar,
    required this.ink,
    required this.inkSecondary,
    required this.inkTertiary,
    required this.border,
    required this.borderStrong,
    required this.taskDone,
    required this.event,
    required this.warning,
    required this.overdue,
    required this.nowLine,
  });

  /// 唯一强调色（交互、选中、链接）。
  final Color primary;

  /// 强调色的 hover/focus 态。
  final Color primaryFocus;

  /// 强调色底上的文字。
  final Color onPrimary;

  /// 页面底（最外层画布）。
  final Color surface;

  /// 面板底（浮起一层的面）。
  final Color surfaceRaised;

  /// 下沉面（图标栏、输入框底、次级块）。
  final Color surfaceSunken;

  /// 左右侧栏底色（比面板再沉一点，让中间内容浮起来）。
  final Color sidebar;

  final Color ink;
  final Color inkSecondary;
  final Color inkTertiary;

  /// 唯一种线：分隔线 / 边框。
  final Color border;

  /// 需要更明确的边框（勾选框、输入框 hover）。
  final Color borderStrong;

  /// 语义色：任务完成（参考稿 `--color-task`）。
  final Color taskDone;

  /// 语义色：日程（参考稿 `--color-event`）。
  final Color event;

  /// 语义色：警示（参考稿 `--color-warning`）。
  final Color warning;

  /// 语义色：逾期 / 硬约束未完成。
  final Color overdue;

  /// 时间网格上的"现在"线。
  final Color nowLine;

  static AppTokens of(BuildContext context) =>
      Theme.of(context).extension<AppTokens>() ?? light;

  /// 亮色：取自参考稿 `:root`（暖灰纸面 + 冷静蓝）。
  static const AppTokens light = AppTokens(
    primary: Color(0xFF2E5090),
    primaryFocus: Color(0xFF4A7CC7),
    onPrimary: Color(0xFFFFFFFF),
    surface: Color(0xFFFAFAF9),
    surfaceRaised: Color(0xFFFFFFFF),
    surfaceSunken: Color(0xFFF1F0EE),
    sidebar: Color(0xFFF1F0EE),
    ink: Color(0xFF1A1A1A),
    inkSecondary: Color(0xFF6B6B6B),
    inkTertiary: Color(0xFFA0A0A0),
    border: Color(0xFFE5E5E4),
    borderStrong: Color(0xFFD4D4D3),
    taskDone: Color(0xFF2D7A3E),
    event: Color(0xFF2E5090),
    warning: Color(0xFFD97706),
    overdue: Color(0xFFB3261E),
    nowLine: Color(0xFFE8590C),
  );

  /// 暗色：参考稿 `.dark-theme` 的面/字/线 + 提亮后的强调色。
  ///
  /// ⚠️ 这张暗色表**不是** DESIGN-apple.md 给的（它明确没覆盖暗色，是它的已知盲区），
  /// 而是按"同色相、提对比"补的，需要在真实界面里再校一遍。
  static const AppTokens dark = AppTokens(
    primary: Color(0xFF7BA3E8),
    primaryFocus: Color(0xFF9DBBF0),
    onPrimary: Color(0xFF10131A),
    surface: Color(0xFF141414),
    surfaceRaised: Color(0xFF1F1F1F),
    surfaceSunken: Color(0xFF111111),
    sidebar: Color(0xFF181818),
    ink: Color(0xFFE5E5E5),
    inkSecondary: Color(0xFFA0A0A0),
    inkTertiary: Color(0xFF6B6B6B),
    border: Color(0xFF333333),
    borderStrong: Color(0xFF4A4A4A),
    taskDone: Color(0xFF5CB57C),
    event: Color(0xFF7BA3E8),
    warning: Color(0xFFF0A93B),
    overdue: Color(0xFFFF6B60),
    nowLine: Color(0xFFFF8A4C),
  );

  @override
  AppTokens copyWith({
    Color? primary,
    Color? primaryFocus,
    Color? onPrimary,
    Color? surface,
    Color? surfaceRaised,
    Color? surfaceSunken,
    Color? sidebar,
    Color? ink,
    Color? inkSecondary,
    Color? inkTertiary,
    Color? border,
    Color? borderStrong,
    Color? taskDone,
    Color? event,
    Color? warning,
    Color? overdue,
    Color? nowLine,
  }) {
    return AppTokens(
      primary: primary ?? this.primary,
      primaryFocus: primaryFocus ?? this.primaryFocus,
      onPrimary: onPrimary ?? this.onPrimary,
      surface: surface ?? this.surface,
      surfaceRaised: surfaceRaised ?? this.surfaceRaised,
      surfaceSunken: surfaceSunken ?? this.surfaceSunken,
      sidebar: sidebar ?? this.sidebar,
      ink: ink ?? this.ink,
      inkSecondary: inkSecondary ?? this.inkSecondary,
      inkTertiary: inkTertiary ?? this.inkTertiary,
      border: border ?? this.border,
      borderStrong: borderStrong ?? this.borderStrong,
      taskDone: taskDone ?? this.taskDone,
      event: event ?? this.event,
      warning: warning ?? this.warning,
      overdue: overdue ?? this.overdue,
      nowLine: nowLine ?? this.nowLine,
    );
  }

  @override
  AppTokens lerp(ThemeExtension<AppTokens>? other, double t) =>
      t < 0.5 ? this : (other as AppTokens? ?? this);
}
