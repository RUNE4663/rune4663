#!/usr/bin/env bash
# Packs a built tree into one release tarball: standalone web, bundled indexer, migrations.
# Usage: package-release.sh <testnet|mainnet|local> <out.tgz>   (run after `pnpm build` for that network)
set -euo pipefail
net="$1"; out="$2"
case "$net" in
  mainnet) file=rhMainnet ;;
  testnet) file=rhTestnet ;;
  local) file=localhost ;;
  *) echo "bad network"; exit 1 ;;
esac
dep="packages/contracts/deployments/$file.json"
[ -f "$dep" ] || { echo "no deployment for $net"; exit 1; }
stage=$(mktemp -d)
mkdir -p "$stage/web" "$stage/indexer" "$stage/db"
cp -R apps/web/.next/standalone/. "$stage/web/"
cp -R apps/web/.next/static "$stage/web/apps/web/.next/static"
cp -R apps/web/public "$stage/web/apps/web/public"
pnpm --filter @rune4663/indexer bundle >/dev/null
cp services/indexer/dist/indexer.mjs "$stage/indexer/"
cp "$dep" "$stage/indexer/deployment.json"
cp -R packages/db/prisma "$stage/db/prisma"
cp infra/release/prisma.config.mjs "$stage/db/"
tar -czf "$out" -C "$stage" .
rm -rf "$stage"
echo "$out $(du -h "$out" | cut -f1)"
