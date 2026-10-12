/// 写入用的统一时间源。
///
/// 把"系统时钟"与"严格单调"合成一件事，让仓储不必各自处理（规格 §11.2）：
/// 每次写入取到的 `updated_at` 一定比上一次大。
library;

import '../../domain/clock.dart';
import 'monotonic_stamp.dart';

class WriteClock {
  WriteClock(this._clock, {MonotonicStamp? stamp})
      : _stamp = stamp ?? MonotonicStamp();

  final Clock _clock;
  final MonotonicStamp _stamp;

  /// 当前写入时间（UTC，严格单调）。
  DateTime now() => _stamp.next(_clock.nowUtc());

  /// 把库里已有的最大时间戳喂进来，避免重启后倒序（见 MonotonicStamp 的说明）。
  void observe(DateTime floor) => _stamp.observe(floor);
}
