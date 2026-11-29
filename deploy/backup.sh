#!/bin/sh
# 每 24 小时用 pg_dump 备份一次（自定义格式，可用 pg_restore 恢复），并清理过期备份
set -u
while true; do
  file="/backups/raku-$(date +%Y%m%d-%H%M%S).dump"
  if pg_dump -Fc -f "$file"; then
    echo "backup ok: $file ($(du -h "$file" | cut -f1))"
  else
    echo "backup FAILED" >&2
    rm -f "$file"
  fi
  find /backups -name 'raku-*.dump' -mtime +"$BACKUP_KEEP_DAYS" -delete
  sleep 86400
done
