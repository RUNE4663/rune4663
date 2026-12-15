#!/usr/bin/env bash
# Forced command for the CI deploy key: the only thing it can do is hand a release tarball (stdin) to release.sh.
set -euo pipefail
read -r cmd net sha extra <<< "${SSH_ORIGINAL_COMMAND:-}"
if [ "$cmd" != release ] || [ -n "${extra:-}" ] || [[ ! "$net" =~ ^(testnet|mainnet)$ ]] || [[ ! "$sha" =~ ^[0-9a-f]{12}$ ]]; then
  echo "denied"; exit 1
fi
f=$(mktemp /tmp/rune4663-release-XXXXXX.tgz)
trap 'rm -f "$f"' EXIT
head -c 300000000 > "$f"
exec 9>/run/lock/rune4663-release.lock
flock -w 600 9
/opt/rune4663/release.sh "$net" "$f" "$sha"
