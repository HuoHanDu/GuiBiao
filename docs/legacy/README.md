# docs/legacy —— 旧项目存档（只读参考）

这里是**旧版 Flutter 实现**的存档。它在 2026-10-13 因为"换栈到 Tauri 2 + React + TypeScript"而被冻结
（原因见 [docs/adr/0001-从Flutter换栈到Tauri-Web.md](../adr/0001-从Flutter换栈到Tauri-Web.md)）。

> ⚠️ **只读参考**：这里的代码**不要搬运、不要 import**。
> 它可以读来理解**协议与结论**，然后在新栈里重新实现。
> 完整的旧项目（含全部源代码、150 个测试、构建产物）可以用 git 恢复：
>
> ```bash
> git checkout m0-flutter-freeze      # 冻结 tag，指向换栈前的最后一次提交
> ```

---

## 目录说明

| 路径 | 内容 | 为什么留 |
|---|---|---|
| `spec/00-需求分析与解决方案.md` | 旧版规格基线（1041 行） | 里面的**领域分析**（领域可空=收集箱、投影、热力图、课程表分期）仍然有效；但"个人管理系统"的定位已被 v2 取代 |
| `adr/0001~0006` | 旧 ADR：分层与 CalendarEntry 投影、同步边界与冲突语义、时间存整数微秒、构建前置条件、关窗拦截、托盘实现 | **结论仍然有效**，新项目继续遵守；实现方式随栈变化 |
| `evidence/m0/` | M0 的原始证据：命令输出、截图、合规自查、通知链路实测结论、真实 MinIO 端到端结果 | 证明"哪些坑是真踩过的"；也是新项目验收的参照 |
| `design/` | Apple 设计文档分析、M2 UI 重构方案、参考资料使用说明（含三个盲区） | 设计语汇与盲区提醒仍然适用 |
| `M0-验收手册.md` | 旧版的验收步骤 | 验收**思路**（行为指标、证据留档）沿用 |
| `open-questions.md` | 旧版未决问题 + 三条勘误 | 勘误（MinIO 返回 412 而非 409）是硬结论 |

---

## 可移植参考代码（`reference-code/`）

这些文件按"**照着重写，不要照抄**"的原则保留。它们各自锁住了一类**难验证的细节**：

| 文件 | 保留它是因为 |
|---|---|
| `sync/sigv4.dart` | AWS SigV4 签名的正确姿势（曾与 AWS 官方测试套件对齐过）。移植到 TS 时按它逐字段核对 |
| `sync/s3_object_store.dart` | 条件写（`If-Match`/`If-None-Match`）+ 一个关键坑：**412 之后不能复用连接**（每请求一个新 client） |
| `sync/snapshot.dart` | 快照信封格式（`format` / `formatVersion` / `appSchemaVersion` / `cipher`）与版本校验 |
| `sync/sync_service.dart` | 上传/下载/冲突判定的状态机；**分叉就停手、绝不静默覆盖** |
| `sync/sync_coordinator.dart` | 冲突结果如何呈现给界面（含"不拿空库覆盖远端"的语义） |
| `sync/object_store.dart` | 抽象接口：什么该抽象、什么不该 |
| `db/tables.dart` | 表结构（声明式）。**配套的 `schema.sql` 是导出的真实 DDL** |
| `db/schema.sql` | 上面导出的 SQL：字段、CHECK 约束、索引——移植时直接照这个建表 |
| `db/time_codec.dart` | 时间列为什么用整数微秒（ISO 文本不是定宽 → 字典序 ≠ 时间序） |
| `db/database.dart` | 迁移与种子策略 |
| `native/tray.dart`、`native/window_control.dart` | 托盘语义：**托盘起不来就不接管关窗**（避免"关不掉又找不回来"） |
| `native/flutter_window.cpp` | 关窗拦截与标题栏主题的原生实现。**新栈用 Tauri 插件即可，不必自己写**——留着是为了理解"为什么必须在原生层做" |
| `tools/s3_smoke.dart` | 6 步冒烟：HEAD→PUT→HEAD→条件写→冲突→GET。新项目应写一个等价物 |
| `tools/sync_e2e.dart` | 14 项端到端：A 上传→B 空库恢复→逐字段比对→第三方破坏→分叉不覆盖。**新项目的 M2' 验收直接照这个清单做** |
| `tools/seed_demo.dart` | 造演示数据（造数据看界面，而不是看空状态——这个习惯值得保留） |
| `tests/style_token_test.dart` | 机械检查"UI 里不许写死视觉值"。新项目用脚本等价实现（规格 V-1） |
| `tests/architecture_test.dart` | 机械检查"领域层不许依赖 UI/平台"。新项目对应 `src/core` 的 import 检查 |

---

## 新项目要继承的结论（不必再重新论证）

1. **本地优先**：本机数据库是唯一事实来源；服务器只是文件柜。
2. **同步**：整库快照 + 对象存储 + ETag 条件写；**409/412 一律当冲突**；分叉停手，两边都保留。
3. **时间**：整数微秒存库。
4. **删除**：统一软删除三件套 `created_at_us` / `updated_at_us` / `deleted_at_us`。
5. **领域**：用户自定义表，`area_id` 可空（空 = 收集箱），删领域不级联删条目。
6. **验收**：行为指标（换机恢复、关窗不退出、真实使用若干天），不是"测试全绿"。
7. **服务器**：`deploy/`（MinIO + nginx + certbot）原样复用，已在腾讯云跑通。
