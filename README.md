# 圭表 GuiBiao

> 以每一天为刻度——面向单用户的本地优先个人工作台。

圭表（GuiBiao）是一款基于 **Tauri 2 + React 19 + TypeScript + Rust** 构建的本地优先桌面工作台。主窗口支持自由分区与标签页堆叠（Dockview），每个面板可承载结构化组件、复合布局卡片或受限 HTML/CSS 沙箱卡片，并支持通过 AI 变更提案与本地 MCP 协议扩展工作流。

## 核心能力与当前进展

项目已完成由旧版 Flutter 架构向 Tauri/Web 架构的迁移（旧版冻结于 git tag `m0-flutter-freeze`，归档文档见 [`docs/legacy/`](docs/legacy/)），当前已实现以下核心模块：

- **工作区外壳与布局持久化（M0′）**：无边框自绘标题栏、八向原生缩放热区、Dockview 自由分栏与标签页堆叠、布局防抖落库与损坏自动回退。
- **组件目录与声明式查询（M1′）**：内置指标卡、进度条、倒计时、文本、列表、表格、日历、按钮等基础组件；支持表/列/命名过滤/时间窗口/等值条件白名单查询、受限 AST 表达式求值器与待办写入闭环。
- **整库快照与条件同步（M2′）**：基于 S3 兼容对象存储（`deploy/` 提供 MinIO + Nginx/Caddy 部署配置），采用 AWS SigV4 签名与 `If-Match`（ETag）条件写入；支持变更防抖自动上传、启动只读检查与冲突自动暂停。
- **变更提案与 AI 辅助（M3′）**：支持自然语言生成或手动粘贴 JSON 提案，经结构化差异核对并由用户确认后方写入本地数据库或应用布局调整。
- **沙箱自定义卡片（M4′）**：支持在隔离 iframe 中渲染自定义 HTML/CSS/脚本，通过受限只读 RPC（`gbQuery`）按声明作用域读取本地数据，并实时同步全局主题令牌。
- **卡片库与复合卡片（M5′–M6′）**：支持底部卡片库拖放、JSON 导入导出、可视化网格吸附复合卡片编辑器、子块复制粘贴与全局浅色/深色主题令牌定制。
- **后台采集器与桌面增强（P2–P10）**：内核级定时数据采集与站点凭据隔离、系统指标/电源/网络状态栏定制、全局显隐快捷键录制与本地 stdio MCP 接入。

## 技术栈与架构分层

| 层级 | 目录 | 技术与职责边界 |
| :--- | :--- | :--- |
| **领域核心** | `src/core/` | 纯 TypeScript（零 React / Tauri / DOM 依赖）：领域模型、查询契约、表达式求值器、同步协议、布局与沙箱校验 |
| **数据访问** | `src/data/` | 仓储封装、自动同步调度、AI 提案客户端与本地设置读写 |
| **外壳桥接** | `src/shell/` | Tauri `invoke` 与窗口控制的类型化封装，统一管理会话 IPC 令牌 |
| **界面展示** | `src/ui/` | React 19 + Dockview + Zustand 界面组件与 DOM 主题适配器（`theme-dom.ts`） |
| **设计令牌** | `src/styles/` | 全局色彩、字号与间距 CSS 变量（唯一视觉值来源） |
| **原生内核** | `src-tauri/` | Rust 2024 + SQLite（`rusqlite` bundled）：数据迁移、白名单查询、采集调度、托盘/通知/热键与本地 MCP |
| **同步服务** | `deploy/` | MinIO 对象存储与 Nginx/Caddy 反向代理部署脚本 |

## 安全边界

- **沙箱隔离**：自定义卡片强制运行于 `sandbox="allow-scripts"` 的不透明源 iframe 中，禁止 `allow-same-origin`，无法访问主窗口 DOM、存储或网络。
- **内核 IPC 鉴权**：主框架加载时由 Rust 注入 256-bit 会话令牌并执行常量时间校验，防止子框架直接调用 Tauri 命令。
- **白名单查询与受限求值**：所有 SQL 表名、列名与命名过滤由 Rust 白名单严格校验；前端表达式采用自研 AST 求值器，禁止 `eval` 与 `new Function`。
- **凭据隔离**：同步、AI 与采集器凭据仅存储于本机应用数据目录，不进入 Git 仓库，亦不参与云端快照同步。

## 开发与验证

### 环境要求

- Node.js 22+、pnpm 11+
- Rust 1.90+（edition 2024）
- Windows 10/11（WebView2 与 MSVC 构建工具链）

### 常用命令

```bash
# 安装前端依赖
pnpm install

# 启动前端开发服务器
pnpm dev

# 运行前端单元测试（Vitest）
pnpm test

# TypeScript 类型检查与前端构建
pnpm build

# 运行 Rust 单元测试
cargo test --manifest-path src-tauri/Cargo.toml

# 启动 Tauri 桌面端开发环境
pnpm tauri dev
```

### 联调与诊断工具

- **S3 同步集成测试**（默认跳过，需在仓库根目录配置已忽略的 `.sync-credentials.json`）：
  ```powershell
  $env:GB_S3_IT='1'; pnpm vitest run src/core/sync/s3.integration.test.ts
  ```
- **独立数据库核查**：`python tools/inspect-db.py`
- **多实例换机测试**：通过环境变量 `GB_DB_PATH` 指定独立数据库路径，并配合 `WEBVIEW2_USER_DATA_FOLDER` 隔离 WebView2 用户目录。

## 文档索引

| 文档 | 说明 |
| :--- | :--- |
| [AGENTS.md](AGENTS.md) | 编码代理工作指令、开发纪律与安全红线 |
| [CONTEXT.md](CONTEXT.md) | 项目术语表、目录分层约定与命名规范 |
| [docs/00-需求与方案.md](docs/00-需求与方案.md) | 需求与架构设计基线（唯一需求来源） |
| [docs/20-架构地图.md](docs/20-架构地图.md) | 模块关系与数据流总览 |
| [docs/10-Tauri-学习路线.md](docs/10-Tauri-学习路线.md) | 分阶段 Tauri / Rust / React 实践路线 |
| [docs/mcp.md](docs/mcp.md) | 本地 stdio MCP 接入说明 |
| [docs/adr/](docs/adr/) | 架构决策记录（ADR） |
| [deploy/README.md](deploy/README.md) | 同步服务端部署指南 |
| [docs/legacy/](docs/legacy/) | 旧版 Flutter 架构文档与参考实现归档 |
