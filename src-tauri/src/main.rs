// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
  // `guibiao --mcp`：不启动窗口，把自己当成 **MCP 的本地 stdio 服务**（规格 §6.3）。
  // 这样 MCP 客户端（Claude Desktop / DSH 之类）只要把命令配成
  // `<guiBiao.exe 的路径> --mcp` 就能读到你的库——不需要再装第二个程序。
  if std::env::args().any(|argument| argument == "--mcp") {
    guibiao_lib::run_mcp();
    return;
  }
  guibiao_lib::run();
}
