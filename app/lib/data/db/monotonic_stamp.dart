/// `updated_at` 严格单调递增（规格 §11.2）。
///
/// 为什么需要它：LWW 决胜时"谁更新"要靠 `updated_at` 排序。系统时钟分辨率、
/// 同一毫秒内的连续修改、甚至时钟回拨，都会让两条记录的 `updated_at` 相等或倒序，
/// 于是"最后写入者胜"就变成了"随机者胜"。
///
/// 做法：进程内记住上一次发出的时间戳，保证下一次一定**严格更大**（必要时 +1 微秒）。
/// 数据库用 ISO-8601 文本存时间（见 `build.yaml`），精度到微秒，所以 +1µs 是可表达的。
///
/// **已知限制（记在 docs/open-questions.md）**：这是进程内保证，不是跨重启保证——
/// 若系统时钟被回拨到很早，重启后首个时间戳可能小于库里的历史值。
/// 跨重启的完整方案（启动时用库里 `max(updated_at)` 播种）留到 M1 补 LWW 合并时一起做。
library;

class MonotonicStamp {
  DateTime _last = DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);

  /// 返回一个**严格大于**上次返回值的时间戳（UTC）。
  DateTime next(DateTime candidate) {
    final c = candidate.toUtc();
    final result =
        c.isAfter(_last) ? c : _last.add(const Duration(microseconds: 1));
    _last = result;
    return result;
  }

  /// 让下一次 [next] 至少从 [floor] 之后开始（用于把库里已有的最大值喂进来）。
  void observe(DateTime floor) {
    final f = floor.toUtc();
    if (f.isAfter(_last)) {
      _last = f;
    }
  }
}
