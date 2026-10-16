# M0′ 证据 · 第 0–2 步：骨架跑起来 ＋ 第一个命令 ＋ SQLite

这些是**真机实拍**（`tools/capture-window.ps1`，PrintWindow ＋ DPI 感知，
2026-10-16，本机系统为深色模式），对应 [docs/学习日志.md](../../学习日志.md) 的各节。

| 图 | 拍的是什么 | 证明了什么 |
|---|---|---|
| `01-window-shell.png` | 原生窗口，标题栏「圭表」；通道一行写着"尚未接通" | Tauri 2 外壳能起来；窗口标题来自 `src-tauri/tauri.conf.json` |
| `02-hmr-frontend-error.png` | **只改了前端**之后：通道一行是红点 ＋ `调用失败：Command app_version not found` | 前端改动**不重编 Rust**（Vite HMR 生效）；没登记的命令前端确实要不到 |
| `03-command-app_version-ok.png` | 登记 `app_version` 并重编后：绿点 ＋ `0.1.0` | `invoke` → Rust 命令 → 返回值 这条 IPC 通了 |
| `04-sqlite-ready.png` | 五格读数全绿：数据库路径 ＋ `6 张: area · component · event · schema_migration · setting · task` | Rust 侧开库、跑迁移建表，再把结果经命令交给前端 |

窗口尺寸 1518×1047 px 是 **DPI 感知**下的真实像素（1200×800 逻辑像素 @125%），
这正是 `AGENTS.md` §8 那条教训要防的坑。

数据库**不是**只看这张图就算数：同一份文件另用 `python tools/inspect-db.py` 独立核过
（`journal_mode=wal`、6 张表、13 列的 `task`、5 个索引、微秒时间戳）。
