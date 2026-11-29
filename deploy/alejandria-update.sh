#!/usr/bin/env bash
set -euo pipefail

# Actualiza Alejandría desde la consola del LXC.
# Uso: sudo update   (o sudo alejandria-update)

APP_DIR="${APP_DIR:-/srv/alejandria/app}"
SERVICE_USER="${SERVICE_USER:-alejandria}"
SERVICE_NAME="${SERVICE_NAME:-alejandria-api}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Ejecuta este script como root: sudo update" >&2
  exit 1
fi

if [[ ! -d "${APP_DIR}" ]]; then
  echo "No existe APP_DIR=${APP_DIR}" >&2
  exit 1
fi

if [[ ! -f "${APP_DIR}/.env" ]]; then
  echo "No existe ${APP_DIR}/.env" >&2
  exit 1
fi

run() {
  local home
  home="$(getent passwd "${SERVICE_USER}" 2>/dev/null | cut -d: -f6)"
  sudo -u "${SERVICE_USER}" env \
    HOME="${home:-/home/${SERVICE_USER}}" \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    "$@"
}

echo "==> Actualizando código"
if [[ -d "${APP_DIR}/.git" ]]; then
  run git -C "${APP_DIR}" pull --ff-only
else
  echo "   ${APP_DIR} no es un repositorio git; se omite git pull."
fi

cd "${APP_DIR}"

echo "==> Instalando dependencias"
run pnpm install --frozen-lockfile

echo "==> Compilando"
run pnpm --filter @alejandria/shared build
run pnpm --filter @alejandria/api prisma:generate
run pnpm --filter @alejandria/api prisma:deploy
run pnpm build

echo "==> Reiniciando servicios"
systemctl restart "${SERVICE_NAME}"
systemctl reload nginx 2>/dev/null || true

echo "==> Alejandría actualizada correctamente."
