-- 0002_workspace.sql —— 布局落库（第 4 步）
--
-- 规格 §4.1：整棵格子树序列化成 JSON 存本地表（带 version），读不懂就回退默认布局。
-- 表形状顺带为"多套工作区"（§12 问题 3）留了位置：一张表多行、is_active 标记当前那套。
-- 但**本轮只写一行**（id = 'default'）——多套工作区的交互等那个问题定了再说。
--
-- 纪律：迁移只增不改。

CREATE TABLE IF NOT EXISTS workspace (
  id             TEXT    NOT NULL,
  created_at_us  INTEGER NOT NULL,
  updated_at_us  INTEGER NOT NULL,
  deleted_at_us  INTEGER NULL,
  name           TEXT    NOT NULL,
  layout_json    TEXT    NOT NULL,
  format_version INTEGER NOT NULL,
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_active ON workspace (is_active, deleted_at_us);
