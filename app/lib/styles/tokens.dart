/// 设计 token —— **视觉值的唯一来源**（规格 §18.3 V-1：禁止在组件里写死颜色/字号/间距）。
///
/// M0 只定"朴素、能用、不丑"的最小集合：语义槽位齐全，但不做视觉设计
/// （规格 §18.5：M0/M1 不做视觉设计，M2 之前再做一次完整设计）。
/// 因此这里**刻意保持安静**：没有渐变、没有阴影堆叠、没有多余装饰色。
///
/// 使用纪律：
/// - 组件只能引用 [AppSpacing] / [AppRadius] / [AppType] / [AppPalette] / [SemanticColors]；
/// - 颜色是**语义**（领域/紧急/完成状态各一套），不允许为了好看新增颜色（V-2）；
/// - 触达区域 ≥ 44px（V-6）、信息密度优先于留白（V-3）、焦点可见（V-4）。
library;

import 'package:flutter/widgets.dart';

/// 间距刻度。信息密度优先，所以基准偏紧。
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

/// 圆角。M0 只用两档，不混用。
abstract final class AppRadius {
  static const double sm = 6;
  static const double md = 10;
}

/// 字号阶梯。M0 只用到四档，避免出现"五六个差不多大"的字号。
abstract final class AppType {
  static const double display = 22;
  static const double title = 16;
  static const double body = 14;
  static const double caption = 12;

  static const double lineHeightTight = 1.25;
  static const double lineHeightBody = 1.45;
}

/// 调色板：**语义槽位**，不是"好看的颜色"。
abstract final class AppPalette {
  // ── 浅色（主力是深色，但浅色也要能用）─────────────────────────────
  static const Color lightSurface = Color(0xFFFDFDFD);
  static const Color lightSurfaceMuted = Color(0xFFF2F2F4);
  static const Color lightInk = Color(0xFF1D1D1F);
  static const Color lightInkMuted = Color(0xFF6E6E73);
  static const Color lightHairline = Color(0xFFDFDFE2);
  static const Color lightAccent = Color(0xFF0066CC);

  // ── 深色（规格 §18.2 盲区 3：参考资料没覆盖深色，这套是 M0 临时最小值）──
  static const Color darkSurface = Color(0xFF1C1C1E);
  static const Color darkSurfaceMuted = Color(0xFF2A2A2C);
  static const Color darkInk = Color(0xFFF2F2F4);
  static const Color darkInkMuted = Color(0xFF9A9AA0);
  static const Color darkHairline = Color(0xFF3A3A3C);
  static const Color darkAccent = Color(0xFF4FA3FF);
}

/// 语义色：**颜色即语义**（V-2）。这些值被领域数据（`is_hard`、逾期、完成）引用，
/// 不是装饰。
abstract final class SemanticColors {
  /// 硬约束 / 逾期：必须做而没做的事，用最刺眼的一档。
  static const Color urgent = Color(0xFFB3261E);
  static const Color urgentDark = Color(0xFFFF6B60);

  /// 已完成：降噪，不抢注意力。
  static const Color done = Color(0xFF6E6E73);
  static const Color doneDark = Color(0xFF8E8E93);

  /// 软目标（`is_hard == false`）：低饱和，视觉上"轻"。
  static const Color soft = Color(0xFF8A8A8E);

  /// 时间网格：当前时刻线。
  static const Color nowLine = Color(0xFFE8590C);

  /// 一组默认领域色（与 `kDefaultAreas` 对应）。M2 做完整设计时统一替换。
  static const List<Color> areaFallback = [
    Color(0xFF4C6EF5),
    Color(0xFF7048E8),
    Color(0xFF12B886),
    Color(0xFFE8590C),
    Color(0xFF1C7ED6),
    Color(0xFF868E96),
  ];
}

/// 布局常量：宽度、色条、比例这类**不属于间距刻度**的视觉值。
abstract final class AppLayout {
  /// 面板之间的细分隔线宽度。
  static const double hairlineWidth = 1;

  /// 表单类对话框宽度（新建日程）。
  static const double formDialogWidth = 380;

  /// 设置类对话框宽度（同步设置）。
  static const double settingsDialogWidth = 520;

  /// 时间块左侧的语义色条宽度（领域色 / 硬约束）。
  static const double accentBarWidth = 3;

  /// 待办行左侧的领域色条。
  static const double areaBarWidth = 3;
  static const double areaBarHeight = 20;

  /// 窄窗口下单栏布局里，"上方网格"占的高度比例。
  static const double narrowGridHeightRatio = 0.5;
}

/// 响应式断点（规格 §18.3 V-7）。
abstract final class AppBreakpoints {
  /// 窄于此宽度就从"左右两栏"退化成"上下单栏"。
  static const double twoPaneMinWidth = 900;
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
