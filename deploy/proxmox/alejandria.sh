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
#   CT_TEMPLATE_STORAGE, DEBIAN_MAJOR, ALEJANDRIA_MODE, ALEJANDRIA_REPO_URL,
#   SERVICE_UID (1000), SERVICE_GID (1000), ALEJANDRIA_VERSION (latest)
#
# ALEJANDRIA_MODE puede ser: interactive, default, advanced o noninteractive.

APP="Alejandria"
CTID="${CTID:-}"
CT_HOSTNAME="${CT_HOSTNAME:-alejandria}"
CT_CORES="${CT_CORES:-2}"
CT_RAM="${CT_RAM:-2048}"
CT_DISK="${CT_DISK:-8}"
CT_STORAGE="${CT_STORAGE:-local-lvm}"
CT_BRIDGE="${CT_BRIDGE:-vmbr0}"
CT_TEMPLATE_STORAGE="${CT_TEMPLATE_STORAGE:-local}"
DEBIAN_MAJOR="${DEBIAN_MAJOR:-13}"
SERVICE_UID="${SERVICE_UID:-1000}"
SERVICE_GID="${SERVICE_GID:-1000}"
ALEJANDRIA_VERSION="${ALEJANDRIA_VERSION:-latest}"
HOST_ARCH="$(dpkg --print-architecture 2>/dev/null || true)"
REPO_URL="${ALEJANDRIA_REPO_URL:-}"
MODE="${ALEJANDRIA_MODE:-interactive}"
APP_DIR="/srv/alejandria/app"
HAS_WHIPTAIL=0
STEP=0
TOTAL_STEPS=6
CURRENT_STEP=""
STORAGE_CHOICE=""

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

header() {
  printf '\n%s╭────────────────────────────────────────────╮%s\n' "$C_BLUE" "$C_RESET"
  printf '%s│%s  %sAlejandría · Instalador Proxmox VE%s        %s│%s\n' \
    "$C_BLUE" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_BLUE" "$C_RESET"
  printf '%s│%s  Biblioteca personal de ePubs              %s│%s\n' \
    "$C_BLUE" "$C_RESET" "$C_BLUE" "$C_RESET"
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
    printf 'Revisa la salida anterior y vuelve a ejecutar el instalador.\n' >&2
  fi
  exit "$code"
}

trap on_error ERR

if [[ "${EUID}" -ne 0 ]]; then
  msg_error "Ejecuta como root en el host Proxmox."
  exit 1
fi

if ! command -v pct >/dev/null 2>&1; then
  msg_error "No parece un host Proxmox VE (falta el comando pct)."
  exit 1
fi

if [[ -z "$HOST_ARCH" ]]; then
  case "$(uname -m)" in
    x86_64 | amd64) HOST_ARCH="amd64" ;;
    aarch64 | arm64) HOST_ARCH="arm64" ;;
  esac
fi

if [[ "$HOST_ARCH" != "amd64" && "$HOST_ARCH" != "arm64" ]]; then
  msg_error "Arquitectura no soportada: ${HOST_ARCH:-desconocida}. Se esperaba amd64 o arm64."
  exit 1
fi

if [[ -z "$REPO_URL" ]]; then
  msg_error "Define ALEJANDRIA_REPO_URL con la URL del repositorio git de Alejandría."
  exit 1
fi

case "$MODE" in
  interactive | default | advanced | noninteractive) ;;
  *)
    msg_error "ALEJANDRIA_MODE no válido: ${MODE}. Usa interactive, default, advanced o noninteractive."
    exit 1
    ;;
esac

if [[ ! -t 0 || ! -t 1 ]]; then
  if [[ "$MODE" != "noninteractive" ]]; then
    msg_warn "No hay terminal interactiva; se usan los valores por defecto."
    MODE="noninteractive"
  fi
fi

if [[ -z "$CTID" ]]; then
  CTID="$(pvesh get /cluster/nextid)"
fi

ensure_whiptail() {
  if command -v whiptail >/dev/null 2>&1; then
    HAS_WHIPTAIL=1
    return 0
  fi

  if [[ "$MODE" == "noninteractive" || ! -t 0 ]]; then
    return 0
  fi

  msg_warn "whiptail no está instalado; se usará el menú de texto si no se puede instalar."
  if command -v apt-get >/dev/null 2>&1; then
    if apt-get update -qq >/dev/null 2>&1 &&
      apt-get install -y --no-install-recommends whiptail >/dev/null 2>&1; then
      HAS_WHIPTAIL=1
      msg_ok "whiptail instalado."
    else
      msg_warn "No se pudo instalar whiptail; continúo con el menú de texto."
    fi
  fi
  return 0
}

wt() {
  whiptail --backtitle "Alejandría · Proxmox VE" "$@"
}

choose_mode() {
  local choice

  if ((HAS_WHIPTAIL)); then
    choice="$(wt --title "Instalación de Alejandría" \
      --ok-button "Seleccionar" --cancel-button "Salir" \
      --menu "\nElige cómo quieres instalar Alejandría:\n" \
      20 72 6 \
      "default" "Instalación recomendada (Debian ${DEBIAN_MAJOR}, 2 CPU, 2 GB RAM, 8 GB)" \
      "advanced" "Configuración avanzada (recursos, storage, red y repositorio)" \
      "exit" "Salir" \
      3>&1 1>&2 2>&3)" || exit 0
    MODE="$choice"
    return
  fi

  printf '%s\n' "Opciones de instalación:" \
    "  1) Instalación recomendada" \
    "  2) Configuración avanzada" \
    "  3) Salir"
  read -r -p "Selecciona [1-3]: " choice

  case "$choice" in
    1) MODE="default" ;;
    2) MODE="advanced" ;;
    3 | "") exit 0 ;;
    *)
      msg_error "Opción no válida."
      exit 1
      ;;
  esac
}

choose_debian() {
  local choice

  if ((HAS_WHIPTAIL)); then
    choice="$(wt --title "Versión de Debian" \
      --menu "\nSelecciona la versión base del contenedor:\n" 14 64 2 \
      "13" "Debian 13 (recomendado)" \
      "12" "Debian 12" \
      3>&1 1>&2 2>&3)" || exit 0
    DEBIAN_MAJOR="$choice"
    return
  fi

  printf 'Versión de Debian [13/12] [%s]: ' "$DEBIAN_MAJOR"
  read -r choice
  DEBIAN_MAJOR="${choice:-$DEBIAN_MAJOR}"
}

list_storage() {
  local content="$1"
  pvesm status -content "$content" 2>/dev/null | awk 'NR > 1 { print $1 }'
}

choose_storage() {
  local content="$1"
  local current="$2"
  local label="$3"
  local -a options=()
  mapfile -t options < <(list_storage "$content")

  if ((${#options[@]} == 0)); then
    msg_warn "No se encontraron storages con contenido ${content}; mantengo ${current}."
    STORAGE_CHOICE="$current"
    return
  fi

  if ((${#options[@]} == 1)); then
    STORAGE_CHOICE="${options[0]}"
    return
  fi

  local choice
  if ((HAS_WHIPTAIL)); then
    local -a menu=()
    local option
    for option in "${options[@]}"; do
      menu+=("$option" " ")
    done
    choice="$(wt --title "$label" \
      --default-item "$current" \
      --menu "\nSelecciona el storage:\n" 18 64 10 \
      "${menu[@]}" \
      3>&1 1>&2 2>&3)" || exit 0
    STORAGE_CHOICE="$choice"
    return
  fi

  printf '%s\n' "Storages disponibles para ${label}:"
  local index=1
  local option
  for option in "${options[@]}"; do
    printf '  %d) %s\n' "$index" "$option"
    index=$((index + 1))
  done
  read -r -p "Selecciona storage [${current}]: " choice
  if [[ -n "$choice" && "$choice" =~ ^[0-9]+$ ]]; then
    STORAGE_CHOICE="${options[$((choice - 1))]}"
  else
    STORAGE_CHOICE="${choice:-$current}"
  fi
}

advanced_settings() {
  choose_debian
  choose_storage rootdir "$CT_STORAGE" "Storage del contenedor"
  CT_STORAGE="$STORAGE_CHOICE"
  choose_storage vztmpl "$CT_TEMPLATE_STORAGE" "Storage de plantillas"
  CT_TEMPLATE_STORAGE="$STORAGE_CHOICE"

  if ((HAS_WHIPTAIL)); then
    local values
    values="$(wt --title "Configuración avanzada" \
      --ok-button "Continuar" --cancel-button "Cancelar" \
      --form "\nAjusta los parámetros del contenedor. Deja el repositorio tal cual o indica tu fork:\n" \
      23 82 9 \
      "CTID:" 1 1 "$CTID" 1 20 14 0 \
      "Hostname:" 2 1 "$CT_HOSTNAME" 2 20 30 0 \
      "CPU:" 3 1 "$CT_CORES" 3 20 8 0 \
      "RAM MB:" 4 1 "$CT_RAM" 4 20 10 0 \
      "Disco GB:" 5 1 "$CT_DISK" 5 20 10 0 \
      "Bridge:" 6 1 "$CT_BRIDGE" 6 20 22 0 \
      "Repo URL:" 7 1 "$REPO_URL" 7 20 55 0 \
      3>&1 1>&2 2>&3)" || exit 0

    local -a form=()
    mapfile -t form <<< "$values"
    CTID="${form[0]:-$CTID}"
    CT_HOSTNAME="${form[1]:-$CT_HOSTNAME}"
    CT_CORES="${form[2]:-$CT_CORES}"
    CT_RAM="${form[3]:-$CT_RAM}"
    CT_DISK="${form[4]:-$CT_DISK}"
    CT_BRIDGE="${form[5]:-$CT_BRIDGE}"
    REPO_URL="${form[6]:-$REPO_URL}"
    return
  fi

  local value
  read -r -p "CTID [${CTID}]: " value; CTID="${value:-$CTID}"
  read -r -p "Hostname [${CT_HOSTNAME}]: " value; CT_HOSTNAME="${value:-$CT_HOSTNAME}"
  read -r -p "CPU [${CT_CORES}]: " value; CT_CORES="${value:-$CT_CORES}"
  read -r -p "RAM MB [${CT_RAM}]: " value; CT_RAM="${value:-$CT_RAM}"
  read -r -p "Disco GB [${CT_DISK}]: " value; CT_DISK="${value:-$CT_DISK}"
  read -r -p "Bridge [${CT_BRIDGE}]: " value; CT_BRIDGE="${value:-$CT_BRIDGE}"
  read -r -p "Repo URL [${REPO_URL}]: " value; REPO_URL="${value:-$REPO_URL}"
}

validate_config() {
  if ! [[ "$CTID" =~ ^[0-9]+$ ]]; then
    msg_error "CTID no válido: ${CTID}"
    exit 1
  fi
  if pct status "$CTID" >/dev/null 2>&1; then
    msg_error "El CTID ${CTID} ya existe."
    exit 1
  fi
  if ! [[ "$CT_HOSTNAME" =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$ ]]; then
    msg_error "Hostname no válido: ${CT_HOSTNAME}"
    exit 1
  fi
  if ! [[ "$CT_CORES" =~ ^[0-9]+$ ]] || ((CT_CORES < 1)); then
    msg_error "CPU no válido: ${CT_CORES}"
    exit 1
  fi
  if ! [[ "$CT_RAM" =~ ^[0-9]+$ ]] || ((CT_RAM < 256)); then
    msg_error "RAM no válida: ${CT_RAM}"
    exit 1
  fi
  if ! [[ "$CT_DISK" =~ ^[0-9]+$ ]] || ((CT_DISK < 1)); then
    msg_error "Disco no válido: ${CT_DISK}"
    exit 1
  fi
  if [[ -z "$CT_BRIDGE" || -z "$REPO_URL" ]]; then
    msg_error "Bridge y repositorio son obligatorios."
    exit 1
  fi
  if ! [[ "$SERVICE_UID" =~ ^[1-9][0-9]*$ ]] || (( SERVICE_UID > 65533 )); then
    msg_error "SERVICE_UID no válido: ${SERVICE_UID}. Usa un UID entre 1 y 65533."
    exit 1
  fi
  if ! [[ "$SERVICE_GID" =~ ^[1-9][0-9]*$ ]] || (( SERVICE_GID > 65533 )); then
    msg_error "SERVICE_GID no válido: ${SERVICE_GID}. Usa un GID entre 1 y 65533."
    exit 1
  fi
  if ! [[ "$ALEJANDRIA_VERSION" =~ ^(latest|main|edge|v[0-9]+\.[0-9]+\.[0-9]+)$ ]]; then
    msg_error "ALEJANDRIA_VERSION no válido: ${ALEJANDRIA_VERSION}."
    msg_error "Usa latest, main, edge o un tag vX.Y.Z."
    exit 1
  fi
}

resolve_target_ref() {
  local latest

  case "$ALEJANDRIA_VERSION" in
    main | edge)
      printf 'main'
      ;;
    latest)
      latest="$(pct exec "$CTID" -- git ls-remote --tags --refs "$REPO_URL" 'refs/tags/v*' |
        awk -F/ '{print $NF}' |
        grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' |
        sort -V |
        tail -n 1 || true)"

      if [[ -z "$latest" ]]; then
        msg_error "No se encontró ningún tag estable vX.Y.Z en ${REPO_URL}."
        exit 1
      fi
      printf '%s' "$latest"
      ;;
    v*)
      if ! pct exec "$CTID" -- git ls-remote --tags --refs "$REPO_URL" \
        "refs/tags/${ALEJANDRIA_VERSION}" | grep -q .; then
        msg_error "El tag ${ALEJANDRIA_VERSION} no existe en ${REPO_URL}."
        exit 1
      fi
      printf '%s' "$ALEJANDRIA_VERSION"
      ;;
  esac
}

summary() {
  cat <<EOF
Contenedor:     ${CTID} (${CT_HOSTNAME})
Sistema:        Debian ${DEBIAN_MAJOR} (${HOST_ARCH})
Recursos:       ${CT_CORES} CPU · ${CT_RAM} MB RAM · ${CT_DISK} GB disco
Storage:        ${CT_STORAGE} (contenedor) · ${CT_TEMPLATE_STORAGE} (plantillas)
Red:            ${CT_BRIDGE} · DHCP
Servicio:       alejandria (${SERVICE_UID}:${SERVICE_GID})
Versión:        ${ALEJANDRIA_VERSION}
Repositorio:    ${REPO_URL}
EOF
}

confirm_install() {
  printf '\n%sResumen de instalación%s\n' "$C_BOLD" "$C_RESET"
  summary

  if [[ "$MODE" == "noninteractive" ]]; then
    return 0
  fi

  local answer
  if ((HAS_WHIPTAIL)); then
    if ! wt --title "Confirmar instalación" \
      --yesno "$(summary)\n\n¿Crear el contenedor y continuar?" \
      22 78 --yes-button "Crear" --no-button "Cancelar"; then
      msg_warn "Instalación cancelada."
      exit 0
    fi
    return 0
  fi

  read -r -p "¿Crear el contenedor y continuar? [S/n]: " answer
  case "${answer,,}" in
    "" | s | si | y | yes) ;;
    *)
      msg_warn "Instalación cancelada."
      exit 0
      ;;
  esac
}

header
ensure_whiptail

if [[ "$MODE" == "interactive" ]]; then
  choose_mode
fi

if [[ "$MODE" == "exit" ]]; then
  exit 0
fi

if [[ "$MODE" == "advanced" ]]; then
  advanced_settings
fi

validate_config
confirm_install

step "Preparando plantilla Debian ${DEBIAN_MAJOR}"
pveam update >/dev/null 2>&1 || true
TEMPLATE_NAME="$(pveam available --section system \
  | awk -v pattern="debian-${DEBIAN_MAJOR}-standard" \
        -v arch="_${HOST_ARCH}." \
        'index($2, pattern) == 1 && index($2, arch) > 0 {print $2}' \
  | sort -V | tail -1)"
if [[ -z "$TEMPLATE_NAME" ]]; then
  msg_error "No se encontró ninguna plantilla debian-${DEBIAN_MAJOR}-standard para ${HOST_ARCH}."
  msg_error "Ejecuta 'pveam update' o revisa 'pveam available --section system'."
  exit 1
fi

if ! pveam list "$CT_TEMPLATE_STORAGE" | grep -q "$TEMPLATE_NAME"; then
  msg_info "Descargando ${TEMPLATE_NAME}"
  pveam download "$CT_TEMPLATE_STORAGE" "$TEMPLATE_NAME"
fi

TEMPLATE="${CT_TEMPLATE_STORAGE}:vztmpl/${TEMPLATE_NAME}"
msg_ok "Plantilla lista: ${TEMPLATE_NAME}"

step "Creando contenedor ${CTID} (${CT_HOSTNAME})"
pct create "$CTID" "$TEMPLATE" \
  --hostname "$CT_HOSTNAME" \
  --cores "$CT_CORES" \
  --memory "$CT_RAM" \
  --rootfs "${CT_STORAGE}:${CT_DISK}" \
  --net0 "name=eth0,bridge=${CT_BRIDGE},ip=dhcp" \
  --unprivileged 1 \
  --features nesting=1 \
  --onboot 1
pct start "$CTID"
msg_ok "Contenedor iniciado."

step "Esperando a que el contenedor tenga red"
for _ in $(seq 1 30); do
  if pct exec "$CTID" -- ip -4 addr show eth0 2>/dev/null | grep -q "inet "; then
    break
  fi
  sleep 2
done
msg_ok "Red disponible."

step "Instalando dependencias básicas"
pct exec "$CTID" -- bash -c \
  "apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git"
msg_ok "Dependencias instaladas."

step "Clonando Alejandría"
TARGET_REF="$(resolve_target_ref)"
pct exec "$CTID" -- mkdir -p /srv/alejandria
pct exec "$CTID" -- git clone --branch "$TARGET_REF" "$REPO_URL" "$APP_DIR"
msg_ok "Repositorio clonado en ${TARGET_REF}."

step "Ejecutando instalador"
pct exec "$CTID" -- env \
  SERVICE_UID="${SERVICE_UID}" \
  SERVICE_GID="${SERVICE_GID}" \
  ALEJANDRIA_VERSION="${ALEJANDRIA_VERSION}" \
  bash "${APP_DIR}/deploy/install.sh"

IP="$(pct exec "$CTID" -- hostname -I | awk '{print $1}')"
echo
msg_ok "${APP} instalada en el contenedor ${CTID}."
cat <<EOF
  Web:       http://${IP}/
  API:       http://${IP}/api/health
  Config:    /srv/alejandria/app/.env
  Usuario:   alejandria (${SERVICE_UID}:${SERVICE_GID})
  Versión:   ${TARGET_REF}
  Actualizar: pct exec ${CTID} -- update
EOF
