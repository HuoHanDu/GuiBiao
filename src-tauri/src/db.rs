//! 数据库这一层（对应前端分层的 `src/data`）：**整个 Rust 侧只有这里碰 SQLite**。
//!
//! 一个文件就是一个模块，用 `mod db;` 挂进 `lib.rs`。
//! 这一轮只做三件事：开文件、跑迁移建表、把表名报出来。

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rusqlite::Connection;

/// 迁移清单：`(版本号, 建表 SQL)`。
///
/// `include_str!` 是**编译期**宏：在编译时把 .sql 文件的**内容**变成一个字符串常量写进二进制，
/// 所以打包后的程序不需要带着 `migrations/` 目录跑（也不怕用户改坏它）。
///
/// 纪律：**只增不改**。要改结构，就追加一项 `(2, include_str!("../migrations/0002_xxx.sql"))`。
const MIGRATIONS: &[(i64, &str)] = &[
  (1, include_str!("../migrations/0001_init.sql")),
  (2, include_str!("../migrations/0002_workspace.sql")),
  (3, include_str!("../migrations/0003_sync_state.sql")),
  // P2：采集器结果落地（卡片从本地读，外部抖动不影响界面）
  (4, include_str!("../migrations/0004_collector.sql")),
  // P2：内核定时的采集计划 + 运行记录
  (5, include_str!("../migrations/0005_collector_plan.sql")),
  // P2：失败计数（退避重试与告警用）
  (6, include_str!("../migrations/0006_collector_failcount.sql")),
];

/// **会被打包同步的表**（M2′）。这份名单必须和 TS 那边的 `SYNCED_TABLES` 一致
/// （`src/core/sync/snapshot.ts`）——两边各存一份是有意的：Rust 侧要靠它挡住
/// "数据包里冒出一张没听说过的表"，TS 侧要靠它决定打包哪些表。
pub const SYNCED_TABLES: &[&str] = &["area", "task", "event", "component", "setting", "workspace"];

/// 迁移的"账本"表：先于一切存在，记录哪些版本已经跑过。
const BOOKKEEPING: &str = "
CREATE TABLE IF NOT EXISTS schema_migration (
  version       INTEGER NOT NULL PRIMARY KEY,
  applied_at_us INTEGER NOT NULL
);";

/// 哪些表可以被"数一数"、被查询。
///
/// 用枚举而不是字符串：表名是从前端传进来的，直接拼进 SQL 就是注入漏洞；
/// 枚举让"能碰的表"成为**编译期白名单**，也顺手跟 TS 那边的 `CountableTable` 对齐。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Countable {
  Area,
  Task,
  Event,
  Component,
  /// P2：采集器抓回来的行（只读给卡片用）
  CollectorRow,
}

/// 一条采集计划：内核按 `interval_seconds` 定时抓 `url`，写进 collector_row 的 `source`。
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CollectorPlan {
    pub id: String,
    pub name: String,
    pub url: String,
    pub allow_host: String,
    pub source: String,
    pub interval_seconds: i64,
    pub enabled: bool,
    pub next_run_at_us: i64,
    #[serde(default)]
    pub last_run_at_us: Option<i64>,
    #[serde(default)]
    pub last_status: Option<String>,
    #[serde(default)]
    pub last_rows: Option<i64>,
    /// 连续失败次数（成功即清零）
    #[serde(default)]
    pub fail_count: i64,
}

/// 一列：名字 ＋ 它是什么（给界面挑列用，不参与 SQL 拼接）。
pub struct ColumnSpec {
  pub name: &'static str,
  /// "text" | "int" | "time"（整数微秒）｜"bool"
  pub kind: &'static str,
}

/// 一张可查询表的白名单：能读哪些列、默认按什么排。
///
/// **这里是唯一的真相**：前端能拿到哪些列、能按哪列排、默认选哪几列，都由这张表说了算。
/// 加一列/加一张表＝改这里一处，前端通过 `table_schema` 命令自动拿到。
pub struct TableSpec {
  pub columns: &'static [ColumnSpec],
  pub default_columns: &'static [&'static str],
  pub default_order: &'static str,
}

const AREA_COLUMNS: &[ColumnSpec] = &[
  ColumnSpec { name: "id", kind: "text" },
  ColumnSpec { name: "name", kind: "text" },
  ColumnSpec { name: "color_argb", kind: "int" },
  ColumnSpec { name: "sort_key", kind: "int" },
  ColumnSpec { name: "is_default", kind: "bool" },
  ColumnSpec { name: "created_at_us", kind: "time" },
  ColumnSpec { name: "updated_at_us", kind: "time" },
];

const TASK_COLUMNS: &[ColumnSpec] = &[
  ColumnSpec { name: "id", kind: "text" },
  ColumnSpec { name: "title", kind: "text" },
  ColumnSpec { name: "area_id", kind: "text" },
  ColumnSpec { name: "due_at_us", kind: "time" },
  ColumnSpec { name: "estimate_min", kind: "int" },
  ColumnSpec { name: "is_hard", kind: "bool" },
  ColumnSpec { name: "priority", kind: "int" },
  ColumnSpec { name: "completed_at_us", kind: "time" },
  ColumnSpec { name: "note", kind: "text" },
  ColumnSpec { name: "sort_key", kind: "int" },
  ColumnSpec { name: "created_at_us", kind: "time" },
  ColumnSpec { name: "updated_at_us", kind: "time" },
];

const EVENT_COLUMNS: &[ColumnSpec] = &[
  ColumnSpec { name: "id", kind: "text" },
  ColumnSpec { name: "title", kind: "text" },
  ColumnSpec { name: "start_at_us", kind: "time" },
  ColumnSpec { name: "end_at_us", kind: "time" },
  ColumnSpec { name: "area_id", kind: "text" },
  ColumnSpec { name: "location", kind: "text" },
  ColumnSpec { name: "is_hard", kind: "bool" },
  ColumnSpec { name: "note", kind: "text" },
  ColumnSpec { name: "created_at_us", kind: "time" },
  ColumnSpec { name: "updated_at_us", kind: "time" },
];

const COMPONENT_COLUMNS: &[ColumnSpec] = &[
  ColumnSpec { name: "id", kind: "text" },
  ColumnSpec { name: "type", kind: "text" },
  ColumnSpec { name: "title", kind: "text" },
  ColumnSpec { name: "version", kind: "int" },
  ColumnSpec { name: "created_at_us", kind: "time" },
  ColumnSpec { name: "updated_at_us", kind: "time" },
];

impl Countable {
  pub fn parse(raw: &str) -> Option<Self> {
    match raw {
      "area" => Some(Self::Area),
      "task" => Some(Self::Task),
      "event" => Some(Self::Event),
      "component" => Some(Self::Component),
      "collector_row" => Some(Self::CollectorRow),
      _ => None,
    }
  }

  pub fn table(self) -> &'static str {
    match self {
      Self::Area => "area",
      Self::Task => "task",
      Self::Event => "event",
      Self::Component => "component",
      Self::CollectorRow => "collector_row",
    }
  }

  pub fn spec(self) -> &'static TableSpec {
    match self {
      Self::Area => &AREA_SPEC,
      Self::Task => &TASK_SPEC,
      Self::Event => &EVENT_SPEC,
      Self::Component => &COMPONENT_SPEC,
      Self::CollectorRow => &COLLECTOR_ROW_SPEC,
    }
  }

  /// 这一列能不能读（前端传来的列名必须过这里）。
  pub fn allows_column(self, column: &str) -> bool {
    self.spec().columns.iter().any(|spec| spec.name == column)
  }
}

const AREA_SPEC: TableSpec = TableSpec {
  columns: AREA_COLUMNS,
  default_columns: &["id", "name", "sort_key"],
  default_order: "sort_key",
};

const TASK_SPEC: TableSpec = TableSpec {
  columns: TASK_COLUMNS,
  default_columns: &["id", "title", "due_at_us", "is_hard", "priority", "completed_at_us"],
  default_order: "due_at_us",
};

const EVENT_SPEC: TableSpec = TableSpec {
  columns: EVENT_COLUMNS,
  default_columns: &["id", "title", "start_at_us", "end_at_us", "location"],
  default_order: "start_at_us",
};

/// 采集器抓回来的行：卡片只读，写入由 `append_collector_rows` 负责。
const COLLECTOR_ROW_SPEC: TableSpec = TableSpec {
  columns: COLLECTOR_ROW_COLUMNS,
  default_columns: &["id", "source", "payload_json", "fetched_at_us"],
  default_order: "fetched_at_us",
};

const COLLECTOR_ROW_COLUMNS: &[ColumnSpec] = &[
  ColumnSpec { name: "id", kind: "text" },
  ColumnSpec { name: "source", kind: "text" },
  ColumnSpec { name: "payload_json", kind: "text" },
  ColumnSpec { name: "fetched_at_us", kind: "time" },
  ColumnSpec { name: "created_at_us", kind: "time" },
  ColumnSpec { name: "updated_at_us", kind: "time" },
];
const COMPONENT_SPEC: TableSpec = TableSpec {
  columns: COMPONENT_COLUMNS,
  default_columns: &["id", "type", "title", "version"],
  default_order: "created_at_us",
};

/// 几种**命名**过滤（不是任意 SQL 条件）。
///
/// 为什么不做"任意过滤条件"：那需要一个表达式→SQL 的编译器，是另一个量级的东西；
/// 现在先把"待办 / 已完成 / 将来的日程"这几个真实用得到的语义定下来，安全且够用。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RowFilter {
  All,
  TaskOpen,
  TaskDone,
  EventUpcoming,
  EventPast,
}

impl RowFilter {
  /// 解析过滤名；不合法返回 None。**过滤与表的组合也要在这一步挡住**。
  pub fn parse(table: Countable, raw: &str) -> Option<Self> {
    match (table, raw) {
      (_, "all") => Some(Self::All),
      (Countable::Task, "open") => Some(Self::TaskOpen),
      (Countable::Task, "done") => Some(Self::TaskDone),
      (Countable::Event, "upcoming") => Some(Self::EventUpcoming),
      (Countable::Event, "past") => Some(Self::EventPast),
      _ => None,
    }
  }

  /// 变成 SQL 的 WHERE 片段（**全是写死的字符串**，没有用户输入拼进来）。
  fn where_clause(self) -> &'static str {
    match self {
      Self::All => "deleted_at_us IS NULL",
      Self::TaskOpen => "deleted_at_us IS NULL AND completed_at_us IS NULL",
      Self::TaskDone => "deleted_at_us IS NULL AND completed_at_us IS NOT NULL",
      Self::EventUpcoming => "deleted_at_us IS NULL AND end_at_us >= ?1",
      Self::EventPast => "deleted_at_us IS NULL AND end_at_us < ?1",
    }
  }

  /// 这条过滤需不需要"现在"这个参数（只有"将来/过去"这类时间过滤需要）。
  fn needs_now(self) -> bool {
    matches!(self, Self::EventUpcoming | Self::EventPast)
  }
}

/// 一次查询（已经过白名单校验的形态）。
pub struct QuerySpec {
  pub table: Countable,
  pub columns: Vec<String>,
  pub filter: RowFilter,
  pub order_by: Option<String>,
  pub descending: bool,
  pub limit: i64,
  /// 时间窗口（左闭右开，微秒）：日历用。列名同样过了白名单，边界走 SQL 参数。
  pub range: Option<(String, i64, i64)>,
    /// 等值过滤（Q27）：列名已过白名单，值只走 SQL 参数。
    pub equals: Vec<(String, String)>,
}

/// 查出来的结果：列名 ＋ 每行的值（值用 rusqlite 的类型，lib.rs 再转成 JSON）。
pub struct QueryResult {
  pub columns: Vec<String>,
  pub rows: Vec<Vec<rusqlite::types::Value>>,
}

/// 一条**待写入**的待办（写库前的最后一道门）。
///
/// 读写走两条路：读是 `query_rows`（白名单查询），写走这里——
/// 写没有"任意 SQL"的余地，只有几个现成的操作，参数逐个校验。
pub struct NewTask {
  pub id: String,
  pub title: String,
  pub due_at_us: Option<i64>,
}

/// 校验并规整**标题**。新建和修改共用一套规矩，所以抽出来。
pub fn validate_title(title: &str) -> Result<String, String> {
  let title = title.trim().to_string();
  if title.is_empty() {
    return Err("标题不能是空的".into());
  }
  if title.chars().count() > 200 {
    return Err("标题最多 200 个字".into());
  }
  Ok(title)
}

/// 校验**截止时间**：允许空；给了就必须是合理的微秒时间戳（1970–2100 之间）。
pub fn validate_due(due_at_us: Option<i64>) -> Result<Option<i64>, String> {
  if let Some(value) = due_at_us {
    if !(0..4_102_444_800_000_000).contains(&value) {
      return Err("截止时间不像一个正常的时间".into());
    }
  }
  Ok(due_at_us)
}

/// 校验并规整**任务 id**（形状而已：真正的唯一性由 SQLite 的主键保证）。
pub fn validate_task_id(id: &str) -> Result<String, String> {
  let id = id.trim().to_string();
  if id.is_empty() || id.len() > 64 {
    return Err("任务 id 要是 1–64 个字符".into());
  }
  if !id
    .chars()
    .all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_')
  {
    return Err("任务 id 只能用字母、数字、- 和 _".into());
  }
  Ok(id)
}

impl NewTask {
  /// 校验并规整。**这是唯一允许"用户输入决定字段值"的地方**，所以规矩都写在这。
  pub fn validate(id: String, title: String, due_at_us: Option<i64>) -> Result<Self, String> {
    Ok(Self {
      id: validate_task_id(&id)?,
      title: validate_title(&title)?,
      due_at_us: validate_due(due_at_us)?,
    })
  }
}

/// 组件定义在库里的样子：db 层只认**列**，不认识 IPC 的结构（那是 lib.rs 的事）。
pub struct DefinitionRow {
  pub id: String,
  pub kind: String,
  pub title: Option<String>,
  pub props_json: String,
  pub data_json: String,
  pub style_json: Option<String>,
  pub version: i64,
}

/// 一张表整表导出的样子（同步打包用）：列名 ＋ 每行的值。
pub struct TableDump {
  pub table: String,
  pub columns: Vec<String>,
  pub rows: Vec<Vec<rusqlite::types::Value>>,
}

/// 准备写回去的一张表：行是"列名 → 值"的扁平列表（列名来自数据包，**要校验**）。
pub type TableRows = (String, Vec<Vec<(String, rusqlite::types::Value)>>);

/// 恢复时可能出的错（读不懂的结构要给人话，不要只丢一个 SQLite 错误出去）。
#[derive(Debug)]
pub enum RestoreError {
  UnknownTable(String),
  UnknownColumn { table: String, column: String },
  /// 某一行的内容写不进去（最典型：缺了 NOT NULL 又没有默认值的列）
  Row { table: String, message: String },
  Sqlite(rusqlite::Error),
}

impl std::fmt::Display for RestoreError {
  fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
    match self {
      Self::UnknownTable(table) => write!(
        formatter,
        "数据包里有一张本机不认识的表：{table}（能恢复的是 {}）",
        SYNCED_TABLES.join(" / ")
      ),
      Self::UnknownColumn { table, column } => {
        write!(formatter, "数据包里有一列本机没有：{table}.{column}")
      }
      Self::Row { table, message } => write!(
        formatter,
        "恢复时写不进 {table} 的一行：{message}（数据包可能不完整；完整性由打包方保证）"
      ),
      Self::Sqlite(error) => write!(formatter, "{error}"),
    }
  }
}

impl From<rusqlite::Error> for RestoreError {
  fn from(error: rusqlite::Error) -> Self {
    Self::Sqlite(error)
  }
}

/// 同步进度（`sync_state` 那一行的形状）。
pub struct SyncStateRow {
  pub device_id: String,
  pub remote_etag: Option<String>,
  pub remote_version: i64,
  pub local_version: i64,
  pub dirty: bool,
  pub last_synced_at_us: Option<i64>,
}

/// 查一张表真实有哪些列（防"数据包里冒出一列不存在的列"）。表名必须来自白名单。
fn table_columns(conn: &Connection, table: &str) -> Result<Vec<String>, rusqlite::Error> {
  let mut stmt = conn.prepare(&format!("PRAGMA table_info(\"{table}\")"))?;
  let names = stmt.query_map([], |row| row.get::<_, String>(1))?;
  names.collect()
}


/// 全局唯一的数据库连接。
///
/// 为什么套一层 `Mutex`：`Connection` 同一时刻只能被一个线程使用（它没有实现 `Sync`），
/// 而命令可能被并发调用。`Mutex`（互斥锁）就是**一把钥匙**——谁拿到谁进，别人在门口排队。
/// `lock()` 返回的结果不是连接本身，而是一个"守卫"（guard）：
/// 守卫活着就等于拿着钥匙，守卫被丢弃（走出作用域）就自动还钥匙。
pub struct Db {
    conn: Mutex<Connection>,
    path: PathBuf,
}

impl Db {
    /// 打开（第一次会创建）数据库文件，然后把没跑过的迁移跑掉。
    ///
    /// 返回 `Result<Db, Box<dyn std::error::Error>>` 的意思是："要么给我一个 Db，要么给我一个错误"。
    /// 错误类型写成 `Box<dyn Error>` 是因为这里可能出**两种**错误：建目录的 IO 错误、SQLite 的错误。
    /// `Box<dyn Error>` 是"任何错误都能装进去的盒子"。
    pub fn open(path: PathBuf) -> Result<Self, Box<dyn std::error::Error>> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?; // 第一次启动时这个目录还不存在
        }
        let conn = Connection::open(&path)?;
        // WAL 是 SQLite 的一种日志模式：读写互不阻塞；foreign_keys 打开外键约束
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")?;
        let db = Self {
            conn: Mutex::new(conn),
            path,
        };
        db.migrate()?;
        Ok(db)
    }

    /// 数据库文件在哪（给前端显示用）。
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// **只读打开**（M3′ 的 MCP server 用）。
    ///
    /// 为什么不复用 `open`：`open` 会跑迁移（那是写），而且拿的是读写连接。
    /// 规格 §6.1 明说"读数据/答问题 → **只读**，经 MCP 暴露"，
    /// 所以这里用 SQLite 的只读标志打开、**不跑迁移**：
    /// 万一有人在这条路上误调了写方法，SQLite 会直接报
    /// "attempt to write a readonly database"——比靠自觉更硬。
    ///
    /// 代价：库文件不存在时这里直接失败（不会替你建一个空库），这正是我们要的。
    pub fn open_read_only(path: PathBuf) -> Result<Self, Box<dyn std::error::Error>> {
        let conn = Connection::open_with_flags(
            &path,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        Ok(Self {
            conn: Mutex::new(conn),
            path,
        })
    }

    /// 只给测试用：内存库（跑完就没了）。这样 db 层的行为可以单测，不用真的落盘。
    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, Box<dyn std::error::Error>> {
        let db = Self {
            conn: Mutex::new(Connection::open_in_memory()?),
            path: PathBuf::from(":memory:"),
        };
        db.migrate()?;
        Ok(db)
    }

    /// 库里有哪些表（`sqlite_master` 是 SQLite 自己的"目录表"）。
    pub fn table_names(&self) -> Result<Vec<String>, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let mut stmt = conn.prepare(
            "SELECT name FROM sqlite_master
             WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
             ORDER BY name",
        )?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        rows.collect()
    }

    /// 存布局（第 4 步）。**只存一行**（id = 'default'）：多套工作区是规格 §12 的开放问题。
    ///
    /// `ON CONFLICT ... DO UPDATE` 是 SQLite 的"插入或更新"：
    /// 有这行就改，没有就插——这样调用方不用先查一次。
    ///
    /// 返回**内容是否真的变了**（M2′ 加的）：界面上布局事件会连珠炮一样来，
    /// 内容没变时如果也照写不误，就会把它标脏、进而触发一次没必要的自动上传
    /// （实测：每次启动都会因为"挂载时存了一次同样的布局"而上传一遍整库）。
    pub fn save_layout(&self, layout_json: &str, format_version: i64) -> Result<bool, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");

        // 先看有没有一模一样的内容（含 format_version）：有就直接返回"没变"
        // 注意：已删除的行不能算"内容没变"——否则会一直跳过保存，布局永远读不回来
        let unchanged: i64 = conn.query_row(
            "SELECT COUNT(*) FROM workspace
              WHERE id = 'default' AND deleted_at_us IS NULL AND layout_json = ?1 AND format_version = ?2",
            rusqlite::params![layout_json, format_version],
            |row| row.get(0),
        )?;
        if unchanged > 0 {
            return Ok(false);
        }

        let now = now_us();
        conn.execute(
            "INSERT INTO workspace
               (id, created_at_us, updated_at_us, deleted_at_us, name, layout_json, format_version, is_active)
             VALUES ('default', ?1, ?1, NULL, '默认工作区', ?2, ?3, 1)
             ON CONFLICT(id) DO UPDATE SET
               layout_json    = excluded.layout_json,
               format_version = excluded.format_version,
               updated_at_us  = excluded.updated_at_us,
               -- 保存布局 = 让它重新生效（我曾把布局行软删除过，导致永远读不回来）
               deleted_at_us  = NULL",
            rusqlite::params![now, layout_json, format_version],
        )?;
        Ok(true)
    }

    /// **看某个采集来源最近写进去了什么**（给采集器界面的"看返回"用）。
    ///
    /// 为什么不复用 `query_rows`：那里面的表白名单是给沙箱卡片用的，
    /// 而且它不支持"按 source 过滤"（Q27）。采集器界面需要的是"这个来源"的样本，
    /// 所以单独给一条窄接口：只按 source 取最近 N 行，别的一概不暴露。
    pub fn collector_rows_sample(
        &self,
        source: &str,
        limit: i64,
    ) -> Result<Vec<(String, i64)>, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let mut stmt = conn.prepare(
            "SELECT payload_json, fetched_at_us FROM collector_row
             WHERE source = ?1 AND deleted_at_us IS NULL
             ORDER BY fetched_at_us DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(rusqlite::params![source, limit.clamp(1, 20)], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
        })?;
        rows.collect()
    }
    /// 读布局。没有存过就返回 `None`——**这不是错误**，调用方按"首次启动"处理。
    pub fn load_layout(&self) -> Result<Option<String>, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let mut stmt = conn.prepare(
            "SELECT layout_json FROM workspace
             WHERE id = 'default' AND deleted_at_us IS NULL",
        )?;
        let mut rows = stmt.query([])?;
        match rows.next()? {
            Some(row) => Ok(Some(row.get(0)?)),
            None => Ok(None),
        }
    }

    /// 一条采集计划（内核定时的最小单位）。
    pub fn list_collectors(&self) -> Result<Vec<CollectorPlan>, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let mut stmt = conn.prepare(
            "SELECT id, name, url, allow_host, source, interval_seconds, enabled,
                    next_run_at_us, last_run_at_us, last_status, last_rows, fail_count
             FROM collector WHERE deleted_at_us IS NULL ORDER BY name",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(CollectorPlan {
                id: row.get(0)?,
                name: row.get(1)?,
                url: row.get(2)?,
                allow_host: row.get(3)?,
                source: row.get(4)?,
                interval_seconds: row.get(5)?,
                enabled: row.get::<_, i64>(6)? != 0,
                next_run_at_us: row.get(7)?,
                last_run_at_us: row.get(8)?,
                last_status: row.get(9)?,
                last_rows: row.get(10)?,
                fail_count: row.get(11)?,
            })
        })?;
        rows.collect()
    }

    /// 新增或更新一条采集计划。
    pub fn save_collector(&self, plan: &CollectorPlan) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        conn.execute(
            "INSERT INTO collector (id, name, url, allow_host, source, interval_seconds, enabled,
                                    next_run_at_us, created_at_us, updated_at_us)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name, url = excluded.url, allow_host = excluded.allow_host,
               source = excluded.source, interval_seconds = excluded.interval_seconds,
               enabled = excluded.enabled, next_run_at_us = excluded.next_run_at_us,
               deleted_at_us = NULL, updated_at_us = excluded.updated_at_us",
            rusqlite::params![
                plan.id,
                plan.name,
                plan.url,
                plan.allow_host,
                plan.source,
                plan.interval_seconds,
                if plan.enabled { 1 } else { 0 },
                plan.next_run_at_us,
                now,
            ],
        )?;
        Ok(())
    }

    /// 软删除一条采集计划。
    pub fn delete_collector(&self, id: &str) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        conn.execute(
            "UPDATE collector SET deleted_at_us = ?2, updated_at_us = ?2 WHERE id = ?1",
            rusqlite::params![id, now],
        )?;
        Ok(())
    }

    /// 到点该跑的采集器（`enabled` 且 `next_run_at_us <= now`）。
    pub fn due_collectors(&self, now: i64) -> Result<Vec<CollectorPlan>, rusqlite::Error> {
        self.list_collectors().map(|all| {
            all.into_iter()
                .filter(|plan| plan.enabled && plan.next_run_at_us <= now)
                .collect()
        })
    }

    /// 记一次运行结果，并排下一次时间。
    pub fn finish_collector_run(
        &self,
        plan: &CollectorPlan,
        ok: bool,
        rows_written: i64,
        message: &str,
        started_at_us: i64,
    ) -> Result<(), rusqlite::Error> {
        let mut conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        // 成功：按用户设的间隔；失败：退避（30s → 60s → 120s …），但不超过间隔
        let next_run = if ok {
            now + plan.interval_seconds.saturating_mul(1_000_000)
        } else {
            let exponent = plan.fail_count.clamp(0, 4) as u32;
            let backoff = 30i64.saturating_mul(1 << exponent);
            let capped = backoff.min(plan.interval_seconds.max(10));
            now + capped.saturating_mul(1_000_000)
        };
        let next_fail_count = if ok { 0 } else { plan.fail_count + 1 };
        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE collector SET last_run_at_us = ?2, last_status = ?3, last_rows = ?4,
                                 next_run_at_us = ?5, fail_count = ?6, updated_at_us = ?2 WHERE id = ?1",
            rusqlite::params![plan.id, now, message, rows_written, next_run, next_fail_count],
        )?;
        tx.execute(
            "INSERT INTO collector_run (id, collector_id, started_at_us, finished_at_us, ok,
                                        rows_written, message, created_at_us, updated_at_us)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?4, ?4)",
            rusqlite::params![
                format!("run-{}-{}", plan.id, started_at_us),
                plan.id,
                started_at_us,
                now,
                if ok { 1 } else { 0 },
                rows_written,
                message,
            ],
        )?;
        // 运行历史只保留最近 500 条，防止高频采集长期运行导致本地库无限膨胀
        tx.execute(
            "DELETE FROM collector_run
             WHERE id NOT IN (
               SELECT id FROM collector_run ORDER BY started_at_us DESC LIMIT 500
             )",
            [],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// 最近若干次运行（界面用）。
    pub fn recent_collector_runs(&self, limit: i64) -> Result<Vec<serde_json::Value>, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let mut stmt = conn.prepare(
            "SELECT collector_id, started_at_us, ok, rows_written, message FROM collector_run
             WHERE deleted_at_us IS NULL ORDER BY started_at_us DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map([limit], |row| {
            Ok(serde_json::json!({
                "collectorId": row.get::<_, String>(0)?,
                "startedAtUs": row.get::<_, i64>(1)?,
                "ok": row.get::<_, i64>(2)? != 0,
                "rowsWritten": row.get::<_, i64>(3)?,
                "message": row.get::<_, Option<String>>(4)?,
            }))
        })?;
        rows.collect()
    }

    /// **写入一批采集结果**（P2）。    /// **写入一批采集结果**（P2）。
    ///
    /// 只有采集通道能用它：`source` 是采集器 id，`rows` 是若干 JSON 对象，
    /// 每个对象存成一行（`payload_json`）。表名写死（collector_row），不接受外部传入。
    pub fn append_collector_rows(
        &self,
        source: &str,
        rows: &[serde_json::Value],
    ) -> Result<usize, rusqlite::Error> {
        let now = now_us();
        let mut conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let tx = conn.transaction()?;
        // **每次抓取替换该来源的旧快照**（而不是一直往后追加）。
        //
        // 踩过的坑：一次 Vikunja 采集计划每 300 秒跑一次、每次写入 19 行，
        // 一小时后库里就有 200+ 条"看起来重复"的待办——卡片照单全收，用户以为数据坏了。
        // 采集结果本来就是**外部世界的快照**，只有最新一份有意义，所以先删后写。
        tx.execute(
            "DELETE FROM collector_row WHERE source = ?1",
            rusqlite::params![source],
        )?;
        let mut written = 0usize;
        for (index, row) in rows.iter().enumerate() {
            let id = format!("{source}-{now}-{index}");
            let payload = serde_json::to_string(row).unwrap_or_else(|_| "{}".to_string());
            tx.execute(
                "INSERT INTO collector_row (id, source, payload_json, fetched_at_us, created_at_us, updated_at_us)
                 VALUES (?1, ?2, ?3, ?4, ?4, ?4)",
                rusqlite::params![id, source, payload, now],
            )?;
            written += 1;
        }
        tx.commit()?;
        Ok(written)
    }
    /// 数一数某张表里没被软删除的行（第 5 步：指标卡的数据来源之一）。
    ///
    /// `filter` 是**命名过滤**（open / done / upcoming / past / all），
    /// 与列表/表格用的是同一套 `RowFilter`——这样"未完成的待办有几条"能直接算，
    /// 不必先查回一堆行在前端数（也让 AI 写得出来这种取数）。
    pub fn count_active(
        &self,
        what: Countable,
        filter: Option<&str>,
    ) -> Result<i64, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let parsed = match filter {
            None => RowFilter::All,
            Some(raw) => RowFilter::parse(what, raw).ok_or(rusqlite::Error::InvalidQuery)?,
        };
        // 表名来自枚举里的静态字符串，WHERE 片段来自写死的 match —— 都没有用户输入拼进 SQL
        let sql = format!(
            "SELECT COUNT(*) FROM {} WHERE {}",
            what.table(),
            parsed.where_clause()
        );
        // 只有时间型过滤（将来/过去）的 SQL 里才有 ?1。多传参数会报
        // InvalidParameterCount —— 所以按需传，不能一律传 `now_us()`。
        if parsed.needs_now() {
            conn.query_row(&sql, [now_us()], |row| row.get(0))
        } else {
            conn.query_row(&sql, [], |row| row.get(0))
        }
    }

    /// 把某一**数值列**求和（M6′：预算/金额/时长这类卡片的取数）。
    ///
    /// 安全要点与 query_rows 一致：表名来自 `Countable`，列名来自 `TableSpec.columns`
    /// 白名单，且**只允许数值列**（kind 是 int）——文本列求和没有意义，也防止拼出怪 SQL。
    /// WHERE 片段来自写死的 `RowFilter`。用户输入只以参数形式进去。
    pub fn sum_column(
        &self,
        what: Countable,
        column: &str,
        filter: Option<&str>,
    ) -> Result<f64, rusqlite::Error> {
        let spec = what.spec();
        let column_spec = spec
            .columns
            .iter()
            .find(|item| item.name == column)
            .ok_or(rusqlite::Error::InvalidQuery)?;
        // 只让数值列参与求和（时间列/文本列求和会得到一堆没意义的数）
        if column_spec.kind != "int" {
            return Err(rusqlite::Error::InvalidQuery);
        }

        let parsed = match filter {
            None => RowFilter::All,
            Some(raw) => RowFilter::parse(what, raw).ok_or(rusqlite::Error::InvalidQuery)?,
        };

        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        // COALESCE：一行都没有时 SUM 返回 NULL，界面上会变成空——补成 0 更自然
        let sql = format!(
            "SELECT COALESCE(SUM({}), 0) FROM {} WHERE {}",
            column_spec.name,
            what.table(),
            parsed.where_clause()
        );
        if parsed.needs_now() {
            conn.query_row(&sql, [now_us()], |row| row.get(0))
        } else {
            conn.query_row(&sql, [], |row| row.get(0))
        }
    }

    /// 查若干行（M1′：列表/表格组件的数据来源）。
    ///
    /// 安全要点：表名、列名、排序列、过滤名**全都是白名单校验过**的；
    /// 拼进 SQL 的字符串只可能来自本文件里的常量，用户输入只以**参数**（`?1`）的形式进去。
    pub fn query_rows(&self, spec: &QuerySpec) -> Result<QueryResult, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");

        let columns_sql = spec
            .columns
            .iter()
            .map(|column| format!("\"{column}\""))
            .collect::<Vec<_>>()
            .join(", ");

        let order_sql = match &spec.order_by {
            Some(column) => format!(
                " ORDER BY \"{column}\" {}",
                if spec.descending { "DESC" } else { "ASC" }
            ),
            None => String::new(),
        };

        // 时间窗口：列名过了白名单，边界只以参数进来（?3 / ?4）
        let range_sql = match &spec.range {
            Some((column, _from, _to)) => {
                format!(" AND \"{column}\" >= ?3 AND \"{column}\" < ?4")
            }
            None => String::new(),
        };

        // 等值过滤：列名已过白名单（调用方保证），值走参数（?5 起）
        // 参数编号必须**连续**：?1 现在、?2 条数、?3/?4 窗口（有才占），等值过滤接在后面。
        let equals_base = if spec.range.is_some() { 5 } else { 3 };
        let equals_sql = spec
            .equals
            .iter()
            .enumerate()
            .map(|(index, (column, _))| format!(" AND \"{column}\" = ?{}", index + equals_base))
            .collect::<Vec<_>>()
            .join("");

        let sql = format!(
            "SELECT {columns_sql} FROM {} WHERE {}{range_sql}{equals_sql}{order_sql} LIMIT ?2",
            spec.table.table(),
            spec.filter.where_clause()
        );

        let mut statement = conn.prepare(&sql)?;

        // 参数个数必须和 SQL 里出现的最大编号一致（SQLite 按最大编号要求参数齐全）：
        //   ?1 = 现在（有些过滤要用）、?2 = 条数、?3/?4 = 窗口边界（有窗口时才有）
        let mut values: Vec<rusqlite::types::Value> = vec![
            rusqlite::types::Value::Integer(now_us()),
            rusqlite::types::Value::Integer(spec.limit),
        ];
        if let Some((_column, from, to)) = &spec.range {
            values.push(rusqlite::types::Value::Integer(*from));
            values.push(rusqlite::types::Value::Integer(*to));
        }
        // 等值过滤的值：参数编号与 equals_sql 里的 ?5、?6… 对齐
        for (_column, value) in &spec.equals {
            values.push(rusqlite::types::Value::Text(value.clone()));
        }

        let mut rows = statement.query(rusqlite::params_from_iter(values))?;

        let mut collected: Vec<Vec<rusqlite::types::Value>> = Vec::new();
        while let Some(row) = rows.next()? {
            let mut values = Vec::with_capacity(spec.columns.len());
            for index in 0..spec.columns.len() {
                values.push(row.get::<_, rusqlite::types::Value>(index)?);
            }
            collected.push(values);
        }

        Ok(QueryResult {
            columns: spec.columns.clone(),
            rows: collected,
        })
    }

    /// 存一份组件定义（第 5 步）。props / data / style 各存一列 JSON 文本。
    pub fn save_definition(&self, definition: &DefinitionRow) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        conn.execute(
            "INSERT INTO component
               (id, created_at_us, updated_at_us, deleted_at_us, type, title,
                props_json, data_json, style_json, version)
             VALUES (?1, ?2, ?2, NULL, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(id) DO UPDATE SET
               updated_at_us = excluded.updated_at_us,
               deleted_at_us = NULL,
               type          = excluded.type,
               title         = excluded.title,
               props_json    = excluded.props_json,
               data_json     = excluded.data_json,
               style_json    = excluded.style_json,
               version       = excluded.version",
            rusqlite::params![
                definition.id,
                now,
                definition.kind,
                definition.title,
                definition.props_json,
                definition.data_json,
                definition.style_json,
                definition.version
            ],
        )?;
        Ok(())
    }

    /// 读回所有组件定义（没被软删除的）。
    pub fn load_definitions(&self) -> Result<Vec<DefinitionRow>, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let mut stmt = conn.prepare(
            "SELECT id, type, title, props_json, data_json, style_json, version
             FROM component
             WHERE deleted_at_us IS NULL
             ORDER BY created_at_us",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(DefinitionRow {
                id: row.get(0)?,
                kind: row.get(1)?,
                title: row.get(2)?,
                props_json: row.get(3)?,
                data_json: row.get(4)?,
                style_json: row.get(5)?,
                version: row.get(6)?,
            })
        })?;
        rows.collect()
    }

    /// 删一份组件定义（第 5 步欠的账：关掉卡片后定义会变成孤儿）。
    ///
    /// **软删除**：只把 `deleted_at_us` 写上时间，行还在——这样将来同步、撤销、审计都还有据可查
    /// （规格 §7 的"统一软删除"）。返回被改动的行数：0 表示本来就没有/已经删过了。
    pub fn delete_definition(&self, id: &str) -> Result<usize, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        conn.execute(
            "UPDATE component
                SET deleted_at_us = ?2, updated_at_us = ?2
              WHERE id = ?1 AND deleted_at_us IS NULL",
            rusqlite::params![id, now],
        )
    }

    // ───────────────────────── M2′ 同步（第 8 步）─────────────────────────

    /// 本机的**表结构版本**（= 迁移账本里最大的版本号）。数据包信封要用它。
    pub fn app_schema_version(&self) -> Result<i64, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        conn.query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migration",
            [],
            |row| row.get(0),
        )
    }

    /// 把六张同步表整表取出来（同步打包用）。`SELECT *` 的列名也一起带回去。
    pub fn export_tables(&self) -> Result<Vec<TableDump>, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let mut dumps = Vec::with_capacity(SYNCED_TABLES.len());

        for table in SYNCED_TABLES {
            // 表名来自本文件的常量白名单（不是用户输入），拼进 SQL 是安全的
            let mut stmt = conn.prepare(&format!("SELECT * FROM \"{table}\""))?;
            let column_names: Vec<String> =
                stmt.column_names().iter().map(|name| (*name).to_string()).collect();
            let column_count = column_names.len();

            let mut rows = stmt.query([])?;
            let mut collected: Vec<Vec<rusqlite::types::Value>> = Vec::new();
            while let Some(row) = rows.next()? {
                let mut values = Vec::with_capacity(column_count);
                for index in 0..column_count {
                    values.push(row.get::<_, rusqlite::types::Value>(index)?);
                }
                collected.push(values);
            }

            dumps.push(TableDump {
                table: (*table).to_string(),
                columns: column_names,
                rows: collected,
            });
        }
        Ok(dumps)
    }

    /// 用数据包**替换**本地内容（恢复语义）。
    ///
    /// ⚠️ 这里是**全项目唯一做物理删除的地方**，理由充分：恢复的语义就是"我的库应该长成远端那样"。
    /// 用户删除永远走墓碑（软删除）。
    ///
    /// 安全要点（数据包来自服务器，是**不可信输入**）：
    ///   · 表名必须在 `SYNCED_TABLES` 白名单里；
    ///   · 列名必须真实存在于那张表（用 `PRAGMA table_info` 查），否则报错——**不静默丢列**。
    /// 整个替换在一个事务里：要么全成、要么全不做，不会留下"删了一半"的库。
    pub fn restore_tables(&self, tables: &[TableRows]) -> Result<Vec<(String, usize)>, RestoreError> {
        let mut conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");

        // 先做完全部校验，再动数据：这样"不认识的表/列"不会留下半拉子状态
        for (table, rows) in tables {
            if !SYNCED_TABLES.contains(&table.as_str()) {
                return Err(RestoreError::UnknownTable(table.clone()));
            }
            let allowed = table_columns(&conn, table)?;
            for row in rows {
                for (column, _) in row {
                    if !allowed.contains(column) {
                        return Err(RestoreError::UnknownColumn {
                            table: table.clone(),
                            column: column.clone(),
                        });
                    }
                }
            }
        }

        let tx = conn.transaction()?;
        let mut counts: Vec<(String, usize)> = Vec::new();
        for table in SYNCED_TABLES {
            // 恢复的语义 = 物理替换：先清空这张表，再按数据包写回去
            tx.execute(&format!("DELETE FROM \"{table}\""), [])?;
            let incoming = tables.iter().find(|(name, _)| name == table);
            let mut written = 0usize;
            if let Some((_, rows)) = incoming {
                for row in rows {
                    if row.is_empty() {
                        continue;
                    }
                    let columns: Vec<String> =
                        row.iter().map(|(column, _)| format!("\"{column}\"")).collect();
                    let placeholders: Vec<String> =
                        (1..=row.len()).map(|index| format!("?{index}")).collect();
                    let values: Vec<rusqlite::types::Value> =
                        row.iter().map(|(_, value)| value.clone()).collect();
                    tx.execute(
                        &format!(
                            "INSERT INTO \"{table}\" ({}) VALUES ({})",
                            columns.join(", "),
                            placeholders.join(", ")
                        ),
                        rusqlite::params_from_iter(values),
                    )
                    .map_err(|error| RestoreError::Row {
                        table: (*table).to_string(),
                        message: error.to_string(),
                    })?;
                    written += 1;
                }
            }
            counts.push(((*table).to_string(), written));
        }
        tx.commit()?;
        Ok(counts)
    }

    /// 读同步进度（只有一行，建表时就建好了）。
    pub fn read_sync_state(&self) -> Result<SyncStateRow, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        conn.query_row(
            "SELECT device_id, remote_etag, remote_version, local_version, dirty, last_synced_at_us
             FROM sync_state WHERE id = 1",
            [],
            |row| {
                Ok(SyncStateRow {
                    device_id: row.get(0)?,
                    remote_etag: row.get(1)?,
                    remote_version: row.get(2)?,
                    local_version: row.get(3)?,
                    dirty: row.get::<_, i64>(4)? != 0,
                    last_synced_at_us: row.get(5)?,
                })
            },
        )
    }

    /// 写同步进度（整行覆盖）。
    pub fn save_sync_state(&self, state: &SyncStateRow) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        conn.execute(
            "UPDATE sync_state SET
               device_id = ?1, remote_etag = ?2, remote_version = ?3,
               local_version = ?4, dirty = ?5, last_synced_at_us = ?6
             WHERE id = 1",
            rusqlite::params![
                state.device_id,
                state.remote_etag,
                state.remote_version,
                state.local_version,
                if state.dirty { 1 } else { 0 },
                state.last_synced_at_us
            ],
        )?;
        Ok(())
    }

    /// 标记"本地有未上传的改动"。**所有写命令之后都该调它**（一处收口，比让界面记得调可靠）。
    /// 读所有设置（键值对）。`setting` 表是**要同步**的（D-110），所以主题偏好换机也会回来。
  pub fn read_settings(&self) -> Result<Vec<(String, String)>, rusqlite::Error> {
    let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
    let mut stmt = conn.prepare("SELECT key, value FROM setting ORDER BY key")?;
    let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
    rows.collect()
  }

  /// 写一条设置（upsert：有就更新，没有就插入）。
  pub fn write_setting(&self, key: &str, value: &str) -> Result<(), rusqlite::Error> {
    let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
    conn.execute(
      "INSERT INTO setting (key, value, updated_at_us) VALUES (?1, ?2, ?3)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at_us = excluded.updated_at_us",
      rusqlite::params![key, value, now_us()],
    )?;
    Ok(())
  }

  pub fn mark_dirty(&self) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        conn.execute("UPDATE sync_state SET dirty = 1 WHERE id = 1", [])?;
        Ok(())
    }

    /// 插入一条待办（M1′ 写入闭环的第一步）。
    ///
    /// 只写**允许写的列**：id / 标题 / 截止时间由前端给，其余用默认值——
    /// 前端拿不到"随便改哪个字段"的能力，这是写入路径的安全边界。
    pub fn create_task(&self, task: &NewTask) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        conn.execute(
            "INSERT INTO task
               (id, created_at_us, updated_at_us, deleted_at_us, title, area_id,
                due_at_us, estimate_min, is_hard, priority, completed_at_us, note, sort_key)
             VALUES (?1, ?2, ?2, NULL, ?3, NULL, ?4, NULL, 0, 0, NULL, NULL, 0)",
            rusqlite::params![task.id, now, task.title, task.due_at_us],
        )?;
        Ok(())
    }

    /// 勾选 / 取消勾选完成。**软字段**：写 `completed_at_us`，不删行。
    /// 返回被改动的行数：0 表示这条不在了（或被软删了）。
    pub fn set_task_done(&self, id: &str, done: bool) -> Result<usize, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        conn.execute(
            "UPDATE task
                SET completed_at_us = ?2, updated_at_us = ?3
              WHERE id = ?1 AND deleted_at_us IS NULL",
            rusqlite::params![id, if done { Some(now) } else { None }, now],
        )
    }

    /// 改一条待办的标题 / 截止时间（M1′ 写入闭环：加错了要能改）。
    /// 返回改动行数：0 表示这条不在了（或被软删了）。
    pub fn update_task(
        &self,
        id: &str,
        title: &str,
        due_at_us: Option<i64>,
    ) -> Result<usize, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        conn.execute(
            "UPDATE task
                SET title = ?2, due_at_us = ?3, updated_at_us = ?4
              WHERE id = ?1 AND deleted_at_us IS NULL",
            rusqlite::params![id, title, due_at_us, now],
        )
    }

    /// 软删除一条待办。`deleted_at_us` 一写，所有查询（都带 `deleted_at_us IS NULL`）就看不到它了。
    pub fn delete_task(&self, id: &str) -> Result<usize, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        conn.execute(
            "UPDATE task
                SET deleted_at_us = ?2, updated_at_us = ?2
              WHERE id = ?1 AND deleted_at_us IS NULL",
            rusqlite::params![id, now],
        )
    }

    /// 跑迁移：**只跑账本里没有的版本**，所以重启多少次都安全（这叫"幂等"）。
    fn migrate(&self) -> Result<(), Box<dyn std::error::Error>> {
        let mut conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        conn.execute_batch(BOOKKEEPING)?;

        for (version, sql) in MIGRATIONS {
            let already: i64 = conn.query_row(
                "SELECT COUNT(*) FROM schema_migration WHERE version = ?1",
                [version],
                |row| row.get(0),
            )?;
            if already > 0 {
                log::info!("迁移 {version} 之前已应用过，跳过");
                continue;
            }

            // 事务：一批 SQL 要么全成功、要么全不做，不会留下"建了一半的库"
            let tx = conn.transaction()?;
            tx.execute_batch(sql)?;
            tx.execute(
                "INSERT INTO schema_migration (version, applied_at_us) VALUES (?1, ?2)",
                rusqlite::params![version, now_us()],
            )?;
            tx.commit()?;
            log::info!("迁移 {version} 已应用");
        }
        Ok(())
    }
}

/// 当前时间的**微秒**整数。
/// 旧项目教训（AGENTS.md §8）：时间不要用 ISO 文本存——文本的字典序不等于时间序。
fn now_us() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("本机时钟早于 1970 年")
        .as_micros() as i64
}

#[cfg(test)]
mod tests {
    use super::{Countable, MIGRATIONS, NewTask};

    fn ok(id: &str, title: &str, due: Option<i64>) -> bool {
        NewTask::validate(id.to_string(), title.to_string(), due).is_ok()
    }

    fn err(id: &str, title: &str, due: Option<i64>) -> Option<String> {
        NewTask::validate(id.to_string(), title.to_string(), due).err()
    }

    #[test]
    fn accepts_a_normal_task_and_trims_it() {
        let task = NewTask::validate("task-1".into(), "  写周报  ".into(), None).unwrap();
        assert_eq!(task.title, "写周报");
        assert_eq!(task.id, "task-1");
        assert!(ok("task_2", "标题", Some(1_792_252_800_000_000)));
    }

    #[test]
    fn rejects_empty_or_blank_title() {
        assert!(err("task-1", "", None).is_some());
        assert!(err("task-1", "    ", None).is_some());
    }

    #[test]
    fn rejects_too_long_title() {
        let long = "字".repeat(201);
        assert!(err("task-1", &long, None).is_some());
        // 200 个字刚好可以
        assert!(ok("task-1", &"字".repeat(200), None));
    }

    #[test]
    fn rejects_bad_ids() {
        assert!(err("", "标题", None).is_some());
        assert!(err(&"a".repeat(65), "标题", None).is_some());
        assert!(err("task 1", "标题", None).is_some()); // 空格
        assert!(err("task'; DROP TABLE task; --", "标题", None).is_some()); // 注入串
        assert!(err("任务1", "标题", None).is_some()); // 非 ASCII
    }

    #[test]
    fn rejects_absurd_due_time() {
        assert!(err("task-1", "标题", Some(-1)).is_some());
        assert!(err("task-1", "标题", Some(9_999_999_999_999_999)).is_some());
    }

    #[test]
    fn shared_validators_are_reusable_for_updates() {
        // 修改走的是同一套规矩（标题/时间），id 只校验形状
        assert_eq!(super::validate_title("  改过的标题 ").unwrap(), "改过的标题");
        assert!(super::validate_title("   ").is_err());
        assert!(super::validate_due(Some(1_792_857_600_000_000)).is_ok());
        assert!(super::validate_due(None).is_ok());
        assert!(super::validate_due(Some(-5)).is_err());
        assert_eq!(super::validate_task_id(" task-1 ").unwrap(), "task-1");
        assert!(super::validate_task_id("task 1").is_err());
    }

    // ─────────────── M2′：同步（用内存库测，跑完就没了）───────────────

    use super::{Db, RestoreError, TableRows, SYNCED_TABLES};
    use rusqlite::types::Value;

    fn text(value: &str) -> Value {
        Value::Text(value.to_string())
    }

    #[test]
    fn in_memory_db_runs_all_migrations() {
        let db = Db::open_in_memory().unwrap();
        assert_eq!(db.app_schema_version().unwrap(), MIGRATIONS.len() as i64);
        let names = db.table_names().unwrap();
        assert!(names.contains(&"sync_state".to_string()));
    }

    #[test]
    fn export_covers_exactly_the_synced_tables() {
        let db = Db::open_in_memory().unwrap();
        let dumps = db.export_tables().unwrap();
        let names: Vec<&str> = dumps.iter().map(|dump| dump.table.as_str()).collect();
        assert_eq!(names, SYNCED_TABLES.to_vec());
        // 空库里每张表都是 0 行，但列名要有（打包时要按列名写）
        assert!(dumps.iter().all(|dump| dump.rows.is_empty()));
        let task = dumps.iter().find(|dump| dump.table == "task").unwrap();
        assert!(task.columns.contains(&"title".to_string()));
    }

    #[test]
    fn export_then_restore_round_trip() {
        let source = Db::open_in_memory().unwrap();
        source
            .create_task(&super::NewTask {
                id: "task-a".into(),
                title: "要同步过去的".into(),
                due_at_us: Some(1_792_857_600_000_000),
            })
            .unwrap();

        // 把"源库"整表导出，再写进一个空库（这就是换机恢复的核心动作）
        let dumps = source.export_tables().unwrap();
        let mut payload: Vec<TableRows> = Vec::new();
        for dump in &dumps {
            let rows: Vec<Vec<(String, Value)>> = dump
                .rows
                .iter()
                .map(|row| {
                    dump.columns
                        .iter()
                        .cloned()
                        .zip(row.iter().cloned())
                        .collect::<Vec<(String, Value)>>()
                })
                .collect();
            payload.push((dump.table.clone(), rows));
        }

        let target = Db::open_in_memory().unwrap();
        let counts = target.restore_tables(&payload).unwrap();
        let task_count = counts.iter().find(|(table, _)| table == "task").unwrap().1;
        assert_eq!(task_count, 1);

        let restored = target.export_tables().unwrap();
        let task = restored.iter().find(|dump| dump.table == "task").unwrap();
        let title_index = task.columns.iter().position(|name| name == "title").unwrap();
        assert_eq!(task.rows[0][title_index], text("要同步过去的"));
    }

    #[test]
    fn restore_replaces_instead_of_appending() {
        let db = Db::open_in_memory().unwrap();
        db.create_task(&super::NewTask {
            id: "task-old".into(),
            title: "恢复之前就有的".into(),
            due_at_us: None,
        })
        .unwrap();

        // 数据包里只有一条新任务（真打包时会带上全部列；这里给够 NOT NULL 的那几列）
        let payload: Vec<TableRows> = vec![(
            "task".to_string(),
            vec![vec![
                ("id".to_string(), text("task-new")),
                ("created_at_us".to_string(), Value::Integer(1)),
                ("updated_at_us".to_string(), Value::Integer(1)),
                ("title".to_string(), text("从远端来的")),
            ]],
        )];
        db.restore_tables(&payload).unwrap();

        let dumps = db.export_tables().unwrap();
        let task = dumps.iter().find(|dump| dump.table == "task").unwrap();
        // **物理替换**：老的没了，只剩数据包里的那条
        assert_eq!(task.rows.len(), 1);
        let title_index = task.columns.iter().position(|name| name == "title").unwrap();
        assert_eq!(task.rows[0][title_index], text("从远端来的"));
    }

    #[test]
    fn restore_reports_a_row_that_cannot_be_written() {
        let db = Db::open_in_memory().unwrap();
        // 故意少给 NOT NULL 的列（真打包会给全，这里验的是"说人话"）
        let partial: Vec<TableRows> = vec![(
            "task".to_string(),
            vec![vec![("id".to_string(), text("task-x")), ("title".to_string(), text("缺列"))]],
        )];
        match db.restore_tables(&partial) {
            Err(RestoreError::Row { table, message }) => {
                assert_eq!(table, "task");
                assert!(message.contains("created_at_us"), "错误里该提到缺了哪一列：{message}");
                assert!(db.restore_tables(&partial).unwrap_err().to_string().contains("数据包可能不完整"));
            }
            other => panic!("应当报出写不进的那一行，实际：{other:?}"),
        }
        // 失败之后本地库不该被改坏：事务回滚，原来有几条还是几条
        let dumps = db.export_tables().unwrap();
        let task = dumps.iter().find(|dump| dump.table == "task").unwrap();
        assert_eq!(task.rows.len(), 0);
    }

    #[test]
    fn restore_rejects_unknown_table_and_column() {
        let db = Db::open_in_memory().unwrap();

        let bad_table: Vec<TableRows> = vec![("sync_state".to_string(), vec![])];
        match db.restore_tables(&bad_table) {
            Err(RestoreError::UnknownTable(name)) => assert_eq!(name, "sync_state"),
            other => panic!("应当挡住不认识的表，实际：{other:?}"),
        }

        let bad_column: Vec<TableRows> = vec![(
            "task".to_string(),
            vec![vec![
                ("id".to_string(), text("task-1")),
                ("password".to_string(), text("nope")),
            ]],
        )];
        match db.restore_tables(&bad_column) {
            Err(RestoreError::UnknownColumn { table, column }) => {
                assert_eq!(table, "task");
                assert_eq!(column, "password");
            }
            other => panic!("应当挡住不认识的列，实际：{other:?}"),
        }
    }

    #[test]
    fn saving_the_same_layout_twice_reports_unchanged() {
        let db = Db::open_in_memory().unwrap();
        // 第一次：真的写进去了
        assert!(db.save_layout("{\"v\":1}", 1).unwrap());
        // 第二次同样的内容：**报告没变**（调用方据此不标脏、不触发自动上传）
        assert!(!db.save_layout("{\"v\":1}", 1).unwrap());
        // 内容变了 → 变了
        assert!(db.save_layout("{\"v\":2}", 1).unwrap());
        // 内容一样但格式版本变了 → 也算变
        assert!(db.save_layout("{\"v\":2}", 2).unwrap());
        assert!(!db.save_layout("{\"v\":2}", 2).unwrap());
    }

    #[test]
    fn dirty_flag_and_sync_state_round_trip() {        let db = Db::open_in_memory().unwrap();
        // 新库是"干净"的（还没有任何本地改动要上传）
        assert!(!db.read_sync_state().unwrap().dirty);
        assert_eq!(db.read_sync_state().unwrap().device_id, "");

        db.mark_dirty().unwrap();
        assert!(db.read_sync_state().unwrap().dirty);

        db.save_sync_state(&super::SyncStateRow {
            device_id: "device-test".into(),
            remote_etag: Some("etag-1".into()),
            remote_version: 2,
            local_version: 5,
            dirty: false,
            last_synced_at_us: Some(123),
        })
        .unwrap();

        let read = db.read_sync_state().unwrap();
        assert_eq!(read.device_id, "device-test");
        assert_eq!(read.remote_etag.as_deref(), Some("etag-1"));
        assert_eq!(read.remote_version, 2);
        assert_eq!(read.local_version, 5);
        assert!(!read.dirty);
        assert_eq!(read.last_synced_at_us, Some(123));
    }
/// **只读句柄写不进去**（M3′：MCP 那条路必须是只读的）。
    ///
    /// 这条测试是"只读"这个承诺的**证据**，而不是注释里的自我保证：
    /// 同一份 `Db` 方法，换成只读连接之后，写操作必须被 SQLite 直接拒掉。
    #[test]
    fn read_only_handle_can_read_but_refuses_writes() {
        // 真落盘一个库（`open_read_only` 不接受内存库）
        let dir = std::env::temp_dir().join(format!("gb-ro-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("readonly-test.sqlite");

        // 先用读写连接把它建好、写一次（确认写路径是通的）
        {
            let rw = Db::open(path.clone()).unwrap();
            rw.mark_dirty().unwrap();
        }

        // 再只用读连接打开：能读
        let ro = Db::open_read_only(path.clone()).unwrap();
        assert_eq!(ro.count_active(Countable::Task, None).unwrap(), 0);
        assert_eq!(ro.app_schema_version().unwrap(), MIGRATIONS.len() as i64);

        // 但写必须失败（SQLite 的只读标志在兜底）
        let error = ro
            .mark_dirty()
            .expect_err("只读句柄不该写成功")
            .to_string()
            .to_lowercase();
        assert!(
            error.contains("readonly") || error.contains("read-only"),
            "期望是只读错误，实际：{error}"
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_collector_uses_current_time_and_prunes_old_runs() {
        let db = Db::open_in_memory().unwrap();
        let plan = super::CollectorPlan {
            id: "c-time".into(),
            name: "测试采集".into(),
            url: "https://api.example.com/status".into(),
            allow_host: "api.example.com".into(),
            source: "status".into(),
            interval_seconds: 60,
            enabled: true,
            next_run_at_us: 12345,
            last_run_at_us: None,
            last_status: None,
            last_rows: None,
            fail_count: 0,
        };
        db.save_collector(&plan).unwrap();

        // created_at_us / updated_at_us 应为当前时间戳，而不是 next_run_at_us（12345）
        let (created_at, updated_at): (i64, i64) = {
            let conn = db.conn.lock().unwrap();
            conn.query_row(
                "SELECT created_at_us, updated_at_us FROM collector WHERE id = 'c-time'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap()
        };
        assert!(created_at > 1_000_000_000_000_000, "created_at 不应等于 next_run_at_us");
        assert_eq!(created_at, updated_at);

        // 插入 505 条运行记录后，表内行数应自动裁剪至 500
        for index in 0..505i64 {
            db.finish_collector_run(&plan, true, 1, "HTTP 200", 1_000_000 + index)
                .unwrap();
        }
        let total: i64 = {
            let conn = db.conn.lock().unwrap();
            conn.query_row("SELECT COUNT(*) FROM collector_run", [], |row| row.get(0))
                .unwrap()
        };
        assert_eq!(total, 500);
    }
}