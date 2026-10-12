/// 时间源（**纯 Dart**）。
///
/// 领域代码不允许直接 `DateTime.now()`：那样"今天"就无法在测试里固定，
/// 而"今天"是这个产品的核心输入。
library;

/// 可注入的时钟。实现只依赖 `dart:core`。
abstract class Clock {
  /// 当前时刻，**UTC**（领域内所有时刻都是 UTC，见 day_boundary.dart）。
  DateTime nowUtc();
}

/// 真实时钟。
class SystemClock implements Clock {
  const SystemClock();

  @override
  DateTime nowUtc() => DateTime.now().toUtc();
}

/// 测试用固定时钟。
class FixedClock implements Clock {
  FixedClock(this._now);

  final DateTime _now;

  @override
  DateTime nowUtc() => _now.toUtc();
}
