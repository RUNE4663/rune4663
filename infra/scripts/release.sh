#!/usr/bin/env bash
# Activates a CI-built release: unpack, migrate, switch symlink, restart, health check, roll back on failure.
set -euo pipefail
net="$1"; tarball="$2"; sha="$3"
base=/opt/rune4663/$net; rel=$base/releases/$sha
[ "$net" = testnet ] || [ "$net" = mainnet ] || { echo "bad network"; exit 1; }
install -d -o rune4663 -g rune4663 "$rel"
tar -xzf "$tarball" -C "$rel"
chown -R rune4663:rune4663 "$rel"
# The release must target this network's chain.
want=$([ "$net" = mainnet ] && echo 4663 || echo 46630)
got=$(node -e "console.log(require('$rel/indexer/deployment.json').chainId)")
[ "$got" = "$want" ] || { echo "release chain $got does not match $net"; exit 1; }
prev=""; [ -L "$base/current" ] && prev=$(readlink -f "$base/current")
set -a; . "$base/.env"; set +a
(cd "$rel/db" && npx -y prisma@7.10.1 migrate deploy)
ln -sfn "$rel" "$base/current"
systemctl enable --quiet "rune4663-web@$net" "rune4663-indexer@$net"
systemctl restart "rune4663-web@$net" "rune4663-indexer@$net"
port=$(cut -d= -f2 "$base/ports.web")
for i in $(seq 1 30); do
  # Web, database and RPC must be up; the indexer may still be catching up on a first release.
  body=$(curl -s "http://127.0.0.1:$port/api/health" || true)
  code=$(echo "$body" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(j.checks.database.ok&&j.checks.rpc.ok?"ok":"down")}catch{console.log("down")}})')
  [ "$code" = ok ] && { echo "release $sha live on $net"; ls -1dt $base/releases/* | tail -n +4 | xargs -r rm -rf; exit 0; }
  sleep 2
done
echo "health check failed ($code); rolling back"
[ -n "$prev" ] && ln -sfn "$prev" "$base/current" && systemctl restart "rune4663-web@$net" "rune4663-indexer@$net"
exit 1
