# Proveedores de metadatos

Alejandría puede consultar varios proveedores para buscar ISBN. La búsqueda se
lanza desde **Calidad de datos → Libros → Buscar ISBN** y consulta en paralelo
todos los proveedores disponibles.

## Proveedores incluidos

- **Open Library**: activo por defecto. No requiere configuración.
- **Hardcover**: desactivado hasta configurar un Personal Access Token con el
  scope `read:catalog`. El token se crea en
  <https://hardcover.app/account/api/keys/new>.

## Configuración

En **Administración → Configuración → Metadatos** se puede:

- activar o desactivar cada proveedor con un switch que guarda al cambiar;
- editar o borrar el token de los proveedores que lo necesiten;
- consultar si un proveedor está listo o le falta configuración;
- ver una vista previa segura del token configurado.

Los tokens se guardan en el servidor, en `metadata-providers.json`, junto a
`settings.json`, con permisos `0600` cuando el sistema de archivos lo permite.
Nunca se devuelve el token completo al navegador: la API solo expone `hasToken`
y una vista previa corta (`tokenPreview`).

Hardcover usa el plan gratuito con un límite orientativo de 5.000 peticiones al
día, 60 por minuto y un burst de 10. La API está en beta y los tokens pueden
expirar o resetearse; si deja de funcionar, revisa el estado en Metadatos.

## API administrativa

```text
GET /api/admin/metadata/providers
PUT /api/admin/metadata/providers/:id
POST /api/admin/metadata/providers/:id/test
```

`PUT` acepta `enabled`, `apiToken` y `clearToken`. Nunca devuelve el token
completo. `POST .../test` permite comprobar la conexión con el proveedor
configurado.

## Búsqueda

El endpoint administrativo sigue siendo:

```text
GET /api/admin/books/:id/isbn-candidates
```

La respuesta incluye:

- `providers`: estado, configuración, número de candidatos y error de cada
  proveedor.
- `candidates`: candidatos deduplicados por ISBN. Si el mismo ISBN aparece en
  varios proveedores, `sources` conserva todos los enlaces.

Un fallo de un proveedor no oculta los resultados de los demás. Los proveedores
desactivados o sin token se omiten y se informa de su estado.

## Puntuaciones

Hardcover expone en `books` la media (`rating`, 0–5) y el número de valoraciones
(`ratings_count`). Open Library obtiene la media y el conteo de
`/works/{id}/ratings.json`.

Las puntuaciones se guardan por proveedor en `BookRating`. Los campos
`Book.rating`, `Book.ratingCount` y `Book.ratingSource` mantienen el valor
agregado para la ficha y los listados:

```text
media = Σ(rating × votos) / Σ(votos)
```

Si una puntuación no tiene conteo usa peso 1; si hay varios proveedores con
puntuación, `ratingSource` es `combined`.

El refresco de puntuaciones es manual desde **Configuración → Mantenimiento**:

```text
POST /api/admin/books/ratings/refresh  { "limit": 20 }
GET  /api/admin/books/ratings/state
```

`limit` admite de 1 a 100 libros; sin valor usa 20. Se procesan primero los
libros con ISBN sin comprobar en Hardcover y después los de comprobación más
antigua. El proceso no descarga portadas, evita ejecuciones simultáneas y pausa
las peticiones para respetar el límite de Hardcover. Un libro sin puntuación
conserva la que ya tuviera y queda marcado como comprobado.

Los resultados del lote incluyen la nota anterior, su fuente y la fecha de
`Book.ratingUpdatedAt` cuando existe. El agregado guarda su última actualización
en `ratingUpdatedAt`; las puntuaciones antiguas sin fecha fiable muestran
`Fecha desconocida`.

```text
GET /api/admin/books/ratings/stats
```

Devuelve los totales globales de la biblioteca (`totalBooks`, `ratedBooks`,
`unratedBooks` y `unratedWithoutIsbn`).

## Añadir un proveedor

1. Implementar `MetadataProvider` en `apps/api/src/modules/metadata/providers/`.
2. Declarar sus campos de configuración.
3. Registrarlo en `MetadataModule`.
4. Añadir su enlace o badge en la UI si aporta datos nuevos.

El orquestador se encarga del timeout, la caché, la deduplicación y el ranking.
