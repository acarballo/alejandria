#!/bin/sh
set -eu

cd /app/apps/api

echo "==> Aplicando migraciones de Prisma"
./node_modules/.bin/prisma migrate deploy

echo "==> Iniciando API"
exec node dist/main.js
