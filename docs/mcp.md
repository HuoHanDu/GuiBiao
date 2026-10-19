# MCP（本地 stdio，只读）

规格 §6.3：**本地 stdio，不开公网端点**。这份文档说清两件事：怎么把圭表接给 AI 客户端，以及它到底能做什么。

---

## 一、它是什么

`guibiao.exe --mcp` 不打开窗口，只在 **stdin/stdout** 上答 JSON-RPC —— 这就是 MCP 的 stdio 传输（一行一条消息）。

- **只读**：用 SQLite 的只读标志打开库（`Db::open_read_only`），**不跑迁移**。
  写方法在这条连接上会被 SQLite 直接拒绝
  （单测 `read_only_handle_can_read_but_refuses_writes` 钉住这一点）。
- **库的位置**：默认 `%APPDATA%\com.huohandu.guibiao\guibiao.sqlite`；
  用 `--db <路径>` 或环境变量 `GB_DB_PATH` 可以指到别处（比如验收用的临时库）。
- **协议版本**：按官方 `2026-07-28`（无状态版）实现，并兼容老客户端（`2025-11-25` 的 `initialize` 握手）。

## 二、怎么接

在 MCP 客户端的配置里加一个"本地 stdio 服务器"。Claude Desktop 一类客户端常见写法：

```json
{
  "mcpServers": {
    "guibiao": {
      "command": "D:\\Code\\GuiBiao\\src-tauri\\target\\debug\\guibiao.exe",
      "args": ["--mcp"]
    }
  }
}
```

> 打包后的路径是安装目录里的 `guiBiao.exe`；开发期用 `src-tauri/target/debug/guibiao.exe`。
> 其他客户端按各自的格式填 `command` + `args` 即可。

## 三、四个工具（全部只读）

| 工具 | 用途 | 参数 |
|---|---|---|
| `library_status` | 库的整体情况：各表行数、待办未完成/已完成数、同步进度、schema 版本 | 无 |
| `list_tasks` | 列待办（标题 / 截止 / 优先级 / 是否完成） | `filter`（open/done/all，默认 open）、`limit`（1–500，默认 50） |
| `query` | 查任意白名单表（`area` / `task` / `event` / `component`） | `table`（必填）、`columns`、`filter`、`orderBy`、`descending`、`limit` |
| `list_components` | 工作台上的卡片（id / 类型 / 标题） | 无 |

每个工具都带 `annotations.readOnlyHint: true`，客户端可以据此不弹确认。

**列名与过滤名一律过 Rust 的白名单**——AI 编一个不存在的列名只会得到一句人话错误，
不会拼出任意 SQL。

## 四、它不做什么（当前）

- **不写**：标记完成、改时间、加卡片都不在这里做。规格 §6.3 说"读写都受确认那套约束"，
  而确认需要**界面上那张变更卡片**——stdio 进程没有界面。这条留给"MCP 写工具怎么确认"这个
  开放问题（见规格 §12）。
- **不开网络端口**：没有 HTTP 端点，别的机器碰不到。

## 五、手动验一遍（不看代码也能验）

```powershell
# 1) 握手（现代版）
'{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28"}}}' |
  & .\src-tauri\target\debug\guibiao.exe --mcp

# 2) 看待办
'{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_tasks","arguments":{"filter":"open","limit":3},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28"}}}' |
  & .\src-tauri\target\debug\guibiao.exe --mcp
```

标准错误（`stderr`）里会有一行启动横幅（库路径 + 协议版本）；**标准输出只有协议消息**。
