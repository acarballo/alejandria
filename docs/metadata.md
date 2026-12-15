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

## Añadir un proveedor

1. Implementar `MetadataProvider` en `apps/api/src/modules/metadata/providers/`.
2. Declarar sus campos de configuración.
3. Registrarlo en `MetadataModule`.
4. Añadir su enlace o badge en la UI si aporta datos nuevos.

El orquestador se encarga del timeout, la caché, la deduplicación y el ranking.
