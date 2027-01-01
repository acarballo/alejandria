# Alejandría

Gestor de biblioteca personal de ePubs, cliente-servidor.

- **Frontend:** Svelte 5 + SvelteKit (SPA estática) + Vite + TypeScript.
- **Backend:** Node.js + NestJS + Prisma.
- **Base de datos:** MariaDB 11.
- **Visor:** epub.js (cliente).
- **Despliegue:** LXC (Debian/Ubuntu) con systemd + Nginx.

## Estructura

```
alejandria/
├─ apps/
│  ├─ api/          # API REST (NestJS + Prisma)
│  └─ web/          # SPA (SvelteKit)
├─ packages/
│  └─ shared/       # Tipos y DTOs compartidos
├─ deploy/          # systemd, Nginx e instalador LXC
├─ docs/            # Arquitectura e integraciones
├─ docker-compose.dev.yml
└─ pnpm-workspace.yaml
```

## Requisitos

- Node.js >= 22.18 (recomendado Node 24 LTS) y pnpm 12 (`corepack enable`)
- Docker (solo para MariaDB en desarrollo)
- Opcional: MariaDB local

## Puesta en marcha (desarrollo)

```bash
# 1. Variables de entorno
cp .env.example .env

# 2. MariaDB de desarrollo
pnpm db:up

# 3. Dependencias
pnpm install

# 4. Cliente Prisma y migraciones
pnpm prisma:generate
pnpm prisma:migrate

# 5. Arrancar API (http://localhost:3000/api) y web (http://localhost:5173)
pnpm dev
```

La web hace proxy de `/api` hacia la API en desarrollo, así que comparten origen.

Comprobación rápida:

```bash
curl http://localhost:3000/api/health
```

### Usuario administrador

En el primer arranque, si no existe ningún usuario, se crea un administrador con
`ADMIN_EMAIL`, `ADMIN_USERNAME` y `ADMIN_PASSWORD` del `.env`. Por defecto:

```
usuario:  admin
password: admin1234
```

Cámbialo en producción. La sesión se guarda en una cookie HttpOnly; si sirves la
app por HTTPS pon `COOKIE_SECURE="true"`.

## Autenticación (M1)

| Endpoint                           | Descripción                                         |
| ---------------------------------- | --------------------------------------------------- |
| `POST /api/auth/login`             | Login con usuario o email; fija la cookie de sesión |
| `POST /api/auth/logout`            | Borra la cookie de sesión                           |
| `GET /api/auth/me`                 | Usuario de la sesión actual                         |
| `PATCH /api/auth/password`         | Cambio de contraseña propia (requiere la actual)    |
| `PATCH /api/auth/preferences`      | Preferencias del usuario (tema visual)              |
| `GET/POST/PATCH/DELETE /api/users` | Gestión de usuarios (solo admin)                    |

En la web: `/login` para entrar. La administración vive bajo `/admin` (resumen,
usuarios, configuración y calidad de datos) con una subnavegación común.

Cualquier usuario autenticado puede cambiar su contraseña desde **Mi cuenta**
(`/cuenta`), enlazado en la cabecera. Se exige la contraseña actual. En la misma
página se elige la **apariencia** (Claro u Oscuro), que se guarda en la cuenta.

## Administración

- `/admin`: resumen con cuatro tarjetas (Usuarios, Configuración, Calidad de
  datos y Categorías) e incidencias de libros enlazadas; usa
  `GET /api/admin/overview`.
- `/admin/users`: altas, roles, permiso de subida de EPUB, restablecimiento de
  contraseña y eliminación de usuarios.
- `/admin/config`: pestañas de **Rutas**, **Mantenimiento**, **Metadatos** y
  **Sistema**. Mantenimiento usa tarjetas con estadísticas; Metadatos permite
  activar proveedores, editar/borrar tokens y ver una vista previa segura; Sistema
  incluye acceso a la API, actualizaciones y comprobación de OPDS.
- `/admin/calidad`: panel de calidad de datos con pestañas de autores, libros e
  importaciones; la edición de libros se abre en modal.
- `/admin/categorias`: pestañas de categorías, etiquetas clasificadas y etiquetas
  pendientes; creación de categorías mediante modal y reclasificación de la
  biblioteca.

Las rutas antiguas `/admin/settings`, `/admin/incidencias`,
`/admin/incidencias/libros/:id` y `/admin/temas` redirigen a las nuevas.

Proveedores de metadatos y configuración de tokens:
[`docs/metadata.md`](docs/metadata.md).

Las acciones que mueven o reescriben EPUBs, sidecars o carpetas muestran una
confirmación con el detalle de los cambios. Normalizar y reescribir EPUBs exigen
marcar además una casilla de confirmación.

## Importación (M2/M9/M9.5)

- **Watcher:** vigila `IMPORT_DIR` (chokidar); cada `.epub` nuevo se procesa y se
  mueve a la biblioteca con concurrencia limitada. Incluye un barrido de seguridad
  cada 60 s y estado consultable en `GET /api/import/watcher`.
- **Subida:** `POST /api/import/upload` (admin o usuarios con permiso de subida,
  multipart, campo `file`, máx. 200 MB). La web la expone en `/importar`; el
  archivo se guarda en `IMPORT_DIR` con escritura atómica y sigue el flujo normal
  del watcher.
- **Reescaneo:** `POST /api/import/scan` (admin) sobre la carpeta de importación.
  También disponible como **Escanear carpeta ahora** en
  **Configuración → Mantenimiento**, con contadores y últimos trabajos.
- **Polling opcional:** `IMPORT_USE_POLLING=true` si `IMPORT_DIR` está en un bind
  mount, NFS o SMB sin eventos fiables.
- **Reescan de biblioteca existente:** `POST /api/import/rescan` (admin; ruta
  opcional) importa **en sitio** los EPUB ya presentes, sin moverlos. Progreso y
  **fallos con ruta y mensaje** en `GET /api/import/rescan` (también en
  **Configuración → Mantenimiento**).
- **Integridad de EPUB:** **Revisar todos los EPUB** en **Configuración →
  Mantenimiento** comprueba archivo, ZIP/CRC, `mimetype`, `container.xml`, OPF,
  manifiesto, espina y recursos sin modificar nada; lista los libros con problemas
  y enlaza a su ficha.
- **Normalización:** `POST /api/import/normalize/preview` calcula el plan y
  `POST /api/import/normalize/apply` mueve EPUB+sidecars a `Autor/Título`, elimina
  el numeral de Calibre y unifica carpetas de autor. Si al mover el último libro
  de un autor su carpeta original queda vacía, se elimina. Progreso en
  `GET /api/import/normalize`. También está en **Configuración → Mantenimiento**.
- **Historial:** `GET /api/import/jobs` (admin).

El importador lee el OPF (título, autores con `file-as` y rol, serie Calibre o
EPUB3, subjects, ISBN, idioma y fecha), deduplica por SHA-256 y genera portadas
WebP de 200 y 400 px en `MEDIA_DIR/covers`.

Cada libro se guarda con estructura compatible con Calibre:

```
LIBRARY_DIR/
  <Autor visible>/
    <Título>/
      <Título> - <Autor>.epub
      cover.jpg
      metadata.opf
```

- Autor principal en carpeta/fichero; todos los autores quedan en BD y en el OPF.
- Nombres saneados y con sufijo determinista ante colisiones.
- `cover.jpg` (JPEG) y `metadata.opf` (Calibre) se generan junto al EPUB.

> La normalización mueve ficheros: haz copia de seguridad antes de aplicarla. El
> reescan usa `metadata.opf` y `cover.jpg` si existen para no reabrir cada EPUB;
> la normalización genera los sidecars que falten (incluida `cover.jpg` desde la
> portada WebP). Los EPUB ilegibles o con metadatos inválidos se marcan como
> fallidos y se listan con su error (no se importan a medias).

## Calidad de datos (panel de corrección)

`/admin/calidad` es un **panel de trabajo**, no un historial: muestra solo los
problemas actuales y lo resuelto desaparece. Se abre desde **Administración →
Calidad de datos** y tiene cuatro pestañas:

### Autores

- **Variantes:** autores que colisionan al ignorar tildes, espacios y guiones
  (p. ej. `Perez-Reverte` y `Pérez Reverte`).
- **Nombres combinados:** autores con `y`, `&` o `and` (p. ej. `Arturo y
Carlota Perez-Reverte`).
- Acciones: **fusionar** en un autor canónico (el origen queda como alias y las
  importaciones futuras usan el canónico), **renombrar** y editar biografía o
  enlace externo.
- El listado público muestra una biografía corta y el enlace «Más información» si
  están disponibles.

API: `GET /api/admin/issues/authors`, `POST /api/admin/authors/:id/merge`,
`PATCH /api/admin/authors/:id`.

### Libros

- Detecta: sin portada, sin ISBN, sin descripción, idioma no coincide, varios
  autores, autor combinado y ruta no canónica.
- **Idioma:** **Analizar idiomas** recorre los EPUB en segundo plano, compara el
  idioma registrado con el `dc:language` interno y una muestra del contenido, y
  cachea el resultado por libro. Los casos dudosos o sin texto suficiente no
  generan incidencias.
- Cada libro abre un **modal de edición** con metadatos, autores y regeneración
  de sidecars, sin salir de la lista.
- La ficha permite editar título, subtítulo, ISBN, idioma, editorial, fecha,
  páginas, serie/número y descripción.
- **Búsqueda de ISBN:** en los libros sin ISBN, **Buscar ISBN** consulta los
  proveedores de metadatos activos por título y autor; el modal muestra las
  ediciones candidatas con editorial, fecha, idioma e ISBN-13 para elegir y
  guardar.
- **Importar metadatos:** en libros con ISBN, **Buscar metadatos** consulta el
  detalle por ISBN y permite importar título, autores, serie, sinopsis, portada,
  puntuación y otros campos seleccionados uno a uno.
- **Series:** el editor de metadatos autocompleta series existentes, permite
  crear una nueva pendiente hasta guardar y avisa si se cambia el número de
  serie. En la vista de una serie, un administrador puede eliminarla completa
  desde su cabecera; se quita la serie y su número de todos sus libros y se
  regeneran los sidecars.
- **Reasignación de autores**: añadir existentes o nuevos con búsqueda, cambiar
  rol y ordenar el autor principal.
- **Ruta del EPUB:** el editor muestra a los administradores la ruta del archivo
  en solo lectura, con opción de copiarla.
- **Puntuaciones:** combina las valoraciones de Open Library y Hardcover con una
  media ponderada por votos; el refresco manual se lanza desde **Configuración →
  Mantenimiento**, muestra la nota previa y su fecha, los libros sin puntuación
  obtenida y totales globales de libros puntuados y sin puntuar.
- **Portada:** el editor muestra la portada actual y permite subir una imagen
  JPEG, PNG o WebP para sustituirla, con vista previa y copia de seguridad de la
  anterior; el EPUB no se modifica.
- Al guardar se **regeneran** `metadata.opf` y, si hay portada, `cover.jpg`.

API: `GET /api/admin/issues/books`, `POST /api/admin/issues/languages/scan`,
`GET /api/admin/issues/languages/state`, `GET /api/admin/books/:id/isbn-candidates`,
`GET /api/admin/books/:id/location`, `POST /api/admin/books/:id/cover`,
`PATCH /api/admin/books/:id`, `PUT /api/admin/books/:id/authors`,
`DELETE /api/admin/series/:id`,
`POST /api/admin/books/ratings/refresh`, `GET /api/admin/books/ratings/state`,
`GET /api/admin/books/ratings/stats`, `GET /api/admin/metadata/providers` y
`PUT /api/admin/metadata/providers/:id`.

En `/authors/:id` los libros se ordenan por serie y número de volumen; los libros
sin serie van al final por título.

### Series

- Detecta series con números enteros de volumen faltantes entre `1` y el máximo
  presente: `1, 3, 4` avisa de `2`; solo `4` avisa de `1, 2, 3`.
- Los índices decimales (`2.5`), nulos, cero o negativos no tapan huecos enteros
  ni generan incidencias por sí solos.
- Cada serie enlaza con su ficha para corregir la numeración desde el editor de
  sus libros.

API: `GET /api/admin/issues/series`.

La búsqueda de ISBN se ejecuta en el backend, con caché de 5 minutos. Open
Library está activa por defecto; otros proveedores se configuran desde
**Configuración → Metadatos**. La consulta combina título limpio y autor; el año
se usa para ordenar candidatos, no para descartarlos.

### Importaciones pendientes

Solo se listan los fallos **aún sin resolver**: el fichero sigue existiendo y no
hay un libro ya registrado con esa ruta. Si el libro se importa o el fichero se
mueve/elimina, la incidencia desaparece automáticamente. El detalle de cada
ejecución del reescan sigue estando en **Configuración → Mantenimiento**.

## Catálogo (M3)

Endpoints **públicos** (sin sesión, modo consulta):

| Endpoint                                    | Descripción                                                                                                                                               |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/books`                            | Listado paginado con `search`, `author`, `series`, `category`, `tag`, `language`, `decade`, `sort` (`recent`/`title`/`author`/`rating`), `page` y `limit` |
| `GET /api/books/decades`                    | Décadas disponibles con recuento de libros                                                                                                                |
| `GET /api/books/:id`                        | Ficha del libro                                                                                                                                           |
| `GET /api/authors` · `GET /api/authors/:id` | Autores y libros del autor                                                                                                                                |
| `GET /api/series` · `GET /api/series/:id`   | Series y libros de la serie                                                                                                                               |
| `GET /api/categories` · `GET /api/tags`     | Categorías y etiquetas con recuento                                                                                                                       |
| `GET /api/languages`                        | Idiomas disponibles con recuento (normaliza `spa`/`es` → `es`)                                                                                            |

Protegido (requiere sesión): `GET /api/books/:id/file` (descarga del EPUB).

Las portadas se sirven desde `/media/covers/...`: en desarrollo las publica la
API (proxy de Vite) y en producción las sirve Nginx con caché inmutable.

## OPDS

Alejandría publica el catálogo en **OPDS 1.2** (Atom/XML) y **OPDS 2.0** (JSON)
para clientes de lectura externos:

- Punto de entrada con negociación: `GET /api/opds`.
- OPDS 1.2: `GET /api/opds/v1.2` (libros, autores, series, categorías, etiquetas
  y búsqueda).
- OPDS 2.0: `GET /api/opds/v2`.
- Descarga de EPUB con **HTTP Basic**: `GET /api/opds/v1.2/books/:id/file`.
- Búsqueda OpenSearch: `GET /api/opds/v1.2/opensearch.xml`.

Guía de configuración, filtros y autenticación:
[`docs/opds.md`](docs/opds.md).

## Interfaz web

- `/` · **Inicio**: hero, **Novedades** (4 libros recientes; 5 en pantallas grandes)
  y **Categorías populares** (4 categorías; 5 en pantallas grandes).
- `/explorar` · catálogo con buscador por título/autor/categoría, filtros de
  categoría, autor, década e idioma, orden, paginación de 12 libros y accesos a
  Autores y Series.
- `/categorias` · índice de categorías; cada categoría abre
  `/explorar?category=...` filtrado. `/colecciones` redirige a esta ruta.
- `/acerca-de` · información del proyecto, cifras y stack.
- `/mi-biblioteca` · listas de lectura y estantes personales.
- `/cuenta` · datos de sesión, cambio de contraseña y apariencia.
- `/books/[id]` · ficha con metadatos, autores, serie, etiquetas y sinopsis.
- `/authors` y `/authors/[id]` · autores y sus libros.
- `/series` y `/series/[id]` · series y sus libros ordenados por número.
- Portadas con `loading="lazy"`, `srcset` (200/400 px) y relación de aspecto fija para evitar saltos.
- Las fichas se abren en un **drawer** sobre el listado (pantalla completa en móvil), sin perder página, filtros ni scroll. `Ctrl/Cmd/Shift/clic` abre la ficha completa en otra pestaña.

## Categorías y etiquetas

Las categorías usan el vocabulario **Thema**. Se derivan de las etiquetas
(subjects) importadas mediante un mapeo persistido (`category_tags`) y se asignan
a los libros en cada importación. Las etiquetas nuevas que aún no tienen
categoría caen en **Otras categorías** hasta que un admin las clasifique.

Desde `/admin/categorias` se pueden:

- ver las etiquetas sin clasificar y asignarlas a una categoría existente;
- crear una categoría nueva (con código Thema opcional) y asignarle una etiqueta;
- **ver los libros** asociados a una etiqueta;
- **ver los libros y etiquetas** de una categoría desde sus contadores;
- **eliminar etiquetas sin clasificar** (por ejemplo `spanish` o `Lang:es`);
- **Reclasificar biblioteca** para reconstruir las relaciones derivadas.

Al eliminar una etiqueta se borra de la base de datos y se regeneran los sidecars
de los libros afectados. Opcionalmente se puede quitar también del OPF interno de
los EPUB; en ese caso se guarda una copia de seguridad en
`storage/backups/tags/<fecha>-<tag>/` y se muestra un informe con los fallos y
los ficheros actualizados. El libro cambia de hash al modificar el EPUB, y la
base de datos se actualiza en consecuencia.

Solo se pueden eliminar etiquetas que no estén asignadas a una categoría.

API: `GET /api/admin/themes`, `POST /api/admin/themes/sync`,
`POST /api/admin/themes/mappings`, `POST /api/admin/themes/categories`,
`GET /api/admin/tags/:id/books`, `GET /api/admin/themes/categories/:id` y
`DELETE /api/admin/tags/:id?cleanEpubs=true`.

## Apariencia y temas visuales

- **Claro** (por defecto) y **Oscuro**, seleccionables desde `/cuenta` →
  **Apariencia**.
- La preferencia se guarda en `users.theme` y se refleja al instante en la
  interfaz; también se cachea en `localStorage` para evitar parpadeos al cargar.
- Cada tema incluye su propio logo, imagen de fondo y hero en
  `apps/web/static/themes/<id>/` (con hero propio por tema).
- Convenciones de nombres, formatos, tamaños y cómo añadir temas:
  [`docs/themes.md`](docs/themes.md).

La consulta es **anónima**; descargar el EPUB requiere iniciar sesión.

## Modo consulta anónimo (M5)

Sin sesión se puede navegar la biblioteca, buscar, filtrar y consultar fichas,
autores, series y portadas. La cabecera muestra el botón **Entrar**; **Mi
Biblioteca** redirige al login.

Requiere sesión:

- Leer o descargar el EPUB (`GET /api/books/:id/file` → `401`).
- Gestionar usuarios (`/api/users`) e importar (`/api/import/*`).

Los EPUB se guardan en `LIBRARY_DIR`, **fuera** de `/media`; solo las portadas se
exponen estáticamente. La descarga anónima y la administración están bloqueadas.

## Lectura online (M6)

- `/books/[id]/read` · visor con **epub.js**: paginado, botones
  anterior/siguiente, flechas del teclado, clic/tap en los laterales y swipe
  horizontal. Los enlaces y la selección de texto no activan el paso de página.
- “Leer online” abre el lector en **pestaña nueva**. El lector ocupa toda la
  pantalla, sin los menús de la app, y tiene botón de **cerrar pestaña**.
- **Doble página automática** cuando el ancho supera 1000 px, con **separador
  central**; la portada y las imágenes conservan su proporción.
- Barra con **capítulos**, navegación, **pantalla completa** y **ajustes de
  lectura**: fondo claro/sepia/oscuro, tamaño y fuente. Las preferencias se
  guardan en el navegador.
- El EPUB se sirve en línea con `GET /api/books/:id/content.epub` (requiere sesión).
- Progreso por usuario: se guarda el **CFI** y el porcentaje con debounce en
  `PUT /api/me/reading/:bookId`, y se retoma al volver a abrir el libro.
- `GET /api/me/reading/:bookId` devuelve la posición guardada.

## Mi biblioteca (M7)

Requiere sesión. En `/mi-biblioteca`:

- Listas paginadas: **Favoritos**, **Leyendo**, **Leídos** y **Sin empezar**.
- **Favoritos** es independiente del estado de lectura: se activa desde la ficha.
- **Estantes personalizados**: crear, abrir y eliminar; añadir o quitar libros.
- En la ficha de cada libro: estado de lectura, botón de favoritos y selector de
  estantes con los estantes en los que ya está.

API: `GET/PUT/DELETE /api/me/reading` y `/api/me/reading/:bookId` (incluye
`favorite` y filtro `favorite=true`); `GET/POST/PATCH/DELETE /api/me/shelves`,
`GET /api/me/shelves/book/:bookId` y `POST/DELETE /api/me/shelves/:id/books`.

## Estadísticas y Homepage (M8)

`GET /api/stats` (público) devuelve recuentos de **libros, autores, categorías y
series**, más los 5 últimos libros añadidos. Está pensado para el widget
**Custom API** de Homepage. Ejemplo de configuración en
[`docs/homepage-widget.md`](docs/homepage-widget.md).

## Scripts

| Comando                       | Descripción                      |
| ----------------------------- | -------------------------------- |
| `pnpm dev`                    | API y web en modo watch          |
| `pnpm build`                  | Build de todos los paquetes      |
| `pnpm lint`                   | ESLint                           |
| `pnpm typecheck`              | TypeScript + svelte-check        |
| `pnpm format`                 | Prettier                         |
| `pnpm db:up` / `pnpm db:down` | MariaDB de desarrollo            |
| `pnpm prisma:generate`        | Genera el cliente Prisma         |
| `pnpm prisma:migrate`         | Aplica migraciones en desarrollo |

## Despliegue con Docker

Incluye un `Dockerfile` multi-stage, `docker-compose.yml` y un entorno de ejemplo:

```bash
cp docker.env.example docker.env
# Edita docker.env: contraseñas, DATABASE_URL, JWT_SECRET y ADMIN_PASSWORD
docker compose --env-file docker.env up -d --build
```

La web queda disponible en `http://<ip-del-host>:8080/`; MariaDB, biblioteca,
importación, portadas y configuración usan volúmenes persistentes. Guía completa:
[`docs/docker.md`](docs/docker.md).

## Despliegue en LXC (M9)

**Crear el LXC desde Proxmox VE** (host Proxmox, como root):

```bash
ALEJANDRIA_REPO_URL="https://github.com/<usuario>/alejandria.git" \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/<usuario>/alejandria/main/deploy/proxmox/alejandria.sh)"
```

Crea un LXC **Debian 13** por defecto, usando la plantilla de la arquitectura
del host (`amd64` o `arm64`). Para usar Debian 12, define `DEBIAN_MAJOR=12`.

El instalador muestra un menú con instalación recomendada, configuración
avanzada y resumen antes de crear el contenedor. Usa `whiptail` si está
disponible; si no puede instalarlo, cae a un menú de texto.

Para automatizar sin preguntas:

```bash
ALEJANDRIA_MODE=noninteractive \
ALEJANDRIA_REPO_URL="https://github.com/<usuario>/alejandria.git" \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/<usuario>/alejandria/main/deploy/proxmox/alejandria.sh)"
```

También se puede usar `ALEJANDRIA_MODE=default` o `advanced`.

**Instalación manual** en un LXC Debian 13/12 / Ubuntu 24.04:

```bash
git clone <repo> /srv/alejandria/app
sudo /srv/alejandria/app/deploy/install.sh
```

El instalador configura MariaDB, Node, pnpm, compila, instala el servicio
systemd `alejandria-api`, publica Nginx y añade el comando de actualización.
Revisa `/srv/alejandria/app/.env` en producción.

Por defecto crea `alejandria` con UID/GID `1000`; se puede cambiar con
`SERVICE_UID` y `SERVICE_GID`. En LXC no privilegiados hay que revisar el mapeo
de IDs de los bind mounts de Proxmox; detalles en
[`docs/deployment.md`](docs/deployment.md#usuario-uidgid-y-mounts).

**Actualizar** desde la consola del LXC:

```bash
sudo update                              # último tag vX.Y.Z
sudo env ALEJANDRIA_VERSION=v0.3.0 update # versión fija
sudo env ALEJANDRIA_VERSION=main update   # desarrollo
```

La versión elegida se guarda en `.env` y se usa en las siguientes
actualizaciones. Los cambios locales bloquean la actualización para no pisarlos.

Guía completa (rutas, servicios, backups): [`docs/deployment.md`](docs/deployment.md).

### Configuración de rutas

Desde `/admin/config` (admin) se definen la **carpeta de la biblioteca** y la
**carpeta de importación automática**. Los EPUB depositados en la carpeta de
importación se procesan y se mueven a la biblioteca; el watcher se reinicia al
guardar. `settings.json` persiste la configuración y `MEDIA_DIR` (portadas) sigue
en `.env`.

## Estado

- **M0** · Bootstrap del monorepo, esquema de datos y migración inicial.
- **M1** · Autenticación con cookie HttpOnly, roles admin/reader y gestión de usuarios.
- **M2** · Importación por carpeta vigilada y subida web, parser OPF, dedupe y miniaturas.
- **M3** · API de catálogo: listado con filtros/paginación, fichas, autores, series y portadas; EPUB protegido.
- **M4** · UI de biblioteca: mosaico responsive, búsqueda/filtros, fichas y páginas de autores y series.
- **M5** · Modo consulta anónimo verificado: catálogo público, EPUB y administración protegidos.
- **M6** · Visor epub.js y progreso de lectura por usuario (CFI + porcentaje).
- **M7** · Mi biblioteca: listas por estado, estantes personalizados y acciones en la ficha.
- **M8** · Estadísticas públicas (`/api/stats`) e integración con Homepage.
- **M9** · Despliegue LXC: script de Proxmox, `install.sh`, `update`, sistema y rutas configurables.
- **M9.5 (fase 1)** · Estructura canónica `Autor/Título` con `cover.jpg` y `metadata.opf` en nuevas importaciones.
- **M9.5 (fase 2)** · Reescan en sitio de bibliotecas existentes con sidecars y progreso.
- **M9.5 (fase 3)** · Normalización con dry-run/aplicar: mover a `Autor/Título`, quitar numeral y generar sidecars.
- **M9.5 (fase 4)** · Incidencias de autores: detectar variantes/combinados, fusionar y renombrar.
- **M9.5 (fase 5)** · Incidencias de libros, edición completa de metadatos y reasignación de autores.
- **M9.5 (fase 6)** · Administración unificada: resumen, usuarios, configuración y calidad de datos con subnavegación común.
- **M9.5 (fase 7)** · Rediseño de descubrimiento: Inicio, Explorar, Categorías Thema y menú de usuario.
- **M9.5 (fase 8)** · Apariencia Claro/Oscuro por usuario, con logo y fondo configurables.

Consulta `docs/architecture.md` para el plan por fases.

## Licencia

El código y los assets visuales se distribuyen bajo la licencia **MIT**. Consulta
[`LICENSE`](LICENSE) y [`ASSETS.md`](ASSETS.md) para el detalle y la procedencia
de las imágenes generadas.
