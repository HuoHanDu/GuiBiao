-- 0004：采集结果表（P2）
--
-- 为什么单独一张表：采集器把外部数据抓回来之后要先落地，卡片再从本地读。
-- 这样"抓取"和"展示"彻底分开：
--   · 采集器失败了，卡片仍然显示上一次的数据（本地优先）
--   · 卡片永远不会因为外部接口抖动而白屏
--
-- payload_json 存一行的原始数据（键值对），source 标识是哪条采集来的。
CREATE TABLE collector_row (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  fetched_at_us INTEGER NOT NULL,
  created_at_us INTEGER NOT NULL,
  updated_at_us INTEGER NOT NULL,
  deleted_at_us INTEGER
);

CREATE INDEX idx_collector_row_source ON collector_row (source, deleted_at_us);