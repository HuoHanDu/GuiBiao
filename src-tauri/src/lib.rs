// 圭表 · Rust 侧入口（Tauri 2 的标准骨架）
//
// 前端（WebView）与这里（Rust 进程）是两个世界，唯一的正规通信方式就是**命令（command）**：
//   前端 invoke('名字', 参数)  →  Rust 里被 #[tauri::command] 标注的同名函数  →  返回值被序列化回前端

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
      Ok(())
    })
    // 登记命令名单：**不登记的命令，前端调用会得到 "Command xxx not found"**
    .invoke_handler(tauri::generate_handler![app_version])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
