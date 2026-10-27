-- 0005：采集器（P2 第三步：内核定时）
--
-- 和"卡片里的采集器脚本"的分工：
--   · 表里的 collector 是**内核**按计划执行的（关掉窗口、切到后台都继续跑）；
--   · 卡片里的 role=collector 是**界面活着时**跑的临时抓取。
-- 内核这份只需要"抓一个 URL"，不需要 JS 运行时——安全面小得多。
CREATE TABLE collector (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  -- 只允许一个主机（比数组简单，也更容易让人一眼看懂"它能连哪"）
  allow_host TEXT NOT NULL,
  -- 抓回来的数据写进 collector_row 时用的来源标识
  source TEXT NOT NULL,
  interval_seconds INTEGER NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  next_run_at_us INTEGER NOT NULL,
  last_run_at_us INTEGER,
  last_status TEXT,
  last_rows INTEGER,
  created_at_us INTEGER NOT NULL,
  updated_at_us INTEGER NOT NULL,
  deleted_at_us INTEGER
);

CREATE INDEX idx_collector_due ON collector (enabled, next_run_at_us, deleted_at_us);

-- 每次运行的记录（成功/失败/耗时/行数）——界面上"上次什么时候成功"就靠它
CREATE TABLE collector_run (
  id TEXT PRIMARY KEY,
  collector_id TEXT NOT NULL,
  started_at_us INTEGER NOT NULL,
  finished_at_us INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  rows_written INTEGER NOT NULL DEFAULT 0,
  message TEXT,
  created_at_us INTEGER NOT NULL,
  updated_at_us INTEGER NOT NULL,
  deleted_at_us INTEGER
);

CREATE INDEX idx_collector_run ON collector_run (collector_id, started_at_us);