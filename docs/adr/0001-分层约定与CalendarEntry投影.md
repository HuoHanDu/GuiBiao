# ADR-0001：分层约定与 CalendarEntry 投影

- **状态**：已接受
- **日期**：2026-10-13
- **里程碑**：M0
- **相关**：规格 §9.2（日历投影）、§5.1（本地优先）、AGENTS.md §5（分层纪律）、D-9（不是插件体系）

## 背景

规格把客户端定成"唯一的大脑"：数据、计算、AI、提醒全在本地（§5.1）。这意味着代码里最容易出问题的不是某个功能，而是**层与层之间的偷懒**——UI 直接读数据库、领域算法依赖 Flutter、平台 API 散落各处。前几次尝试（规格 §14.1）的失败模式之一是"架构看起来完整但交付不动"，所以这次要把分层做成**能被测试抓住的硬约束**，而不是写在文档里的口号。

同时规格 §9.2 要求：日历**只渲染 `CalendarEntry` 投影**，不直接渲染 `Task` / `Event` / `CourseSession`。

## 决定

### 1. 四层 + 两个横向关注点

| 层 | 目录 | 允许依赖 | 禁止 |
|---|---|---|---|
| 领域 | `lib/domain/` | 仅 `dart:core` `dart:collection` `dart:math` | **Flutter、drift、任何平台 API**（包括 `path_provider`、`win32`） |
| 数据 | `lib/data/` | `domain` + `drift` + `drift_flutter` + `path_provider` + `http`/`crypto` | 不得依赖 `ui/` |
| 界面 | `lib/ui/` | `domain` + `styles` | **不得 import drift**；不得直接读写数据库；组件只展示与发事件 |
| 平台 | `lib/platform/` | Flutter + 平台插件（托盘、窗口、通知） | 不得包含业务规则 |

横向：`lib/styles/`（视觉值唯一来源，规格 §18.3 V-1）、`lib/data/sync/`（哑管道同步）。

### 2. 仓储接口在领域，实现在数据层

`domain` 用抽象接口（Dart `abstract class`）声明"我需要什么"，`data/repository/` 提供 drift 实现。⇒ `domain` 的单元测试不需要数据库、不需要 widget 环境。

### 3. 日历投影是纯函数

`Task` / `Event` / `CourseSession` 各自提供 `toCalendarEntry()`，返回**只含渲染所需字段**的 `CalendarEntry`（标题、时间锚点、颜色语义、图标、是否可勾选）。日历视图只认 `CalendarEntry`。

**明确边界（D-9）**：这是**代码内部的可维护性约定**，将来加"考试倒计时""习惯打卡"只需新增一个投影函数、日历一行不改。**它不是插件 API 的雏形**，不预留插件注册表、权限模型或沙箱。

### 4. 分层纪律由测试执行

`test/architecture_test.dart` 读取 `lib/domain/**` 源码，出现 `package:flutter` / `package:drift` / `package:win32` 等 import 即**测试失败**。纪律被违反时，CI/本地 `flutter test` 会红，而不是靠人记得。

## 后果

**好处**：领域算法（日界切分、日历投影、将来的热力图与计划快照）可纯单测；换 UI 或换存储不动领域；数据层与平台层的边界清晰，M4 的 AI 工具层、M6 的 MCP 可以复用同一份领域服务函数（规格 §8.1"一份实现，两个入口"）。

**代价**：多写一层接口与映射代码；小改动有时要碰两三个文件。对单人项目这是可接受的代价——规格 §14.1 的病根是交付节奏，不是文件数量。

## 被否方案

| 方案 | 否掉的理由 |
|---|---|
| 不要 `domain` 层，模型直接用 drift 生成类 | drift 生成类携带持久化细节（`Companion`、`Value`、`GeneratedColumn`），领域逻辑会被迫依赖 drift，纯单测失效 |
| 用 Flutter 的 `Provider`/`InheritedWidget` 兼做领域层 | UI 框架进领域 = AGENTS.md §5 明确禁止 |
| 把投影做成通用"插件式渲染器" | D-9 明确不做插件体系；这是范围膨胀，不是弹性 |
