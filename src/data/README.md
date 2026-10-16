# src/data —— 持久化层（占位）

**放什么**：SQLite 访问、迁移、仓储。**整个项目只有这一层碰数据库**（`docs/00-需求与方案.md` §8）。
**绝对不要放**：UI 逻辑、领域规则。

约定（`CONTEXT.md`）：时间列一律 `INTEGER` 微秒、列名以 `_us` 结尾；表名单数 `snake_case`；
软删除三件套 `created_at_us` / `updated_at_us` / `deleted_at_us`。

现状：空。第 2 步（SQLite 落地）开始往这里放东西。
