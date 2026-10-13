# deploy/ —— 同步管道（服务端零代码）

这里是 M0 的第 8 项：**对象存储 + 反向代理复用你已有的 HTTPS 域名**。

按 D-6，服务端**没有任何业务代码**：它只保管一个数据包（blob）+ 版本号。
冲突检测靠 S3 的 `If-Match` / ETag 条件写，判断逻辑在客户端（规格 §5.3 / §11.1）。

> **如果服务器上已经有 MinIO / S3 兼容存储**（规格附录 B 第 6 条要确认的就是这件事），
> **不要起这个 compose**——直接用现成的桶，把端点/桶名/AK/SK 填进客户端的同步设置即可。

---

## 三步跑起来

> **一键脚本**：`deploy/setup-server.sh` 把下面这些事全做完（**幂等**，可反复跑）——
> 起 MinIO、建桶与专用账号、写 nginx server 块、域名已解析就自动 `certbot` 签证书，
> 最后对端点做一次 SigV4 自检。**已在 tencent 服务器真跑通过**（`guibiao.huohandu.cn`）：
>
> ```bash
> scp deploy/setup-server.sh <server>:~ && ssh <server> 'bash ~/setup-server.sh guibiao.example.com'
> ```

手工步骤（脚本在做的事）：

```bash
cd deploy
cp .env.example .env          # 然后改：域名、两个账号、桶名
docker compose up -d          # 拉起 MinIO + 一次性初始化（建桶、建专用账号）
docker compose ps             # minio 应为 healthy，minio-init 应为 exited(0)
```

> ⚠️ **经 nginx 的 PUT 请走 HTTP/1.1**：nginx 1.18 在 HTTP/2 下转发带 body 的 PUT 会返回
> **405**（HTTP/1.1 同一请求 200，实测）。我们的客户端（Dart `package:http`）默认就是
> HTTP/1.1，不受影响；这条写给以后用别的客户端测的人。
>
> ⚠️ **nginx 版本差异**：片段用 `listen 443 ssl http2;`，它在 1.18 到 1.25+ 都能用；
> 别把 `listen ... ssl;` + `http2 on;` 混着写——`http2 on;` 要 **nginx ≥ 1.25**。

初始化服务做了三件事：建桶 → 建一个**只能读写这一个桶**的专用账号 →
打印 `init done: bucket=... user=...`。客户端用**专用账号**，root 账号只留在服务器上。

然后接入你已有的反代（二选一，都是**片段**，贴进现有配置即可）：

| 你用的 | 文件 | 要点 |
|---|---|---|
| Nginx | [proxy/nginx-guibiao.conf](proxy/nginx-guibiao.conf) | `proxy_set_header Host $http_host;` **不能省** |
| Caddy | [proxy/Caddyfile.snippet](proxy/Caddyfile.snippet) | `header_up Host {host}` **不能省** |

为什么 Host 这么要紧：**S3 的 SigV4 签名包含 Host 头**。反代一旦把 Host 改写成 `127.0.0.1:9000`，
服务端验签就会失败（`403 SignatureDoesNotMatch`），而报错信息不会告诉你"是 Host 被改了"。

---

## 客户端要填什么

| 字段 | 值 | 存在哪 |
|---|---|---|
| 端点 | `https://<你的子域名>` | 本地库的非敏感设置（`settings` 表） |
| 桶名 | `.env` 里的 `MINIO_BUCKET` | 同上 |
| Access Key / Secret Key | `.env` 里的 `GUIBIAO_ACCESS_KEY` / `GUIBIAO_SECRET_KEY` | **本机安全存储（Windows DPAPI）**，绝不入库、绝不入仓库 |

---

## 验证

```bash
docker compose config -q                    # 语法/变量校验，不需要守护进程
docker compose up -d && docker compose ps   # minio healthy / minio-init exited 0

# 端点连通性（会返回 403，因为没带签名——403 正说明请求到达了 S3 而不是反代默认页）
curl -sI https://<你的子域名>/<桶名>/guibiao-blob | head -3

# 条件写验证（curl ≥ 7.75 自带 SigV4）：
#   先 PUT 一次拿到 ETag，再用一个**过期**的 If-Match 去 PUT，应当收到
#   412 Precondition Failed（MinIO 的语义；规格里写的 409 是笔误，见 docs/open-questions.md E-1）
curl --aws-sigv4 "aws:amz:us-east-1:s3" --user "$AK:$SK" \
     -H "If-Match: 00000000000000000000000000000000" \
     -T ./some-file "https://<你的子域名>/<桶名>/guibiao-blob" -i
```

> ⚠️ 服务器所在区域（region）填什么：MinIO 不校验 region，客户端的 SigV4 用固定值即可，
> 但要**前后一致**（上面统一用 `us-east-1`）。

---

## 数据与回滚

- 数据在命名卷 `minio-data` 里。`docker compose down` **不删数据**；`down -v` **会删**——别手滑。
- 整个"备份"就是一个对象文件。换电脑＝客户端下载这个对象然后落库（M0 验收门之一）。
- 升级镜像前先 `mc mirror` 或直接备份卷。

## 安全（规格 §13）

- **单用户不等于不需要鉴权**：鉴权由 S3 的 SigV4 承担，专用账号只有单桶读写权限。
- MinIO 只绑 `127.0.0.1`，公网入口只有反代的 HTTPS；控制台不经公网暴露。
- 端到端加密**暂未启用**（M0 按"先留接口"实现，见 `docs/open-questions.md` OQ-7）；
  数据包是 JSON 明文，所以服务端**目前能读懂内容**。加密落地后这一条会变。
