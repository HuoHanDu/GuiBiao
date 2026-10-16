# src/data —— 持久化层（占位）

**放什么**：SQLite 访问、迁移、仓储。**整个项目只有这一层碰数据库**（`docs/00-需求与方案.md` §8）。
**绝对不要放**：UI 逻辑、领域规则。

约定（`CONTEXT.md`）：时间列一律 `INTEGER` 微秒、列名以 `_us` 结尾；表名单数 `snake_case`；
软删除三件套 `created_at_us` / `updated_at_us` / `deleted_at_us`。

现状（第 5 步）：`bindings.ts`——把组件的 `data` 声明解析成值。
**"组件不查库"这条纪律的落点就是这一层**：只有它碰 shell（进而碰 SQLite/Rust），
组件（`src/ui/components`）拿到的只是 `ResolvedBinding`，因此没法绕过声明去查库。
