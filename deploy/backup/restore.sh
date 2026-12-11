#!/usr/bin/env bash
# Restores a backup made by backup.sh, REPLACING the current data of the database.
#
#   MODE=docker COMPOSE_DIR=/opt/esclerosismedicion deploy/backup/restore.sh <archive> --yes
#   MODE=local  MONGO_URI='mongodb://…' deploy/backup/restore.sh <archive> --yes
#
# Stop the API first (docker compose stop backend / pm2 stop esclerosismedicion-api) and start it
# again afterwards. Procedure and checks: docs/DESPLIEGUE.md.
set -euo pipefail

MODE="${MODE:-docker}"
COMPOSE_DIR="${COMPOSE_DIR:-/opt/esclerosismedicion}"
archive="${1:-}"

if [ -z "$archive" ] || [ ! -s "$archive" ]; then
  echo "Usage: $0 <archive.gz> --yes" >&2
  exit 2
fi
if [ "${2:-}" != "--yes" ]; then
  echo "This replaces the current data with $archive. Repeat the command with --yes to go on." >&2
  exit 2
fi

case "$MODE" in
  docker)
    (cd "$COMPOSE_DIR" && docker compose exec -T mongo sh -c \
      'mongorestore --quiet --archive --gzip --drop --nsInclude "$MONGO_INITDB_DATABASE.*" \
         --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" \
         --authenticationDatabase admin') < "$archive"
    ;;
  local)
    : "${MONGO_URI:?set MONGO_URI}"
    mongorestore --quiet --archive="$archive" --gzip --drop --uri="$MONGO_URI"
    ;;
  *)
    echo "MODE must be docker or local" >&2
    exit 2
    ;;
esac
echo "Restored from $archive. Start the API again and check /api/health."
