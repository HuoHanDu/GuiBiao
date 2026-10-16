# M0′ 证据 · 第 0–1 步：骨架跑起来 ＋ 第一个命令

这三张是**真机实拍**（`tools/capture-window.ps1`，PrintWindow ＋ DPI 感知，
2026-10-13，本机系统为深色模式），对应 [docs/学习日志.md](../../学习日志.md) 的最新一节。

| 图 | 拍的是什么 | 证明了什么 |
|---|---|---|
| `01-window-shell.png` | 原生窗口，标题栏「圭表」；通道一行写着"尚未接通" | Tauri 2 外壳能起来；窗口标题来自 `src-tauri/tauri.conf.json` |
| `02-hmr-frontend-error.png` | **只改了前端**之后：通道一行是红点 ＋ `调用失败：Command app_version not found` | 前端改动**不重编 Rust**（Vite HMR 生效）；没登记的命令前端确实要不到 |
| `03-command-app_version-ok.png` | 登记 `app_version` 并重编后：绿点 ＋ `0.1.0` | `invoke` → Rust 命令 → 返回值 这条 IPC 通了 |

窗口尺寸 1518×1047 px 是 **DPI 感知**下的真实像素（1200×800 逻辑像素 @125%），
这正是 `AGENTS.md` §8 那条教训要防的坑。
