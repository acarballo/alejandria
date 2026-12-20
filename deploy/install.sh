#!/usr/bin/env bash
set -euo pipefail

# Instalador de Alejandría para LXC (Debian 13/12 / Ubuntu 24.04)
# Uso: sudo env SERVICE_UID=1000 SERVICE_GID=1000 ./deploy/install.sh
# Requiere que el repositorio esté clonado en APP_DIR (por defecto /srv/alejandria/app).
# Variables opcionales: SERVICE_UID (1000), SERVICE_GID (1000), ALEJANDRIA_VERSION (latest).

APP_DIR="${APP_DIR:-/srv/alejandria/app}"
DATA_DIR="${DATA_DIR:-/srv/alejandria}"
SERVICE_USER="${SERVICE_USER:-alejandria}"
SERVICE_UID="${SERVICE_UID:-1000}"
SERVICE_GID="${SERVICE_GID:-1000}"
ALEJANDRIA_VERSION="${ALEJANDRIA_VERSION:-latest}"
NODE_MAJOR="${NODE_MAJOR:-24}"
PNPM_VERSION="${PNPM_VERSION:-12.30.1}"
STEP=0
TOTAL_STEPS=10
CURRENT_STEP=""

if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then
  C_RESET=$'\033[0m'
  C_BLUE=$'\033[1;34m'
  C_GREEN=$'\033[1;32m'
  C_YELLOW=$'\033[1;33m'
  C_RED=$'\033[1;31m'
  C_BOLD=$'\033[1m'
else
  C_RESET=""
  C_BLUE=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
  C_BOLD=""
fi

msg_info() { printf '%s[INFO]%s %s\n' "$C_BLUE" "$C_RESET" "$*"; }
msg_ok() { printf '%s[OK]%s %s\n' "$C_GREEN" "$C_RESET" "$*"; }
msg_warn() { printf '%s[WARN]%s %s\n' "$C_YELLOW" "$C_RESET" "$*"; }
msg_error() { printf '%s[ERROR]%s %s\n' "$C_RED" "$C_RESET" "$*" >&2; }

run_service() {
  local home
  home="$(getent passwd "${SERVICE_USER}" 2>/dev/null | cut -d: -f6)"
  sudo -u "${SERVICE_USER}" env \
    HOME="${home:-/home/${SERVICE_USER}}" \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    "$@"
}

validate_service_ids() {
  if ! [[ "${SERVICE_UID}" =~ ^[1-9][0-9]*$ ]] || (( SERVICE_UID > 65533 )); then
    msg_error "SERVICE_UID no válido: ${SERVICE_UID}. Usa un UID entre 1 y 65533."
    exit 1
  fi

  if ! [[ "${SERVICE_GID}" =~ ^[1-9][0-9]*$ ]] || (( SERVICE_GID > 65533 )); then
    msg_error "SERVICE_GID no válido: ${SERVICE_GID}. Usa un GID entre 1 y 65533."
    exit 1
  fi
}

validate_deploy_version() {
  if ! [[ "${ALEJANDRIA_VERSION}" =~ ^(latest|main|edge|v[0-9]+\.[0-9]+\.[0-9]+)$ ]]; then
    msg_error "ALEJANDRIA_VERSION no válido: ${ALEJANDRIA_VERSION}."
    msg_error "Usa latest, main, edge o un tag vX.Y.Z."
    exit 1
  fi
}

prepare_service_account() {
  local existing_uid existing_gid existing_group_gid

  if id -u "${SERVICE_USER}" >/dev/null 2>&1; then
    existing_uid="$(id -u "${SERVICE_USER}")"
    existing_gid="$(id -g "${SERVICE_USER}")"

    if ! getent group "${SERVICE_USER}" >/dev/null 2>&1; then
      msg_error "El usuario ${SERVICE_USER} existe, pero el grupo ${SERVICE_USER} no."
      msg_error "Crea el grupo o elimina el usuario antes de continuar."
      exit 1
    fi

    if [[ "${existing_uid}" != "${SERVICE_UID}" || "${existing_gid}" != "${SERVICE_GID}" ]]; then
      msg_warn "El usuario ${SERVICE_USER} ya existe con UID/GID ${existing_uid}:${existing_gid}."
      msg_warn "Se conserva el UID/GID actual; no se modifica automáticamente."
    fi

    SERVICE_UID="${existing_uid}"
    SERVICE_GID="${existing_gid}"
    return 0
  fi

  if getent group "${SERVICE_USER}" >/dev/null 2>&1; then
    existing_group_gid="$(getent group "${SERVICE_USER}" | cut -d: -f3)"
    if [[ "${existing_group_gid}" != "${SERVICE_GID}" ]]; then
      msg_error "El grupo ${SERVICE_USER} ya existe con GID ${existing_group_gid}, distinto de ${SERVICE_GID}."
      msg_error "Define SERVICE_GID=${existing_group_gid} o elimina el grupo antes de continuar."
      exit 1
    fi
  else
    if getent group "${SERVICE_GID}" >/dev/null 2>&1; then
      msg_error "El GID ${SERVICE_GID} ya está ocupado por el grupo $(getent group "${SERVICE_GID}" | cut -d: -f1)."
      msg_error "Define SERVICE_GID con otro valor."
      exit 1
    fi
    groupadd --gid "${SERVICE_GID}" "${SERVICE_USER}"
  fi

  if getent passwd "${SERVICE_UID}" >/dev/null 2>&1; then
    msg_error "El UID ${SERVICE_UID} ya está ocupado por el usuario $(getent passwd "${SERVICE_UID}" | cut -d: -f1)."
    msg_error "Define SERVICE_UID con otro valor."
    exit 1
  fi

  useradd \
    --uid "${SERVICE_UID}" \
    --gid "${SERVICE_GID}" \
    --create-home \
    --shell /usr/sbin/nologin \
    "${SERVICE_USER}"
}

header() {
  printf '\n%s╭────────────────────────────────────────────╮%s\n' "$C_BLUE" "$C_RESET"
  printf '%s│%s  %sAlejandría · Instalador LXC%s               %s│%s\n' \
    "$C_BLUE" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_BLUE" "$C_RESET"
  printf '%s╰────────────────────────────────────────────╯%s\n\n' "$C_BLUE" "$C_RESET"
}

step() {
  STEP=$((STEP + 1))
  CURRENT_STEP="$*"
  printf '\n%s[%d/%d]%s %s\n' "$C_BLUE" "$STEP" "$TOTAL_STEPS" "$C_RESET" "$*"
}

on_error() {
  local code=$?
  if [[ -n "$CURRENT_STEP" ]]; then
    msg_error "Falló el paso: ${CURRENT_STEP} (código ${code})."
  fi
  exit "$code"
}

trap on_error ERR

if [[ "${EUID}" -ne 0 ]]; then
  msg_error "Este script debe ejecutarse como root (sudo)."
  exit 1
fi

if [[ ! -d "${APP_DIR}" ]]; then
  msg_error "No existe APP_DIR=${APP_DIR}. Clona el repositorio ahí antes de ejecutar."
  exit 1
fi

header

step "Instalando paquetes del sistema"
apt-get update
apt-get install -y --no-install-recommends \
  ca-certificates curl gnupg git build-essential python3 openssl \
  mariadb-server nginx sudo
msg_ok "Paquetes del sistema instalados."

step "Instalando Node.js ${NODE_MAJOR}"
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  apt-get install -y nodejs
fi
msg_ok "Node.js listo."

step "Habilitando pnpm con corepack"
corepack enable
COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack prepare "pnpm@${PNPM_VERSION}" --activate
msg_ok "pnpm ${PNPM_VERSION} activo."

step "Creando usuario y directorios"
validate_service_ids
prepare_service_account
mkdir -p "${DATA_DIR}/library" "${DATA_DIR}/import" "${DATA_DIR}/media" "${DATA_DIR}/config"
chown -R "${SERVICE_USER}:${SERVICE_USER}" "${DATA_DIR}"
msg_ok "Usuario ${SERVICE_USER} (${SERVICE_UID}:${SERVICE_GID}) y directorios preparados."

step "Preparando variables de entorno"
validate_deploy_version
if [[ ! -f "${APP_DIR}/.env" ]]; then
  cp "${APP_DIR}/.env.example" "${APP_DIR}/.env"
  sed -i \
    -e "s#^LIBRARY_DIR=.*#LIBRARY_DIR=\"${DATA_DIR}/library\"#" \
    -e "s#^IMPORT_DIR=.*#IMPORT_DIR=\"${DATA_DIR}/import\"#" \
    -e "s#^MEDIA_DIR=.*#MEDIA_DIR=\"${DATA_DIR}/media\"#" \
    -e "s#^SETTINGS_FILE=.*#SETTINGS_FILE=\"${DATA_DIR}/config/settings.json\"#" \
    -e "s#^JWT_SECRET=.*#JWT_SECRET=\"$(openssl rand -hex 32)\"#" \
    -e "s#^ADMIN_PASSWORD=.*#ADMIN_PASSWORD=\"$(openssl rand -hex 8)\"#" \
    -e "s#^NODE_ENV=.*#NODE_ENV=production#" \
    -e "s#^ALEJANDRIA_VERSION=.*#ALEJANDRIA_VERSION=\"${ALEJANDRIA_VERSION}\"#" \
    -e "s#localhost:3307#localhost:3306#" \
    "${APP_DIR}/.env"
  msg_warn "Revisa ${APP_DIR}/.env (usuario/contraseña de MariaDB)."
fi
msg_ok "Variables de entorno preparadas."

step "Configurando base de datos MariaDB"
DB_NAME="${DB_NAME:-alejandria}"
DB_USER="${DB_USER:-alejandria}"
DB_PASS="${DB_PASS:-alejandria}"
mariadb <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
SQL
msg_ok "Base de datos configurada."

step "Instalando dependencias y compilando"
chown -R "${SERVICE_USER}:${SERVICE_USER}" "${APP_DIR}"
cd "${APP_DIR}"
run_service pnpm install --frozen-lockfile
run_service pnpm --filter @alejandria/shared build
run_service pnpm --filter @alejandria/api prisma:generate
run_service pnpm --filter @alejandria/api prisma:deploy
run_service pnpm build
msg_ok "Aplicación compilada."

step "Instalando comando de actualización"
install -m 0755 "${APP_DIR}/deploy/alejandria-update.sh" /usr/local/bin/alejandria-update
ln -sf /usr/local/bin/alejandria-update /usr/local/bin/update
msg_ok "Comando de actualización instalado."

step "Instalando servicio systemd"
install -m 0644 "${APP_DIR}/deploy/systemd/alejandria-api.service" /etc/systemd/system/alejandria-api.service
systemctl daemon-reload
systemctl enable alejandria-api
systemctl restart alejandria-api
msg_ok "Servicio alejandria-api activo."

step "Configurando Nginx"
install -m 0644 "${APP_DIR}/deploy/nginx/alejandria.conf" /etc/nginx/sites-available/alejandria.conf
ln -sf /etc/nginx/sites-available/alejandria.conf /etc/nginx/sites-enabled/alejandria.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
msg_ok "Nginx configurado."

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
printf '\n'
msg_ok "Alejandría instalada correctamente."
if [[ -n "$IP" ]]; then
  printf '  Web:        http://%s/\n' "$IP"
  printf '  API:        http://%s/api/health\n' "$IP"
else
  printf '  Web:        http://<ip-del-lxc>/\n'
  printf '  API:        http://<ip-del-lxc>/api/health\n'
fi
printf '  Config:     %s/.env\n' "${APP_DIR}"
printf '  Versión:    %s\n' "${ALEJANDRIA_VERSION}"
printf '  Actualizar: sudo update\n'
printf '  Logs:       journalctl -u alejandria-api -f\n'
