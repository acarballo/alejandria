# Changelog

Todos los cambios relevantes de Alejandría se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el proyecto usa [Semantic Versioning](https://semver.org/lang/es/).

## [Unreleased]

## [0.3.1] - 2026-12-13

### Added

- Comprobación de la última release/tag desde Administración, con caché,
  enlace a la release y refresco manual.

### Fixed

- Navegación del lector por clic lateral: dirección estable, listeners reenganchados
  tras cada cambio de sección y pulsaciones encoladas en vez de descartadas.
- La actualización LXC para API y Nginx antes de reconstruir, valida Nginx, espera
  `/api/health` y restaura los servicios si el proceso falla.

### Security

- La API puede escuchar solo en loopback en LXC mediante `API_HOST`; Docker la
  mantiene en la red privada. Configuración → Sistema incluye una comprobación
  básica de acceso al puerto.

## [0.3.0] - 2026-12-10

### Added

- Despliegues LXC y Docker guiados por `ALEJANDRIA_VERSION` (`latest`, tag fijo
  o `main`/`edge`). Las actualizaciones comprueban cambios locales, resuelven el
  tag, hacen checkout y reconstruyen.
- Script `deploy/docker/update.sh` para actualizar el despliegue Docker.
- Arquitectura de proveedores de metadatos con configuración desde
  **Configuración → Metadatos**, proveedores activables, tokens en el servidor y
  resultados parciales/deduplicados por ISBN.
- Proveedor **Hardcover** para búsqueda de ISBN mediante GraphQL, con token
  `read:catalog`, manejo de errores de autenticación/rate limit y enlaces a su
  catálogo.
- Paso de página en el lector con clic/tap en los laterales y swipe horizontal,
  respetando enlaces, controles y selección de texto.

### Changed

- El instalador LXC crea `alejandria` con UID/GID 1000 por defecto y permite
  ajustarlo con `SERVICE_UID`/`SERVICE_GID`. Si el usuario ya existe, conserva
  sus IDs y avisa.
- El instalador guarda la versión elegida en `.env`; el actualizador LXC instala
  su propia versión nueva tras actualizar.

## [0.2.1] - 2026-12-06

### Added

- Botón **Forzar importación** en Configuración → Mantenimiento para procesar
  EPUB pendientes de `IMPORT_DIR`.
- Estado consultable del watcher de importación, errores visibles y listado de
  los últimos trabajos.
- Barrido de seguridad de `IMPORT_DIR` cada 60 segundos.
- Opción `IMPORT_USE_POLLING` para carpetas en bind mounts, NFS o SMB.

### Fixed

- El escaneo de importación distingue archivos nuevos de los que ya están en
  curso, evitando dobles importaciones.
- Los errores previos a la creación del trabajo de importación ya no quedan
  solo en consola.

## [0.2.0] - 2026-12-05

### Added

- Despliegue con Docker: API, MariaDB y Nginx con volúmenes persistentes,
  migraciones automáticas, healthchecks y configuración mediante `docker.env`.
- Catálogo OPDS 1.2 y OPDS 2.0 con navegación por libros, autores, series,
  categorías y etiquetas, búsqueda OpenSearch y descarga de EPUB autenticada
  mediante HTTP Basic.

### Changed

- La página **Acerca de** muestra la versión generada desde `package.json` en
  lugar de un valor fijo.

## [0.1.0] - 2026-12-02

### Added

- Autenticación con cookie HttpOnly, roles de administrador y lector, gestión de
  usuarios y cambio de contraseña.
- Importación de EPUB mediante carpeta vigilada, subida y reescaneo, con
  deduplicación, portadas y sidecars `metadata.opf`.
- Catálogo público con búsqueda, filtros por autor, categoría, etiqueta, idioma y
  década, paginación y fichas de libro, autor y serie.
- Lector epub.js con progreso, ajustes de lectura y navegación por capítulos.
- Biblioteca personal con estados de lectura, favoritos y estantes.
- Páginas de Inicio, Explorar, Categorías y Acerca de, con navegación responsive.
- Apariencia clara y oscura por usuario, con logos, fondos, heroes e iconos
  asociados.
- Administración unificada: resumen, usuarios, configuración, calidad de datos y
  categorías Thema.
- Clasificación automática de etiquetas en categorías Thema, gestión de etiquetas
  pendientes y reclasificación de la biblioteca.
- Calidad de datos con pestañas y subfiltros, edición de metadatos, fusión y
  renombrado de autores.
- Búsqueda de ISBN en Open Library con candidatos por edición, filtrado por
  idioma y selección desde un modal.
- Confirmaciones para operaciones que modifican EPUB, sidecars o carpetas, con
  checkbox obligatorio en operaciones destructivas.
- Instalador LXC para Debian 13/12 con menú interactivo, configuración avanzada,
  selección automática de arquitectura y modo no interactivo.
- Icono oscuro transparente para Homepage y documentación de integración.
- Configuración local de Playwright MCP, instrucciones `AGENTS.md` y licencia MIT.

### Fixed

- Selección de la plantilla LXC según la arquitectura real del host.
- Instalación de `sudo` en contenedores Debian mínimos.
- Descarga de Corepack sin preguntas interactivas.
- Regeneración de sidecars y confirmaciones en las operaciones de calidad de
  datos.

### Security

- Los EPUB, archivos de biblioteca, `.env` y datos de usuario quedan fuera de
  Git; las credenciales de ejemplo son solo para desarrollo.
