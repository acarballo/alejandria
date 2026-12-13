# Despliegue con Docker

Alejandría se despliega con tres contenedores:

- `db`: MariaDB 11.4.
- `api`: NestJS, Prisma y trabajos de importación.
- `web`: Nginx con la SPA compilada y proxy hacia la API.

## 1. Preparar variables

```bash
cp docker.env.example docker.env
```

Edita `docker.env`:

- `MARIADB_PASSWORD` y `MARIADB_ROOT_PASSWORD`.
- `DATABASE_URL`: debe usar el mismo usuario, contraseña y base de datos que
  MariaDB, pero con host `db`.
- `JWT_SECRET`.
- `ADMIN_PASSWORD`.
- `WEB_PORT` si el 8080 no está libre.
- `ALEJANDRIA_VERSION`: `latest`, un tag `vX.Y.Z`, o `main`/`edge`.
- `IMPORT_USE_POLLING=true` si la carpeta de importación está en un bind mount,
  NFS o SMB sin eventos fiables.
- `PUBLIC_BASE_URL` (opcional) si publicas OPDS detrás de un dominio; por ejemplo
  `https://alejandria.example.com`.

`COOKIE_SECURE=true` solo si publicas la aplicación mediante HTTPS.

## 2. Arrancar

Con el repositorio clonado y `docker.env` configurado, usa el actualizador para
fijar la versión antes de construir:

```bash
./deploy/docker/update.sh

# O una versión concreta
ALEJANDRIA_VERSION=v0.3.0 ./deploy/docker/update.sh
```

También se puede construir manualmente desde el checkout actual:

```bash
docker compose --env-file docker.env up -d --build
```

La web queda en:

```text
http://<ip-del-host>:8080/
```

La API no publica el puerto 3000; escucha en `0.0.0.0` dentro de la red interna
de Compose y Nginx lo consume por ahí. Desde **Configuración → Sistema** puedes
comprobar el estado de acceso.

## 3. Comprobar

```bash
docker compose --env-file docker.env ps
docker compose --env-file docker.env logs -f api
curl http://localhost:8080/api/health
```

La API aplica automáticamente `prisma migrate deploy` antes de arrancar.

## 4. Datos persistentes

Compose crea volúmenes para:

- `db-data`: base de datos.
- `library`: EPUB importados.
- `imports`: carpeta de importación automática.
- `media`: portadas y miniaturas.
- `config`: `settings.json`.

No uses `docker compose down -v` salvo que quieras borrar todos esos datos.

Para añadir EPUBs puedes usar la subida web o copiar archivos a la carpeta de
importación del contenedor:

```bash
docker cp libro.epub alejandria-api-1:/data/import/libro.epub
```

Si prefieres carpetas del host, sustituye los volúmenes por bind mounts en
`docker-compose.yml` y ajusta los permisos del usuario `node` (UID 1000).

## 5. Actualizar

El script de actualización resuelve la versión, cambia el checkout y reconstruye:

```bash
./deploy/docker/update.sh

# Versión fija
ALEJANDRIA_VERSION=v0.3.0 ./deploy/docker/update.sh

# Desarrollo
ALEJANDRIA_VERSION=main ./deploy/docker/update.sh
```

La versión elegida se guarda en `docker.env`. Equivalente manual:

```bash
git fetch --tags --prune origin
git checkout v0.3.0
docker compose --env-file docker.env up -d --build
```

La actualización falla si hay cambios locales sin commitear.

## 6. Parar

```bash
docker compose --env-file docker.env down
```

Para eliminar también los datos:

```bash
docker compose --env-file docker.env down -v
```
