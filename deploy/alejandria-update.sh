#!/usr/bin/env bash
set -euo pipefail

# Actualiza Alejandría desde la consola del LXC.
# Uso: sudo update
# Versión: sudo env ALEJANDRIA_VERSION=v0.3.0 update
#          sudo env ALEJANDRIA_VERSION=main update

APP_DIR="${APP_DIR:-/srv/alejandria/app}"
SERVICE_USER="${SERVICE_USER:-alejandria}"
SERVICE_NAME="${SERVICE_NAME:-alejandria-api}"
ENV_FILE="${APP_DIR}/.env"
UPDATE_SCRIPT="/usr/local/bin/alejandria-update"
SERVICES_STOPPED=0

if [[ "${EUID}" -ne 0 ]]; then
  echo "Ejecuta este script como root: sudo update" >&2
  exit 1
fi

if [[ ! -d "${APP_DIR}" ]]; then
  echo "No existe APP_DIR=${APP_DIR}" >&2
  exit 1
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "No existe ${ENV_FILE}" >&2
  exit 1
fi

if [[ ! -d "${APP_DIR}/.git" ]]; then
  echo "${APP_DIR} no es un repositorio git." >&2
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

validate_version() {
  if ! [[ "${ALEJANDRIA_VERSION}" =~ ^(latest|main|edge|v[0-9]+\.[0-9]+\.[0-9]+)$ ]]; then
    echo "ALEJANDRIA_VERSION no válido: ${ALEJANDRIA_VERSION}." >&2
    echo "Usa latest, main, edge o un tag vX.Y.Z." >&2
    exit 1
  fi
}

set_env_version() {
  local value="$1"
  if grep -q '^ALEJANDRIA_VERSION=' "${ENV_FILE}"; then
    sed -i "s#^ALEJANDRIA_VERSION=.*#ALEJANDRIA_VERSION=\"${value}\"#" "${ENV_FILE}"
  else
    printf '\nALEJANDRIA_VERSION="%s"\n' "${value}" >>"${ENV_FILE}"
  fi
}

install_update_script() {
  install -m 0755 "${APP_DIR}/deploy/alejandria-update.sh" "${UPDATE_SCRIPT}.new"
  mv -f "${UPDATE_SCRIPT}.new" "${UPDATE_SCRIPT}"
  ln -sf "${UPDATE_SCRIPT}" /usr/local/bin/update
}

stop_services() {
  echo "==> Parando servicios"
  systemctl stop "${SERVICE_NAME}" 2>/dev/null || true
  systemctl stop nginx 2>/dev/null || true
  SERVICES_STOPPED=1
}

wait_for_api() {
  for _ in $(seq 1 30); do
    if curl -fsS --max-time 2 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done

  echo "La API no responde en /api/health después de 30 segundos." >&2
  systemctl status "${SERVICE_NAME}" --no-pager >&2 || true
  journalctl -u "${SERVICE_NAME}" -n 50 --no-pager >&2 || true
  return 1
}

start_services() {
  echo "==> Validando Nginx"
  nginx -t

  echo "==> Arrancando API"
  systemctl start "${SERVICE_NAME}"
  wait_for_api

  echo "==> Arrancando Nginx"
  systemctl start nginx
  curl -fsS --max-time 5 http://127.0.0.1/api/health >/dev/null
}

cleanup_on_error() {
  local code=$?
  set +e

  if [[ "${SERVICES_STOPPED}" -eq 1 ]]; then
    echo "==> Error durante la actualización; intentando restaurar servicios." >&2
    nginx -t >/dev/null 2>&1 && systemctl start nginx >/dev/null 2>&1
    systemctl start "${SERVICE_NAME}" >/dev/null 2>&1 || true
  fi

  exit "${code}"
}

trap cleanup_on_error ERR

if [[ -z "${ALEJANDRIA_VERSION:-}" ]]; then
  ALEJANDRIA_VERSION="$(
    sed -n 's/^ALEJANDRIA_VERSION=//p' "${ENV_FILE}" |
      tail -n 1 |
      tr -d '"' |
      tr -d '\r'
  )"
fi
ALEJANDRIA_VERSION="${ALEJANDRIA_VERSION:-latest}"
validate_version

echo "==> Comprobando cambios locales"
if [[ -n "$(run git -C "${APP_DIR}" status --porcelain)" ]]; then
  echo "Hay cambios locales en ${APP_DIR}. Haz commit, guárdalos o descártalos antes de actualizar." >&2
  exit 1
fi

echo "==> Obteniendo tags"
run git -C "${APP_DIR}" fetch --tags --prune origin

case "${ALEJANDRIA_VERSION}" in
  latest)
    TARGET_REF="$(
      run git -C "${APP_DIR}" tag --list 'v*' |
        grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' |
        sort -V |
        tail -n 1 || true
    )"
    ;;
  main | edge)
    TARGET_REF="main"
    ;;
  *)
    TARGET_REF="${ALEJANDRIA_VERSION}"
    ;;
esac

if [[ -z "${TARGET_REF}" ]]; then
  echo "No se encontró ningún tag estable vX.Y.Z." >&2
  exit 1
fi

if [[ "${TARGET_REF}" == "main" ]]; then
  echo "==> Desplegando main"
  run git -C "${APP_DIR}" checkout -B main origin/main
else
  echo "==> Desplegando ${TARGET_REF}"
  if ! run git -C "${APP_DIR}" rev-parse -q --verify "refs/tags/${TARGET_REF}" >/dev/null; then
    echo "El tag ${TARGET_REF} no existe en ${APP_DIR}." >&2
    exit 1
  fi
  run git -C "${APP_DIR}" checkout --detach "${TARGET_REF}"
fi

stop_services
cd "${APP_DIR}"

echo "==> Instalando dependencias"
run pnpm install --frozen-lockfile

echo "==> Compilando"
run pnpm --filter @alejandria/shared build
run pnpm --filter @alejandria/api prisma:generate
run pnpm --filter @alejandria/api prisma:deploy
run pnpm build

set_env_version "${ALEJANDRIA_VERSION}"
install_update_script

start_services

echo "==> Alejandría actualizada correctamente (${TARGET_REF})."
