#!/usr/bin/env bash
# One-time host setup for RUNE4663. Idempotent; never prints secrets.
set -euo pipefail
id rune4663 >/dev/null 2>&1 || useradd --system --home /opt/rune4663 --shell /usr/sbin/nologin rune4663
for net in testnet mainnet; do
  install -d -o rune4663 -g rune4663 -m 750 /opt/rune4663/$net /opt/rune4663/$net/releases
  install -d -o root -g root -m 700 /opt/rune4663/$net/backups
done
echo "PORT=4801" > /opt/rune4663/testnet/ports.web
echo "PORT=4811" > /opt/rune4663/mainnet/ports.web

install -d -m 700 /root/.rune4663
PW=/root/.rune4663/db.env
if [ ! -f "$PW" ]; then
  umask 077
  { echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"; echo "TESTNET_DB_PASSWORD=$(openssl rand -hex 24)"; echo "MAINNET_DB_PASSWORD=$(openssl rand -hex 24)"; } > "$PW"
fi
set -a; . "$PW"; set +a

if ! docker inspect rune4663-db >/dev/null 2>&1; then
  docker volume create rune4663-pgdata >/dev/null
  docker run -d --name rune4663-db --restart unless-stopped \
    -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" -v rune4663-pgdata:/var/lib/postgresql/data \
    -p 127.0.0.1:56001:5432 --memory 384m postgres:17-alpine \
    -c shared_buffers=64MB -c max_connections=40 >/dev/null
  for i in $(seq 1 60); do docker exec rune4663-db pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
fi
# Separate role and database per network; each role owns only its own database.
for net in testnet mainnet; do
  var="$(echo $net | tr a-z A-Z)_DB_PASSWORD"; pw="${!var}"
  docker exec -i rune4663-db psql -U postgres -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'rune4663_$net') THEN CREATE ROLE rune4663_$net LOGIN PASSWORD '$pw'; END IF;
END \$\$;
SELECT 'CREATE DATABASE rune4663_$net OWNER rune4663_$net' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'rune4663_$net')\gexec
REVOKE ALL ON DATABASE rune4663_$net FROM PUBLIC;
GRANT CONNECT ON DATABASE rune4663_$net TO rune4663_$net;
SQL
done
cp /tmp/rune4663-infra/systemd/*.service /etc/systemd/system/
systemctl daemon-reload
install -m 750 /tmp/rune4663-infra/scripts/backup.sh /opt/rune4663/backup.sh
install -m 750 /tmp/rune4663-infra/scripts/release.sh /opt/rune4663/release.sh
install -m 750 /tmp/rune4663-infra/scripts/ci-gate.sh /opt/rune4663/ci-gate.sh
echo "33 3 * * * root /opt/rune4663/backup.sh testnet >> /var/log/rune4663-backup.log 2>&1" > /etc/cron.d/rune4663-backup
echo "setup ok"
