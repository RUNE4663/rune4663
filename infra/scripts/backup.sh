#!/usr/bin/env bash
# Nightly pg_dump per network, 14 days kept.
set -euo pipefail
net="$1"; dir=/opt/rune4663/$net/backups
docker exec rune4663-db pg_dump -U postgres -Fc "rune4663_$net" > "$dir/rune4663_$net-$(date +%F).dump"
find "$dir" -name '*.dump' -mtime +14 -delete
echo "$(date -Is) backup $net ok $(du -h "$dir/rune4663_$net-$(date +%F).dump" | cut -f1)"
