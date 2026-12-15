# OPDS

Alejandría expone el catálogo mediante **OPDS 1.2** (Atom/XML) y **OPDS 2.0**
(JSON). Los clientes pueden navegar por la biblioteca, buscar y descargar EPUB
con autenticación HTTP Basic.

## URLs

La API vive bajo `/api`. El punto de entrada recomendado es:

```text
http://<host>:<puerto>/api/opds
```

Ese endpoint negocia el formato:

- `Accept: application/atom+xml` → feed de navegación OPDS 1.2.
- `Accept: application/opds+json` → feed de navegación OPDS 2.0.
- Sin cabecera o con `*/*` → OPDS 1.2.

También se pueden usar las rutas explícitas:

| Ruta                                | Formato    | Contenido              |
| ----------------------------------- | ---------- | ---------------------- |
| `GET /api/opds/v1.2`                | OPDS 1.2   | Navegación principal   |
| `GET /api/opds/v1.2/books`          | OPDS 1.2   | Feed de adquisición    |
| `GET /api/opds/v1.2/authors`        | OPDS 1.2   | Autores                |
| `GET /api/opds/v1.2/series`         | OPDS 1.2   | Series                 |
| `GET /api/opds/v1.2/categories`     | OPDS 1.2   | Categorías             |
| `GET /api/opds/v1.2/tags`           | OPDS 1.2   | Etiquetas              |
| `GET /api/opds/v1.2/search?q=...`   | OPDS 1.2   | Búsqueda               |
| `GET /api/opds/v1.2/opensearch.xml` | OpenSearch | Descriptor de búsqueda |
| `GET /api/opds/v1.2/books/:id/file` | EPUB       | Descarga protegida     |
| `GET /api/opds/v2`                  | OPDS 2.0   | Navegación principal   |
| `GET /api/opds/v2/books`            | OPDS 2.0   | Feed de publicaciones  |
| `GET /api/opds/v2/authors`          | OPDS 2.0   | Autores                |
| `GET /api/opds/v2/series`           | OPDS 2.0   | Series                 |
| `GET /api/opds/v2/categories`       | OPDS 2.0   | Categorías             |
| `GET /api/opds/v2/tags`             | OPDS 2.0   | Etiquetas              |
| `GET /api/opds/v2/search?q=...`     | OPDS 2.0   | Búsqueda               |
| `GET /api/opds/v2/books/:id/file`   | EPUB       | Descarga protegida     |

## Autenticación

Los feeds de catálogo son públicos. La descarga del EPUB requiere **HTTP Basic**
con un usuario y contraseña válidos de Alejandría:

```bash
curl -u admin:admin1234 \
  -H 'Accept: application/opds+json' \
  http://localhost:3000/api/opds

curl -u admin:admin1234 \
  -O http://localhost:3000/api/opds/v1.2/books/<id>/file
```

En un cliente OPDS se configura la URL del catálogo y las credenciales de
Alejandría. Usa siempre HTTPS si el servidor es accesible desde fuera de la red
local: Basic Auth envía las credenciales en cada petición.

## Filtros y paginación

Los endpoints de libros aceptan los mismos filtros que el catálogo web:

- `search` o `q`: búsqueda por título, autor, serie, etiqueta o categoría.
- `author`: ID del autor.
- `series`: ID de la serie.
- `category`: slug de la categoría.
- `tag`: slug de la etiqueta.
- `language`: código de idioma.
- `decade`: década, por ejemplo `1980`.
- `sort`: `recent`, `title` o `author`.
- `page` y `limit` (máximo 50 en OPDS).

La búsqueda también acepta `searchTerms` y `query` para clientes que usan el
descriptor OpenSearch.

## Enlaces absolutos

Los feeds incluyen enlaces absolutos para portadas, descargas, paginación y
búsqueda. Por defecto se construyen con `Host` y `X-Forwarded-Proto`. Si hay un
proxy inverso o un dominio público, define:

```dotenv
PUBLIC_BASE_URL="https://alejandria.example.com"
```

Sin barra final y sin `/api`; la aplicación añade la ruta correspondiente.

## Ejemplo de cliente

Un cliente OPDS puede configurarse así:

- URL del catálogo: `https://alejandria.example.com/api/opds`
- Usuario: el de Alejandría (o su email)
- Contraseña: la de ese usuario
- Formato: OPDS 1.2 o OPDS 2.0, según el cliente

Si el cliente solo admite feeds de adquisición, usa directamente
`.../api/opds/v1.2/books`.

## Comprobación desde administración

En **Configuración → Sistema → OPDS** se puede lanzar una comprobación básica:

- OPDS 1.2 responde con `application/atom+xml` y un feed Atom válido.
- OPDS 2.0 responde con `application/opds+json` y un feed JSON válido.
- La descarga de un EPUB sin credenciales devuelve `401`.

La comprobación no sustituye a probar el catálogo en un lector OPDS real, pero
sirve para detectar errores de configuración, proxy o autenticación.
