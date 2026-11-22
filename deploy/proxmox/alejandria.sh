#!/usr/bin/env bash
set -euo pipefail

# Crea un LXC en Proxmox VE e instala Alejandría.
#
# Uso (en el host Proxmox, como root):
#   ALEJANDRIA_REPO_URL="https://github.com/usuario/alejandria.git" \
#     bash -c "$(curl -fsSL https://raw.githubusercontent.com/usuario/alejandria/main/deploy/proxmox/alejandria.sh)"
#
# Variables opcionales:
#   CTID, CT_HOSTNAME, CT_CORES, CT_RAM, CT_DISK, CT_STORAGE, CT_BRIDGE,
#   CT_TEMPLATE_STORAGE, ALEJANDRIA_REPO_URL

APP="Alejandria"
CTID="${CTID:-$(pvesh get /cluster/nextid)}"
CT_HOSTNAME="${CT_HOSTNAME:-alejandria}"
CT_CORES="${CT_CORES:-2}"
CT_RAM="${CT_RAM:-2048}"
CT_DISK="${CT_DISK:-8}"
CT_STORAGE="${CT_STORAGE:-local-lvm}"
CT_BRIDGE="${CT_BRIDGE:-vmbr0}"
CT_TEMPLATE_STORAGE="${CT_TEMPLATE_STORAGE:-local}"
REPO_URL="${ALEJANDRIA_REPO_URL:-}"
APP_DIR="/srv/alejandria/app"

msg() { echo -e "\e[1;34m[INFO]\e[0m $*"; }
ok() { echo -e "\e[1;32m[OK]\e[0m $*"; }
err() { echo -e "\e[1;31m[ERROR]\e[0m $*" >&2; }

if [[ "${EUID}" -ne 0 ]]; then
  err "Ejecuta como root en el host Proxmox."
  exit 1
fi

if ! command -v pct >/dev/null 2>&1; then
  err "No parece un host Proxmox VE (falta el comando pct)."
  exit 1
fi

if [[ -z "${REPO_URL}" ]]; then
  err "Define ALEJANDRIA_REPO_URL con la URL del repositorio git de Alejandría."
  exit 1
fi

msg "Buscando plantilla Debian 12"
pveam update >/dev/null 2>&1 || true
TEMPLATE_NAME="$(pveam available --section system | awk '/debian-12-standard/{print $2}' | sort -V | tail -1)"
if [[ -z "${TEMPLATE_NAME}" ]]; then
  err "No se encontró ninguna plantilla debian-12-standard."
  exit 1
fi

if ! pveam list "${CT_TEMPLATE_STORAGE}" | grep -q "${TEMPLATE_NAME}"; then
  msg "Descargando ${TEMPLATE_NAME}"
  pveam download "${CT_TEMPLATE_STORAGE}" "${TEMPLATE_NAME}"
fi

TEMPLATE="${CT_TEMPLATE_STORAGE}:vztmpl/${TEMPLATE_NAME}"

msg "Creando contenedor ${CTID} (${CT_HOSTNAME})"
pct create "${CTID}" "${TEMPLATE}" \
  --hostname "${CT_HOSTNAME}" \
  --cores "${CT_CORES}" \
  --memory "${CT_RAM}" \
  --rootfs "${CT_STORAGE}:${CT_DISK}" \
  --net0 "name=eth0,bridge=${CT_BRIDGE},ip=dhcp" \
  --unprivileged 1 \
  --features nesting=1 \
  --onboot 1

pct start "${CTID}"

msg "Esperando a que el contenedor tenga red"
for _ in $(seq 1 30); do
  if pct exec "${CTID}" -- ip -4 addr show eth0 2>/dev/null | grep -q "inet "; then
    break
  fi
  sleep 2
done

msg "Instalando dependencias básicas"
pct exec "${CTID}" -- bash -c \
  "apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git"

msg "Clonando Alejandría"
pct exec "${CTID}" -- mkdir -p /srv/alejandria
pct exec "${CTID}" -- git clone "${REPO_URL}" "${APP_DIR}"

msg "Ejecutando instalador"
pct exec "${CTID}" -- bash "${APP_DIR}/deploy/install.sh"

IP="$(pct exec "${CTID}" -- hostname -I | awk '{print $1}')"
ok "${APP} instalada en el contenedor ${CTID}."
echo "   Web:       http://${IP}/"
echo "   Actualizar: pct exec ${CTID} -- update"
