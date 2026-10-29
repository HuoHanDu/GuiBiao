//! **MCP 本地 stdio 服务**（M3′）。
//!
//! 规格 §6.3：本地 stdio，**不开公网端点**；§6.1：「读数据/答问题 → **只读**，经 MCP 暴露」。
//!
//! 协议版本：官方规范当前是 **2026-07-28**（无状态版：取消了 `initialize`/`notifications/initialized`
//! 握手，每个请求在 `params._meta` 里带 `io.modelcontextprotocol/protocolVersion`；
//! 服务端**必须**实现 `server/discover`）。我们按"双时代"（dual-era）实现：
//!   · 现代客户端：直接 `server/discover` / `tools/list` / `tools/call`；
//!   · 老客户端（`2025-11-25` 及更早）：还会发 `initialize`，我们也照答，让两边都能用。
//!
//! 传输就是最朴素的 JSON-RPC：**一行一条消息**（stdio 上换行即分隔）。
//! 日志一律写 stderr——stdout 是协议通道，写脏了客户端就崩。
//!
//! 为什么不用官方 SDK：这里只有 4 个方法、4 个工具，手写一遍能看清"MCP 到底是什么"，
//! 也省掉一个依赖与它的版本节奏。代价是协议演进（比如又一次改版）要自己跟。

use crate::db::{Countable, Db, QuerySpec, RowFilter};
use serde_json::{json, Map, Value};
use std::io::{BufRead, Write};

/// 我们支持的协议版本（新的在前）。第一个是"当前"。
const SUPPORTED_VERSIONS: [&str; 2] = ["2026-07-28", "2025-11-25"];

const SERVER_NAME: &str = "guibiao";

/// JSON-RPC 错误码（MCP 把 `-32020..=-32099` 留给了自己）
const ERR_PARSE: i64 = -32700;
const ERR_METHOD_NOT_FOUND: i64 = -32601;
const ERR_INVALID_PARAMS: i64 = -32602;
const ERR_UNSUPPORTED_PROTOCOL_VERSION: i64 = -32022;

pub fn serve(db: Db) {
  eprintln!(
    "[guibiao-mcp] 库：{}（只读）· 协议：{}",
    db.path().display(),
    SUPPORTED_VERSIONS[0]
  );

  let stdin = std::io::stdin();
  let stdout = std::io::stdout();
  let mut out = stdout.lock();

  for line in stdin.lock().lines() {
    let line = match line {
      Ok(line) => line,
      Err(error) => {
        eprintln!("[guibiao-mcp] 读 stdin 失败：{error}");
        break;
      }
    };
    if line.trim().is_empty() {
      continue;
    }

    // JSON-RPC：一条消息一行。解析失败也要回一个错误（id 未知时用 null）。
    let request: Value = match serde_json::from_str(&line) {
      Ok(value) => value,
      Err(error) => {
        write_line(
          &mut out,
          &error_response(Value::Null, ERR_PARSE, &format!("JSON 解析失败：{error}"), None),
        );
        continue;
      }
    };

    // 通知（没有 id）不需要回话——回话反倒是协议违规
    let Some(id) = request.get("id").cloned() else {
      continue;
    };

    let response = handle(&db, &request, id);
    write_line(&mut out, &response);
  }
}

fn write_line(out: &mut impl Write, message: &Value) {
  // 一行一条：`serde_json::to_string` 不会产出换行，这里的 println 语义就够了
  if writeln!(out, "{message}").is_err() {
    eprintln!("[guibiao-mcp] 写 stdout 失败（客户端可能已经退出）");
  }
  let _ = out.flush();
}

fn handle(db: &Db, request: &Value, id: Value) -> Value {
  let method = request
    .get("method")
    .and_then(Value::as_str)
    .unwrap_or_default();
  let params = request.get("params").cloned().unwrap_or(json!({}));

  // 现代请求：版本从 `_meta` 里读；读不到就当老客户端（走 initialize 那条路）
  if let Some(version) = protocol_version(&params)
    && !SUPPORTED_VERSIONS.contains(&version.as_str())
  {
    return error_response(
      id,
      ERR_UNSUPPORTED_PROTOCOL_VERSION,
      "Unsupported protocol version",
      Some(json!({ "supported": SUPPORTED_VERSIONS, "requested": version })),
    );
  }

  match method {
    // ── 现代（2026-07-28）：服务端必须实现 ──
    "server/discover" => ok_response(id, discover_result()),
    // ── 老客户端（2025-11-25 及更早）的握手：照答，让两边都能用 ──
    "initialize" => {
      let requested = params
        .get("protocolVersion")
        .and_then(Value::as_str)
        .unwrap_or(SUPPORTED_VERSIONS[0]);
      // 规范：客户端要一个版本、服务端支持就回同一个；不支持就回自己最新的
      let version = if SUPPORTED_VERSIONS.contains(&requested) {
        requested
      } else {
        SUPPORTED_VERSIONS[0]
      };
      ok_response(id, initialized_result(version))
    }
    "ping" => ok_response(id, json!({})),
    "tools/list" => ok_response(id, tools_list_result()),
    "tools/call" => match call_tool(db, &params) {
      Ok(result) => ok_response(id, result),
      Err(message) => error_response(id, ERR_INVALID_PARAMS, &message, None),
    },
    other => error_response(
      id,
      ERR_METHOD_NOT_FOUND,
      &format!("这个服务不提供方法：{other}"),
      None,
    ),
  }
}

fn protocol_version(params: &Value) -> Option<String> {
  params
    .get("_meta")
    .and_then(|meta| meta.get("io.modelcontextprotocol/protocolVersion"))
    .and_then(Value::as_str)
    .map(str::to_string)
}

fn ok_response(id: Value, result: Value) -> Value {
  json!({ "jsonrpc": "2.0", "id": id, "result": result })
}

fn error_response(id: Value, code: i64, message: &str, data: Option<Value>) -> Value {
  let mut error = Map::new();
  error.insert("code".to_string(), json!(code));
  error.insert("message".to_string(), json!(message));
  if let Some(data) = data {
    error.insert("data".to_string(), data);
  }
  json!({ "jsonrpc": "2.0", "id": id, "error": Value::Object(error) })
}

fn server_info() -> Value {
  json!({
    "name": SERVER_NAME,
    "title": "圭表 GuiBiao",
    "version": env!("CARGO_PKG_VERSION"),
  })
}

/// `server/discover` 的结果：支持的版本、能力、身份（2026-07-28 里这是**必须**实现的）。
fn discover_result() -> Value {
  json!({
    "resultType": "complete",
    "supportedVersions": SUPPORTED_VERSIONS,
    "capabilities": { "tools": {} },
    "instructions": "圭表是你的个人工作台数据库（本地、只读）。\
用 list_tasks 看待办、query 看任意白名单表、list_components 看工作台上的卡片、\
library_status 看库的整体情况。所有工具都只读——你无法通过这里改任何东西。",
    "_meta": { "io.modelcontextprotocol/serverInfo": server_info() },
    "ttlMs": 3_600_000,
    "cacheScope": "public",
  })
}

/// 老式 `initialize` 的结果（2025-11-25 的形状）。
fn initialized_result(version: &str) -> Value {
  json!({
    "protocolVersion": version,
    "capabilities": { "tools": {} },
    "serverInfo": server_info(),
    "instructions": "圭表是你本机的个人工作台数据库，**只读**。",
  })
}

fn tools_list_result() -> Value {
  json!({
    "resultType": "complete",
    "tools": [
      tool_def(
        "library_status",
        "库的整体情况",
        "看这个库里现在有多少领域/待办/日程/卡片，以及同步进度。回答「我现在有多少事没做」这类问题前先看一眼。",
        json!({ "type": "object", "additionalProperties": false }),
      ),
      tool_def(
        "list_tasks",
        "看待办",
        "列出待办（title / 截止时间 / 优先级 / 是否完成）。默认只看未完成的。",
        json!({
          "type": "object",
          "properties": {
            "filter": { "type": "string", "enum": ["open", "done", "all"], "description": "默认 open" },
            "limit": { "type": "integer", "minimum": 1, "maximum": 500, "description": "默认 50" }
          },
          "additionalProperties": false
        }),
      ),
      tool_def(
        "query",
        "查任意白名单表",
        "按列/过滤/排序/条数查一张表。表只能是 area / task / event / component，列名与过滤名都过白名单。",
        json!({
          "type": "object",
          "properties": {
            "table": { "type": "string", "enum": ["area", "task", "event", "component"] },
            "columns": { "type": "array", "items": { "type": "string" }, "description": "留空则用出厂列" },
            "filter": { "type": "string", "description": "all / open / done / upcoming / past" },
            "orderBy": { "type": "string", "description": "列名，例如 due_at_us" },
            "descending": { "type": "boolean" },
            "limit": { "type": "integer", "minimum": 1, "maximum": 500 }
          },
          "required": ["table"],
          "additionalProperties": false
        }),
      ),
      tool_def(
        "list_components",
        "看工作台上的卡片",
        "列出工作台上的组件卡片（id / 类型 / 标题），不含样式与取数细节。",
        json!({ "type": "object", "additionalProperties": false }),
      ),
    ],
    "ttlMs": 60_000,
    "cacheScope": "private",
  })
}

fn tool_def(name: &str, title: &str, description: &str, input_schema: Value) -> Value {
  json!({
    "name": name,
    "title": title,
    "description": description,
    "inputSchema": input_schema,
    // 明确告诉客户端：这些工具不会改任何东西（客户端可以据此少弹确认）
    "annotations": { "readOnlyHint": true, "idempotentHint": true, "openWorldHint": false },
  })
}

fn call_tool(db: &Db, params: &Value) -> Result<Value, String> {
  let name = params
    .get("name")
    .and_then(Value::as_str)
    .ok_or("tools/call 缺少 name")?;
  let args = params
    .get("arguments")
    .cloned()
    .unwrap_or_else(|| json!({}));

  let data = match name {
    "library_status" => library_status(db)?,
    "list_tasks" => list_tasks(db, &args)?,
    "query" => query(db, &args)?,
    "list_components" => list_components(db)?,
    other => return Err(format!("未知工具：{other}")),
  };

  let text = serde_json::to_string_pretty(&data).unwrap_or_else(|_| "{}".to_string());
  Ok(json!({
    "resultType": "complete",
    "content": [{ "type": "text", "text": text }],
    "structuredContent": data,
    "isError": false,
  }))
}

fn library_status(db: &Db) -> Result<Value, String> {
  let count = |what: Countable| -> Result<i64, String> {
    db.count_active(what, None).map_err(|error| error.to_string())
  };

  let sync = db.read_sync_state().ok();

  Ok(json!({
    "schema_version": db.app_schema_version().map_err(|error| error.to_string())?,
    "counts": {
      "area": count(Countable::Area)?,
      "task": count(Countable::Task)?,
      "event": count(Countable::Event)?,
      "component": count(Countable::Component)?,
    },
    "tasks_open": count_filtered(db, Countable::Task, RowFilter::TaskOpen)?,
    "tasks_done": count_filtered(db, Countable::Task, RowFilter::TaskDone)?,
    "sync": sync.map(|state| json!({
      "device_id": state.device_id,
      "local_version": state.local_version,
      "remote_version": state.remote_version,
      "dirty": state.dirty,
    })),
    "db_path": db.path().display().to_string(),
  }))
}

/// 数"某个过滤条件下有几行"：复用手搓白名单查询，不自己拼 SQL。
fn count_filtered(db: &Db, table: Countable, filter: RowFilter) -> Result<i64, String> {
  let result = db
    .query_rows(&QuerySpec {
      table,
      // 每张表的第一列都是主键 id，拿它数行最省
      columns: vec![table.spec().columns[0].name.to_string()],
      filter,
      order_by: None,
      descending: false,
      limit: 100_000,
      range: None,
      equals: Vec::new(),
    })
    .map_err(|error| error.to_string())?;
  Ok(result.rows.len() as i64)
}

fn list_tasks(db: &Db, args: &Value) -> Result<Value, String> {
  let filter_name = args
    .get("filter")
    .and_then(Value::as_str)
    .unwrap_or("open");
  let table = Countable::Task;
  let filter = RowFilter::parse(table, filter_name)
    .ok_or_else(|| format!("task 不支持这个过滤条件：{filter_name}"))?;

  let result = db
    .query_rows(&QuerySpec {
      table,
      columns: vec![
        "id".to_string(),
        "title".to_string(),
        "due_at_us".to_string(),
        "priority".to_string(),
        "completed_at_us".to_string(),
      ],
      filter,
      order_by: Some("due_at_us".to_string()),
      descending: false,
      limit: clamp_limit(args),
      range: None,
      equals: Vec::new(),
    })
    .map_err(|error| error.to_string())?;

  Ok(rows_to_json(&result))
}

fn query(db: &Db, args: &Value) -> Result<Value, String> {
  let table_name = args
    .get("table")
    .and_then(Value::as_str)
    .ok_or("query 需要 table")?;
  let table = Countable::parse(table_name)
    .ok_or_else(|| format!("不能查这张表：{table_name}（能查的是 area / task / event / component）"))?;

  let filter_name = args.get("filter").and_then(Value::as_str).unwrap_or("all");
  let filter = RowFilter::parse(table, filter_name)
    .ok_or_else(|| format!("{table_name} 不支持这个过滤条件：{filter_name}"))?;

  let columns: Vec<String> = args
    .get("columns")
    .and_then(Value::as_array)
    .map(|items| {
      items
        .iter()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect()
    })
    .unwrap_or_default();

  for column in &columns {
    if !table.allows_column(column) {
      return Err(format!("没有这一列：{column}"));
    }
  }

  let order_by = args
    .get("orderBy")
    .and_then(Value::as_str)
    .map(str::to_string);
  if let Some(column) = &order_by
    && !table.allows_column(column)
  {
    return Err(format!("没有这一列：{column}"));
  }

  let result = db
    .query_rows(&QuerySpec {
      table,
      columns: if columns.is_empty() {
        table
          .spec()
          .default_columns
          .iter()
          .map(|name| (*name).to_string())
          .collect()
      } else {
        columns
      },
      filter,
      order_by,
      descending: args
        .get("descending")
        .and_then(Value::as_bool)
        .unwrap_or(false),
      limit: clamp_limit(args),
      range: None,
      equals: Vec::new(),
    })
    .map_err(|error| error.to_string())?;

  Ok(rows_to_json(&result))
}

fn list_components(db: &Db) -> Result<Value, String> {
  let definitions = db.load_definitions().map_err(|error| error.to_string())?;
  let items: Vec<Value> = definitions
    .into_iter()
    .map(|row| {
      json!({
        "id": row.id,
        "type": row.kind,
        "title": row.title,
      })
    })
    .collect();
  Ok(json!({ "components": items, "count": items.len() }))
}

fn clamp_limit(args: &Value) -> i64 {
  args.get("limit")
    .and_then(Value::as_i64)
    .unwrap_or(50)
    .clamp(1, 500)
}

/// 查询结果 → JSON（列名做键）。SQLite 的类型在这里统一翻译。
fn rows_to_json(result: &crate::db::QueryResult) -> Value {
  let rows: Vec<Value> = result
    .rows
    .iter()
    .map(|row| {
      let mut object = Map::new();
      for (index, value) in row.iter().enumerate() {
        let key = result
          .columns
          .get(index)
          .cloned()
          .unwrap_or_else(|| format!("column_{index}"));
        object.insert(key, sql_value_to_json(value));
      }
      Value::Object(object)
    })
    .collect();

  json!({ "columns": result.columns, "count": rows.len(), "rows": rows })
}

fn sql_value_to_json(value: &rusqlite::types::Value) -> Value {
  use rusqlite::types::Value as Sql;
  match value {
    Sql::Null => Value::Null,
    Sql::Integer(number) => json!(number),
    Sql::Real(number) => json!(number),
    Sql::Text(text) => json!(text),
    // 库里现在没有二进制列；真出现了也别把整段数据塞进上下文
    Sql::Blob(bytes) => json!(format!("<blob {} 字节>", bytes.len())),
  }
}
