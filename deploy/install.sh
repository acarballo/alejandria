#!/usr/bin/env bash
set -euo pipefail

# Instalador de Alejandría para LXC (Debian 12 / Ubuntu 24.04)
# Uso: sudo ./deploy/install.sh
# Requiere que el repositorio esté clonado en APP_DIR (por defecto /srv/alejandria/app).

APP_DIR="${APP_DIR:-/srv/alejandria/app}"
DATA_DIR="${DATA_DIR:-/srv/alejandria}"
SERVICE_USER="${SERVICE_USER:-alejandria}"
NODE_MAJOR="${NODE_MAJOR:-22}"
PNPM_VERSION="${PNPM_VERSION:-9.15.4}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Este script debe ejecutarse como root (sudo)." >&2
  exit 1
fi

if [[ ! -d "${APP_DIR}" ]]; then
  echo "No existe APP_DIR=${APP_DIR}. Clona el repositorio ahí antes de ejecutar." >&2
  exit 1
fi

echo "==> Instalando paquetes del sistema"
apt-get update
apt-get install -y --no-install-recommends \
  ca-certificates curl gnupg git build-essential python3 openssl \
  mariadb-server nginx sudo

echo "==> Instalando Node.js ${NODE_MAJOR}"
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  apt-get install -y nodejs
fi

echo "==> Habilitando pnpm con corepack"
corepack enable
corepack prepare "pnpm@${PNPM_VERSION}" --activate

echo "==> Creando usuario y directorios"
if ! id -u "${SERVICE_USER}" >/dev/null 2>&1; then
  useradd --system --create-home --shell /usr/sbin/nologin "${SERVICE_USER}"
fi
mkdir -p "${DATA_DIR}/library" "${DATA_DIR}/import" "${DATA_DIR}/media" "${DATA_DIR}/config"
chown -R "${SERVICE_USER}:${SERVICE_USER}" "${DATA_DIR}"

echo "==> Preparando variables de entorno"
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
    -e "s#localhost:3307#localhost:3306#" \
    "${APP_DIR}/.env"
  echo "   Revisa ${APP_DIR}/.env (usuario/contraseña de MariaDB)."
fi

echo "==> Configurando base de datos MariaDB"
DB_NAME="${DB_NAME:-alejandria}"
DB_USER="${DB_USER:-alejandria}"
DB_PASS="${DB_PASS:-alejandria}"
mariadb <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
SQL

echo "==> Instalando dependencias y compilando"
chown -R "${SERVICE_USER}:${SERVICE_USER}" "${APP_DIR}"
cd "${APP_DIR}"
sudo -u "${SERVICE_USER}" pnpm install --frozen-lockfile
sudo -u "${SERVICE_USER}" pnpm --filter @alejandria/shared build
sudo -u "${SERVICE_USER}" pnpm --filter @alejandria/api prisma:generate
sudo -u "${SERVICE_USER}" pnpm --filter @alejandria/api prisma:deploy
sudo -u "${SERVICE_USER}" pnpm build

echo "==> Instalando comando de actualización"
install -m 0755 "${APP_DIR}/deploy/alejandria-update.sh" /usr/local/bin/alejandria-update
ln -sf /usr/local/bin/alejandria-update /usr/local/bin/update

echo "==> Instalando servicio systemd"
install -m 0644 "${APP_DIR}/deploy/systemd/alejandria-api.service" /etc/systemd/system/alejandria-api.service
systemctl daemon-reload
systemctl enable alejandria-api
systemctl restart alejandria-api

echo "==> Configurando Nginx"
install -m 0644 "${APP_DIR}/deploy/nginx/alejandria.conf" /etc/nginx/sites-available/alejandria.conf
ln -sf /etc/nginx/sites-available/alejandria.conf /etc/nginx/sites-enabled/alejandria.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo "==> Listo."
echo "   API:    http://<ip-del-lxc>/api/health"
echo "   Web:    http://<ip-del-lxc>/"
echo "   Logs:   journalctl -u alejandria-api -f"
