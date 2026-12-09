#!/usr/bin/env bash
set -euo pipefail

# Actualiza un despliegue Docker desde un tag de release.
# Uso: ./deploy/docker/update.sh
#      ALEJANDRIA_VERSION=v0.3.0 ./deploy/docker/update.sh
#      ALEJANDRIA_VERSION=main ./deploy/docker/update.sh

ROOT_DIR="${ROOT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
ENV_FILE="${ENV_FILE:-${ROOT_DIR}/docker.env}"

cd "${ROOT_DIR}"

if [[ ! -d .git ]]; then
  echo "Ejecuta este script desde un clon git de Alejandría." >&2
  exit 1
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "No existe ${ENV_FILE}. Copia docker.env.example y configúralo." >&2
  exit 1
fi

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
    sed -i "s#^ALEJANDRIA_VERSION=.*#ALEJANDRIA_VERSION=${value}#" "${ENV_FILE}"
  else
    printf '\nALEJANDRIA_VERSION=%s\n' "${value}" >>"${ENV_FILE}"
  fi
}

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
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Hay cambios locales en el repositorio. Haz commit o guárdalos antes de actualizar." >&2
  exit 1
fi

echo "==> Obteniendo tags"
git fetch --tags --prune origin

case "${ALEJANDRIA_VERSION}" in
  latest)
    TARGET_REF="$(
      git tag --list 'v*' |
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
  git checkout -B main origin/main
else
  echo "==> Desplegando ${TARGET_REF}"
  if ! git rev-parse -q --verify "refs/tags/${TARGET_REF}" >/dev/null; then
    echo "El tag ${TARGET_REF} no existe." >&2
    exit 1
  fi
  git checkout --detach "${TARGET_REF}"
fi

set_env_version "${ALEJANDRIA_VERSION}"

echo "==> Reconstruyendo contenedores"
docker compose --env-file "${ENV_FILE}" up -d --build

echo "==> Alejandría actualizada correctamente (${TARGET_REF})."
