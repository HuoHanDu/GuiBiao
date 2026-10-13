#!/usr/bin/env bash
# 圭表同步管道 · 服务器一键安装/检查脚本（幂等，可反复跑）
#
# 做四件事：
#   1. 起 MinIO（docker compose，只绑回环）+ 建桶 + 建单桶专用账号
#   2. 写 nginx server 块（保留原始 Host —— SigV4 签名依赖它）
#   3. 若域名已解析 → 用 certbot 申请证书并替换临时自签证书
#   4. 自检：直连 MinIO 与经 nginx 各打一次 SigV4 请求
#
# 用法：
#   scp deploy/setup-server.sh <server>:~ && ssh <server> 'bash ~/setup-server.sh guibiao.example.com'
#
# 前置：Docker + compose、nginx、curl ≥7.75（--aws-sigv4）、可选 certbot。
set -euo pipefail

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "用法: bash setup-server.sh <子域名>   例：guibiao.example.com" >&2
  exit 2
fi

BASE_DIR="$HOME/guibiao-deploy"
mkdir -p "$BASE_DIR"
cd "$BASE_DIR"

echo "=== [1/5] 凭据与端口 ==="
API_PORT=$(grep -E '^MINIO_API_PORT=' .env 2>/dev/null | cut -d= -f2 || true)
API_PORT="${API_PORT:-9010}"
if [ ! -f .env ]; then
  ROOT_PW=$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 28)
  APP_SK=$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 36)
  cat > .env <<EOF
GUIBIAO_DOMAIN=$DOMAIN
MINIO_ROOT_USER=guibiao-admin
MINIO_ROOT_PASSWORD=$ROOT_PW
GUIBIAO_ACCESS_KEY=guibiao-app
GUIBIAO_SECRET_KEY=$APP_SK
MINIO_BUCKET=guibiao
MINIO_API_PORT=$API_PORT
MINIO_CONSOLE_PORT=9011
MINIO_IMAGE_TAG=RELEASE.2024-12-18T13-15-44Z
MC_IMAGE_TAG=latest
EOF
  chmod 600 .env
  echo ".env 已生成（600）"
else
  echo ".env 已存在，沿用"
fi

if [ ! -f docker-compose.yml ]; then
  echo "缺少 docker-compose.yml —— 请把 deploy/docker-compose.yml 一起放到 $BASE_DIR" >&2
  exit 2
fi

echo "=== [2/5] 起 MinIO ==="
docker compose up -d
sleep 8
docker compose ps --format '{{.Name}} | {{.Status}}'
# 等 init 完成（建桶 + 专用账号）
for _ in $(seq 1 30); do
  state=$(docker inspect -f '{{.State.Status}}' guibiao-minio-init 2>/dev/null || echo missing)
  [ "$state" = "exited" ] && break
  sleep 2
done
echo "init 结果：$(docker inspect -f '{{.State.ExitCode}}' guibiao-minio-init 2>/dev/null || echo '?')（0 = 成功）"

echo "=== [3/5] nginx server 块 ==="
sudo mkdir -p /etc/ssl/guibiao-tmp
if [ ! -f /etc/ssl/guibiao-tmp/fullchain.pem ]; then
  sudo openssl req -x509 -nodes -newkey rsa:2048 -days 30 \
    -keyout /etc/ssl/guibiao-tmp/privkey.pem \
    -out /etc/ssl/guibiao-tmp/fullchain.pem -subj "/CN=$DOMAIN" 2>/dev/null
fi

TMP_CONF=$(mktemp)
cat > "$TMP_CONF" <<NGINXEOF
# $DOMAIN - 圭表同步管道（MinIO S3 API）-> 127.0.0.1:$API_PORT
# 注意：`listen 443 ssl http2;` 是兼容老 nginx 的写法（nginx ≥1.25 才支持独立的 `http2 on;`）
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    location /.well-known/acme-challenge/ { root /var/www/html; default_type "text/plain"; try_files \$uri =404; }
    location / { return 301 https://\$host\$request_uri; }
}
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $DOMAIN;

    # TODO(certbot): 证书签下来后由 certbot --nginx 替换为 /etc/letsencrypt/live/... 两条
    ssl_certificate     /etc/ssl/guibiao-tmp/fullchain.pem;
    ssl_certificate_key /etc/ssl/guibiao-tmp/privkey.pem;

    client_max_body_size 0;

    location / {
        proxy_pass http://127.0.0.1:$API_PORT;
        proxy_http_version 1.1;
        # ⚠️ 必须保留原始 Host：SigV4 签名包含 Host，改写会让 S3 返回 403 SignatureDoesNotMatch
        proxy_set_header Host \$http_host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Connection "";
        chunked_transfer_encoding off;
        proxy_connect_timeout 60s;
        proxy_send_timeout    300s;
        proxy_read_timeout    300s;
        proxy_buffering off;
        proxy_request_buffering off;
    }
    location /minio-console/ { return 404; }
}
NGINXEOF
sudo cp "$TMP_CONF" "/etc/nginx/sites-available/$DOMAIN"
sudo ln -sf "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
rm -f "$TMP_CONF"
sudo nginx -t
sudo systemctl reload nginx
echo "nginx 已 reload"

echo "=== [4/5] 证书 ==="
if getent hosts "$DOMAIN" >/dev/null; then
  if command -v certbot >/dev/null; then
    # --nginx 会自动改写 server 块里的证书路径并配置续期
    sudo certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos \
      --register-unsafely-without-email --redirect || \
      echo "certbot 申请失败（先看域名是否已解析到本机、80 端口是否可达）"
  else
    echo "没装 certbot，跳过（临时自签证书仍可用，但客户端会报证书错误）"
  fi
else
  echo "⚠️ $DOMAIN 还没解析到本机 —— 跳过证书，先用临时自签证书"
  echo "   解析后重跑本脚本即可自动签证书"
fi

echo "=== [5/5] 自检（SigV4 打在端点上） ==="
AK=$(grep ^GUIBIAO_ACCESS_KEY .env | cut -d= -f2)
SK=$(grep ^GUIBIAO_SECRET_KEY .env | cut -d= -f2)
BUCKET=$(grep ^MINIO_BUCKET .env | cut -d= -f2)
echo "probe" > /tmp/guibiao-probe.txt
echo "--- 直连 MinIO（HTTP/1.1） ---"
curl -s --http1.1 --aws-sigv4 "aws:amz:us-east-1:s3" --user "$AK:$SK" \
  -T /tmp/guibiao-probe.txt "http://127.0.0.1:$API_PORT/$BUCKET/setup-probe.txt" \
  -o /dev/null -w 'HTTP %{http_code}\n'
echo "--- 经 nginx（--resolve 伪造 DNS；证书没签下来时加 -k） ---"
curl -sk --http1.1 --resolve "$DOMAIN:443:127.0.0.1" --aws-sigv4 "aws:amz:us-east-1:s3" \
  --user "$AK:$SK" -T /tmp/guibiao-probe.txt "https://$DOMAIN/$BUCKET/setup-probe.txt" \
  -o /dev/null -w 'HTTP %{http_code}\n'

echo
echo "完成。客户端同步设置填："
echo "  端点   https://$DOMAIN"
echo "  桶名   $BUCKET"
echo "  AK/SK  见 $BASE_DIR/.env（GUIBIAO_ACCESS_KEY / GUIBIAO_SECRET_KEY）"
echo "提示：经 nginx 的 PUT 请用 HTTP/1.1。nginx 1.18 在 HTTP/2 下转发带 body 的 PUT 会返回 405（实测）。"
