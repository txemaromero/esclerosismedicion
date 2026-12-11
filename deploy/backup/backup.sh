#!/usr/bin/env bash
# Backup of the esclerosismedicion database (mongodump, compressed archive) with retention.
# Works with the Docker stack (MODE=docker, default) or a classic install (MODE=local).
#
#   MODE=docker COMPOSE_DIR=/opt/esclerosismedicion deploy/backup/backup.sh
#   MODE=local  MONGO_URI='mongodb://user:pass@127.0.0.1:27017/esclerosismedicion?authSource=esclerosismedicion' deploy/backup/backup.sh
#
# Schedule it daily (cron, see docs/DESPLIEGUE.md). The archives hold health data: keep them inside
# the hospital, readable only by root, and copy them to the hospital's backup system.
set -euo pipefail

MODE="${MODE:-docker}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/esclerosismedicion}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
COMPOSE_DIR="${COMPOSE_DIR:-/opt/esclerosismedicion}"

umask 077
mkdir -p "$BACKUP_DIR"
stamp="$(date +%Y%m%d-%H%M%S)"
file="$BACKUP_DIR/esclerosismedicion-$stamp.archive.gz"

case "$MODE" in
  docker)
    # Inside the mongo container, with the root account of its own environment.
    (cd "$COMPOSE_DIR" && docker compose exec -T mongo sh -c \
      'mongodump --quiet --archive --gzip --db "$MONGO_INITDB_DATABASE" \
         --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" \
         --authenticationDatabase admin') > "$file.part"
    ;;
  local)
    : "${MONGO_URI:?set MONGO_URI (read-only or application account)}"
    mongodump --quiet --archive="$file.part" --gzip --uri="$MONGO_URI"
    ;;
  *)
    echo "MODE must be docker or local" >&2
    exit 2
    ;;
esac

# An empty or truncated archive must not replace a good one.
if [ ! -s "$file.part" ]; then
  rm -f "$file.part"
  echo "The backup is empty: nothing saved" >&2
  exit 1
fi
mv "$file.part" "$file"
find "$BACKUP_DIR" -name 'esclerosismedicion-*.archive.gz' -type f -mtime +"$RETENTION_DAYS" -delete
echo "Backup saved: $file"
