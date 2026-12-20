# Despliegue de Alejandría

Para desplegar con Docker, consulta [`docs/docker.md`](docker.md).

## Opción A · Crear el LXC desde Proxmox VE

En el host Proxmox, como root:

```bash
ALEJANDRIA_REPO_URL="https://github.com/<usuario>/alejandria.git" \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/<usuario>/alejandria/main/deploy/proxmox/alejandria.sh)"
```

Crea un LXC Debian 13 sin privilegios, instala dependencias, clona el repositorio
y ejecuta `deploy/install.sh`. Variables opcionales: `CTID`, `CT_HOSTNAME`,
`CT_CORES` (2), `CT_RAM` (2048 MB), `CT_DISK` (8 GB), `CT_STORAGE` (`local-lvm`),
`CT_BRIDGE` (`vmbr0`), `DEBIAN_MAJOR` (13), `SERVICE_UID` (1000),
`SERVICE_GID` (1000), `ALEJANDRIA_VERSION` (`latest`) y `ALEJANDRIA_MODE`. Usa
`DEBIAN_MAJOR=12` para crear el contenedor sobre Debian 12. La plantilla se
selecciona automáticamente para la arquitectura del host (`amd64` o `arm64`).

El script abre un menú con instalación recomendada, configuración avanzada y
resumen. Usa `whiptail` si está disponible y cae a texto si no. Para ejecución
desatendida:

```bash
ALEJANDRIA_MODE=noninteractive \
ALEJANDRIA_REPO_URL="https://github.com/<usuario>/alejandria.git" \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/<usuario>/alejandria/main/deploy/proxmox/alejandria.sh)"
```

> El script es una plantilla autónoma inspirada en los scripts de
> community-scripts/ProxmoxVE. Requiere que el repositorio sea accesible por git.

## Opción B · Instalación manual en un LXC

```bash
# Dentro del LXC (Debian 13/12 / Ubuntu 24.04), como root
apt-get update && apt-get install -y git
git clone <repo> /srv/alejandria/app
sudo /srv/alejandria/app/deploy/install.sh
```

El instalador configura MariaDB, Node, pnpm, compila la app, instala el servicio
systemd `alejandria-api`, publica Nginx e instala los comandos de actualización.

Revisa `/srv/alejandria/app/.env` antes de usarlo en producción (usuario y
contraseña de MariaDB, `JWT_SECRET`, `ADMIN_PASSWORD`).

## Requisitos de Node y pnpm

Las instalaciones nuevas usan Node 24 LTS y pnpm 12.30.1 por defecto. Las
instalaciones LXC existentes pueden seguir funcionando con Node 22.18 o superior,
pero conviene actualizar a Node 24 LTS.

El instalador solo instala Node si no existe; no actualiza una versión anterior.
Para actualizar un LXC existente:

```bash
node --version
pnpm --version

# Si Node es anterior a 22.18, actualizar a Node 24 LTS
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs

# Actualizar pnpm
sudo corepack enable
sudo corepack prepare pnpm@12.30.1 --activate
pnpm --version
```

Después se puede ejecutar `sudo update` normalmente.

## Rutas de datos

| Ruta                                   | Contenido                        |
| -------------------------------------- | -------------------------------- |
| `/srv/alejandria/library`              | EPUB importados (biblioteca)     |
| `/srv/alejandria/import`               | Importación automática (watcher) |
| `/srv/alejandria/media`                | Portadas WebP                    |
| `/srv/alejandria/config/settings.json` | Rutas editables desde la UI      |
| `/srv/alejandria/app`                  | Código de la aplicación          |

Los EPUB que se dejan en `import` se procesan, se mueven a `library` y se
registran en la base de datos. Los duplicados se descartan.

Desde **Configuración** (`/admin/config`, solo admin) se pueden cambiar la carpeta de
la biblioteca y la de importación automática. El cambio se guarda en
`settings.json` y reinicia el watcher sin reiniciar el servicio. Cambiar la
carpeta de la biblioteca **no mueve** los libros ya importados: se siguen
sirviendo desde su ruta original.

## Usuario, UID/GID y mounts

El instalador crea el usuario y el grupo `alejandria` con **UID/GID 1000** por
defecto. Se puede cambiar antes de instalar:

```bash
sudo env SERVICE_UID=1001 SERVICE_GID=1001 ./deploy/install.sh
```

Verificación:

```bash
id alejandria
stat -c '%u:%g %n' /srv/alejandria/library /srv/alejandria/import /srv/alejandria/media
```

Si el usuario ya existe, el instalador **conserva su UID/GID** y muestra un
aviso; no lo cambia automáticamente. Para migrar una instalación existente hay
que parar el servicio, hacer copia de seguridad y ajustar usuario, grupo y
propietarios de los datos de forma coordinada.

### LXC no privilegiado y Proxmox

El script crea el contenedor como **unprivileged**. En un LXC de este tipo, el
UID 1000 del contenedor no equivale necesariamente al UID 1000 del host; con el
mapeo por defecto suele corresponder a `100000 + UID`.

Antes de asumir que un bind mount funcionará con UID/GID 1000, comprueba:

```bash
pct config <CTID>
ls -ln /ruta/del/host
```

Si el directorio del host está preparado para otro UID/GID, ajusta el
propietario del mount, el mapeo del contenedor o los `SERVICE_UID`/`SERVICE_GID`
de la instalación. No cambies solo el usuario del contenedor sin revisar los
permisos del host.

## Acceso a la API

En LXC, la API debe escuchar solo en loopback:

```dotenv
API_HOST=127.0.0.1
API_PORT=3000
```

Nginx sigue siendo el único punto de entrada. Las instalaciones nuevas lo usan
por defecto desde `.env.example`; en instalaciones existentes hay que añadir
`API_HOST` y reiniciar `alejandria-api`. Esto deja de permitir el acceso directo
al puerto `3000` desde la LAN.

Desde **Configuración → Sistema** se puede consultar el host/puerto configurado,
lanzar una comprobación básica de acceso y comprobar si hay una release nueva.
`APP_REPOSITORY` define el repositorio público consultado (por defecto
`acarballo/alejandria`). Si hay un consumidor externo usando el
`3000`, coordinad el cambio antes de aplicarlo.

## Actualización

Dentro del LXC:

```bash
sudo update                              # último tag vX.Y.Z
sudo env ALEJANDRIA_VERSION=v0.3.0 update # versión fija
sudo env ALEJANDRIA_VERSION=main update   # desarrollo
```

`ALEJANDRIA_VERSION` acepta `latest`, `main`, `edge` o un tag `vX.Y.Z`. La
versión elegida se guarda en `.env` y se reutiliza en siguientes actualizaciones.
La actualización comprueba que no haya cambios locales, hace `git fetch --tags`,
cambia al tag o a `main`, para `alejandria-api` y Nginx, instala dependencias,
aplica migraciones, compila, valida Nginx, arranca la API, espera
`/api/health` y vuelve a arrancar Nginx. Si algo falla, intenta restaurar los
servicios y muestra el estado de `alejandria-api`.

### Instalaciones anteriores a este flujo

El comando instalado en `/usr/local/bin/alejandria-update` no se actualiza solo
la primera vez. Después de actualizar el código, ejecuta una vez el script del
repositorio:

```bash
sudo /srv/alejandria/app/deploy/alejandria-update.sh
```

Ese script instala su nueva versión en `/usr/local/bin` y a partir de ahí se
puede seguir usando `sudo update`.

## Servicios

```bash
systemctl status alejandria-api
journalctl -u alejandria-api -f
systemctl reload nginx
```

- API: `http://<ip>/api` · salud en `/api/health`
- Web: `http://<ip>/`
- Portadas: `/media/...` (servidas por Nginx con caché inmutable)

## Copias de seguridad

Guarda:

- la base de datos (`mariadb-dump alejandria`),
- `/srv/alejandria/library`,
- `/srv/alejandria/media`,
- `/srv/alejandria/config/settings.json`,
- `/srv/alejandria/config/metadata-providers.json` (contiene tokens),
- `/srv/alejandria/app/.env`.

## Notas

- MariaDB se escucha solo en local; Nginx publica la app en el puerto 80.
- Si sirves la app por HTTPS, pon `COOKIE_SECURE="true"` en `.env`.
- Para enlaces absolutos de OPDS detrás de un dominio, define `PUBLIC_BASE_URL`
  con el origen público, sin barra final ni `/api`.
- Si `IMPORT_DIR` está en un bind mount/NFS/SMB y el watcher no recibe eventos,
  activa `IMPORT_USE_POLLING="true"` o usa **Escanear carpeta ahora** en
  **Configuración → Mantenimiento**.
- `MEDIA_DIR` (portadas) se configura en `.env`; el resto de rutas también se
  puede ajustar desde la UI.
