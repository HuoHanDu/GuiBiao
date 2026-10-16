-- 0001_init.sql —— 圭表的第一个 schema 版本（第 2 步）
--
-- 命名约定（CONTEXT.md）：表和列一律 snake_case，**表名用单数**（area / task / event / component）。
--   注：docs/10-Tauri-学习路线.md 第 2 步里写的是复数（areas/tasks/…），那是旧 Flutter 版的写法，
--   以 CONTEXT.md 的命名约定为准；这个冲突已记进规格 §12 问题 9。
-- 时间一律存**整数微秒**（列名以 _us 结尾）——旧项目教训：ISO 文本的字典序不等于时间序。
-- 软删除三件套：created_at_us / updated_at_us / deleted_at_us，NULL = 未删除。
--
-- 纪律：迁移文件**只增不改**。要改结构，就新增 0002_xxx.sql，永远不回头改这个文件。

CREATE TABLE IF NOT EXISTS area (
  id            TEXT    NOT NULL,
  created_at_us INTEGER NOT NULL,
  updated_at_us INTEGER NOT NULL,
  deleted_at_us INTEGER NULL,
  name          TEXT    NOT NULL,
  color_argb    INTEGER NULL,
  sort_key      INTEGER NOT NULL DEFAULT 0,
  is_default    INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS task (
  id              TEXT    NOT NULL,
  created_at_us   INTEGER NOT NULL,
  updated_at_us   INTEGER NOT NULL,
  deleted_at_us   INTEGER NULL,
  title           TEXT    NOT NULL,
  area_id         TEXT    NULL,   -- 空 = 收集箱（规格 §7：领域可空）
  due_at_us       INTEGER NULL,
  estimate_min    INTEGER NULL,
  is_hard         INTEGER NOT NULL DEFAULT 0 CHECK (is_hard IN (0, 1)),
  priority        INTEGER NOT NULL DEFAULT 0,
  completed_at_us INTEGER NULL,
  note            TEXT    NULL,
  sort_key        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS event (
  id            TEXT    NOT NULL,
  created_at_us INTEGER NOT NULL,
  updated_at_us INTEGER NOT NULL,
  deleted_at_us INTEGER NULL,
  title         TEXT    NOT NULL,
  start_at_us   INTEGER NOT NULL,
  end_at_us     INTEGER NOT NULL,
  area_id       TEXT    NULL,
  location      TEXT    NULL,
  is_hard       INTEGER NOT NULL DEFAULT 0 CHECK (is_hard IN (0, 1)),
  note          TEXT    NULL,
  PRIMARY KEY (id)
);

-- 组件定义（规格 §5.2）：组件是**数据**，不是代码；props / data 绑定 / 样式覆盖存 JSON 文本。
CREATE TABLE IF NOT EXISTS component (
  id            TEXT    NOT NULL,
  created_at_us INTEGER NOT NULL,
  updated_at_us INTEGER NOT NULL,
  deleted_at_us INTEGER NULL,
  type          TEXT    NOT NULL,
  title         TEXT    NULL,
  props_json    TEXT    NOT NULL DEFAULT '{}',
  data_json     TEXT    NOT NULL DEFAULT '[]',
  style_json    TEXT    NULL,
  version       INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS setting (
  key           TEXT    NOT NULL,
  value         TEXT    NOT NULL,
  updated_at_us INTEGER NOT NULL,
  PRIMARY KEY (key)
);

-- 索引：软删除几乎每个查询都要带 deleted_at_us IS NULL，值得单独建
CREATE INDEX IF NOT EXISTS idx_area_deleted  ON area (deleted_at_us);
CREATE INDEX IF NOT EXISTS idx_task_deleted  ON task (deleted_at_us);
CREATE INDEX IF NOT EXISTS idx_task_due_at   ON task (due_at_us);
CREATE INDEX IF NOT EXISTS idx_event_range   ON event (start_at_us, end_at_us);
CREATE INDEX IF NOT EXISTS idx_event_deleted ON event (deleted_at_us);
