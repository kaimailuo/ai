#!/bin/sh
set -eu
umask 077
cd /opt/modeldock-sub2api
mkdir -p backups
stamp=$(date -u +%Y%m%dT%H%M%SZ)
database="backups/database-${stamp}.dump"
config="backups/config-${stamp}.tar.gz"
trap 'rm -f "${database}.partial" "${config}.partial"' EXIT
docker compose --env-file .env -f compose.yaml exec -T postgres pg_dump -U sub2api -d sub2api -Fc > "${database}.partial"
mv "${database}.partial" "$database"
# 不复制运行中的 PostgreSQL 数据目录，使用一致性的逻辑备份。
tar --exclude=data/logs -czf "${config}.partial" .env admin-access.json compose.yaml data nginx letsencrypt
mv "${config}.partial" "$config"
sha256sum "$database" "$config" > "backups/backup-${stamp}.sha256"
find backups -maxdepth 1 -type f -name 'database-*.dump' -mtime +7 -delete
find backups -maxdepth 1 -type f -name 'config-*.tar.gz' -mtime +7 -delete
find backups -maxdepth 1 -type f -name 'backup-*.sha256' -mtime +7 -delete
