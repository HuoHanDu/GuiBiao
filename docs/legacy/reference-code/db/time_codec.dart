/// 时间列的编解码（**唯一口径**）。
///
/// # 为什么时间存整数微秒，而不是 drift 的 `dateTime()` + 文本存储
///
/// 一开始按 drift 的 `store_date_time_values_as_text: true` 做，实测发现**它的文本不是定宽**：
///
/// ```
/// 整秒写入        → 2026-10-13T00:46:00.000Z
/// 带 1 微秒写入   → 2026-10-13T00:46:00.000001Z
/// ORDER BY created_at → [A, C, B]      // B 被排到了最后！
/// ```
///
/// 因为比较到第 24 个字符时是 `Z`(0x5A) 与 `0`(0x30)，`Z` 更大。于是字典序 ≠ 时间序，
/// 后果是**静默的**：`ORDER BY due_at` 排错、"当日截止时间之前"的区间查询漏数据、
/// M1 的 LWW 用 `updated_at` 决胜时判错。这类 bug 最难查，因为它不报错。
///
/// 所以：所有时间列一律用 `IntColumn` 存 **UTC 微秒**（`microsecondsSinceEpoch`）。
/// 整数比较就是时间比较，没有格式宽度问题，精度到微秒（满足 §11.2 的严格单调要求）。
/// 决策记录见 `docs/adr/0003-时间列存整数微秒.md`。
library;

/// `DateTime` → 库里存的 UTC 微秒整数。为空则返回空。
int? toUs(DateTime? instant) => instant?.toUtc().microsecondsSinceEpoch;

/// 非空版本的 [toUs]。
int toUsRequired(DateTime instant) => instant.toUtc().microsecondsSinceEpoch;

/// 库里存的 UTC 微秒整数 → `DateTime`。
DateTime fromUs(int micros) =>
    DateTime.fromMicrosecondsSinceEpoch(micros, isUtc: true);

/// 可空版本的 [fromUs]。
DateTime? fromUsOrNull(int? micros) =>
    micros == null ? null : fromUs(micros);
