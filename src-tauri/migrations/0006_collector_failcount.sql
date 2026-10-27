-- 0006：采集失败计数（用于退避重试与告警）
--
-- 为什么要单独记：失败时不能傻等一个完整周期（比如 30 分钟后才重试），
-- 要按"连续失败次数"做退避：30s → 60s → 120s …，但不超过用户设的间隔。
ALTER TABLE collector ADD COLUMN fail_count INTEGER NOT NULL DEFAULT 0;