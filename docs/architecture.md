# Arquitectura de Alejandría

## Visión general

Aplicación cliente-servidor para gestionar una biblioteca personal de ePubs.
El frontend es una SPA estática; el backend expone una API REST; MariaDB guarda
los datos y las portadas/miniaturas viven en el sistema de ficheros.

```
Navegador (SvelteKit SPA)
        │  HTTP /api
        ▼
      Nginx ── /media ──► sistema de ficheros (portadas WebP)
        │  proxy
        ▼
   NestJS (API REST) ──► MariaDB
        ▲
        │ watcher de carpeta + subida web
   Biblioteca EPUB
```

## Stack

| Capa          | Tecnología                                                |
| ------------- | --------------------------------------------------------- |
| Frontend      | Svelte 5 + SvelteKit (adapter-static) + Vite + TypeScript |
| Backend       | Node.js + NestJS + Prisma                                 |
| Base de datos | MariaDB 11                                                |
| Visor EPUB    | epub.js                                                   |
| Imágenes      | sharp (generación de miniaturas WebP)                     |
| Despliegue    | LXC (Debian/Ubuntu) con systemd + Nginx                   |

## Decisiones clave

- **Monorepo pnpm** con `apps/api`, `apps/web` y `packages/shared`.
- **Sesión** mediante JWT en cookie HttpOnly (se implementa en M1).
- **Importación** por carpeta vigilada (`chokidar`) y subida web (`multipart`).
- **Autores** normalizados por `normalized_key` (sin acentos, minúsculas) con
  `sort_name` tipo `Apellido, Nombre`; fusión manual de duplicados en admin.
- **Categorías Thema** derivadas de etiquetas/subjects (`category_tags`), con
  clasificación desde administración y categoría de respaldo **Otras categorías**;
  las etiquetas libres siguen disponibles para búsqueda y compatibilidad.
- **Limpieza de etiquetas:** las etiquetas sin clasificar se pueden borrar desde
  admin, regenerando sidecars y, opcionalmente, eliminando el subject del OPF
  interno del EPUB con copia de seguridad y actualización del hash del fichero.
- **Miniaturas** generadas al importar en dos tamaños (200 px y 400 px) y
  servidas por Nginx con caché inmutable.
- **Estructura en disco** compatible con Calibre:
  `LIBRARY_DIR/<Autor>/<Título>/<Título> - <Autor>.epub` + `cover.jpg` +
  `metadata.opf`. Autor principal en carpeta/fichero; todos los autores en BD/OPF.
- **Reescan en sitio:** importa bibliotecas existentes sin mover ficheros, usando
  `metadata.opf`/`cover.jpg` cuando están disponibles. Progreso vía `RescanState`
  en memoria.
- **Normalización:** dry-run y aplicación que mueven EPUB+sidecars a la estructura
  canónica, eliminan el numeral de Calibre y generan los sidecars que falten.
  Progreso vía `NormalizeState` en memoria.
- **Curaduría de autores:** detección de variantes y nombres combinados; fusión con
  alias (`Author.mergedIntoId`) para que las importaciones futuras resuelvan al
  autor canónico, y renombrado editable.
- **Curaduría de libros:** incidencias (sin portada/ISBN/descripción, varios
  autores, autor combinado, ruta no canónica, importaciones fallidas) y edición
  completa de metadatos/autores con regeneración de sidecars.
- **Proveedores de metadatos:** interfaz común, registro y orquestador para
  buscar ISBN en varios motores. Open Library está activa por defecto; la
  configuración y los tokens se gestionan desde administración.
- **Acceso anónimo de consulta:** el catálogo (listado, búsqueda, ficha y
  portada) es público sin iniciar sesión; leer o descargar el EPUB, los
  estantes y el progreso requieren sesión.
- **OPDS 1.2 y 2.0:** el catálogo se expone con feeds Atom/XML y JSON, búsqueda
  OpenSearch y adquisición de EPUB mediante HTTP Basic. Los feeds son públicos;
  la descarga exige credenciales de un usuario válido.
- **Estados de lectura** por usuario: sin empezar, leyendo y leído, con CFI para
  retomar la lectura; **favorito** es un indicador independiente. Los estantes
  personales se gestionan aparte desde la ficha.
- **Apariencia** por usuario (Claro por defecto y Oscuro), persistida en
  `users.theme`, con variables CSS y logo/fondo opcionales por tema visual en
  `apps/web/static/themes/<id>/`.

## Fases

1. M0 · Bootstrap del monorepo, esquema y migración inicial. ✅
2. M1 · Autenticación y usuarios (roles admin/reader). ✅
3. M2 · Importación (watcher + upload + parser OPF + miniaturas). ✅
4. M3 · API de catálogo (filtros, paginación, portada, fichero). ✅
5. M4 · UI de biblioteca (mosaico, filtros, ficha, autores/series). ✅
6. M5 · Modo consulta anónimo (listado, búsqueda y fichas sin login; sin leer ni
   descargar el EPUB). ✅
7. M6 · Visor epub.js y progreso de lectura. ✅
8. M7 · Favoritos, estados de lectura y estantes personalizados. ✅
9. M8 · `/api/stats` y widget para Homepage. ✅
10. M9 · `install.sh`, systemd, Nginx y comando de actualización. ✅
11. M9.5 · Administración unificada, categorías Thema y rediseño de Inicio, Explorar y Categorías. ✅
12. M9.5 · Apariencia Claro/Oscuro por usuario y estructura de assets. ✅
13. M10 · Flujo GitHub (issues, ramas, PR) y CI.
