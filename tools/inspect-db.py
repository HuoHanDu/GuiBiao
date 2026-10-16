#!/usr/bin/env python3
"""独立核对圭表的本地数据库。（不属于应用代码，只是开发期的一把"尺子"。）

为什么要有它：应用自己报"我建好表了"不算证据，**换一个工具直接打开那个文件**才算。
只用 Python 标准库，任何 Python 3 都能跑。

用法（在仓库根目录）：
    python tools/inspect-db.py
    python tools/inspect-db.py --db "D:\\某个\\别处.sqlite"
"""

import argparse
import datetime
import os
import sqlite3
import sys

DEFAULT_DIR = os.path.join(os.environ.get("APPDATA", ""), "com.huohandu.guibiao")


def main() -> int:
    parser = argparse.ArgumentParser(description="看一眼圭表的 SQLite 里到底有什么")
    parser.add_argument(
        "--db",
        default=os.path.join(DEFAULT_DIR, "guibiao.sqlite"),
        help="数据库文件路径（默认 %APPDATA%\\com.huohandu.guibiao\\guibiao.sqlite）",
    )
    args = parser.parse_args()

    if not os.path.exists(args.db):
        print(f"没有这个文件：{args.db}")
        print("先跑一次 `pnpm tauri dev`，让 Rust 侧把它建出来。")
        return 1

    con = sqlite3.connect(args.db)
    print(f"文件         : {args.db}  （{os.path.getsize(args.db)} 字节）")
    print(f"journal_mode : {con.execute('PRAGMA journal_mode').fetchone()[0]}")
    print(f"user_version : {con.execute('PRAGMA user_version').fetchone()[0]}")

    tables = [
        row[0]
        for row in con.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
    ]
    print(f"表（{len(tables)}）      : {tables}")

    for version, applied_us in con.execute(
        "SELECT version, applied_at_us FROM schema_migration ORDER BY version"
    ):
        when = datetime.datetime.fromtimestamp(applied_us / 1_000_000)
        print(f"迁移账本      : version={version} applied_at_us={applied_us} → {when}")

    for name in tables:
        if name == "schema_migration":
            continue
        columns = [row[1] for row in con.execute(f"PRAGMA table_info({name})")]
        print(f"  {name}: {', '.join(columns)}")

    if "workspace" in tables:
        print("工作区（布局快照）:")
        for row in con.execute(
            "SELECT id, name, format_version, length(layout_json), updated_at_us FROM workspace"
        ):
            wid, wname, fmt, size, updated = row
            when = datetime.datetime.fromtimestamp(updated / 1_000_000)
            print(f"  id={wid} name={wname} version={fmt} layout_json={size} 字节 updated={when}")

    indexes = [
        row[0]
        for row in con.execute(
            "SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
    ]
    print(f"索引（{len(indexes)}）    : {indexes}")
    con.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
