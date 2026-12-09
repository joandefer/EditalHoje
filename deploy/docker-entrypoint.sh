#!/bin/sh
set -e

mkdir -p /var/data /app/data
chown -R node:node /var/data /app/data

exec su-exec node "$@"
