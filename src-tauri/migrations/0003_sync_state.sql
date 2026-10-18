-- 0003：同步进度（M2′）
--
-- **这张表不进数据包**（见 `src/core/sync/snapshot.ts` 的 UNSYNCED_TABLES）：
-- 它是"每台设备自己的账"——设备号、上次见到的远端 ETag、有没有未上传的改动。
-- 跟着数据包同步出去，会把另一台设备的进度覆盖掉（旧实现已经踩明这一点）。
--
-- 只有一行（id = 1）：单用户单机，没必要做成多行。

CREATE TABLE IF NOT EXISTS sync_state (
  id                INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  -- 首次同步时生成的设备号（uuid）。空串 = 还没生成过。
  device_id         TEXT    NOT NULL DEFAULT '',
  -- 上次见到的远端版本号（ETag）。NULL = 还没跟远端打过交道。
  remote_etag       TEXT,
  remote_version    INTEGER NOT NULL DEFAULT 0,
  local_version     INTEGER NOT NULL DEFAULT 0,
  -- 本地有没有"还没上传的改动"：0/1（SQLite 没有布尔）
  dirty             INTEGER NOT NULL DEFAULT 0,
  last_synced_at_us INTEGER
);

-- 直接把那一行建好，后面读写都不用管"表里有没有行"
INSERT OR IGNORE INTO sync_state (id) VALUES (1);
