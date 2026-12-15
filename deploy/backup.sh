#!/bin/sh
set -eu
umask 077
# روی مقصد مستقل؛ اگر وصل نیست، روی دیسک سرور نسخه نساز.
dest=/mnt/boomelk-backups
mountpoint -q "$dest" || exit 1
file="$dest/boomelk-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump -Fc -d kelid -f "$file.partial"
pg_restore --list "$file.partial" >/dev/null
mv "$file.partial" "$file"
