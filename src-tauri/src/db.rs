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
];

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
      _ => None,
    }
  }

  pub fn table(self) -> &'static str {
    match self {
      Self::Area => "area",
      Self::Task => "task",
      Self::Event => "event",
      Self::Component => "component",
    }
  }

  pub fn spec(self) -> &'static TableSpec {
    match self {
      Self::Area => &AREA_SPEC,
      Self::Task => &TASK_SPEC,
      Self::Event => &EVENT_SPEC,
      Self::Component => &COMPONENT_SPEC,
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

  /// 这条过滤需不需要"现在"这个参数。
  #[allow(dead_code)] // 现在 SQL 里始终把 ?1 传上，这个判断留给将来按需裁剪参数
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
    pub fn save_layout(&self, layout_json: &str, format_version: i64) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        let now = now_us();
        conn.execute(
            "INSERT INTO workspace
               (id, created_at_us, updated_at_us, deleted_at_us, name, layout_json, format_version, is_active)
             VALUES ('default', ?1, ?1, NULL, '默认工作区', ?2, ?3, 1)
             ON CONFLICT(id) DO UPDATE SET
               layout_json    = excluded.layout_json,
               format_version = excluded.format_version,
               updated_at_us  = excluded.updated_at_us",
            rusqlite::params![now, layout_json, format_version],
        )?;
        Ok(())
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

    /// 数一数某张表里没被软删除的行（第 5 步：指标卡的数据来源之一）。
    pub fn count_active(&self, what: Countable) -> Result<i64, rusqlite::Error> {
        let conn = self.conn.lock().expect("数据库锁被毒化：有线程用完没还钥匙");
        // 表名来自枚举里的静态字符串（不是用户输入），拼进 SQL 是安全的
        conn.query_row(
            &format!(
                "SELECT COUNT(*) FROM {} WHERE deleted_at_us IS NULL",
                what.table()
            ),
            [],
            |row| row.get(0),
        )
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

        let sql = format!(
            "SELECT {columns_sql} FROM {} WHERE {}{range_sql}{order_sql} LIMIT ?2",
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
    use super::NewTask;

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
}
