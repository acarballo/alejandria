# Changelog

Todos los cambios relevantes de Alejandría se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el proyecto usa [Semantic Versioning](https://semver.org/lang/es/).

## [Unreleased]

## [0.6.7] - 2027-01-01

### Added

- **Libros sin puntuación en el refresco:** el resultado de **Puntuaciones de
  libros** muestra ahora un desplegable **Libros sin puntuación (N)** con enlace
  a cada ficha e ISBN, separado de **Puntuaciones cargadas** y **Ver fallos**.
- **Subir portada desde el editor:** **Editar libro** muestra la portada actual,
  permite seleccionar una imagen JPEG, PNG o WebP con vista previa y sustituirla
  mediante confirmación. El servidor valida la imagen con `sharp`, genera
  `cover.jpg` y las variantes WebP, conserva una copia de la portada anterior en
  `backups/covers` y no modifica el EPUB.

### Changed

- Nuevo endpoint administrativo `POST /api/admin/books/:id/cover` con límite de
  10 MB; la portada se actualiza en la ficha y los listados sin recargar el
  editor ni perder cambios sin guardar.

## [0.6.6] - 2026-12-30

### Added

- **Puntuación previa en el refresco:** el resultado de **Puntuaciones cargadas**
  muestra la nota anterior, su fuente y la fecha en que se actualizó, o indica
  `Sin puntuación previa` / `Fecha desconocida`. Nueva columna
  `Book.ratingUpdatedAt` con migración `20261230120000_book_rating_updated_at`.
- **Ruta del EPUB para administradores:** el editor de libros muestra la ruta del
  archivo en solo lectura, con botón para copiarla y sin exponerla en la API
  pública.
- **Eliminar series:** botón **Eliminar serie** solo para administradores en
  `/series/:id`, con confirmación, limpieza de `seriesId`/`seriesIndex` en todos
  sus libros y regeneración de `metadata.opf`.
- **Totales globales de puntuaciones:** **Configuración → Mantenimiento** muestra
  libros totales, puntuados, sin puntuar y no puntuados sin ISBN, separados del
  resultado del último lote.
- **Ordenar por puntuación:** `GET /api/books?sort=rating` y la opción
  **Puntuación** en Explorar; las mejores notas primero y los no puntuados al
  final por título.
- **Orden de la página de autor:** los libros se agrupan por serie, se ordenan por
  `seriesIndex` ascendente y los libros sin serie quedan al final por título; se
  indica el criterio en la propia página.

### Changed

- Nuevos endpoints administrativos: `GET /api/admin/books/:id/location`,
  `DELETE /api/admin/series/:id` y `GET /api/admin/books/ratings/stats`.
- `GET /api/books` acepta `sort=rating`.

## [0.6.5] - 2026-12-30

### Added

- **Integridad de EPUB:** nueva tarjeta en **Configuración → Mantenimiento** para
  revisar manualmente todos los EPUB de la biblioteca. Comprueba archivo, ZIP y
  CRC, `mimetype`, `container.xml`, OPF, manifiesto, espina y recursos
  referenciados, y muestra contadores y el listado de libros con problemas con
  enlace a su ficha.
- **Puntuaciones cargadas:** al terminar una actualización en bloque de
  puntuaciones se muestra un desplegable con los libros actualizados, su nota
  resultante y la fuente (`Hardcover`, `Open Library` o `Combinada`).
- **Huecos de series:** Calidad de datos incorpora una pestaña **Series** que
  detecta números enteros faltantes entre `1` y el último número presente de cada
  serie (por ejemplo, `1, 3, 4` avisa de que falta `2`; solo `4` avisa de `1, 2,
3`). Los índices decimales no rellenan huecos enteros ni generan falsos
  positivos.

### Changed

- Nuevos endpoints administrativos: `POST /api/admin/issues/epub/scan`,
  `GET /api/admin/issues/epub/state` y `GET /api/admin/issues/series`.
- El resumen de Administración incluye el número de series con huecos de
  numeración.
- `RatingRefreshState` incorpora `results` con el detalle de los libros
  actualizados.

## [0.6.4] - 2026-12-29

### Added

- Puntuaciones de Hardcover: la comparativa de metadatos lee `rating` y
  `ratings_count`, los importa y los combina con Open Library mediante una media
  ponderada por número de votos. Nueva tabla `BookRating` con migración
  `20261229120000_book_ratings` y backfill de las puntuaciones existentes.
- Refresco manual de puntuaciones en **Configuración → Mantenimiento**: revisa
  entre 1 y 100 libros con ISBN (20 por defecto), prioriza los nunca comprobados
  o con comprobación más antigua, respeta los límites de Hardcover y actualiza
  el agregado ponderado.
- Editor de libros: combobox accesible de series con búsqueda, opción de crear
  una serie nueva pendiente hasta guardar, selección por `seriesId` y aviso al
  cambiar una serie con número asignado.
- Editor de autores: tarjetas con posición, rol y autor principal; reordenación
  accesible, eliminación, combobox único para buscar o crear autores, validación
  de duplicados y creación atómica al guardar.

### Fixed

- Visor de portadas: usa un `<dialog>` modal nativo en la top layer para quedar
  por encima de **Buscar metadatos**, la ficha y el editor; Escape cierra solo el
  visor, devuelve el foco a la portada y conserva el bloqueo de scroll del modal
  padre.
- Series: quitar la serie limpia también `seriesIndex` en el backend y la
  búsqueda ordena primero coincidencias exactas y por prefijo.
- Autores: un fallo al guardar ya no crea autores nuevos huérfanos fuera de la
  transacción.

### Changed

- Endpoints administrativos nuevos:
  `POST /api/admin/books/ratings/refresh` y
  `GET /api/admin/books/ratings/state`.
- `PATCH /api/admin/books/:id` acepta `seriesId` para asignar una serie
  existente sin resolver por nombre.

## [0.6.3] - 2026-12-27

### Added

- Puntuación con estrellas de 0 a 5 y nota numérica en la ficha (página y drawer)
  y en las tarjetas de los listados. Si no hay puntuación no se muestran estrellas
  ni espacio reservado; no se muestra el ambiguo conteo de valoraciones.
- Comparativa de portadas en **Buscar metadatos**: resolución, peso, formato y
  origen de la portada actual y de la propuesta, con aviso si solo existe una
  variante limitada.
- Visor accesible de portadas para comparar actual y proveedor, abrir la imagen
  en tamaño original y gestionar foco, Escape y scroll.

### Fixed

- Importación de metadatos: Escape no cierra el modal mientras se importa y
  cerrar con avisos recarga siempre el formulario para evitar sobrescribir
  datos importados con valores obsoletos.
- Feedback de guardado y corrección de idioma visible en móvil, con scroll al
  mensaje y avisos locales.
- Ficha en drawer móvil: botones legibles sin aplastarse contra la portada.
- Ancla de **Normalizar estructura** con scroll correcto tras cargar la página.
- **Buscar metadatos** queda deshabilitado con explicación si el ISBN del
  formulario no está guardado; fila de ISBN alineada en escritorio.
- Filtros de Explorar como diálogo móvil con foco atrapado, `aria-modal`,
  fondo inerte y restauración de foco.
- Usuarios en móvil como tarjetas legibles; el formulario de contraseña recibe
  foco y se desplaza a la vista.
- Sin pestañas duplicadas en Configuración móvil; códigos de idioma con nombres
  legibles; aviso cuando la sinopsis contiene HTML.
- Mejoras menores de accesibilidad: estado de carga de ISBN, primer enlace de
  tarjeta sin parada duplicada, icono del aviso de Calidad de datos.

## [0.6.2] - 2026-12-25

### Added

- Editor de libros: **Buscar metadatos** consulta por ISBN el detalle en los
  proveedores activos y permite importar campos seleccionados uno a uno.
- Importación de metadatos: título, subtítulo, título original, autores, serie,
  editorial, fecha, páginas, idioma, sinopsis, puntuación, valoraciones y
  portada; los campos vacíos se marcan por defecto y los existentes se
  sobrescriben solo con confirmación.
- Calidad de datos: corrección individual de incidencias de idioma usando el
  idioma detectado en el contenido o el declarado en el EPUB.
- Puntuación externa en la ficha del libro, con migración
  `20261225180000_book_rating`.
- Acceso directo a **Normalizar estructura** desde Calidad de datos.
- Indicador de carga al previsualizar la normalización.

### Fixed

- Normalización: los archivos temporales NFS (`.nfs*`) se explican con un aviso
  específico y no se eliminan automáticamente.
- Idiomas: normalización de valores conocidos (`spa`, `es-ES`, `español`, etc.) a
  ISO 639-1 (`es`), con migración `20261225120000_normalize_book_languages` y
  conservación de valores desconocidos.
- Administración móvil: tabla de usuarios sin overflow, navegación activa visible
  y objetivos táctiles de 44 px.
- Accesibilidad: anuncios `role="alert"`/`role="status"`, `prefers-reduced-motion`,
  título en login e indicadores de carga.
- UX móvil: ficha con portada compacta, filtros de Explorar en drawer con
  acciones fijas y tamaños de portada ajustados.

## [0.6.1] - 2026-12-25

### Fixed

- Ficha de libro y Calidad de datos: el modal de edición cerrado ya no aparece
  visible antes de pulsar **Editar libro**. El `display: flex` se aplica solo
  cuando el diálogo tiene el atributo `open`, por lo que no ocupa espacio ni
  muestra su cabecera al cargar la página.

## [0.6.0] - 2026-12-24

### Added

- Ficha de libro: botón **Editar libro** para administradores, con recarga de la
  ficha al guardar.
- Editor de metadatos: **Buscar ISBN** permite elegir un candidato y rellenar el
  campo ISBN sin guardar hasta pulsar **Guardar metadatos**.
- Administración: eliminación completa de un libro desde la ficha, con
  confirmación obligatoria, borrado de relaciones, EPUB, sidecars, carpeta vacía
  y variantes de portada no compartidas. Los archivos desconocidos se conservan
  y se avisan.
- Calidad de datos: análisis de idiomas desde la interfaz, comparando el idioma
  registrado con el `dc:language` interno del EPUB y una muestra del contenido.
  Nueva incidencia **Idioma no coincide** con detalle de idioma registrado,
  declarado y detectado.

### Fixed

- Normalización: las carpetas canónicas vacías se reutilizan en lugar de crear
  sufijos; se limpian carpetas vacías antiguas y se avisa de las que contienen
  archivos desconocidos.
- Autores: los nombres `Apellido, Nombre` se normalizan a `Nombre Apellido`, la
  identidad del autor es insensible al orden y Calidad de datos detecta variantes
  como `Castillo, Javier` / `Javier Castillo`.

### Changed

- Nueva migración `20261224140000_book_language_check` con la caché de idioma por
  libro (`detected_language`, `declared_language`, `language_confidence`,
  `language_checked_at`).
- Nueva dependencia `franc` 6.2.0 para detección offline de idioma.
- Endpoints administrativos nuevos: `DELETE /api/admin/books/:id`,
  `POST /api/admin/issues/languages/scan` y
  `GET /api/admin/issues/languages/state`.

### Security

- Override de `mysql2` a 3.27.0 para corregir la vulnerabilidad de inyección SQL
  en modo `NO_BACKSLASH_ESCAPES`.

## [0.5.0] - 2026-12-20

### Added

- Ficha y edición de libros: campo opcional **Título original** (`originalTitle`)
  para conservar el título de la obra, con migración `original_title` en `books`.
- Configuración → Rutas: comprobación de disponibilidad de biblioteca,
  importación y portadas mediante `GET /api/settings/storage-status`, con estado,
  permisos de lectura/escritura, sistema de archivos, espacio libre, latencia y
  errores legibles con código (`ENOENT`, `ENOTDIR`, `ESTALE`, etc.).
- Configuración → Rutas: estado visible por ruta, comprobación automática al
  entrar en la pestaña y botón **Volver a comprobar**.

### Changed

- Plataforma: Node 24 LTS por defecto en Docker y en el instalador LXC, pnpm
  12.30.1 y requisito mínimo Node 22.18.
- Prisma 7.10.1 con adaptador MariaDB, `prisma.config.ts` y cliente generado en
  `apps/api/src/generated/prisma`.
- NestJS 12 y TypeScript 6.0.3 en todo el monorepo.
- Frontend: SvelteKit 3.5.3, Vite 8.4.4 y adapter-static 4.0.1, con imports
  `#lib`, `$app/env` y opciones actualizadas de `goto`.
- Herramientas: ESLint 10, Prettier 3.10.3, prettier-plugin-svelte 4.2.0, tsup 9,
  chokidar 6.0.1, dotenv-cli 11.1.0 y `@types/node` 24.
- Calidad de datos: ajuste en la comprobación de acceso a la API para la nueva
  regla `no-useless-assignment` de ESLint 10.

### Security

- Overrides de seguridad para `@xmldom/xmldom`, `cross-spawn`, `effect` y
  `minimatch`; la auditoría de dependencias queda sin vulnerabilidades conocidas.

## [0.4.1] - 2026-12-19

### Fixed

- Buscar ISBN: Hardcover filtra los candidatos por el idioma del libro, igual
  que Open Library.
- Buscar ISBN: el título de la edición se muestra como principal y el título de
  la obra queda como dato secundario cuando difiere.
- Buscar ISBN: las ediciones de Hardcover ya no usan la fecha del libro como
  fecha de edición cuando la edición no tiene fecha propia.
- Buscar ISBN: la cabecera del modal aprovecha todo el ancho disponible y
  distribuye los metadatos en una cuadrícula horizontal.

## [0.4.0] - 2026-12-15

### Added

- Lector EPUB: interlineado configurable desde los ajustes de lectura, con opción
  de mantener el valor original del libro.
- Buscar ISBN: portada actual del libro en la cabecera para comparar con los
  resultados de los proveedores.
- Administración: sidebar con submenú de Configuración, cuatro tarjetas alineadas
  en Resumen e incidencias de libros enlazadas a Calidad de datos.
- Configuración: pestañas subrayadas, breadcrumb, títulos por sección y
  Mantenimiento reorganizado en tarjetas con estadísticas y acción crítica.
- Metadatos: vista previa del token, switch de activación con guardado automático,
  edición y borrado del token sin botón global de guardado.
- Sistema: comprobación de OPDS 1.2, OPDS 2.0 y descarga protegida.
- Calidad de datos: navegación simplificada y edición de libros en modal con
  metadatos y autores.
- Autores: biografía corta en el listado, enlace externo «Más información»,
  biografía completa en la ficha y edición desde administración.
- Importación web: página `/importar` para administradores y usuarios con permiso
  `canUpload`, con subida múltiple y zona de arrastre.
- Usuarios: permiso por usuario para subir EPUB.
- Migraciones: `external_url` en autores y `can_upload` en usuarios.

### Changed

- La subida web guarda el EPUB en `IMPORT_DIR` con escritura atómica y deja que el
  watcher lo procese por el flujo normal, en lugar de importarlo directamente.
- Las rutas de reescan y normalización se muestran como solo lectura y usan la
  biblioteca configurada.
- Los enlaces externos de autores se abren en pestaña nueva.
- Calidad de datos usa un único nivel de pestañas y sincroniza pestaña e
  incidencia con la URL.
- La búsqueda de ISBN muestra la portada actual y mantiene las portadas de los
  candidatos.

### Security

- La API solo expone una vista previa del token de metadatos, nunca el token
  completo.
- El endpoint de subida comprueba el permiso `canUpload` además del rol de
  administrador.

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
