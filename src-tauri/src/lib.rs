// 圭表 · Rust 侧入口
//
// 前端（WebView）与这里（Rust 进程）是两个世界，唯一的正规通信方式就是**命令（command）**：
//   前端 invoke('名字', 参数)  →  Rust 里被 #[tauri::command] 标注的同名函数  →  返回值被序列化回前端
//
// 分层（和前端那套一一对应）：命令只做"翻译"，真正的活儿在 db.rs 里。

mod db;

use tauri::{Manager, State};

use crate::db::{Countable, Db, DefinitionRow};

/// 第 1 步的第一个命令：把 Rust 侧的版本号交给前端。
///
/// `#[tauri::command]` 是个**过程宏**：编译期它替我们生成一份胶水代码——
/// 把前端传来的 JSON 参数反序列化成 Rust 值、调用这个普通函数、再把返回值序列化成 JSON。
/// 所以它本身只是个普通函数（可以直接单测），"能被前端调用"是宏额外加的。
#[tauri::command]
fn app_version() -> String {
  // env! 是编译期宏：版本号在**编译时**就被写进二进制（取自 Cargo.toml 的 version），
  // 运行时不做任何 IO，也就不可能失败——所以这个命令没必要返回 Result。
  env!("CARGO_PKG_VERSION").to_string()
}

/// 第 2 步：数据库文件在哪。
///
/// 参数里的 `State<'_, Db>` 不是前端传的，而是 Tauri 从"应用级储物柜"里**注入**进来的：
/// setup 时用 `app.manage(db)` 存进去，这里按类型 `State<Db>` 取出来。
/// 前端调用 `invoke('db_path')` 时**不需要**、也不能传这个参数。
#[tauri::command]
fn db_path(db: State<'_, Db>) -> String {
  db.path().display().to_string()
}

/// 第 2 步：库里有哪些表。
///
/// 这个命令**会失败**（文件被占用、库损坏、SQL 写错……），所以它返回 `Result<Vec<String>, String>`：
/// - `Ok(vec!["area", "task", ...])` → 前端拿到一个 JSON 数组
/// - `Err(String)` → 前端 promise 变 reject，拿到一句人能看懂的话
///
/// 为什么错误用 `String` 而不是自定义错误类型？因为**错误也要跨 IPC 序列化成 JSON**，
/// 字符串是最省事、又一定能序列化的选择。
#[tauri::command]
fn list_tables(db: State<'_, Db>) -> Result<Vec<String>, String> {
  // map_err：把 rusqlite 的错误换成 String。`|error|` 是闭包，"把 error 变成 error.to_string()"。
  db.table_names().map_err(|error| error.to_string())
}

/// 第 4 步：把布局存进库。
///
/// 参数名在 Rust 里是 `layout_json`，前端要用 **camelCase** 传：`{ layoutJson, formatVersion }`
/// ——Tauri 会自动把 snake_case 的参数名翻译成 camelCase，两边对不上就会报 invalid args。
#[tauri::command]
fn save_layout(db: State<'_, Db>, layout_json: String, format_version: i64) -> Result<(), String> {
  db.save_layout(&layout_json, format_version)
    .map_err(|error| error.to_string())
}

/// 第 4 步：把布局读回来。没存过就是 `None`（前端按"首次启动"处理，不是错误）。
#[tauri::command]
fn load_layout(db: State<'_, Db>) -> Result<Option<String>, String> {
  db.load_layout().map_err(|error| error.to_string())
}

/// 第 5 步：前端传进来的组件定义。
///
/// `serde` 直接把它反序列化成 Rust 结构（`#[derive(Deserialize)]` 是编译期生成的解析代码）；
/// `#[serde(rename = "type")]` 是因为 `type` 在 Rust 里是关键字，字段得改名。
/// `#[serde(default)]` = 字段可以缺，缺了就用默认值——前端少传一个字段不该直接报错。
#[derive(serde::Deserialize)]
struct DefinitionIn {
  id: String,
  #[serde(rename = "type")]
  kind: String,
  #[serde(default)]
  title: Option<String>,
  #[serde(default)]
  props: serde_json::Value,
  #[serde(default)]
  data: serde_json::Value,
  #[serde(default)]
  style: Option<serde_json::Value>,
  version: i64,
}

/// 第 5 步：数一数某张表有多少行（指标卡的取数来源之一）。
///
/// 表名是前端传的，所以**先过白名单**（`Countable::parse`），不认识就报错——
/// 绝不放任意表名进 SQL。
#[tauri::command]
fn count_rows(db: State<'_, Db>, table: String) -> Result<i64, String> {
  let what = Countable::parse(&table).ok_or_else(|| format!("不能数这张表：{table}"))?;
  db.count_active(what).map_err(|error| error.to_string())
}

/// 第 5 步：存一份组件定义（props / data / style 拆进三列 JSON）。
#[tauri::command]
fn save_definition(db: State<'_, Db>, definition_json: String) -> Result<(), String> {
  let input: DefinitionIn =
    serde_json::from_str(&definition_json).map_err(|error| format!("定义不是合法 JSON：{error}"))?;

  // 把三块结构再序列化成文本存进列里（列存 JSON 是为了将来能 diff、能同步）
  let to_text = |value: &serde_json::Value| serde_json::to_string(value).unwrap_or_default();

  let row = DefinitionRow {
    id: input.id,
    kind: input.kind,
    title: input.title,
    props_json: to_text(&input.props),
    data_json: to_text(&input.data),
    style_json: input.style.as_ref().map(to_text),
    version: input.version,
  };

  db.save_definition(&row).map_err(|error| error.to_string())
}

/// 第 5 步：把定义读回来。
///
/// 这里把三列重新拼成一段 JSON 交给前端——**校验属于 TypeScript 那边**（core/component.ts），
/// Rust 侧不重复实现一套同样的规则。
#[tauri::command]
fn load_definitions(db: State<'_, Db>) -> Result<Vec<String>, String> {
  let rows = db.load_definitions().map_err(|error| error.to_string())?;

  let mut out = Vec::with_capacity(rows.len());
  for row in rows {
    let definition = serde_json::json!({
      "id": row.id,
      "type": row.kind,
      "title": row.title,
      "props": serde_json::from_str::<serde_json::Value>(&row.props_json)
        .unwrap_or_else(|_| serde_json::json!({})),
      "data": serde_json::from_str::<serde_json::Value>(&row.data_json)
        .unwrap_or_else(|_| serde_json::json!([])),
      "style": row
        .style_json
        .as_deref()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(text).ok()),
      "version": row.version,
    });
    out.push(definition.to_string());
  }
  Ok(out)
}

/// M1′：删一份组件定义（软删除）。删 0 行也当成功——前端只关心"它不在了"。
#[tauri::command]
fn delete_definition(db: State<'_, Db>, id: String) -> Result<(), String> {
  db.delete_definition(&id).map_err(|error| error.to_string())?;
  Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      // 数据库放"应用数据目录"：Windows 上是 %APPDATA%\<identifier>\
      // 注意 identifier 就在 src-tauri/tauri.conf.json 里，改了它这个目录也会跟着变。
      let dir = app.path().app_data_dir()?;
      let database = Db::open(dir.join("guibiao.sqlite"))?;
      log::info!("数据库就绪：{}", database.path().display());
      // 存进"应用级储物柜"，命令里用 State<Db> 取回
      app.manage(database);

      Ok(())
    })
    // 登记命令名单：**不登记的命令，前端调用会得到 "Command xxx not found"**
    .invoke_handler(tauri::generate_handler![
      app_version,
      db_path,
      list_tables,
      save_layout,
      load_layout,
      count_rows,
      save_definition,
      load_definitions,
      delete_definition
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
