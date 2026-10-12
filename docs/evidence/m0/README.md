# M0 证据归档

> **规则（AGENTS.md §4）**：不许声称完成而没有证据。本目录放**真实跑过的命令与输出**、截图、行数比对。
> 每条结论都指到具体文件与行，或指到本目录里的一份输出。

**环境（2026-10-13 实测）**

| 项 | 实测值 |
|---|---|
| Flutter | `3.47.2 • channel stable`（Framework revision d3b14c8769，2026-08-26） |
| Dart | `3.13.2 (stable)` |
| Visual Studio | `Community 2022 17.14.12`，`flutter doctor` 的 Windows 项为 ✅ |
| Docker | `29.4.0` / `compose v5.1.1`（**守护进程当时未运行**，M0-7/M0-8 需要先启动 Docker Desktop） |
| git | `2.56.0.windows.2`；仓库由本次 `git init` 建立（**尚无远端**，用户次日建私有仓库） |
| 网络 | `pub.dev` 直连可用；`github.com` **直连超时**，经 Clash `127.0.0.1:7897` 可用 |
| 时区 | `China Standard Time`（+08:00） |

---

## M0-1 仓库地基 + 可构建的 Windows 壳

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 依赖解析 | `flutter pub get` | `Changed 94 dependencies!`，**exit 0** |
| 静态检查 | `flutter analyze` | `No issues found!`，**exit 0** |
| Release 构建 | `flutter build windows --release` | `√ Built build\windows\x64\runner\Release\guibiao.exe`，**exit 0** |
| 产物存在 | `Test-Path` | `True`，`guibiao.exe` = **91648 字节** |
| 进程与窗口标题 | 启动 exe 后 `Get-Process` | `PID=7464 ProcessName=guibiao MainWindowTitle=[圭表]` |
| 截图 | — | [m0-1-shell-window.png](m0-1-shell-window.png) |

**构建曾经失败两次，原因与修复记录在 [ADR-0004](../../adr/0004-构建前置条件与C++源码编码.md)**：
① `sqlite3` 的 hook 从 GitHub Releases 下 DLL 被网络挡住 → 设 `HTTPS_PROXY` 后成功，
DLL 落地 `.dart_tool/hooks_runner/shared/sqlite3/build/download-2bf39f2a/sqlite3.dll` = **1709056 字节**
（与代理 HEAD 的 `Content-Length` 一致）；
② 我在 `main.cpp` 里写的中文注释触发 `C4819` 且被 `/WX` 判为错误 → C++ 源码改纯 ASCII，
中文用 UCN 转义。

---

## M0-2 分层骨架 + domain 纯逻辑

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 分层纪律由测试执行 | `flutter test test/architecture_test.dart` | 通过。`lib/domain/**.dart` 出现 `package:flutter`/`package:drift`/`package:win32` 等 import 即失败 |

领域层文件（全部纯 Dart，只依赖 `dart:core`）：
`lib/domain/entities.dart`、`day_boundary.dart`、`calendar_entry.dart`、`repositories.dart`、
`today_board.dart`、`clock.dart`。

---

## M0-3 drift schema + 迁移机制

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 代码生成 | `dart run build_runner build` | `wrote 54 outputs`，**exit 0**（注意：新版 build_runner 已移除 `--delete-conflicting-outputs`，传了会被忽略并提示） |
| 结构快照 | `dart run drift_dev schema dump lib/data/db/database.dart drift_schemas/` | `Wrote to drift_schemas/drift_schema_v1.json`（18560 字节） |
| 迁移测试基座 | `dart run drift_dev schema generate drift_schemas/ test/generated_migrations/` | `Wrote 2 files`（`schema.dart` / `schema_v1.dart`） |
| 迁移校验 | `flutter test test/data/migration_test.dart` | 通过：v1 快照与当前 schema 一致；`schemaVersion` 必须存在于快照列表中 |

**时间列存整数微秒**（`*_us`）——这条决策来自一次实测失败，见
[ADR-0003](../../adr/0003-时间列存整数微秒.md)：drift 的文本时间非定宽，
`ORDER BY` 把"整秒"排到了"带微秒"之后。现在有两条测试锁住它
（`test/data/schema_test.dart`：`typeof(due_at_us) == 'integer'`，以及三条混合精度的排序断言）。

---

## M0-4 任务 / 日程 CRUD 与领域语义

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 全量测试 | `flutter test` | **`+54: All tests passed!`，exit 0** |
| 静态检查 | `flutter analyze` | `No issues found!`，exit 0 |

测试分布（共 54 条）：

| 文件 | 覆盖的关键断言 |
|---|---|
| `test/architecture_test.dart` | domain 不依赖 Flutter/drift/平台 API；ui 不碰 drift/dart:io |
| `test/domain/day_boundary_test.dart` | 北京凌晨 1 点属于当天（不被 UTC 00:00 切到昨天）；半开区间边界；跨月/跨年 |
| `test/domain/calendar_entry_test.dart` | 任务投影**没有时间块**（不上网格）；日程锚点为开始时间 |
| `test/domain/today_board_test.dart` | **逾期条目绝不自动进今日计划**；未归类 → 收集箱；墓碑不出现；跨天块出现在两天 |
| `test/data/schema_test.dart` | 五张表；`*_us` 整数微秒；排序 == 时间序；更新时间严格单调；索引存在；默认领域种入 |
| `test/data/migration_test.dart` | v1 快照 ↔ 当前 schema 一致；升版本未 dump 快照会失败 |
| `test/data/area_repository_test.dart` | **D-2⑤：删领域 → 条目回"未归类"，不级联删除** |
| `test/data/task_repository_test.dart` | `area_id` 可空（收集箱）；空标题/非正预估被拒；墓碑仍在库里；勾选/取消 |
| `test/data/event_repository_test.dart` | 跨天块两天都能查回；时间序校验；软删除留墓碑 |

> 尚未完成：M0-5「今天」视图、M0-6 托盘常驻、M0-7 对象存储同步、M0-8 deploy/ compose。
> 这些做完后各自的证据会追加到本目录。
