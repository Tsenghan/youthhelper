#!/bin/sh
set -eu

DATA_PATH="${DATA_DIR:-/app/data}"

mkdir -p "$DATA_PATH" "$DATA_PATH/backups"

if [ "$(id -u)" = "0" ]; then
  if ! su -s /bin/sh node -c "test -w \"$DATA_PATH\" && test -w \"$DATA_PATH/backups\"" 2>/dev/null; then
    chown -R node:node "$DATA_PATH"
  fi
  exec su -s /bin/sh node -c 'exec "$0" "$@"' -- "$@"
fi

exec "$@"
