// 圭表 · Rust 侧入口
//
// 前端（WebView）与这里（Rust 进程）是两个世界，唯一的正规通信方式就是**命令（command）**：
//   前端 invoke('名字', 参数)  →  Rust 里被 #[tauri::command] 标注的同名函数  →  返回值被序列化回前端
//
// 分层（和前端那套一一对应）：命令只做"翻译"，真正的活儿在 db.rs 里。

mod db;

use tauri::{Manager, State};

use crate::db::Db;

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
      load_layout
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
